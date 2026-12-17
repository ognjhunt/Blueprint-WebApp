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
import { logger } from "../logger";
import { getEmailTransportStatus, sendEmail } from "./email";
import { demoUpdatesEnabled, productionUpdatesEnabled } from "./taskUpdateRuntime";
import { digest, readChange, reviewPlaceholder, type Change } from "./taskUpdateChanges";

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
    z.object({ barrier: z.enum(["minimum", "coverage", "reliability", "timing", "other", "exploring"]) }).strict(),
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

type ReviewLink = {
  hash: string; until: number; sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>;
};
type RecordData = {
  reviewKeys?: string[];
  reviews?: ReviewLink[];
  sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>;
  delivery?: Delivery; deliverAt?: number; expires_at: Date;
  nonce: string; consentAt: number; version: string;
} & ({ status: "pending"; code: string; tries: number }
  | { status: "verified"; verifiedAt: number; sent: string[]; failed?: string[] });

async function unseal(id: string, row: RecordData): Promise<UpdateRequest> {
  return requestSchema.parse(JSON.parse(await decryptBoundFieldValue(row.sealed, collection + "/" + id)));
}

const YEAR = 365 * 86400000;
function active(row?: RecordData): row is RecordData & { status: "verified" } {
  return row?.status === "verified" && row.version === UPDATE_VERSION && Date.now() < row.verifiedAt + YEAR;
}

type Delivery = {
  key: string; sealed: RecordData["sealed"]; until: number; attempts: number;
  lock?: string;
};
type Letter = { subject: string; text: string; match?: { change: Change; preview: string; link?: ReviewLink } };

// Keep one encrypted letter with its consent. Deleting the request also cancels the queue.
// A retry must use the original bytes, including unsubscribe token, within Resend’s 24-hour window.
async function enqueue(id: string, nonce: string, letter: Letter, now: number) {
  const key = digest([id, nonce, letter.match?.preview ?? "verify"]);
  const sealed = await encryptBoundFieldValue(JSON.stringify(letter), collection + "/" + id + "/" + key);
  return { delivery: { key, sealed, attempts: 0, until: now + 3600000 }, deliverAt: now };
}

export async function requestUpdate(r: UpdateRequest, ip: string) {
  if (!demoUpdatesEnabled() && (!productionUpdatesEnabled() || !getEmailTransportStatus().configured ||
    process.env.BLUEPRINT_EMAIL_TEST_REDIRECT?.trim())) throw new Error("Mail unavailable");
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
  const queued = await store.runTransaction(async tx => {
    const prior = (await tx.get(ref)).data() as RecordData | undefined;
    const suppressed = await isEmailSuppressed(r.email, "optional_updates", tx);
    const now = Date.now();
    if ((prior?.status === "verified" && now < prior.verifiedAt + YEAR) || suppressed || (prior && now - prior.consentAt < 60_000)) return;
    const pending: RecordData = { sealed, nonce, status: "pending", version: r.consent, consentAt: now,
      code: codeHash(r, code), tries: 0, expires_at: new Date(now + POSTER_EMAIL_CODE_TTL_MS) };
    tx.set(ref, { ...pending, ...await enqueue(id, nonce, {
      subject: "Verify your Fullshift update request",
      text: `Enter ${code} in the form where you asked for updates about ${jobKindLabel(r.kind)}. If you didn’t ask, ignore this message.\n${stopLine(id, nonce)}`,
    }, now) });
    return true;
  });
  if (queued) await dispatch(id);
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
    const verified: RecordData = { sealed, nonce, consentAt, version, status: "verified", verifiedAt: Date.now(), expires_at: new Date(Date.now() + YEAR), sent: [] };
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
    if (demoUpdatesEnabled()) tx.delete(store.collection(mailbox).doc(id));
    return true;
  });
}

export async function reviewUpdates(filters: { kind?: string; state?: string; barrier?: string; cursor?: string }) {
  let query = database().collection(collection).where("status", "==", "verified").orderBy("__name__").limit(50);
  if (filters.cursor) query = query.startAfter(filters.cursor);
  const { docs } = await query.get();
  const rows: (Omit<UpdateRequest, "consent" | "email"> & { id: string; verifiedAt: number; alerts: number; queued: boolean; failed: number })[] = [];
  for (const doc of docs) {
    const row = doc.data() as RecordData;
    if (!active(row)) continue;
    const { kind, state, criterion, task, source, email } = await unseal(doc.id, row);
    if (await isEmailSuppressed(email, "optional_updates")) continue;
    if ((!filters.kind || filters.kind === kind) && (!filters.state || filters.state === state)
      && (!filters.barrier || filters.barrier === (criterion?.barrier ?? "unspecified"))) {
      rows.push({ id: doc.id, kind, task, state, criterion, source, verifiedAt: row.verifiedAt,
        alerts: row.sent.length, queued: !!row.delivery, failed: row.failed?.length ?? 0 });
    }
  }
  return { rows, cursor: docs.length === 50 ? docs[49].id : null };
}

