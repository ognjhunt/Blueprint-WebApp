import { demandCounter } from "./ownershipDemand";
import { type DemandFilters, fitsDemand } from "./deploymentPreferences";
import { priorities } from "../../client/src/lib/matchDetails";
import { renderNote, type Note } from "./fieldNoteEmail";
import { steps, type Milestone, type ResearchDeskData, type DispatchChoice } from "../../client/src/lib/researchDesk";
import { composeResearch, progressFits, question, privateButton, welcomeSubject, welcomeText } from "./researchLetters";
import { submitResearch } from "./staffResearch";
import { edition, findings, readWatch, readResearch, challenge, researchSources, weeklyRun, decide } from "./weeklyResearch";
import { isUntouchedExample } from "../../client/src/lib/jobExamples";
import { opportunityDecision, type SavedDecision, type Decision } from "../../client/src/lib/opportunityReview";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { jobKindLabel } from "../../client/src/lib/jobDetailKinds";
import { deployableSetups } from "../../client/src/data/deployableSetups";
import { BARRIERS, PROGRESS_VERSION, ROUNDUP_VERSION, UPDATE_VERSION, WAITLIST_VERSION, isWaitlistVersion, type Destination, type UpdateRequest } from "../../client/src/lib/taskUpdates";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { appOrigin } from "./appOrigin";
import { mailboxSubject } from "./betaAbuseCaps";
import { consumeDailyCaps, dailyCapSubjectKey } from "./durableDailyCaps";
import { appendCommercialEmailFooter, commercialUnsubscribeUrl, isEmailSuppressed } from "./email-suppression";
import { CUSTOMER_JOB_EMAIL_IDENTITY, finePrint, renderBrandedEmailHtml, withoutFinePrintMarks } from "./emailLayout";
import { newPosterEmailCode, POSTER_EMAIL_CODE_MAX_WRONG, POSTER_EMAIL_CODE_TTL_MS } from "./posterEmailCode";
import { posterEmailCodeHash, posterEmailKey } from "./sitePoster";
import { logger } from "../logger";
import { privateEmailAvailable, sendEmail } from "./email";
import { sendRateLimitedOpsAlert } from "./opsProcessAlerts";
import { tellStaffOfReview } from "./firstRobotReviews";
import { sendSlackMessage } from "./slack";
import { demoUpdatesEnabled, productionUpdatesEnabled, taskMailPaused } from "./taskUpdateRuntime";
import { purgeJobChecks } from "./jobCheckArchive";
import { purgeJobCheckVideos } from "./jobCheckVideo";
import { digest, readChange, reviewPlaceholder, type Change } from "./taskUpdateChanges";

import { requestSchema, storedRequest } from "./taskUpdateInput";
export { requestSchema, stateCode } from "./taskUpdateInput";

const collection = "privateTaskUpdates";
const mailbox = "privateTaskUpdateTestMail";
const database = () => {
  if (!dbAdmin) throw new Error("Unavailable");
  return dbAdmin;
};
const taskKey = (r: UpdateRequest) => r.task.toLowerCase().replace(/\s+/g, " ").replace(/[.?!]+$/, "").trim();

// Support privacy lookups across tasks without indexing email or task text.
const lookupKey = (r: UpdateRequest) => dailyCapSubjectKey("private_task", JSON.stringify([r.email, r.kind]));

async function recordFor(tx: FirebaseFirestore.Transaction, r: UpdateRequest) {
  const records = database().collection(collection);
  // Preserve old IDs, consent, delivery history and stop codes without migrating production records.
  const legacy = records.doc(lookupKey(r));
  const old = (await tx.get(legacy)).data() as RecordData | undefined;
  if (old && taskKey(await unseal(legacy.id, old)) === taskKey(r)) return { ref: legacy, row: old };
  const ref = records.doc(dailyCapSubjectKey("private_task", JSON.stringify([r.email, r.kind, taskKey(r)])));
  return { ref, row: (await tx.get(ref)).data() as RecordData | undefined };
}
const codeHash = (r: UpdateRequest, code: string) =>
  posterEmailCodeHash("private-task-" + digest(r), posterEmailKey(r.email)!, code);
// A public correlation label for voluntary replies. Never accepted as a credential.
const reference = (nonce: string) => "FS-" + digest(["reply", nonce]).slice(0, 10).toUpperCase();
const stopCode = (id: string, nonce: string) => id + "." + posterEmailCodeHash("private-stop", id, nonce);
const stopLine = (id: string, nonce: string) =>
  finePrint(`Manage updates or stop and delete this request at ${appOrigin()}/post#stop-updates with this stop code:\n${stopCode(id, nonce)}`);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

type Invitation = { sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>; revision: string; key?: string; offer?: string };
type ReportLink = { hash: string; until: number };
// Each delivered offer and each private link stands on its own, so a later letter never takes an earlier one away.
const LIVE = 5;
const invitationsOf = (row: { invitations?: Invitation[]; invitation?: Invitation }) =>
  row.invitations ?? (row.invitation ? [row.invitation] : []);
const linksOf = (row: { reportLinks?: ReportLink[]; reportLink?: ReportLink }) =>
  row.reportLinks ?? (row.reportLink ? [row.reportLink] : []);
type ReviewLink = {
  hash: string; until: number; sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>;
};
type Challenge = { code: string; tries: number; consentAt: number; jobOnly?: boolean };
type RecordData = {
  returnedAt?: number;
  updates?: { key: string; at: number; channel: DispatchChoice["channel"] }[];
  researchFailed?: string[];
  // Offers and reports whose send ended without an answer. They may have arrived.
  unconfirmed?: string[];
  invitations?: Invitation[];
  // Staff still have to be told that this request asked about a setup, or to meet.
  noticeAt?: number; noticeTries?: number;
  milestones?: { stage: Milestone; at: number; by?: string; offer?: string }[];
  reportLinks?: ReportLink[];
  // Records written before the lists above keep one of each.
  invitation?: Invitation;
  reportLink?: ReportLink;
  internalTest?: true;
  firstVerifiedAt?: number;
  manage?: { hash: string; until: number };
  welcomeFailed?: boolean;
  // Given up without the provider refusing the address, so signing up again may send it once more.
  welcomeRetry?: true;
  qualification?: SavedDecision | null;
  lookupKey?: string;
  edit?: { hash: string; until: number; inbox?: true; sequence?: number };
  matchRevision?: string;
  reviewKeys?: string[];
  reviews?: ReviewLink[];
  sealed: Awaited<ReturnType<typeof encryptBoundFieldValue>>;
  delivery?: Delivery; deliverAt?: number; expires_at: Date;
  nonce: string; consentAt: number; version: string;
} & ({ status: "pending"; code: string; tries: number }
  | { status: "verified"; recheck?: Challenge; verifiedAt: number; sent: string[]; failed?: string[] }
  | { status: "waitlisted"; waitlistedAt: number; sent: string[]; failed?: string[] });

async function opened(id: string, row: RecordData): Promise<UpdateRequest> {
  return JSON.parse(await decryptBoundFieldValue(row.sealed, collection + "/" + id));
}
async function unseal(id: string, row: RecordData): Promise<UpdateRequest> {
  return storedRequest.parse(await opened(id, row));
}
// One record that cannot be read must not stop the others. Only its id is logged: a parse error can quote its text.
async function readable(id: string, row: RecordData, read = unseal): Promise<UpdateRequest | null> {
  try { return await read(id, row); }
  catch {
    logger.warn({ event: "task_update_record_unreadable", id }, "A saved update request could not be read");
    return null;
  }
}

const YEAR = 365 * 86400000;
const HOUR = 3600000, DAY = 24 * HOUR;
// A welcome carries the only copy of the stop code, so it outlasts an outage or a used-up daily quota.
// It stays inside the provider's 24-hour window for one idempotency key.
const WELCOME = { life: 23 * HOUR, attempts: 14 }, OTHER = { life: HOUR, attempts: 5 };
// Proof that mail reaches this mailbox: a later letter accepted, or a private link opened.
function welcomed<T extends { welcomeFailed?: boolean; welcomeRetry?: true }>({ welcomeFailed, welcomeRetry, ...row }: T): T {
  return row as T; // Both fields are optional, so what is left is still a T.
}
type Subscription = Exclude<RecordData, {status: "pending"}>;
function signupAt(row: Subscription) {
  return row.status === "verified" ? row.verifiedAt : row.waitlistedAt;
}
function currentVersion(row: RecordData) {
  return row.status === "waitlisted" ? isWaitlistVersion(row.version) : row.version === UPDATE_VERSION;
}
function active(row?: RecordData): row is Subscription {
  return !!row && row.status !== "pending" && currentVersion(row) && Date.now() < signupAt(row) + YEAR;
}

