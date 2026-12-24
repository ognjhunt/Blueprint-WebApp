/**
 * Which jobs are the same site's (owner, 2026-11-28: "a certain org has 10+ different jobs"), and what that lets each side
 * see. A site is never named: this module only decides which listed jobs belong together and counts them.
 *
 * ## Same site means the same poster, proven
 *
 * Two jobs are the same site's when they share a proven poster key (`provenPosterKeys`), and only then:
 * - the same account (`account_owner_uid`): a job is saved to an account only by its signed-in owner, and a claim needs
 *   the account's verified email to be the job's own (`workspace.ts`);
 * - the same contact email, but only once the poster has PROVEN that address on that job: it opened the job through a
 *   link that went only to that address (an owner link minted with `via: "email"`: the fresh-link email, the "Your jobs"
 *   list's Open, a job email). The start form hands the private link to the browser before any email is read, so a typed
 *   address proves nothing by itself; the proof is recorded on the job as `poster_email_proof` (`recordPosterEmailProof`,
 *   or the 6-digit code that went with the link, typed on the job page: `posterEmailCode.ts`).
 * Never a place, a video, a name or a guess.
 *
 * The keys are keyed hashes made on the server (`posterEmailKey`) or the stored account id; they are compared on the
 * server and never sent to a browser or logged. A company's browser sees only `siteRefFor`: a keyed hash of the group,
 * different for every company, which cannot be reversed or matched to anything outside Fullshift.
 *
 * ## Only listed jobs are linked for companies
 *
 * A job is linked, counted or shown to a company only while that company could open it by itself
 * (`loadCompanyJobAccess`, the whole sharing rule): never a job that is not listed, held, withdrawn, a draft without its
 * video or an internal test job. An internal test job is never linked to anything (`loadListedSiteGroup`).
 */
import { createHmac } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { jobTitleForDisplay, type SiteJobCard, type MoreFromSite } from "../../client/src/types/taskBrowse";
import { decryptFieldValue } from "./field-encryption";
import { isInternalTestJob } from "./internalTestJob";
import { posterProven } from "./describedJob";
import { listedAsCardOnly, loadCompanyJobAccess, taskThumbnailUrl, thumbnailSourceOf } from "./teamJobAccess";
import { jobThumbnailViewUrl } from "./jobThumbnailTicket";
import { logger } from "../logger";

/** The most jobs one site's group reads for a company's job page (the scan's cap); a larger group is said as "N+". */
export const SITE_GROUP_SCAN_CAP = 60;
/** How many of them are checked at once: each check reads the job's brief and video. */
const SITE_GROUP_CHECKS_AT_ONCE = 10;
/** The small cards "More from this site" shows; "See all" opens the rest on Find jobs. */
export const SITE_GROUP_CARDS = 6;

export const POSTER_EMAIL_KEY_FIELD = "poster_email_key";
export const POSTER_EMAIL_PROOF_FIELD = "poster_email_proof";
const EMAIL_KEY = /^e1-[a-f0-9]{64}$/;

/** The server's own secret for poster keys and site references: never sent anywhere, never logged. */
function posterSecret(): string {
  const secret = process.env.BLUEPRINT_POSTER_KEY_SECRET?.trim() || process.env.BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET?.trim()
    || process.env.BLUEPRINT_SESSION_UI_TOKEN_SECRET?.trim() || process.env.PIPELINE_SYNC_TOKEN?.trim();
  if (!secret && process.env.NODE_ENV === "production") throw new Error("Poster key secret is required");
  return secret || "blueprint-poster-key-dev-secret";
}
const keyed = (domain: string, value: string) => createHmac("sha256", posterSecret()).update(`${domain}\n${value}`).digest("hex");

/** A contact email as a keyed hash (`e1-…`), lowercased and trimmed first; null for anything that is not an address. */
export function posterEmailKey(email: unknown): string | null {
  const value = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 320) return null;
  return `e1-${keyed("blueprint-poster-email.v1", value)}`;
}