const subjectFor = (request: UpdateRequest) => `Fullshift update · ${jobKindLabel(request.kind)}`;

// No open event. The capability reads only the short task and the still-current public match.
export async function readMatch(token: string) {
  const hash = digest(token), store = database();
  const [doc] = (await store.collection(collection).where("reviewKeys", "array-contains", hash).limit(1).get()).docs;
  if (!doc) return null;
  return store.runTransaction(async tx => {
    const row = (await tx.get(doc.ref)).data() as RecordData | undefined;
    if (!active(row)) return null;
    const link = row.reviews?.find(entry => entry.hash === hash);
    if (!link || link.until <= Date.now()) return null;
    const { change, preview } = JSON.parse(await decryptBoundFieldValue(link.sealed,
      collection + "/" + doc.id + "/review/" + hash)) as { change: Extract<Change, { offer: string }>; preview: string };
    const request = await unseal(doc.id, row);
    if (await isEmailSuppressed(request.email, "optional_updates", tx)) return null;
    const update = await readChange(tx, request, row.verifiedAt, change);
    if (!update || !("company" in update) || !row.sent.includes(update.key) ||
      digest([doc.id, row.nonce, update, subjectFor(request)]) !== preview) return null;
    return { task: request.task, kind: request.kind, company: update.company, slug: change.offer, summary: update.summary };
  });
}

function markSent(row: RecordData & { status: "verified" }, key: string, link?: ReviewLink) {
  const reviews = (row.reviews ?? []).filter(item => item.until > Date.now());
  if (link) reviews.push(link);
  return { sent: [...row.sent, key], reviews, reviewKeys: reviews.map(item => item.hash) };
}

async function previewFor(tx: FirebaseFirestore.Transaction, id: string, row: RecordData, request: UpdateRequest, change: Change) {
  if (!active(row)) return null;
  const update = await readChange(tx, request, row.verifiedAt, change);
  if (!update || row.sent.includes(update.key) || row.failed?.includes(update.key)) return null;
  const subject = subjectFor(request);
  return { subject, text: update.text, key: update.key, preview: digest([id, row.nonce, update, subject]) };
}

export async function reviewChange(id: string, change: Change, approval?: string, reviewer?: string) {
  const store = database(), ref = store.collection(collection).doc(id);
  const result = await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || row.delivery) return null;
    const request = await unseal(id, row);
    if (await isEmailSuppressed(request.email, "optional_updates", tx)) return null;
    const update = await previewFor(tx, id, row, request, change);
    if (!update) return null;
    const { subject, preview } = update;
    if (approval) {
      if (!reviewer || approval !== preview) return null;
      const now = Date.now();
      let body = update.text;
      let link: ReviewLink | undefined;
      if ("offer" in change && !change.plain) {
        const token = randomBytes(32).toString("hex"), hash = digest(token);
        const sealed = await encryptBoundFieldValue(JSON.stringify({ change, preview }), collection + "/" + id + "/review/" + hash);
        link = { hash, sealed, until: now + 7 * 86400000 };
        body = body.replace(reviewPlaceholder, `${appOrigin()}/post#review-match=${token}`);
      }
      const text = appendCommercialEmailFooter({ email: request.email, scope: "optional_updates",
        text: body + "\n\n" + stopLine(id, row.nonce) });
      tx.update(ref, { ...await enqueue(id, row.nonce, { subject, text, match: { change, preview, link } }, now),
        lastReview: { by: digest(reviewer), at: now, preview } });
    }
    return { subject, text: update.text, preview };
  });
  if (approval && result) await dispatch(id);
  return result;
}

const reportFailure = () => logger.error({ event: "task_update_dispatch_error" }, "Private update delivery needs attention");
async function dispatch(id: string) {
  if (demoUpdatesEnabled()) return deliverOne(id);
  // The public receipt never waits for the provider. A process crash leaves the intent for recovery.
  if (productionUpdatesEnabled()) void deliverOne(id).catch(reportFailure);
}