type Delivery = {
  key: string; sealed: RecordData["sealed"]; until: number; attempts: number;
  issue?: string; lock?: string; purpose?: "welcome" | "manage";
  // Which offer or report was tried, whether a try is in flight, and whether one ever went unanswered.
  about?: string; inFlight?: boolean; unsure?: boolean;
};
type Letter = {
  research?: { choice: DispatchChoice; preview: string };
  reportLink?: ReportLink;
  invitation?: Invitation;
  purpose?: Delivery["purpose"]; subject: string; text: string; html?: string; match?: { change: Change; preview: string; link?: ReviewLink } };

// Keep one encrypted letter with its consent. Deleting the request also cancels the queue.
// A retry must use the original bytes, including unsubscribe token, within Resend’s 24-hour window.
async function enqueue(id: string, nonce: string, letter: Letter, now: number, design?: { note: Note; access?: string; stop: string }) {
  const key = digest([id, nonce, letter.match?.preview ?? letter.research?.preview ?? "verify"]);
  const { subject, text } = letter;
  const unsubscribeUrl = commercialUnsubscribeUrl(text);
  const html = design && unsubscribeUrl
    ? renderNote(design.note, { ...design, manage: appOrigin() + "/post#stop-updates", unsubscribe: unsubscribeUrl })
    : renderBrandedEmailHtml({subject, text, unsubscribeUrl});
  const sealed = await encryptBoundFieldValue(JSON.stringify({ ...letter, text: withoutFinePrintMarks(text), html }),
    collection + "/" + id + "/" + key);
  return { delivery: { key, sealed, ...(letter.research?.choice.channel === "roundup" ? { issue: letter.research.choice.month } : {}), ...(letter.purpose ? { purpose: letter.purpose } : {}), attempts: 0, until: now + (letter.purpose === "welcome" ? WELCOME : OTHER).life }, deliverAt: now };
}

const randomToken = () => randomBytes(20).toString("hex") + "." + randomBytes(32).toString("hex");
const editLease = (token: string, now: number) => ({ hash: digest(token), until: now + 30 * 60_000 });

// The welcome email has no task, pay, contact, or site data. Opening its fragment
// never consumes it. Only an explicit, protected POST can exchange it for a lease.
async function managementLetter(id: string, nonce: string, email: string, now: number, intent: "setup" | "updates" | "manage") {
  const welcome = intent !== "manage";
  const aboutSetup = intent === "setup";
  const token = id + "." + randomBytes(32).toString("hex");
  const intro = welcome
    ? welcomeText(aboutSetup) + "\n\nReply reference " + reference(nonce) + ". Remove the quoted message to keep your private link and stop code out of your reply."
    : "You asked for a new link to manage your Fullshift request.";
  const text = appendCommercialEmailFooter({ email, scope: "optional_updates",
    text: [intro, "This private link works once and expires in 24 hours. Don’t forward it.",
      "View or edit your answers:\n" + appOrigin() + "/post#edit-updates=" + token,
      finePrint("If you didn’t sign up, you can unsubscribe below. You can also request a fresh edit link with your stop code."),
      stopLine(id, nonce)].join("\n\n") });
  return { manage: { hash: digest(token), until: now + DAY },
    ...await enqueue(id, randomBytes(24).toString("hex"), {
      subject: welcome ? welcomeSubject : "Your private Fullshift edit link",
      text, purpose: welcome ? "welcome" : "manage",
    }, now, welcome ? {note:{type:"welcome",reference:reference(nonce),aboutSetup}, access:appOrigin() + "/post#edit-updates=" + token,
      stop:stopCode(id, nonce)} : undefined) };
}

function assertMailAvailable() {
  if (!demoUpdatesEnabled() && (!productionUpdatesEnabled() || (!taskMailPaused() && !privateEmailAvailable()))) throw new Error("Mail unavailable");
}
// The names are shared by every path. Changing endpoints cannot double an allowance.
const addressCap = (email: string) => ({ name: "task_verification_address", subject: mailboxSubject(email), limit: 5 });
const networkCap = (ip: string) => ({ name: "task_verification_network", subject: ip, limit: 30 });
const mailCap = { name: "task_verification_global", limit: 100 };
const signupCap = { name: "task_waitlist_global", limit: 500 };
async function spend(caps: Parameters<typeof consumeDailyCaps>[0]["caps"], day?: number) {
  const cap = await consumeDailyCaps({ scope: "private_task", failClosed: true, idempotencyKey: null, caps },
    day ? { now: () => new Date(day) } : {});
  if (!cap.allowed && cap.reason === "store_unavailable") throw new Error("Unavailable");
  return cap;
}
export async function mailBudget(email: string, ip: string) {
  assertMailAvailable();
  return spend([addressCap(email), networkCap(ip), mailCap]);
}

// The first later day with room for one more welcome, and a place held in it: a welcome carried over counts against the
// day it goes out. A fifth of each day stays free for people who need an email that day. Nothing within a week: undefined.
async function laterPlace() {
  const today = Math.floor(Date.now() / DAY) * DAY;
  for (let day = today + DAY; day <= today + 7 * DAY; day += DAY) {
    if ((await spend([{ ...mailCap, limit: 80 }], day)).allowed) return day;
  }
}

// Once a day, to the staff channel. Signups are still saved; only their welcome waits.
async function tellStaffMailIsFull() {
  if (!(await spend([{ name: "task_mail_cap_alert", limit: 1 }])).allowed) return;
  await sendRateLimitedOpsAlert("task_mail_cap", ":warning: Fullshift waitlist: today's email allowance is used up. "
    + "New signups are still saved, and their welcome email goes out on the next day with room.");
}

// A public receipt never returns a request ID, email, or membership flag.
// Only the transaction that first created the signup gets an actual edit lease.
// Replays cannot change someone else's answers, edit lease, or monthly permission.
export async function joinWaitlist(r: UpdateRequest, ip: string, internalTest: boolean) {
  if (!isWaitlistVersion(r.consent)) throw new Error("Wrong signup terms");
  const token = randomToken();
  assertMailAvailable();
  // What bounds saving: one network's signups, one mailbox's, and all of them. The day's email allowance never does.
  const paused = taskMailPaused();
  const saving = paused ? [networkCap(ip), signupCap] : [networkCap(ip), signupCap, addressCap(r.email)];
  let room = await spend(paused ? saving : [...saving, mailCap]);
  const mailFull = !room.allowed && room.cap === mailCap.name;
  if (mailFull) room = await spend(saving);
  if (!room.allowed) {
    // A full mailbox allowance answers like a success: the receipt never says whether an address is known.
    return room.cap === addressCap(r.email).name ? { token, limited: false as const, joined: undefined }
      : { token, limited: true as const, network: room.cap === networkCap(ip).name, retryAfterSeconds: room.retryAfterSeconds, joined: undefined };
  }
  const later = mailFull ? await laterPlace() : undefined;
  // No room within a week leaves the welcome given up: any later letter clears that, and so does signing up again.
  const welcome = async (id: string, nonce: string, now: number) => mailFull && !later
    ? { welcomeFailed: true, welcomeRetry: true as const } : managementLetter(id, nonce, r.email, later ?? now, r.setup ? "setup" : "updates");
  const joined = await database().runTransaction(async tx => {
    const { ref, row } = await recordFor(tx, r);
    const now = Date.now();
    if (await isEmailSuppressed(r.email, "optional_updates", tx)) return;
    if (row && row.status !== "pending" && now < signupAt(row) + YEAR) {
      // Asking about a setup is news for staff, also from somebody who signed up for this job before. Only that is added.
      const known = r.setup && active(row) ? await unseal(ref.id, row) : undefined;
      const asked = known && known.setup !== r.setup ? {
        sealed: await encryptBoundFieldValue(JSON.stringify(storedRequest.parse({ ...known, setup: r.setup })), collection + "/" + ref.id),
        ...(productionUpdatesEnabled() ? { noticeAt: now } : {}),
      } : undefined;
      // A welcome that was given up is queued again for the mailbox already on file. The receipt stays the same.
      const retry = row.status === "waitlisted" && row.welcomeRetry && !row.delivery && !paused && currentVersion(row);
      if (!asked && !retry) return;
      tx.update(ref, { ...asked, ...(retry ? await welcome(ref.id, row.nonce, now) : {}) });
      return { id: ref.id, again: true as const, mail: retry, tell: !!asked };
    }
    const nonce = randomBytes(24).toString("hex");
    const sealed = await encryptBoundFieldValue(JSON.stringify(r), collection + "/" + ref.id);
    const test = internalTest || !!(row?.status === "pending" && canVerify(row) && row.internalTest);
    const saved: RecordData = {
      status: "waitlisted", waitlistedAt: now, consentAt: now, version: r.consent, nonce, sealed,
      lookupKey: lookupKey(r), sent: [], expires_at: new Date(now + YEAR), edit: editLease(token, now),
      ...(test ? { internalTest: true, qualification: { stage: "excluded", reason: "test",
        evidence: [], responsibility: "unknown", reviewedAt: now } } : {}),
      ...(r.setup && productionUpdatesEnabled() ? { noticeAt: now } : {}),
      ...(paused ? {} : await welcome(ref.id, nonce, now)),
    };
    tx.set(ref, saved);
    return { id: ref.id, at: now, internalTest: test, mail: true, tell: !!r.setup };
  });
  // The signup is safe by now, so neither the alert nor its failure can cost it.
  if (mailFull) void tellStaffMailIsFull().catch(reportFailure);
  else if (joined?.mail && !paused) await dispatch(joined.id);
  if (joined?.tell) void tellStaffOfRequest(joined.id).catch(reportFailure);
  return { token, limited: false as const, joined: joined && "again" in joined ? undefined : joined };
}