/**
 * The browser that opened this job's emailed owner link (owner, 2026-11-30; finding I-2). The poster's proof is recorded
 * per job, so without this every owner link of the job, including the one a stranger's browser got at posting, acted as
 * the proven site. The status read of a `via: "email"` link sets a cookie (`siteProof.ts`): its name is a keyed hash of
 * the job id (the id is not in the name) and its value a keyed hash of the job id and the job's poster email key, so a
 * proof for another address, or from before the job's contact email changed, does not hold. Never the address itself.
 */
export const SITE_PROOF_COOKIE_PREFIX = "bp_site_";
export const siteProofCookieName = (requestId: string) =>
  `${SITE_PROOF_COOKIE_PREFIX}${keyed("blueprint-site-proof-name.v1", requestId).slice(0, 24)}`;
/**
 * The address-level mark a browser gets when it opens a link emailed to an address (lead's review of B-1, 2026-11-30):
 * only a post from such a browser passes the limits kept for one address, so a stranger typing a proven address does not.
 * Keyed by the address's key only; never the address.
 */
export const addressProofCookieName = (emailKey: string) =>
  `bp_addr_${keyed("blueprint-address-proof-name.v1", emailKey).slice(0, 24)}`;
/** The address mark's value for this poster email key, or null for no address. */
export function addressProofCookieValue(emailKey: string | null): string | null {
  return emailKey && EMAIL_KEY.test(emailKey) ? keyed("blueprint-address-proof.v1", emailKey).slice(0, 32) : null;
}
/** The cookie's value for this job and its current poster email key (`posterEmailKey`), or null for no address. */
export function siteProofCookieValue(requestId: string, emailKey: string | null): string | null {
  return emailKey && EMAIL_KEY.test(emailKey) ? keyed("blueprint-site-proof.v1", `${requestId}\n${emailKey}`).slice(0, 32) : null;
}

/**
 * A 6-digit code emailed with the job's link (stress test S-2, owner-approved 2026-11-30; `posterEmailCode.ts`), as the job
 * stores it: a keyed hash of the job, the address it went to (its key) and the code. Never the code itself.
 */
export function posterEmailCodeHash(requestId: string, emailKey: string, code: string): string {
  return keyed("blueprint-poster-email-code.v1", `${requestId}\n${emailKey}\n${code}`);
}

/**
 * The job's proven poster keys, for comparing on the server only: its account, and its email once proven on this job
 * (a proof recorded for an address the job no longer carries does not count). Empty for an internal test job.
 */
export function provenPosterKeys(record: Record<string, any> | null | undefined): string[] {
  if (!record || isInternalTestJob(record)) return [];
  const keys: string[] = [];
  const uid = typeof record.account_owner_uid === "string" ? record.account_owner_uid.trim() : "";
  if (uid) keys.push(`a:${uid}`);
  const proof = record[POSTER_EMAIL_PROOF_FIELD]?.key;
  const current = record[POSTER_EMAIL_KEY_FIELD];
  if (typeof proof === "string" && EMAIL_KEY.test(proof) && (current === undefined || current === proof)) keys.push(`e:${proof}`);
  return keys;
}

/** How many jobs carrying one address's key `emailProvenOnAJob` reads, per query. */
export const PROVEN_ADDRESS_SCAN = 10;

/**
 * Whether this address is proven on one of its jobs already (stress test B-1, owner-approved 2026-11-30): a job that
 * carries the address's keyed hash (`poster_email_key`) and whose poster is proven (`describedJob.posterProven`: it
 * opened that job from a link that went only to this address, or the job is saved to an account whose email is
 * verified). Such an address passes the limits kept for one address at intake. Read by the keyed hash only, a few jobs
 * at most (the jobs carrying the key, then the jobs whose proof is for it); never the address, never logged. False when
 * nothing can be read, so the limits then apply.
 */