function clearLetter(row: RecordData) {
  const { delivery, deliverAt, ...rest } = row;
  return rest;
}

export async function deliverOne(id: string) {
  const demo = demoUpdatesEnabled();
  if (!demo && !productionUpdatesEnabled()) return;
  const store = database(), ref = store.collection(collection).doc(id);
  const lock = randomBytes(16).toString("hex");
  const claim = await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!row?.delivery || row.deliverAt === undefined || row.deliverAt > Date.now()) return;
    const { delivery } = row;
    if (row.version !== UPDATE_VERSION || delivery.until <= Date.now()) {
      tx.set(ref, clearLetter(row));
      return;
    }
    const { key, sealed } = delivery;
    const letter: Letter = JSON.parse(await decryptBoundFieldValue(sealed, collection + "/" + id + "/" + key));
    const request = await unseal(id, row);
    const match = letter.match && await previewFor(tx, id, row, request, letter.match.change);
    const valid = letter.match ? match && match.preview === letter.match.preview
      : row.status === "pending" && Date.now() < row.consentAt + POSTER_EMAIL_CODE_TTL_MS;
    if (!valid || await isEmailSuppressed(request.email, "optional_updates", tx)) {
      tx.set(ref, clearLetter(row));
      return;
    }
    const mail = { to: request.email, subject: letter.subject, text: letter.text };
    if (demo) {
      tx.set(store.collection(mailbox).doc(id), { ...mail, expires_at: row.expires_at });
      tx.set(ref, { ...clearLetter(row), ...(match && active(row) ? markSent(row, match.key, letter.match?.link) : {}) });
      return;
    }
    tx.update(ref, { deliverAt: Date.now() + 90_000, delivery: { ...delivery, lock, attempts: delivery.attempts + 1 } });
    return { mail, key, changeKey: match?.key, reviewed: letter.match };
  });
  if (!claim) return;
  // Provider pacing may have waited behind other mail. Check the lease and permission again
  // at the transport boundary. A withdrawal after provider acceptance cannot recall a message.
  const privateRecipient = () => store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (row?.delivery?.lock !== lock || row.version !== UPDATE_VERSION || row.delivery.until <= Date.now()
      || !productionUpdatesEnabled() || await isEmailSuppressed(claim.mail.to, "optional_updates", tx)) return false;
    if (!claim.reviewed) return row.status === "pending" && Date.now() < row.consentAt + POSTER_EMAIL_CODE_TTL_MS;
    const fresh = await previewFor(tx, id, row, await unseal(id, row), claim.reviewed.change);
    return fresh?.preview === claim.reviewed.preview;
  });
  const result = await sendEmail({ ...claim.mail, privateRecipient, idempotencyKey: "task-update-" + claim.key });
  await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (row?.delivery?.lock !== lock) return;
    const next = Date.now() + 30_000 * 2 ** row.delivery.attempts;
    if (!result.sent && result.failure !== "permanent" && row.delivery.attempts < 5 && next < row.delivery.until) {
      tx.update(ref, { deliverAt: next });
      return;
    }
    const final = clearLetter(row);
    if (claim.changeKey && final.status === "verified") {
      if (result.sent) Object.assign(final, markSent(final, claim.changeKey, claim.reviewed?.link));
      else final.failed = [...(final.failed ?? []), claim.changeKey];
    }
    tx.set(ref, final);
  });
  if (!result.sent) reportFailure();
}

// Recover one already-authorized message. Never search for or create matches.
export function startTaskUpdateRecovery() {
  if (!productionUpdatesEnabled()) return () => undefined;
  let running: Promise<void> | undefined;
  async function recover() {
    const store = database(), records = store.collection(collection);
    const due = await records.where("deliverAt", "<=", Date.now()).limit(1).get();
    if (due.docs[0]) await deliverOne(due.docs[0].id);
    const expired = await records.where("expires_at", "<=", new Date()).limit(20).get();
    for (const doc of expired.docs) {
      await store.runTransaction(async tx => {
        const current = await tx.get(doc.ref);
        if (current.exists && current.updateTime?.isEqual(doc.updateTime)) tx.delete(doc.ref);
      });
    }
  }
  const timer = setInterval(() => {
    if (!running) running = recover().catch(reportFailure).finally(() => { running = undefined; });
  }, 60_000);
  timer.unref();
  return () => { clearInterval(timer); return running; };
}