// Only the original, short-lived signup lease can withdraw that one request.
// Never grant control over other subscriptions at the same (unverified) address.
export async function withdrawNew(token: string) {
  const db = database();
  const [found] = (await db.collection(collection).where("edit.hash", "==", digest(token)).limit(1).get()).docs;
  if (!found) return false;
  return db.runTransaction(async tx => {
    const row = (await tx.get(found.ref)).data() as RecordData | undefined;
    if (row?.status !== "waitlisted" || !row.edit || row.edit.inbox || row.edit.until <= Date.now()
      || !same(row.edit.hash, digest(token))) return false;
    tx.delete(found.ref);
    return true;
  });
}

export async function requestEditLink(token: string, ip: string) {
  if (taskMailPaused()) return false;
  const id = token.split(".")[0], store = database(), ref = store.collection(collection).doc(id);
  const row = (await ref.get()).data() as RecordData | undefined;
  if (!active(row) || !same(stopCode(id, row.nonce), token)) return false;
  const {email} = await unseal(id, row);
  if (!(await mailBudget(email, ip)).allowed) return false;
  const queued = await store.runTransaction(async tx => {
    const current = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(current) || current.nonce !== row.nonce || current.delivery || await isEmailSuppressed(email, "optional_updates", tx)) return false;
    tx.update(ref, await managementLetter(id, current.nonce, email, Date.now(), "manage"));
    return true;
  });
  if (queued) await dispatch(id);
  return queued;
}

export async function openEditLink(token: string) {
  const id = token.split(".")[0], store = database(), ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    const now = Date.now();
    if (!active(row)) return null;
    const links = linksOf(row);
    const proof = [row.manage, ...links].find(link => link && link.until > now && same(link.hash, digest(token)));
    if (!proof) return null;
    const {kind, task, state, city, criterion, details, email} = await unseal(id, row);
    if (await isEmailSuppressed(email, "optional_updates", tx)) return null;
    const editToken = randomToken();
    const {manage, reportLink, reportLinks, ...saved} = welcomed(row);
    const offers = await currentOffers(tx, id, row);
    // Only the link that was used is spent.
    const unused = links.filter(link => link !== proof && link.until > now);
    tx.set(ref, {...saved, ...(manage && manage !== proof ? { manage } : {}), ...(unused.length ? { reportLinks: unused } : {}),
      returnedAt: now, edit: { ...editLease(editToken, now), inbox: true }});
    // `offer` is what a page loaded before this list reads.
    return {kind, task, state, city, criterion, details, editToken, offer: offers.at(-1), offers, reference:reference(row.nonce)};
  });
}

export async function requestUpdate(r: UpdateRequest, ip: string, internalTest = false) {
  if (taskMailPaused()) throw new Error("Mail unavailable");
  if (r.consent !== UPDATE_VERSION) throw new Error("Wrong verification terms");
  const store = database();
  if (!(await mailBudget(r.email, ip)).allowed) return;
  const code = newPosterEmailCode();
  const queued = await store.runTransaction(async tx => {
    const { ref, row } = await recordFor(tx, r);
    const id = ref.id;
    const now = Date.now();
    if (await isEmailSuppressed(r.email, "optional_updates", tx)) return;
    // An older tab cannot replace an active one-step signup or issue a verification for it.
    if (row?.status === "waitlisted") return;
    const prior = row?.status === "verified" ? row.recheck : row;
    if (prior && now - prior.consentAt < 60_000) return;
    if (row?.status === "verified" && now < row.verifiedAt + YEAR && (!active(row) || row.delivery)) return;
    const challenge = { code: codeHash(r, code), tries: 0, consentAt: now };
    const nonce = active(row) ? row.nonce : randomBytes(24).toString("hex");
    const queuedLetter = await enqueue(id, randomBytes(24).toString("hex"), {
      subject: "Verify your Fullshift update request",
      text: `Enter ${code} in the form where you asked for updates about ${jobKindLabel(r.kind)}. ${r.roundup ? "You also requested the monthly robotics roundup. " : ""}If you didn’t ask, ignore this message.\n\n${stopLine(id, nonce)}`,
    }, now);
    if (active(row)) {
      // A new challenge cannot change the verified answers or stop an existing subscription.
      tx.update(ref, { recheck: challenge, ...queuedLetter });
    } else {
      const sealed = await encryptBoundFieldValue(JSON.stringify(r), collection + "/" + id);
      tx.set(ref, { sealed, lookupKey: lookupKey(r), nonce, status: "pending", version: r.consent, ...challenge,
        ...(internalTest || (row?.status === "pending" && canVerify(row) && row.internalTest) ? { internalTest: true } : {}),
        expires_at: new Date(now + POSTER_EMAIL_CODE_TTL_MS), ...queuedLetter });
    }
    return { id, first: !row };
  });
  if (queued) await dispatch(queued.id);
  return queued?.first ? queued.id : undefined;
}

function challengeOf(row: RecordData) {
  return row.status === "pending" ? row : row.status === "verified" && active(row) ? row.recheck : undefined;
}
function canVerify(row: RecordData, challenge = challengeOf(row)) {
  return row.version === UPDATE_VERSION && !!challenge && challenge.tries < POSTER_EMAIL_CODE_MAX_WRONG
    && Date.now() < challenge.consentAt + POSTER_EMAIL_CODE_TTL_MS;
}

export async function verifyUpdate(r: UpdateRequest, code: string) {
  return !!await verifyForEditing(r, code);
}

// The verified tab gets a write-only capability for this job. No personal
// information in the token. A fresh verification invalidates older tabs.
export async function verifyForEditing(r: UpdateRequest, code: string, onFirstVerified?: (id: string, at: number, internalTest?: boolean) => void, qaAtVerification = false) {
  const result = await database().runTransaction(async tx => {
    const { ref, row } = await recordFor(tx, r);
    if (!row || row.status === "waitlisted") return false;
    const challenge = challengeOf(row);
    if (!challenge || !canVerify(row, challenge)) return false;
    if (r.roundup && row.status === "verified" && row.recheck?.jobOnly) return false;
    if (!same(challenge.code, codeHash(r, code))) {
      const tries = challenge.tries + 1;
      tx.update(ref, row.status === "verified" ? { recheck: { ...challenge, tries } } : { tries });
      return false;
    }
    if (await isEmailSuppressed(r.email, "optional_updates", tx)) return false;
    const now = Date.now();
    const { nonce, version } = row;
    const internalTest = row.internalTest || qaAtVerification;
    const token = ref.id + "." + randomBytes(32).toString("hex");
    const edit = { hash: digest(token), until: now + 30 * 60_000 };
    if (row.status === "verified") {
      const { recheck, ...existing } = row;
      const previous = await readable(ref.id, row);
      if (previous && digest(previous) === digest(storedRequest.parse(r))) {
        tx.set(ref, { ...existing, edit });
      } else {
        const sealed = await encryptBoundFieldValue(JSON.stringify(r), collection + "/" + ref.id);
        tx.set(ref, { ...existing, edit, qualification: null, firstVerifiedAt: row.firstVerifiedAt ?? row.verifiedAt, matchRevision: randomBytes(16).toString("hex"), lookupKey: lookupKey(r), sealed, consentAt: challenge.consentAt, verifiedAt: now, expires_at: new Date(now + YEAR) });
      }
    } else {
      const verified: RecordData = { edit, sealed: row.sealed, lookupKey: lookupKey(r), nonce, consentAt: challenge.consentAt, version,
        status: "verified", firstVerifiedAt: now, verifiedAt: now, expires_at: new Date(now + YEAR), sent: [],
        ...(internalTest ? { internalTest: true, qualification: { stage: "excluded", reason: "test",
          evidence: [], responsibility: "unknown", reviewedAt: now } } : {}) };
      tx.set(ref, verified);
    }
    return { token, id: ref.id, at: now, internalTest, first: row.status !== "verified" };
  });
  if (!result) return false;
  if (result.first && onFirstVerified) {
    if (result.internalTest) onFirstVerified(result.id, result.at, true);
    else onFirstVerified(result.id, result.at);
  }
  return result.token;
}

