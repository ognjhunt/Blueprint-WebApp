import { randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { containsContactDetails, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { checkEmail } from "../../client/src/lib/emailAddress";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES } from "../../client/src/lib/pilotOffers";
import { jobKindLabel } from "../../client/src/lib/jobDetailKinds";
import { UPDATE_VERSION, type UpdateRequest } from "../../client/src/lib/taskUpdates";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { appOrigin } from "./appOrigin";
import { mailboxSubject } from "./betaAbuseCaps";
import { consumeDailyCaps, dailyCapSubjectKey } from "./durableDailyCaps";
import { appendCommercialEmailFooter, isEmailSuppressed } from "./email-suppression";
import { newPosterEmailCode, POSTER_EMAIL_CODE_MAX_WRONG, POSTER_EMAIL_CODE_TTL_MS } from "./posterEmailCode";
import { posterEmailCodeHash, posterEmailKey } from "./sitePoster";
import { digest, readChange, type Change } from "./taskUpdateChanges";

const brief = (max: number) => z.string().trim().min(1).max(max).refine(s => /[a-z]/i.test(s)
  && !/[\x00-\x1f$]|\b(?:wages?|salary|pay rate)\b/i.test(s) && !containsContactDetails(s)
  && !identifyingDetailsRemoved(s, { names: [], contacts: [], addresses: [] }));
const amount = z.number().finite().positive().max(1_000_000);
export const stateCode = z.string().refine(code => US_STATE_CODES.includes(code));
export const requestSchema = z.object({
  email: z.string().trim().toLowerCase().max(320).refine(s => !s.includes("/") && checkEmail(s).ok),
  task: brief(240), kind: z.enum(PILOT_OFFER_JOB_TYPES), state: stateCode.optional(),
  source: z.enum(["accepted", "edited", "self"]), consent: z.literal(UPDATE_VERSION),
  criterion: z.discriminatedUnion("barrier", [
    z.object({ barrier: z.literal("price"), maximum: z.object({ value: amount, unit: z.enum(["usd_robot_hour", "usd_item"]) }).strict().optional() }).strict(),
    z.object({ barrier: z.literal("pace"), minimum: z.object({ value: amount, unit: z.literal("good_units_hour") }).strict().optional() }).strict(),
    z.object({ barrier: z.literal("step"), step: brief(100).optional() }).strict(),
    z.object({ barrier: z.enum(["coverage", "reliability", "timing", "other", "exploring"]) }).strict(),
  ]).optional(),
}).strict();

const collection = "privateTaskUpdates";
const mailbox = "privateTaskUpdateTestMail";
const database = () => {
  if (!dbAdmin) throw new Error("Unavailable");
  return dbAdmin;
};
const idFor = (r: UpdateRequest) => dailyCapSubjectKey("private_task", JSON.stringify([r.email, r.kind]));
const codeHash = (r: UpdateRequest, code: string) =>
  posterEmailCodeHash("private-task-" + digest(r), posterEmailKey(r.email)!, code);
const stopCode = (id: string, nonce: string) => id + "." + posterEmailCodeHash("private-stop", id, nonce);
const stopLine = (id: string, nonce: string) =>
  `Stop and delete this request at ${appOrigin()}/post#stop-updates with this stop code:\n${stopCode(id, nonce)}`;
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type RecordData = {
  sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>;
  nonce: string; consentAt: number; version: string;
} & ({ status: "pending"; code: string; tries: number; expires_at: Date }
  | { status: "verified"; verifiedAt: number; sent: string[] });

async function unseal(id: string, row: RecordData): Promise<UpdateRequest> {
  return requestSchema.parse(JSON.parse(await decryptBoundFieldValue(row.sealed, collection + "/" + id)));
}

// No network transport. In the demo emulator the last synthetic email and the corresponding state
// commit together. No application route (including staff review) can read this test inbox.
export async function requestUpdate(r: UpdateRequest, ip: string) {
  const store = database();
  const id = idFor(r);
  const ref = store.collection(collection).doc(id);
  const cap = await consumeDailyCaps({ scope: "private_task", failClosed: true, idempotencyKey: null, caps: [
    { name: "task_verification_address", subject: mailboxSubject(r.email), limit: 5 },
    { name: "task_verification_network", subject: ip, limit: 30 },
    { name: "task_verification_global", limit: 100 },
  ] });
  if (!cap.allowed) {
    if (cap.reason === "store_unavailable") throw new Error("Unavailable");
    return;
  }
  const code = newPosterEmailCode();
  const nonce = randomBytes(24).toString("hex");
  const sealed = await encryptBoundFieldValue(JSON.stringify(r), collection + "/" + id);
  await store.runTransaction(async tx => {
    const prior = (await tx.get(ref)).data() as RecordData | undefined;
    const suppressed = await isEmailSuppressed(r.email, "optional_updates", tx);
    const now = Date.now();
    if (prior?.status === "verified" || suppressed || (prior && now - prior.consentAt < 60_000)) return;
    const pending: RecordData = { sealed, nonce, status: "pending", version: r.consent, consentAt: now,
      code: codeHash(r, code), tries: 0, expires_at: new Date(now + POSTER_EMAIL_CODE_TTL_MS) };
    tx.set(ref, pending);
    tx.set(store.collection(mailbox).doc(id), { to: r.email, subject: "Verify your Fullshift update request",
      text: `Enter ${code} in the form where you asked for updates about ${jobKindLabel(r.kind)}. If you didn’t ask, ignore this message.\n${stopLine(id, nonce)}`,
      expires_at: pending.expires_at });
  });
}

export async function verifyUpdate(r: UpdateRequest, code: string) {
  const store = database(), id = idFor(r);
  const ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (row?.status !== "pending" || row.version !== UPDATE_VERSION || row.tries >= POSTER_EMAIL_CODE_MAX_WRONG
      || Date.now() >= row.consentAt + POSTER_EMAIL_CODE_TTL_MS) return false;
    if (!same(row.code, codeHash(r, code))) {
      tx.update(ref, { tries: row.tries + 1 });
      return false;
    }
    if (await isEmailSuppressed(r.email, "optional_updates", tx)) return false;
    const { sealed, nonce, consentAt, version } = row;
    const verified: RecordData = { sealed, nonce, consentAt, version, status: "verified", verifiedAt: Date.now(), sent: [] };
    tx.set(ref, verified);
    return true;
  });
}

