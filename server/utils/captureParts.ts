/**
 * A walkthrough that survives a dropped connection.
 *
 * ## Why the single POST was not enough
 *
 * The upload route takes the whole file in one request. That is fine on a desk
 * and wrong on the thing this product actually runs on: someone standing in a
 * warehouse on a phone, on site wifi, holding a recording they cannot make
 * again without walking back to the pallet. A connection that drops at 80% of
 * a 200MB upload loses all of it, and the second attempt is a second favour
 * asked of somebody who already did us one.
 *
 * So the recording arrives in parts, each one durable the moment it lands, and
 * a resumed upload sends only what is missing.
 *
 * ## Composed rather than appended
 *
 * Cloud Storage has no append. It has `combine`, which merges up to 32 objects
 * into one — so a long recording is composed in rounds: 32 parts into an
 * intermediate, intermediates into the next level, until one object remains.
 * That is why there is no part cap here and no maximum recording length beyond
 * the byte limit the route already enforces.
 *
 * The rounds are the only real complexity in this module and they exist for a
 * reason worth stating: capping parts at 32 would have meant chunk sizes that
 * grow with the recording, and a 64MB chunk is exactly the thing a phone
 * connection cannot get through — which is the problem we came here to solve.
 *
 * ## Parts are not the capture
 *
 * Nothing downstream may read a part. The privacy screen, the manifest and the
 * completion marker all act on the composed object, because a part is a
 * fragment of a video nobody has looked at yet and the whole point of Tier 3's
 * split is that we do not derive from footage before the privacy question is
 * answered. Parts are cleaned up after composition succeeds.
 */

import { logger } from "../logger";
import { capturedWriteIdentity, type WrittenObject } from "./websiteCaptureDelivery";

/** Cloud Storage's own limit on sources per compose call. */
const COMPOSE_FANOUT = 32;

export interface PartsBucket {
  file(path: string, options?: { generation: string }): {
    save(data: Buffer, options?: unknown): Promise<unknown>;
    exists(): Promise<[boolean]>;
    delete(options?: unknown): Promise<unknown>;
    getMetadata(): Promise<[{ size?: string | number; generation?: string | number }]>;
    download(options?: { start?: number; end?: number }): Promise<[Buffer]>;
  };
  getFiles(options: { prefix: string }): Promise<[Array<{ name: string }>]>;
  combine(sources: string[], destination: string,
    options?: { ifGenerationMatch: number | string }): Promise<unknown>;
}

/**
 * One folder per recording, so two takes are never mistaken for one. `recording` is the page's lower-case uuid; pages
 * open since before it send none and keep the job's one folder.
 */
export function partsPrefix(rawPrefix: string, recording?: string | null): string {
  return recording ? `${rawPrefix}/parts/${recording}` : `${rawPrefix}/parts`;
}

export function partPath(rawPrefix: string, index: number, recording?: string | null): string {
  // Zero-padded so lexical order is numeric order. Composition depends on the
  // sequence being right, and "part-10" sorting before "part-2" would splice
  // somebody's walkthrough into nonsense that still plays.
  return `${partsPrefix(rawPrefix, recording)}/part-${String(index).padStart(6, "0")}`;
}

/** Which part indices are already stored, so a resume sends only the rest. */
export async function storedPartIndices(
  bucket: PartsBucket,
  rawPrefix: string,
  recording?: string | null,
): Promise<number[]> {
  const [files] = await bucket.getFiles({ prefix: `${partsPrefix(rawPrefix, recording)}/part-` });
  return files
    .map((file) => {
      const match = /part-(\d{6})$/.exec(file.name);
      return match ? Number(match[1]) : null;
    })
    .filter((index): index is number => index !== null)
    .sort((a, b) => a - b);
}

/**
 * Whether the composed walkthrough for this prefix exists.
 *
 * The completion marker is the same signal the extractor reads, so the status
 * page and the Pipeline cannot disagree about whether a recording landed: one
 * object, one truth. Absent (false) and unreadable (also false, logged by the
 * caller) are different conditions the caller may want to tell apart, so the
 * error is left to the caller's context.
 */
export async function storedCaptureMarkerExists(
  bucket: PartsBucket,
  rawPrefix: string,
): Promise<boolean> {
  const [exists] = await bucket.file(`${rawPrefix}/capture_upload_complete.json`).exists();
  return Boolean(exists);
}

export async function savePart(params: {
  bucket: PartsBucket;
  rawPrefix: string;
  index: number;
  body: Buffer;
  recording?: string | null;
}): Promise<void> {
  const name = partPath(params.rawPrefix, params.index, params.recording);
  const file = params.bucket.file(name);
  try {
    // `application/octet-stream`, not the video type: a part is not a playable
    // video and labelling it as one invites something to try.
    await file.save(params.body, { contentType: "application/octet-stream", resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 } });
  } catch (error) {
    if ((error as { code?: unknown })?.code !== 412) throw error;
    // A retried acknowledgement may reuse identical bytes. A late or changed
    // chunk must never overwrite an already acknowledged part of the video.
    const [metadata] = await file.getMetadata();
    const generation = metadata.generation;
    if (typeof generation !== "string" || !/^[1-9][0-9]{0,19}$/.test(generation)
      || Number(metadata.size) !== params.body.length) throw new Error("capture_part_conflict");
    const [stored] = await params.bucket.file(name, { generation }).download();
    const [current] = await file.getMetadata();
    if (!stored.equals(params.body) || current.generation !== generation) throw new Error("capture_part_conflict");
  }
}