export async function editMatch(token: string, changes: Pick<UpdateRequest, "details" | "criterion" | "state"> & { city?: string | null }, sequence?: number) {
  // Resolve by the opaque lease hash. An edit receipt never discloses the private record ID.
  const [found] = (await database().collection(collection).where("edit.hash", "==", digest(token)).limit(1).get()).docs;
  if (!found) return false;
  const ref = found.ref;
  return database().runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || !row.edit || row.edit.until <= Date.now() || !same(row.edit.hash, digest(token))) return false;
    if ((row.delivery && !row.delivery.purpose) || (row.status === "verified" && row.recheck && canVerify(row))) return false;
    // Complete answer snapshots can arrive out of order, especially on pagehide.
    // A new inbox edit invalidates this tab's lease in the usual way.
    if (sequence !== undefined) {
      if (row.status !== "waitlisted" || row.version !== WAITLIST_VERSION || row.edit.inbox) return false;
      if ((row.edit.sequence ?? 0) >= sequence) return "unchanged" as const;
    }
    const previous = await unseal(ref.id, row);
    const { details, criterion, state, city, ...original } = previous;
    // An older client omits city. Only an explicit clear should remove it.
    const nextCity = changes.city === undefined ? city : changes.city ?? undefined;
    // The new answers passed today's rules on arrival. The words saved earlier are not judged again.
    // The existing management form doesn't display estimate-specific answers.
    const revised = sequence === undefined && details?.estimate
      ? { ...changes, details: { ...changes.details, estimate: details.estimate } } : changes;
    const next = storedRequest.parse({ ...original, ...revised, city: nextCity });
    // Saving the same answers changes nothing: the staff review and any offer still stand.
    // Even a revert to the original values must outrank an in-flight change.
    const advance = sequence === undefined ? {} : { edit: { ...row.edit, sequence } };
    if (digest(next) === digest(previous)) {
      if (sequence !== undefined) tx.update(ref, advance);
      return "unchanged" as const;
    }
    if (next.criterion?.barrier === "coverage" && !next.state) return false;
    if (await isEmailSuppressed(next.email, "optional_updates", tx)) return false;
    const sealed = await encryptBoundFieldValue(JSON.stringify(next), collection + "/" + ref.id);
    // Invalidate staff previews made before the manager changed the criteria.
    tx.update(ref, { ...advance, sealed, qualification: null, matchRevision: randomBytes(16).toString("hex") });
    return true;
  });
}

// Where the setup they asked about would go. Its own action: every other answer, the staff review and any offer stay as they are.
export async function saveDestination(token: string, destination: Destination) {
  const [found] = (await database().collection(collection).where("edit.hash", "==", digest(token)).limit(1).get()).docs;
  if (!found) return false;
  return database().runTransaction(async tx => {
    const row = (await tx.get(found.ref)).data() as RecordData | undefined;
    if (!active(row) || !row.edit || row.edit.until <= Date.now() || !same(row.edit.hash, digest(token))) return false;
    const request = await unseal(found.id, row);
    if (!request.setup || await isEmailSuppressed(request.email, "optional_updates", tx)) return false;
    tx.update(found.ref, { sealed: await encryptBoundFieldValue(JSON.stringify(storedRequest.parse({ ...request, destination })),
      collection + "/" + found.id) });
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

// Server-only audience for an editorial issue. Resolve at send time instead
// of copying addresses into a second list that could outlive a stop request.
export async function* monthlyRoboticsReaders() {
  const seen = new Set<string>();
  const base = database().collection(collection).where("status", "in", ["verified", "waitlisted"]).orderBy("__name__").limit(50);
  let cursor: string | undefined;
  for (;;) {
    const page = await (cursor ? base.startAfter(cursor) : base).get();
    for (const doc of page.docs) {
      const row = doc.data() as RecordData;
      if (!active(row)) continue;
      const request = await readable(doc.id, row);
      if (!request) continue;
      const { email, roundup } = request;
      if (roundup !== ROUNDUP_VERSION || seen.has(email)) continue;
      if (await isEmailSuppressed(email, "optional_updates") || await isEmailSuppressed(email, "growth_campaign")) continue;
      seen.add(email);
      yield { email, stop: stopLine(doc.id, row.nonce) };
    }
    if (page.docs.length < 50) return;
    cursor = page.docs[page.docs.length - 1].id;
  }
}

// A stop code for a verified request can withdraw the extra permission.
// Invalidate any older pending challenge so it cannot restore that permission.
export async function stopRoundup(token: string) {
  const id = token.split(".")[0], store = database();
  const ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || !same(stopCode(id, row.nonce), token)) return false;
    // Leaving needs only the address and the permission, so the record is opened without checking the rest.
    const original = await opened(id, row);
    if (!original.roundup) return false;
    // There is one monthly email per address. Withdraw across verified jobs
    // without deleting their alert settings or exposing any other job.
    const keys = [...new Set([...PILOT_OFFER_JOB_TYPES, original.kind])].map(kind => lookupKey({ ...original, kind }));
    const jobs = await tx.get(store.collection(collection).where("lookupKey", "in", keys));
    for (const job of jobs.docs) {
      const record = job.data() as RecordData;
      if (!currentVersion(record)) continue;
      const stored = await readable(job.id, record, opened);
      if (!stored) continue;
      const { roundup, ...request } = stored;
      if (request.email !== original.email) continue;
      if (record.status === "pending") {
        // A combined code is bound to both choices. A fresh request is needed.
        if (roundup) {
          tx.delete(job.ref);
          if (demoUpdatesEnabled()) tx.delete(store.collection(mailbox).doc(job.id));
        }
        continue;
      }
      if (!active(record) || (!roundup && !(record.status === "verified" && record.recheck))) continue;
      // A recheck can add permission even if the saved job never had it.
      // The hash still binds the code to its original choices, so a code for
      // job alerts alone remains usable and a combined code cannot be reused.
      const next = { ...record };
      if (record.status === "verified" && record.recheck && next.status === "verified") next.recheck = { ...record.recheck, jobOnly: true };
      if (roundup) next.sealed = await encryptBoundFieldValue(JSON.stringify(request), collection + "/" + job.id);
      tx.set(job.ref, next);
    }
    return true;
  });
}

// Bound to the answers and previous review, so stale staff tabs cannot overwrite a
// more recent decision. The review expires and is deleted with the request.
function reviewVersion(row: RecordData) {
  const review = row.qualification;
  return digest([row.nonce, row.matchRevision ?? "", review?.reviewedAt, review?.stage, review?.reason,
    review?.responsibility, review?.evidence, review?.facility, review?.horizon, review?.mechanism,
    review?.gain, review?.constraintsChecked]);
}

export async function qualifyUpdate(id: string, version: string, input: Decision) {
  const decision = opportunityDecision.parse(input);
  const store = database(), ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || reviewVersion(row) !== version) return null;
    const request = await readable(id, row);
    if (!request || await isEmailSuppressed(request.email, "optional_updates", tx)) return null;
    if (decision.stage !== "excluded" && decision.stage !== "unreviewed"
      && (isUntouchedExample(request.task) || request.task === jobKindLabel(request.kind))) return null;
    const qualification = { ...decision, reviewedAt: Date.now() };
    tx.update(ref, { qualification });
    return { qualification, version: reviewVersion({ ...row, qualification }) };
  });
}

// Only the staff demand view opens saved preferences. Page through encrypted rows
// and discard each one immediately. Never publish rates based on an incomplete read.
export async function waitlistDemand(start: number, end: number) {
  const query = database().collection(collection).where("waitlistedAt", ">=", start)
    .where("waitlistedAt", "<", end).orderBy("waitlistedAt")
    .select("status", "version", "waitlistedAt", "internalTest", "qualification", "sealed");
  const counter = demandCounter();
  let seen = 0;
  let cursor: FirebaseFirestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    const page: FirebaseFirestore.QuerySnapshot = await (cursor ? query.startAfter(cursor) : query).limit(100).get();
    seen += page.size;
    if (seen > 10000) return null;
    for (const doc of page.docs) {
      const row = doc.data() as RecordData;
      if (row.status !== "waitlisted" || !currentVersion(row) || row.internalTest || row.qualification?.reason === "test") continue;
      const request = await readable(doc.id, row);
      if (!request) return null;
      counter.add(request, row.qualification);
    }
    if (page.size < 100) return counter.totals();
    cursor = page.docs[page.size - 1];
  }
}