export async function stopUpdate(token: string) {
  const id = token.split(".")[0], store = database();
  const ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!row || !same(stopCode(id, row.nonce), token)) return false;
    tx.delete(ref);
    tx.delete(store.collection(mailbox).doc(id));
    return true;
  });
}

export async function reviewUpdates(filters: { kind?: string; state?: string; barrier?: string; cursor?: string }) {
  let query = database().collection(collection).where("status", "==", "verified").orderBy("__name__").limit(50);
  if (filters.cursor) query = query.startAfter(filters.cursor);
  const { docs } = await query.get();
  const rows: (Omit<UpdateRequest, "consent" | "email"> & { id: string; verifiedAt: number })[] = [];
  for (const doc of docs) {
    const row = doc.data() as RecordData;
    if (row.status !== "verified" || row.version !== UPDATE_VERSION) continue;
    const { kind, state, criterion, task, source } = await unseal(doc.id, row);
    if ((!filters.kind || filters.kind === kind) && (!filters.state || filters.state === state)
      && (!filters.barrier || filters.barrier === (criterion?.barrier ?? "unspecified"))) {
      rows.push({ id: doc.id, kind, task, state, criterion, source, verifiedAt: row.verifiedAt });
    }
  }
  return { rows, cursor: docs.length === 50 ? docs[49].id : null };
}

export async function reviewChange(id: string, change: Change, approval?: string) {
  const store = database(), ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (row?.status !== "verified" || row.version !== UPDATE_VERSION) return null;
    const request = await unseal(id, row);
    const update = await readChange(tx, request, row.verifiedAt, change);
    if (!update || row.sent.includes(update.key) || await isEmailSuppressed(request.email, "optional_updates", tx)) return null;
    const subject = `Fullshift update · ${jobKindLabel(request.kind)}`;
    const preview = digest([id, row.nonce, update, subject]);
    if (approval) {
      if (approval !== preview) return null;
      const text = appendCommercialEmailFooter({ email: request.email, scope: "optional_updates",
        text: update.text + "\n\n" + stopLine(id, row.nonce) });
      tx.set(store.collection(mailbox).doc(id), { to: request.email, subject, text });
      tx.update(ref, { sent: [...row.sent, update.key] });
    }
    return { subject, text: update.text, preview };
  });
}