export async function emailProvenOnAJob(email: string): Promise<boolean> {
  const key = posterEmailKey(email);
  if (!db || !key) return false;
  const jobs = db.collection("inboundRequests");
  try {
    for (const query of [jobs.where(POSTER_EMAIL_KEY_FIELD, "==", key), jobs.where(`${POSTER_EMAIL_PROOF_FIELD}.key`, "==", key)]) {
      const snapshot = await query.limit(PROVEN_ADDRESS_SCAN).get();
      if (snapshot.docs.some(doc => { const data = doc.data() as Record<string, any>;
        return data[POSTER_EMAIL_KEY_FIELD] === key && !isInternalTestJob(data) && posterProven(data); })) return true;
    }
  } catch (error) {
    logger.warn({ error }, "Could not read whether an address is proven on one of its jobs; its limits apply");
  }
  return false;
}

/** The query that finds the jobs carrying one key. */
function jobsWithKey(key: string, limit: number) {
  const jobs = db!.collection("inboundRequests");
  return key.startsWith("a:") ? jobs.where("account_owner_uid", "==", key.slice(2)).limit(limit)
    : jobs.where(`${POSTER_EMAIL_PROOF_FIELD}.key`, "==", key.slice(2)).limit(limit);
}

/**
 * The site's group for a company reference: the smallest key of the group, so every job of the group names the same one.
 * Server only.
 */
export const groupKeyOf = (keys: Iterable<string>): string | null => [...keys].sort()[0] ?? null;

/**
 * The reference a company's browser sees for one site's group (the Find jobs filter): `s-` and 32 hex characters of a
 * keyed hash of the group and the viewing company. It is not the poster's id, email or email hash, is different for every
 * company, and cannot be reversed or matched to anything outside Fullshift.
 */
export function siteRefFor(companyId: string, groupKey: string): string {
  return `s-${keyed("blueprint-site-ref.v1", `${companyId}\n${groupKey}`).slice(0, 32)}`;
}
export const SITE_REF = /^s-[a-f0-9]{32}$/;

export interface ListedSiteJob { id: string; record: Record<string, any>; brief: FirebaseFirestore.DocumentData | undefined;
  publishedAtIso: string; taskFamily: string; title: string }

/**
 * The OTHER listed jobs of this job's site, as a company could open each by itself (`loadCompanyJobAccess`), found by the
 * job's proven keys and then by the keys of each listed job found, at most `SITE_GROUP_SCAN_CAP` jobs read. A job with no
 * proven key, and an internal test job, has none. `keys` is every key of the group, for its reference.
 */
export async function loadListedSiteGroup(requestId: string, record: Record<string, any>, cap = SITE_GROUP_SCAN_CAP):
  Promise<{ jobs: ListedSiteJob[]; keys: string[]; capped: boolean }> {
  const start = provenPosterKeys(record);
  if (!db || !start.length) return { jobs: [], keys: start, capped: false };
  const keys = new Set(start);
  const queue = [...start];
  const read = new Set<string>([requestId]);
  const jobs: ListedSiteJob[] = [];
  let capped = false;
  while (queue.length && !capped) {
    const key = queue.shift()!;
    const snapshot = await jobsWithKey(key, cap + 1).get();
    const next: Array<{ id: string; data: Record<string, any> }> = [];
    for (const doc of snapshot.docs) {
      if (read.has(doc.id)) continue;
      if (read.size > cap) { capped = true; break; }
      read.add(doc.id);
      const data = doc.data() as Record<string, any>;
      if (!isInternalTestJob(data)) next.push({ id: doc.id, data });
    }
    // Checked a few at once, and taken in the order found, so the group and its keys come out as one at a time would.
    for (let at = 0; at < next.length; at += SITE_GROUP_CHECKS_AT_ONCE) {
      const checked = await Promise.all(next.slice(at, at + SITE_GROUP_CHECKS_AT_ONCE)
        .map(async ({ id, data }) => ({ id, data, ...await loadCompanyJobAccess(id, data) })));
      for (const { id, data, access, brief } of checked) {
        // An older job listed as its card only (`olderJobCard.ts`) is never linked to the site's other jobs: its card is
        // all its site agreed a company sees.
        if (!access.listed || listedAsCardOnly(access)) continue;
        jobs.push({ id, record: data, brief, publishedAtIso: String(data.public_task_listing?.approvedAtIso ?? ""),
          taskFamily: access.details.taskFamily, title: access.details.title });
        for (const found of provenPosterKeys(data)) if (!keys.has(found)) { keys.add(found); queue.push(found); }
      }
    }
  }
  return { jobs, keys: [...keys], capped };
}