export async function reviewUpdates(filters: DemandFilters & { kind?: string; state?: string; barrier?: string; cursor?: string }) {
  let query = database().collection(collection).where("status", "in", ["verified", "waitlisted"]).orderBy("__name__").limit(50);
  if (filters.cursor) query = query.startAfter(filters.cursor);
  const { docs } = await query.get();
  const rows: (Omit<UpdateRequest, "consent" | "email"> & { id: string; email?: string; version: string; qualification?: SavedDecision; internalTest?: boolean; verifiedAt?: number; waitlistedAt?: number; welcomeFailed?: boolean; matchesOnly?: true; reference: string; alerts: number; queued: boolean; failed: number })[] = [];
  for (const doc of docs) {
    const row = doc.data() as RecordData;
    if (!active(row)) continue;
    const request = await readable(doc.id, row);
    if (!request) continue;
    const { kind, state, city, criterion, task, source, email, requirements, context, details, setup, destination } = request;
    if (await isEmailSuppressed(email, "optional_updates")) continue;
    if (fitsDemand(request, filters) && (!filters.kind || filters.kind === kind) && (!filters.state || filters.state === state)
      && (!filters.barrier || filters.barrier === (criterion?.barrier ?? "unspecified"))) {
      rows.push({ id: doc.id, email, version: reviewVersion(row), qualification: row.qualification ?? undefined, kind, task, state, city, criterion, source, requirements, context, details, setup, destination,
        ...(row.internalTest ? { internalTest: true } : {}),
        ...(row.version !== WAITLIST_VERSION ? { matchesOnly: true as const } : {}),
        ...(row.status === "verified" ? { verifiedAt: row.verifiedAt }
          : { waitlistedAt: row.waitlistedAt, welcomeFailed: row.welcomeFailed }),
        reference:reference(row.nonce), alerts: row.sent.length, queued: !!row.delivery, failed: row.failed?.length ?? 0 });
    }
  }
  return { rows, cursor: docs.length === 50 ? docs[49].id : null };
}

// Helps staff find requests one change fits. Read-only: each row is the same preview check as
// /staff/preview without approval, so nothing is queued, sent or written. Staff still preview
// and approve each email one at a time.
export async function candidatesFor(change: Change, cursor?: string) {
  const page = await reviewUpdates({ cursor });
  const rows: typeof page.rows = [];
  for (const row of page.rows) if (!row.queued && await reviewChange(row.id, change)) rows.push({ ...row, email: undefined, destination: undefined });
  return { rows, cursor: page.cursor };
}

// The customer sees what they saved before deleting it. Read-only, and never the email or nonce.
export async function savedUpdate(token: string) {
  const id = token.split(".")[0];
  const row = (await database().collection(collection).doc(id).get()).data() as RecordData | undefined;
  if (!row || !same(stopCode(id, row.nonce), token)) return null;
  // A stop code alone must never unlock private answers submitted without inbox proof.
  if (row.status === "waitlisted") {
    const r = await readable(id, row, opened);
    return { waitlisted: true, verified: false, until: row.waitlistedAt + YEAR, roundup: r?.roundup, progress: r?.progress };
  }
  const verified = active(row);
  const request = await readable(id, row, opened);
  // Still shown as theirs, so they can stop and delete it.
  if (!request) return { unreadable: true, verified };
  const { kind, task, state, city, criterion, requirements, context, roundup, details } = request;
  return { kind, task, ...(requirements ? { requirements } : {}), ...(context ? { context } : {}), ...(state ? { state } : {}), ...(criterion ? { criterion } : {}),
    verified, ...(verified && city ? { city } : {}), ...(verified && details ? { details } : {}), ...(verified && roundup ? { roundup } : {}), ...(verified ? { until: row.verifiedAt + YEAR } : {}) };
}

const subjectFor = (request: UpdateRequest) => `Fullshift update · ${jobKindLabel(request.kind)}`;

// No open event. The capability reads only the reviewed task and the still-current public match.
export async function readMatch(token: string) {
  const hash = digest(token), store = database();
  const [doc] = (await store.collection(collection).where("reviewKeys", "array-contains", hash).limit(1).get()).docs;
  if (!doc) return null;
  return store.runTransaction(async tx => {
    const row = (await tx.get(doc.ref)).data() as RecordData | undefined;
    if (!active(row) || row.status !== "verified") return null;
    const link = row.reviews?.find(entry => entry.hash === hash);
    if (!link || link.until <= Date.now()) return null;
    const { change, preview } = JSON.parse(await decryptBoundFieldValue(link.sealed,
      collection + "/" + doc.id + "/review/" + hash)) as { change: Extract<Change, { offer: string }>; preview: string };
    const request = await unseal(doc.id, row);
    if (await isEmailSuppressed(request.email, "optional_updates", tx)) return null;
    const update = await readChange(tx, request, row.verifiedAt, change);
    if (!update || !("company" in update) || !row.sent.includes(update.key) ||
      digest([doc.id, row.nonce, update, subjectFor(request), ...(row.matchRevision ? [row.matchRevision] : [])]) !== preview) return null;
    return { task: request.task, kind: request.kind, company: update.company, slug: change.offer, summary: update.summary };
  });
}

const unanswered = (row: { unconfirmed?: string[] }, key: string) => [...(row.unconfirmed ?? []), key].slice(-20);

function markSent(row: Subscription, key: string, link?: ReviewLink) {
  const reviews = (row.reviews ?? []).filter(item => item.until > Date.now());
  if (link) reviews.push(link);
  return { sent: [...row.sent, key], reviews, reviewKeys: reviews.map(item => item.hash) };
}

async function previewFor(tx: FirebaseFirestore.Transaction, id: string, row: RecordData, request: UpdateRequest, change: Change) {
  if (!active(row) || (row.milestones?.length && "offer" in change && !change.plain)) return null;
  const update = await readChange(tx, request, signupAt(row), change);
  if (!update || row.failed?.includes(update.key)) return null;
  // Once, never twice. An unanswered offer the person's own edit ended may be reviewed and sent again.
  const ended = !row.milestones?.length
    && invitationsOf(row).some(sent => sent.key === update.key && sent.revision !== (row.matchRevision ?? ""));
  if (row.sent.includes(update.key) && !ended) return null;
  const subject = subjectFor(request);
  const text = update.text;
  return { subject, text, company: "company" in update ? update.company : undefined, summary:"summary" in update ? update.summary : undefined, key: update.key,
    ...(row.unconfirmed?.includes(update.key) ? { mayHaveArrived: true as const } : {}), preview: digest([id, row.nonce, update, subject, ...(row.matchRevision ? [row.matchRevision] : [])]) };
}

// The live site with no way to send private mail: a test inbox is on, or email is not set up.
export const privateMailOff = () => !demoUpdatesEnabled() && productionUpdatesEnabled() && !privateEmailAvailable();

export async function reviewChange(id: string, change: Change, approval?: string, reviewer?: string) {
  if (approval && (taskMailPaused() || privateMailOff())) return null;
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
      let design: {note: Note; access:string; stop:string} | undefined;
      let link: ReviewLink | undefined;
      let invitation: Invitation | undefined;
      let reportLink: ReportLink | undefined;
      if (row.status === "waitlisted" && "offer" in change && !change.plain) {
        const access = reportAccess(id, now);
        reportLink = access.link;
        invitation = { sealed: await encryptBoundFieldValue(JSON.stringify({ change, preview, company: update.company }), collection + "/" + id + "/invitation"),
          revision: row.matchRevision ?? "", key: update.key, offer: change.offer };
        if (!update.company || !update.summary) return null;
        design = { note:{type:"offer",company:update.company,summary:update.summary,url:appOrigin()+"/companies/"+change.offer},
          access:access.url,stop:stopCode(id,row.nonce) };
        body = body.replace(privateButton, access.url);
      }
      if (row.status === "verified" && "offer" in change && !change.plain) {
        const token = randomBytes(32).toString("hex"), hash = digest(token);
        const sealed = await encryptBoundFieldValue(JSON.stringify({ change, preview }), collection + "/" + id + "/review/" + hash);
        link = { hash, sealed, until: now + 7 * 86400000 };
        body = body.replace(reviewPlaceholder, `${appOrigin()}/post#review-match=${token}`);
      }
      const text = appendCommercialEmailFooter({ email: request.email, scope: "optional_updates",
        text: body + "\n\n" + stopLine(id, row.nonce) });
      // Its own key for each approval: the body carries new private links, and the provider refuses a reused key with a new body.
      tx.update(ref, { ...await enqueue(id, randomBytes(24).toString("hex"), { subject, text, invitation, reportLink, match: { change, preview, link } }, now, design),
        lastReview: { by: digest(reviewer), at: now, preview } });
    }
    return { subject, text: update.text, preview, ...(update.mayHaveArrived ? { mayHaveArrived: true as const } : {}) };
  });
  if (approval && result) await dispatch(id);
  return result;
}

