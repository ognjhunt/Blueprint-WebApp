import { z } from "zod";
import {
  contractVersion,
  missingWork,
  workLabels,
  type Answer,
  type Referral,
  type Work,
} from "../../client/src/lib/managedContract";
import { demoUpdatesEnabled } from "./taskUpdateRuntime";

const field = <K extends keyof typeof workLabels>(key: K) => {
  type Choice = keyof (typeof workLabels)[K] & string;
  return z.enum(Object.keys(workLabels[key]) as [Choice, ...Choice[]]);
};
const unique = <T extends string>(rows: T[]) => new Set(rows).size === rows.length;
export const robotWork = z.strictObject({
  task: field("task").nullable(),
  item: field("item").nullable(),
  feed: field("feed").nullable(),
  variation: z.array(field("variation")).max(10).refine(unique),
  finish: z.array(field("finish")).max(10).refine(unique),
  unit: field("unit").nullable(),
  units: z.number().int().positive().max(1e9).nullable(),
  windowHours: z.number().positive().max(744).nullable(),
  minimumSuccess: z.number().positive().max(100).nullable(),
});
const description = z.string().trim().min(1).max(240);
const link = z
  .string()
  .url()
  .max(1024)
  .refine((s) => {
    try {
      const u = new URL(s);
      return u.protocol === "https:" && !u.password && !u.username && !u.search;
    } catch {
      return false;
    }
  });
export const clipId = z.string().regex(/^clip-[a-f0-9]{16}$/);
const clip = z.strictObject({
  id: clipId,
  title: description,
  difference: description,
  source: description,
  href: link,
  format: z.enum(["video/mp4", "video/webm", "image/gif"]),
});
const run = z.strictObject({
  setup: z.string().regex(/^run-[0-9a-f]{16}$/).optional(),
  source: description,
  href: link,
  arms: z.array(description).min(1).max(2),
  gripper: description,
  cameras: description,
  successes: z.number().int().positive(),
  attempts: z.number().int().positive(),
  elapsedSeconds: z.number().positive(),
  clips: z.array(clip).max(3),
});
const answer = z.union([
  z.strictObject({ reason: z.literal("matched"), run }),
  z.strictObject({ reason: z.enum(["missing", "no_evidence", "pace", "quality"]) }),
]);
const reply = z.strictObject({ version: z.literal(contractVersion), answers: z.array(answer).max(100) });
export const managedKey = () => {
  const key = process.env.FULLSHIFT_MANAGED_KEY;
  return key && /^[A-Za-z0-9_-]{43}$/.test(key) ? key : null;
};
async function office(path: "check" | "import" | "clip" | "withdraw", body: unknown) {
  const key = managedKey();
  const origin = process.env.FULLSHIFT_OFFICE_ORIGIN;
  if (
    !origin ||
    !key ||
    !((demoUpdatesEnabled() && /^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) || /^https:\/\/[a-z0-9.-]+$/.test(origin))
  )
    throw new Error("Private office unavailable");
  const result = await fetch(origin + "/feed/managed/" + path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    redirect: "error",
    credentials: "omit",
    signal: AbortSignal.timeout(path === "clip" ? 20_000 : 6_000),
    cache: "no-store",
  });
  if (!result.ok) throw new Error("Private office refused the request");
  return result;
}

// The catalog lives in one place. No supplier prices, unpublished capabilities,
// media permissions or contact details cross this boundary. A disconnected office
// must never be interpreted as a successful check.
export async function checkSetups(jobs: Work[]): Promise<Answer[]> {
  if (!jobs.length) return [];
  const input = jobs.map((w) => robotWork.parse(w));
  const complete = input.filter((w) => !missingWork(w).length);
  let answers: Answer[] = [];
  if (complete.length) {
    try {
      const response = await office("check", { version: contractVersion, work: complete });
      answers = reply.parse(await response.json()).answers;
      if (answers.length !== complete.length) throw new Error();
      // Keep impossible counts, partial-credit averages and rounded near misses
      // from turning a stale or malformed response into a public recommendation.
      answers.forEach(({ run }, i) => {
        if (!run) return;
        const w = complete[i];
        if (run.successes > run.attempts || run.successes * 100 < Math.max(w.minimumSuccess ?? 0, 95) * run.attempts ||
            run.successes * 3600 * w.windowHours! < w.units! * run.elapsedSeconds) throw new Error();
      });
    } catch {
      answers = complete.map(() => ({ reason: "offline" }));
    }
  }
  let next = 0;
  return input.map((w) => (missingWork(w).length ? { reason: "missing" } : answers[next++]));
}

export async function readClip(work: Work, id: string, poster = false) {
  const response = await office("clip", { work: robotWork.parse(work), id: clipId.parse(id), poster });
  const format = (poster ? z.literal("image/jpeg") : clip.shape.format).parse(response.headers.get("content-type"));
  const size = Number(response.headers.get("content-length"));
  if (!response.body || !Number.isSafeInteger(size) || size <= 0 || size > (poster ? 1 : 12) * 1024 * 1024)
    throw new Error("Clip unavailable");
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > size) {
      await reader.cancel();
      throw new Error("Clip unavailable");
    }
    parts.push(value);
  }
  if (length !== size) throw new Error("Clip unavailable");
  return { format, bytes: Buffer.concat(parts) };
}

export async function handoff(input: Referral) {
  const response = await office("import", input);
  return z
    .strictObject({
      reference: z.literal(input.reference),
      revision: z.literal(input.revision),
      caseId: z.string().regex(/^case-[a-f0-9]{16}$/),
    })
    .parse(await response.json());
}
export async function withdrawReferral(reference: string, revision: number) {
  const response = await office("withdraw", { reference, revision });
  return z.strictObject({ ok: z.literal(true) }).parse(await response.json());
}