/** Whether this site has another job companies can see now: its own page then says so, once (`SITE_ALSO_SEEN`). */
export async function posterHasOtherListedJob(requestId: string, record: Record<string, any>): Promise<boolean> {
  return (await loadListedSiteGroup(requestId, record, 5)).jobs.length > 0;
}

/**
 * The stored place as comparable keys, server side only: the chosen place's id, its coordinates (to about ten metres)
 * and its address as written. Two jobs are "at this location" when they share one; a job with none counts as elsewhere.
 * Never sent, never logged.
 */
export async function placeKeysOf(record: Record<string, any>): Promise<Set<string>> {
  const keys = new Set<string>();
  const metadata = record.request?.siteLocationMetadata;
  if (!metadata || typeof metadata !== "object") return keys;
  const read = async (value: unknown) => {
    if (!value) return "";
    try { return String(await decryptFieldValue(value as never) ?? "").trim(); } catch { return ""; }
  };
  const placeId = await read(metadata.placeId);
  if (placeId) keys.add(`pid:${placeId}`);
  if (typeof metadata.lat === "number" && typeof metadata.lng === "number" && Number.isFinite(metadata.lat) && Number.isFinite(metadata.lng))
    keys.add(`ll:${metadata.lat.toFixed(4)},${metadata.lng.toFixed(4)}`);
  const address = (await read(metadata.formattedAddress)).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (address) keys.add(`addr:${address}`);
  return keys;
}

const sharesPlace = (a: Set<string>, b: Set<string>) => [...a].some(key => b.has(key));

/**
 * "More from this site" for one company's job page: how many other listed jobs the site has, how many share this job's
 * stored place, and up to six small cards (the picture, the title, the kind, the place as the job's own page shows it).
 * Absent when the site has no other listed job. Nothing names the site; "here" and "elsewhere" are counts only.
 */
export async function moreFromSiteForCompany(requestId: string, record: Record<string, any>, companyId: string):
  Promise<MoreFromSite | undefined> {
  const group = await loadListedSiteGroup(requestId, record);
  const groupKey = groupKeyOf(group.keys);
  if (!group.jobs.length || !groupKey) return undefined;
  const [{ companyJobHeadline, companyPlaceOf, knownSiteIdentity }, { loadScreenings }] = await Promise.all([
    import("./companyJobPage"), import("./freeTextScreening")]);
  const own = await placeKeysOf(record);
  const places = await Promise.all(group.jobs.map(job => placeKeysOf(job.record)));
  const here = places.filter(keys => sharesPlace(own, keys)).length;
  const shown = [...group.jobs].sort((a, b) => b.publishedAtIso.localeCompare(a.publishedAtIso) || a.id.localeCompare(b.id))
    .slice(0, SITE_GROUP_CARDS);
  const jobs = await Promise.all(shown.map(async (job): Promise<SiteJobCard> => {
    const [place, known, screenings] = await Promise.all([companyPlaceOf(job.record).catch(() => null),
      knownSiteIdentity(job.record).catch(() => null), loadScreenings(job.id)]);
    const address = taskThumbnailUrl(job.id, job.record);
    const thumbnail = address ? jobThumbnailViewUrl(job.id, companyId, address) : null;
    // The job's one title for companies (`companyJobTitle.ts`), as its own card and page name it.
    const titled = await import("./companyJobTitle").then(({ companyJobTitleFor }) => companyJobTitleFor(job.id));
    // The drawing its current brief chose for its picture, as its own card shows it (`jobDrawings.ts`).
    const drawing = await import("./jobBrief").then(({ jobDrawingOfRecord }) => jobDrawingOfRecord(job.record, job.brief));
    return { id: job.id, headline: titled ?? companyJobHeadline(job.record, job.taskFamily, jobTitleForDisplay(job.title), known, screenings),
      taskFamily: job.taskFamily, place, thumbnailUrl: thumbnail, ...(thumbnail ? { thumbnailSource: thumbnailSourceOf(job.record) } : {}),
      ...(drawing ? { drawing } : {}) };
  }));
  return { siteRef: siteRefFor(companyId, groupKey), others: group.jobs.length, ...(group.capped ? { capped: true as const } : {}),
    here, elsewhere: group.jobs.length - here, jobs };
}