const reportFailure = () => logger.error({ event: "task_update_dispatch_error" }, "Private update delivery needs attention");
async function dispatch(id: string) {
  if (taskMailPaused()) return;
  if (demoUpdatesEnabled()) return deliverOne(id);
  // The public receipt never waits for the provider. A process crash leaves the intent for recovery.
  if (productionUpdatesEnabled()) void deliverOne(id).catch(reportFailure);
}

function clearLetter(row: RecordData) {
  const { delivery, deliverAt, ...rest } = row;
  return rest;
}

export async function deliverOne(id: string) {
  if (taskMailPaused()) return;
  const demo = demoUpdatesEnabled();
  if (!demo && !productionUpdatesEnabled()) return;
  const store = database(), ref = store.collection(collection).doc(id);
  const lock = randomBytes(16).toString("hex");
  const claim = await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!row?.delivery || row.deliverAt === undefined || row.deliverAt > Date.now()) return;
    const { delivery } = row;
    if (!currentVersion(row) || delivery.until <= Date.now()) {
      tx.set(ref, { ...clearLetter(row), ...(delivery.purpose === "welcome" ? {welcomeFailed:true, welcomeRetry:true} : {}),
        ...(delivery.about && (delivery.unsure || delivery.inFlight) ? { unconfirmed: unanswered(row, delivery.about) } : {}) });
      return;
    }
    const { key, sealed } = delivery;
    const letter: Letter = JSON.parse(await decryptBoundFieldValue(sealed, collection + "/" + id + "/" + key));
    const request = await unseal(id, row);
    const match = letter.match && await previewFor(tx, id, row, request, letter.match.change);
    const research = letter.research && active(row) && researchMode() !== "off"
      ? await researchPreview(tx, id, row, request, letter.research.choice) : undefined;
    const valid = letter.research ? research?.preview === letter.research.preview : letter.match ? match && match.preview === letter.match.preview
      : letter.purpose ? active(row) : canVerify(row);
    if (!valid || await isEmailSuppressed(request.email, "optional_updates", tx)) {
      tx.set(ref, clearLetter(row));
      return;
    }
    // A letter queued by an older release has no HTML part. It goes out as it was, so a retry still matches its key.
    const mail = { to: request.email, subject: letter.subject, text: letter.text,
      ...(letter.html ? { html: letter.html, ...CUSTOMER_JOB_EMAIL_IDENTITY } : {}) };
    if (demo) {
      tx.set(store.collection(mailbox).doc(id), { ...mail, expires_at: row.expires_at });
      tx.set(ref, { ...welcomed(clearLetter(row)), ...(active(row) ? delivered(row, letter, match?.key, research?.key) : {}) });
      return;
    }
    const about = match?.key ?? research?.key;
    tx.update(ref, { deliverAt: Date.now() + 90_000, delivery: { ...delivery, lock, attempts: delivery.attempts + 1,
      // A try still marked in flight was cut off by a restart, so nobody knows whether it arrived.
      inFlight: true, ...(delivery.inFlight ? { unsure: true } : {}), ...(about ? { about } : {}) } });
    return { mail, key, changeKey: match?.key, reviewed: letter.match, letter, reportKey: research?.key };
  });
  if (!claim) return;
  // Provider pacing may have waited behind other mail. Check the lease and permission again
  // at the transport boundary. A withdrawal after provider acceptance cannot recall a message.
  const privateRecipient = () => store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (taskMailPaused() || row?.delivery?.lock !== lock || !currentVersion(row) || row.delivery.until <= Date.now()
      || !productionUpdatesEnabled() || await isEmailSuppressed(claim.mail.to, "optional_updates", tx)) return false;
    if (claim.letter.research) {
      if (!active(row) || researchMode() !== "live") return false;
      const latest = await researchPreview(tx, id, row, await unseal(id, row), claim.letter.research.choice);
      return latest?.preview === claim.letter.research.preview;
    }
    if (!claim.reviewed) return row.delivery.purpose ? active(row) : canVerify(row);
    const fresh = await previewFor(tx, id, row, await unseal(id, row), claim.reviewed.change);
    return fresh?.preview === claim.reviewed.preview;
  });
  const result = await sendEmail({ ...claim.mail, privateRecipient, idempotencyKey: "task-update-" + claim.key });
  await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (row?.delivery?.lock !== lock) return;
    // The letter is no longer wanted: drop it as the claim step does. A pause or an expired hour is left to that step.
    if (result.withheld && !taskMailPaused() && productionUpdatesEnabled() && row.delivery.until > Date.now()) {
      tx.set(ref, clearLetter(row));
      return;
    }
    const welcome = row.delivery.purpose === "welcome";
    const unsure = !result.sent && (row.delivery.unsure || (result.failure !== "transient" && result.failure !== "permanent"));
    const next = Date.now() + Math.min(30_000 * 2 ** row.delivery.attempts, 4 * HOUR);
    if (!result.sent && result.failure !== "permanent" && row.delivery.attempts < (welcome ? WELCOME : OTHER).attempts
      && next < row.delivery.until) {
      tx.update(ref, { deliverAt: next, delivery: { ...row.delivery, inFlight: false, unsure: !!unsure } });
      return;
    }
    let final = clearLetter(row);
    if (result.sent) {
      final = welcomed(final);
      // The link lasts a day from when it went out, however long the letter waited.
      if (row.delivery.purpose && final.manage) final.manage = { ...final.manage, until: Date.now() + DAY };
    } else if (welcome) {
      final.welcomeFailed = true;
      if (result.failure === "permanent") delete final.welcomeRetry;
      else final.welcomeRetry = true;
    }
    if (final.status !== "pending") {
      if (result.sent) Object.assign(final, delivered(final, claim.letter, claim.changeKey, claim.reportKey));
      // Only a refusal closes it. Anything else can be approved again, and says so if the first may have arrived.
      else if (result.failure === "permanent" && claim.changeKey) final.failed = [...(final.failed ?? []), claim.changeKey];
      else if (result.failure === "permanent" && claim.reportKey) final.researchFailed = [...(final.researchFailed ?? []), claim.reportKey];
      else if (unsure && (claim.changeKey ?? claim.reportKey)) final.unconfirmed = unanswered(final, (claim.changeKey ?? claim.reportKey)!);
    }
    tx.set(ref, final);
  });
  if (!result.sent) reportFailure();
}