/**
 * The first `bytes` of part 0 by a bounded range read, or null when part 0 is
 * not stored. Part 0 opens the recording, so its head is the composed video's.
 */
export async function storedPartHead(bucket: PartsBucket, rawPrefix: string, bytes: number,
  recording?: string | null): Promise<Buffer | null> {
  try {
    const [body] = await bucket.file(partPath(rawPrefix, 0, recording)).download({ start: 0, end: bytes - 1 });
    return body.subarray(0, bytes);
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    if (code === 404 || code === "404") return null;
    throw error;
  }
}

export type CompositionResult =
  | { ok: true; parts: number; video: WrittenObject }
  | { ok: false; reason: "no_parts" | "missing_parts"; missing: number[] };

/**
 * Compose the parts into the capture, in rounds of 32.
 *
 * Refuses on a gap rather than composing around it. A missing middle part
 * produces a file that is shorter than it should be and still decodes, which is
 * the worst possible failure here: a reconstruction built from a silently
 * truncated walkthrough looks like a bad capture rather than a bad upload.
 */
export async function composeParts(params: {
  bucket: PartsBucket;
  rawPrefix: string;
  objectPath: string;
  ifGenerationMatch: number | string;
  /** How many parts the client says it sent. */
  expectedParts: number;
  recording?: string | null;
}): Promise<CompositionResult> {
  const stored = await storedPartIndices(params.bucket, params.rawPrefix, params.recording);
  if (!stored.length) return { ok: false, reason: "no_parts", missing: [] };

  const missing: number[] = [];
  for (let index = 0; index < params.expectedParts; index += 1) {
    if (!stored.includes(index)) missing.push(index);
  }
  if (missing.length) return { ok: false, reason: "missing_parts", missing };

  let sources = Array.from({ length: params.expectedParts }, (_, index) =>
    partPath(params.rawPrefix, index, params.recording),
  );
  let round = 0;

  // Compose in rounds until one object is left. Intermediates live beside the
  // parts so the cleanup below sweeps them too.
  while (sources.length > 1) {
    const next: string[] = [];
    for (let start = 0; start < sources.length; start += COMPOSE_FANOUT) {
      const group = sources.slice(start, start + COMPOSE_FANOUT);
      if (group.length === 1) {
        next.push(group[0]!);
        continue;
      }
      const destination =
        `${partsPrefix(params.rawPrefix, params.recording)}/merge-${round}-`
        + `${String(next.length).padStart(4, "0")}`;
      await params.bucket.combine(group, destination);
      next.push(destination);
    }
    sources = next;
    round += 1;
  }

  // One source left. Composed to the real destination rather than leaving the
  // caller to work out which intermediate won -- with a single source that is
  // a copy, which is the cost of one extra write on the last round and worth
  // it for a destination path nobody has to guess.
  const response = await params.bucket.combine([sources[0]!], params.objectPath,
    { ifGenerationMatch: params.ifGenerationMatch });
  // Bucket.combine returns [File, API response]. The latter identifies this
  // exact compose write; reading the destination's latest metadata can race a
  // newer upload of the same browser capture path.
  const metadata = Array.isArray(response) ? response[1] : null;
  const video = capturedWriteIdentity(params.objectPath, metadata);

  return { ok: true, parts: params.expectedParts, video };
}

async function deleteListed(bucket: PartsBucket, prefix: string, rawPrefix: string, keep: (name: string) => boolean) {
  try {
    const [files] = await bucket.getFiles({ prefix });
    await Promise.all(
      files.filter((file) => !keep(file.name)).map((file) =>
        bucket
          .file(file.name)
          .delete({ ignoreNotFound: true })
          .catch(() => undefined),
      ),
    );
  } catch (error) {
    logger.warn({ error, rawPrefix }, "Could not clean up capture parts");
  }
}

/**
 * Remove every recording's parts once the capture exists.
 *
 * Best effort, and after composition rather than before: a failure to tidy up
 * costs storage, and a failure to tidy up *early* costs the recording.
 */
export async function discardParts(bucket: PartsBucket, rawPrefix: string): Promise<void> {
  await deleteListed(bucket, `${partsPrefix(rawPrefix)}/`, rawPrefix, () => false);
}

/** Remove one recording's parts, leaving other takes: it can never become the video. */
export async function discardRecordingParts(bucket: PartsBucket, rawPrefix: string,
  recording?: string | null): Promise<void> {
  const folder = `${partsPrefix(rawPrefix, recording)}/`;
  // The folder of pages that send no id also contains the other recordings' folders.
  await deleteListed(bucket, folder, rawPrefix, (name) => name.slice(folder.length).includes("/"));
}