/**
 * Find jobs: each listed card's site group, from the list's own records (one pass, no extra reads): the reference this
 * company sees and the number of listed jobs in it, for a group of two or more only.
 */
export function siteGroupsForList(jobs: ReadonlyArray<{ id: string; record: Record<string, any> }>, companyId: string):
  Map<string, { siteRef: string; siteJobs: number }> {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const [x, y] = [find(a), find(b)].sort();
    if (x !== y) parent.set(y, x);
  };
  const keysOf = new Map<string, string[]>();
  for (const job of jobs) {
    const keys = provenPosterKeys(job.record);
    keysOf.set(job.id, keys);
    for (const key of keys) if (!parent.has(key)) parent.set(key, key);
    for (const key of keys.slice(1)) union(keys[0], key);
  }
  const members = new Map<string, string[]>();
  for (const job of jobs) {
    const keys = keysOf.get(job.id)!;
    if (!keys.length) continue;
    const root = find(keys[0]);
    members.set(root, [...(members.get(root) ?? []), job.id]);
  }
  const groups = new Map<string, { siteRef: string; siteJobs: number }>();
  for (const [root, ids] of members) {
    if (ids.length < 2) continue;
    // The group's smallest key, as `loadListedSiteGroup` gives it: the union keeps the smallest key as the root.
    const ref = siteRefFor(companyId, root);
    for (const id of ids) groups.set(id, { siteRef: ref, siteJobs: ids.length });
  }
  return groups;
}

/**
 * The poster opened this job through a link that went only to its email (`via: "email"`): its address is proven on this
 * job. Writes the keyed hash and the moment, once; nothing else, and never the address.
 */
export async function recordPosterEmailProof(requestId: string, email: string, stored: Record<string, any>): Promise<void> {
  const key = posterEmailKey(email);
  if (!db || !key || (stored[POSTER_EMAIL_PROOF_FIELD]?.key === key && stored[POSTER_EMAIL_KEY_FIELD] === key)) return;
  await db.collection("inboundRequests").doc(requestId).set({ [POSTER_EMAIL_KEY_FIELD]: key,
    [POSTER_EMAIL_PROOF_FIELD]: { key, proven_at_iso: new Date().toISOString() } }, { merge: true });
}

/** The job's email as its keyed hash, so the poster's "Your jobs" list finds it; written once, when missing or changed. */
export async function rememberPosterEmailKey(requestId: string, email: string, stored: Record<string, any>): Promise<string | null> {
  const key = posterEmailKey(email);
  if (!db || !key) return key;
  if (stored[POSTER_EMAIL_KEY_FIELD] !== key) {
    await db.collection("inboundRequests").doc(requestId).set({ [POSTER_EMAIL_KEY_FIELD]: key }, { merge: true })
      .catch(error => logger.warn({ error, requestId }, "Could not save the job's poster key"));
  }
  return key;
}