// Recover a few already-authorized messages and clean up expired private data.
// Never search for or create matches.
export function startTaskUpdateRecovery() {
  if (!productionUpdatesEnabled()) return () => undefined;
  let running: Promise<void> | undefined, stopped = false;
  logger.info({ event: "weekly_research_config", enabled: process.env.FULLSHIFT_WEEKLY_RESEARCH === "1",
    taskMailPaused: taskMailPaused(), privateMailReady: privateEmailAvailable(), researchMail: researchMode() }, "Weekly research configuration");
  async function recover() {
    if (taskMailPaused()) return;
    const store = database(), records = store.collection(collection);
    // Several a pass, one after another: a day's held-over welcomes must not keep an approved offer past its hour.
    const { docs } = await records.where("deliverAt", "<=", Date.now()).limit(20).get();
    for (const due of docs) {
      if (stopped) return;
      try { await deliverOne(due.id); }
      catch {
        reportFailure();
        // Set it aside for a while, so the ones after it are not kept waiting behind it. If that fails too, go on anyway.
        await store.runTransaction(async tx => {
          const row = (await tx.get(due.ref)).data() as RecordData | undefined;
          if (row?.delivery) tx.update(due.ref, { deliverAt: Date.now() + 5 * 60_000 });
        }).catch(reportFailure);
      }
    }
  }
  // A staff notice is not customer mail, so a mail pause does not hold it.
  async function notify() {
    const due = (await database().collection(collection).where("noticeAt", "<=", Date.now()).limit(1).get()).docs[0];
    if (due) await tellStaffOfRequest(due.id);
    await tellStaffOfReview();
  }
  async function cleanUp() {
    const store = database();
    for (const name of [collection, "privateRobotReviews", "privateRobotReviewCodes", "privateRobotReviewStops"]) {
      const records = store.collection(name);
      const expired = await records.where("expires_at", "<=", new Date()).limit(20).get();
      for (const doc of expired.docs) {
        await store.runTransaction(async tx => {
          const current = await tx.get(doc.ref);
          if (current.exists && current.updateTime?.isEqual(doc.updateTime)) tx.delete(doc.ref);
        });
      }
    }
  }
  let nextWatch = 0;
  let scanning: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (!scanning && Date.now() >= nextWatch && process.env.FULLSHIFT_WEEKLY_RESEARCH === "1") {
      nextWatch = Date.now() + 3600000;
      scanning = weeklyRun(database()).then(async ran => {
        const {week, checked, failures, first, signals} = await readWatch(database());
        logger.info({event:"weekly_research_complete", ran, week, checked, failed:failures.length,
          first, signals:signals.length, taskMailPaused:taskMailPaused(), researchMail:researchMode()}, "Weekly research check");
      }).catch(() => logger.error({event:"research_failed"}, "Weekly research needs attention"))
        .finally(() => { scanning = undefined; });
    }
    if (!running) running = Promise.all([recover().catch(reportFailure), notify().catch(reportFailure), cleanUp().catch(reportFailure), purgeJobChecks(), purgeJobCheckVideos()])
      .then(() => undefined).finally(() => { running = undefined; });
  }, 60_000);
  timer.unref();
  return () => { stopped = true; clearInterval(timer); return Promise.all([running, scanning]).then(() => undefined); };
}

// Research has no power to send a letter. It builds a read-only list on demand.
// Each approval below binds one request, the evidence and the actual copy.
function researchMode(): ResearchDeskData["delivery"] {
  if (taskMailPaused()) return "off";
  if (demoUpdatesEnabled()) return "sandbox";
  return productionUpdatesEnabled() && process.env.FULLSHIFT_RESEARCH_MAIL === "1" ? "live" : "off";
}

function reportAccess(id: string, now: number) {
  const token = id + "." + randomBytes(32).toString("hex");
  return { link: { hash: digest(token), until: now + 86400000 }, url: appOrigin() + "/post#edit-updates=" + token };
}

function delivered(row: Subscription, letter: Letter, matchKey?: string, reportKey?: string) {
  return {
    ...(matchKey ? markSent(row, matchKey, letter.match?.link) : {}),
    ...(letter.reportLink ? { reportLinks: [...linksOf(row).filter(link => link.until > Date.now()), letter.reportLink].slice(-LIVE) } : {}),
    ...(letter.invitation && !row.milestones?.length ? { invitations:
      [...invitationsOf(row).filter(sent => sent.offer !== letter.invitation!.offer), letter.invitation].slice(-LIVE) } : {}),
    ...(reportKey && letter.research ? { updates: [...(row.updates ?? []), {
      key: reportKey, channel: letter.research.choice.channel, at: Date.now(),
    }] } : {}),
  };
}

export async function stopProgress(token: string) {
  const id = token.split(".")[0], store = database(), ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || !same(stopCode(id, row.nonce), token)) return false;
    const { progress, ...saved } = await opened(id, row);
    if (!progress) return false;
    tx.update(ref, { sealed: await encryptBoundFieldValue(JSON.stringify(saved), collection + "/" + id) });
    return true;
  });
}

function reportEligible(row: Subscription) {
  return !row.internalTest && row.qualification?.stage !== "excluded" && !row.welcomeFailed;
}
const interval = 30 * 86_400_000;
function allowedReport(row: Subscription, r: UpdateRequest, choice: DispatchChoice, now: number) {
  if (!reportEligible(row)) return false;
  if (choice.channel === "roundup") return r.roundup === ROUNDUP_VERSION;
  return row.version === WAITLIST_VERSION && r.progress === PROGRESS_VERSION && row.status === "waitlisted" &&
    !row.updates?.some(u => u.channel === "progress" && u.at + interval > now);
}
const issueKey = (month: string) => digest(["roundup", month]);

async function researchPreview(tx: FirebaseFirestore.Transaction, id: string, row: Subscription, r: UpdateRequest, choice: DispatchChoice) {
  const now = Date.now();
  if (!allowedReport(row, r, choice, now) || await isEmailSuppressed(r.email, "optional_updates", tx)) return;
  const db = database();
  const message = composeResearch(choice, await readResearch(db, now, tx), r, signupAt(row), now);
  if (!message) return;
  const key = choice.channel === "roundup" ? issueKey(choice.month) : digest(["progress", choice.finding]);
  if (row.updates?.some(u => u.key === key) || row.researchFailed?.includes(key)) return;
  if (choice.channel === "roundup") {
    if (await isEmailSuppressed(r.email, "growth_campaign", tx)) return;
    // The transaction serializes competing approvals for one mailbox across
    // different tasks. No parallel copy of the mailing list survives deletion.
    const keys = PILOT_OFFER_JOB_TYPES.map(kind => lookupKey({ ...r, kind }));
    const siblings = await tx.get(db.collection(collection).where("lookupKey", "in", keys));
    if (siblings.docs.some(doc => {
      const other = doc.data() as RecordData;
      return doc.id !== id && (other.delivery?.issue === choice.month || other.updates?.some(u => u.key === key));
    })) return;
  }
  const html = renderNote(message.note);
  return { key, ...(row.unconfirmed?.includes(key) ? { mayHaveArrived: true as const } : {}), subject: message.subject, text: message.text, note:message.note, html, preview: digest([id, reviewVersion(row), choice, message, html]) };
}

export async function reviewReport(id: string, choice: DispatchChoice, approval?: { preview: string; reviewer: string }) {
  if (approval && privateMailOff()) return;
  const store = database(), ref = store.collection(collection).doc(id);
  const result = await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!active(row) || row.delivery) return;
    const r = await unseal(id, row);
    const draft = await researchPreview(tx, id, row, r, choice);
    if (!draft) return;
    if (approval) {
      if (!approval.reviewer || approval.preview !== draft.preview || researchMode() === "off") return;
      const now = Date.now();
      const access = choice.channel === "progress" ? reportAccess(id, now) : undefined;
      const body = access ? draft.text.replace(privateButton, access.url) +
        "\n\nThis private link works once for 24 hours. Don’t forward it. You can stop progress updates separately with your stop code." : draft.text;
      const text = appendCommercialEmailFooter({ email: r.email, scope: "optional_updates", text: body + "\n\n" + stopLine(id, row.nonce) });
      const letter = { subject: draft.subject, text, reportLink: access?.link, research: { choice, preview: draft.preview } };
      tx.update(ref, { ...await enqueue(id, randomBytes(24).toString("hex"), letter, now, {note:draft.note,access:access?.url,stop:stopCode(id,row.nonce)}),
        lastReview: { by: digest(approval.reviewer), at: now, preview: draft.preview } });
    }
    return draft;
  });
  if (approval && result) await dispatch(id);
  return result;
}

// The original receipt from the signup tab is never sufficient. Only a
// one-time inbox exchange unlocks an introduction request. No sharing here.
async function currentInvitation(tx: FirebaseFirestore.Transaction, id: string, row: Subscription, invitation: Invitation) {
  if (invitation.revision !== (row.matchRevision ?? "")) return;
  const r = await unseal(id, row);
  const { change, preview } = JSON.parse(await decryptBoundFieldValue(invitation.sealed,
    collection + "/" + id + "/invitation")) as { change: Extract<Change, {offer:string}>; preview: string };
  const updated = await readChange(tx, r, signupAt(row), change);
  if (!updated || !("company" in updated) || !row.sent.includes(updated.key) ||
    digest([id, row.nonce, updated, subjectFor(r), ...(row.matchRevision ? [row.matchRevision] : [])]) !== preview) return;
  return { company: updated.company, summary: updated.summary, slug: change.offer, version: digest([preview, row.milestones ?? []]),
    stage: row.milestones?.at(-1)?.stage };
}

// The offer a meeting was asked for. One saved before offers were listed does not say whose it is, and there is only
// one of those, so it is the one meant when no other matches.
function askedOf(row: RecordData) {
  const sent = invitationsOf(row);
  return sent.find(invitation => invitation.offer === row.milestones?.[0]?.offer) ?? sent.find(invitation => !invitation.offer) ?? sent.at(-1);
}
// A request is introduced to one company, so once it has asked, only that offer is listed.
async function currentOffers(tx: FirebaseFirestore.Transaction, id: string, row: Subscription) {
  const sent = row.milestones?.length ? [askedOf(row)] : invitationsOf(row);
  const offers = await Promise.all(sent.map(invitation => invitation
    && currentInvitation(tx, id, row, invitation).catch(() => undefined)));
  return offers.flatMap(offer => offer ? [offer] : []);
}

export async function requestIntro(token: string, version: string) {
  const store = database();
  const [found] = (await store.collection(collection).where("edit.hash", "==", digest(token)).limit(1).get()).docs;
  if (!found) return false;
  const asked = await store.runTransaction(async tx => {
    const row = (await tx.get(found.ref)).data() as RecordData | undefined;
    if (!active(row) || !row.edit?.inbox || row.edit.hash !== digest(token) || row.edit.until <= Date.now()
      || row.milestones?.length || !reportEligible(row)) return false;
    const chosen = (await currentOffers(tx, found.id, row)).find(offer => offer.version === version);
    if (!chosen || await isEmailSuppressed((await unseal(found.id, row)).email, "optional_updates", tx)) return false;
    tx.update(found.ref, { milestones: [{ stage: "requested", at: Date.now(), offer: chosen.slug }],
      ...(productionUpdatesEnabled() ? { noticeAt: Date.now() } : {}) });
    return true;
  });
  if (asked) void tellStaffOfRequest(found.id).catch(reportFailure);
  return asked;
}

// To the staff channel only, with the staff page: a setup and the state, or the reference and the company to meet.
// Nothing the customer wrote or is.
const NOTICE_TRIES = 8;
async function tellStaffOfRequest(id: string) {
  const store = database(), ref = store.collection(collection).doc(id);
  const claim = await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!row?.noticeAt || row.noticeAt > Date.now()) return;
    const tries = (row.noticeTries ?? 0) + 1;
    const asked = askedOf(row);
    const company = asked && JSON.parse(await decryptBoundFieldValue(asked.sealed, collection + "/" + id + "/invitation")).company;
    const { setup, state } = row.milestones?.length ? {} as Partial<UpdateRequest> : await unseal(id, row);
    // The claim doubles as the wait before the next try.
    tx.update(ref, { noticeAt: Date.now() + 5 * 60_000 * 2 ** (tries - 1), noticeTries: tries });
    if (setup) return { tries, text: `:package: Fullshift: somebody asked about a setup: ${deployableSetups.find(s => s.id === setup)?.title ?? "one no longer listed"}. `
      + `State: ${state ?? "not given"}.\nOpen it under Waitlist and requests: ${appOrigin()}/admin/jobs` };
    return { tries, text: `:handshake: Fullshift: waitlist request ${reference(row.nonce)} asked to meet ${company ?? "a company"}.\n`
      + `Open it under Waitlist and requests, Meetings: ${appOrigin()}/admin/jobs` };
  });
  if (!claim) return;
  const webhook = process.env.SLACK_INBOUND_WEBHOOK_URL?.trim() || process.env.SLACK_WEBHOOK_URL?.trim();
  const { sent } = await sendSlackMessage(claim.text, webhook);
  if (!sent && claim.tries < NOTICE_TRIES) return;
  if (!sent) logger.error({ event: "meeting_request_notice_failed", id }, "A staff notice about a request did not reach the staff channel");
  await store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!row) return;
    const { noticeAt, noticeTries, ...told } = row;
    tx.set(ref, told);
  });
}

// A staff attestation of an actual offline milestone, never consent to disclose
// data and never a shortcut to the product's two-sided introduction process.
export async function recordStep(id: string, version: string, stage: Milestone, staff: string) {
  const store = database(), ref = store.collection(collection).doc(id);
  return store.runTransaction(async tx => {
    const row = (await tx.get(ref)).data() as RecordData | undefined;
    if (!staff || !active(row) || !row.milestones?.length || !reportEligible(row) ||
      steps[row.milestones.length] !== stage || digest([row.nonce, row.milestones]) !== version) return false;
    if (await isEmailSuppressed((await unseal(id, row)).email, "optional_updates", tx)) return false;
    tx.update(ref, { milestones: [...row.milestones, { stage, at: Date.now(), by: digest(staff) }] });
    return true;
  });
}

export async function researchDesk(): Promise<ResearchDeskData> {
  const db = database(), now = Date.now(), state = await readResearch(db, now);
  const all = findings(state, now), { month, items } = edition(all, now);
  const signals = state.signals.filter(f => f.decision !== "dismiss");
  const desk: ResearchDeskData = {
    week: state.week, checked: state.checked, failures: state.failures, first: state.first, signals,
    groups: [], drafts: [], month, issue: items.map(i => i.company), cases: [], delivery: researchMode(),
    metrics: { facilities: 0, returns: 0, progress: 0, roundup: 0, matches: 0, requested: 0, accepted: 0, introduced: 0, pilot: 0, deployed: 0 },
  };
  const facilities = new Set<string>(), readers = new Map<string, string>(), covered = new Set<string>();
  const base = db.collection(collection).where("status", "in", ["verified", "waitlisted"]).orderBy("__name__").limit(50);
  let cursor: string | undefined;
  do {
    const page = await (cursor ? base.startAfter(cursor) : base).get();
    for (const doc of page.docs) {
      const row = doc.data() as RecordData;
      if (!active(row) || !reportEligible(row)) continue;
      const r = await readable(doc.id, row);
      if (!r || await isEmailSuppressed(r.email, "optional_updates")) continue;
      const { kind } = r;
      let group = desk.groups.find(g => g.kind === kind);
      if (!group) {
        group = { kind, requests: 0, qualified: 0, opted: 0, barriers: [],
          sources: new Set([...researchSources(), ...signals.filter(s => s.origin)]
            .filter(s => s.kinds.some(k => k === kind)).map(s => s.url)).size };
        desk.groups.push(group);
      }
      group.requests++;
      const barrier = r.criterion && BARRIERS[r.criterion.barrier];
      if (barrier && !group.barriers.includes(barrier)) group.barriers.push(barrier);
      if (row.qualification?.facility && ["qualified", "ready"].includes(row.qualification.stage)) {
        group.qualified++;
        facilities.add(row.qualification.facility);
      }
      if (row.returnedAt) desk.metrics.returns++;
      desk.metrics.matches += row.sent.length;
      for (const update of row.updates ?? []) desk.metrics[update.channel]++;
      const asked = row.milestones?.length ? askedOf(row) : undefined;
      if (row.milestones?.length && asked) {
        for (const item of row.milestones) desk.metrics[item.stage]++;
        const source = JSON.parse(await decryptBoundFieldValue(asked.sealed, collection + "/" + doc.id + "/invitation"));
        desk.cases.push({ id: doc.id, reference: reference(row.nonce), company: source.company ?? source.change.offer, task: r.task,
          stage: row.milestones.at(-1)!.stage, version: digest([row.nonce, row.milestones]) });
      }
      if (row.delivery?.issue === month || row.updates?.some(u => u.key === issueKey(month))) covered.add(r.email);
      if (r.progress) group.opted++;
      if (row.delivery) continue;
      if (items.length && r.roundup && !readers.has(r.email) && !row.researchFailed?.includes(issueKey(month))
        && !await isEmailSuppressed(r.email, "growth_campaign")) readers.set(r.email, doc.id);
      for (const f of all) {
        const choice: DispatchChoice = { channel: "progress", finding: f.id };
        const key = digest(["progress", f.id]);
        if (allowedReport(row, r, choice, now) && progressFits(r, f, signupAt(row))
          && !row.updates?.some(u => u.key === key) && !row.researchFailed?.includes(key)) {
          desk.drafts.push({ id: doc.id, label: jobKindLabel(kind) + " · " + f.company, choice,
            context: [r.task, r.details?.priority && priorities[r.details.priority], r.details?.keyRequirement,
              r.details?.people && "Crew of " + r.details.people, r.state && "Check coverage in " + r.state].filter(Boolean).join(" · "),
            reason: question(r, f) });
        }
      }
    }
    cursor = page.docs.length === 50 ? page.docs.at(-1)!.id : undefined;
  } while (cursor);
  for (const [email, id] of readers) {
    if (!covered.has(email)) desk.drafts.push({ id, label: "Monthly roundup", reason: items.map(f => f.company).join(" · "), choice: { channel: "roundup", month } });
  }
  desk.metrics.facilities = facilities.size;
  desk.groups.sort((a, b) => b.qualified - a.qualified || b.requests - a.requests);
  return desk;
}

export const addResearch = (input: Parameters<typeof submitResearch>[1]) => submitResearch(database(), input, Date.now(), challenge);
export const reviewSignal = (input: Parameters<typeof decide>[1]) => decide(database(), input);
