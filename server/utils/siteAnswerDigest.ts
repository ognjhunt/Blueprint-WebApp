/**
 * Fewer, clearer emails to a site about company answers (owner-approved 2026-11-30, finding X-2). A busy job's site got one
 * identical "A deployment company answered" email per company answer, seconds apart.
 *
 * Now each email's subject says what the answer is (`companyAnsweredSubject`), and:
 * - the first answer email on a job goes as before (its own row, `{job}:company_answered:{alias}-{state}`, due at once) and
 *   opens a 15-minute window, recorded in `siteAnswerDigests/{job}` (`{ schemaVersion: 1, windowStartIso, windowEndsAtMs,
 *   digestKey }`);
 * - an answer given while that window is open is combined: its own row is written as `combined` (never sent itself, kept so
 *   the same answer is told once, as every answer row is) and it joins the window's one digest row
 *   (`{job}:company_answered:digest-{windowStartMs}`, kind `company_answered`), due at the end of the window, whose
 *   `answerEvents` lists the answers it carries, one per company (a company's later answer takes the place of its earlier
 *   one). One answer reads as its own email; more read "3 more companies answered your job" with how many applied, asked a
 *   question or said not a fit (`companyAnswersDigestCopy`), naming them only when the job's poster is proven (owner,
 *   2026-12-02: the name each answer's own email carries, `name`);
 * - at the end of the window the outbox builds the digest again from the answers still true then, as each answer's own
 *   email is read again at dispatch (`companyNoticeStillTrue`): an answer changed or introduced since is left out, and a
 *   digest with nothing left is cancelled (`answersDigestCheck`). An answer the digest did not carry is told again if it
 *   is given again (`combinedAnswerUntold`), as a cancelled answer email is (G-04);
 * - the answers that are ready go at the window's end: a question whose name check has not succeeded by then (the site's
 *   page does not show it yet, `siteQuestionNoticeWaits`) leaves the digest and is its own email again, its combined row
 *   re-armed with its own words and the time it was asked, so it waits as it did before X-2 and goes once the site's page
 *   shows it, at most three days after it was asked, else it is cancelled, never sent unread (owner-approved 2026-11-30,
 *   X2-4). One question no longer holds back the window's other answers.
 * The answer emails are not new emails: no answer is told twice, and the window only ever merges them.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { COMPANY_RESPONSE_STATES, type CompanyResponseState } from "../../client/src/lib/companyResponses";
import type { OutboxEntry, OutboxInput } from "./captureOutbox";
import type { AnsweredCompany } from "./taskLifecycleNotifications";

export const SITE_ANSWER_DIGESTS = "siteAnswerDigests";
/** How long after the site's last answer email further answers are gathered into one (owner-approved 2026-11-30, X-2). */
export const SITE_ANSWER_DIGEST_WINDOW_MS = 15 * 60 * 1000;
const JOBS = "inboundRequests";
const EVENT = new RegExp(`^([A-Z]{1,3})-(${COMPANY_RESPONSE_STATES.join("|")})$`);
type Tx = FirebaseFirestore.Transaction;
type Data = Record<string, any>;
/** One answer a digest carries: its event id (`{alias}-{state}`) and what its email said beside it when it joined. */
type DigestAnswer = AnsweredCompany & { eventId: string };

export const answersDigestKey = (requestId: string, windowStartMs: number) => `${requestId}:company_answered:digest-${windowStartMs}`;
export function isAnswersDigestKey(requestId: string, key: string | undefined): boolean {
  return typeof key === "string" && key.startsWith(`${requestId}:company_answered:`)
    && /^digest-\d+$/.test(key.slice(`${requestId}:company_answered:`.length));
}

function answersOf(row: Data | undefined): DigestAnswer[] {
  const seen = new Set<string>();
  return (Array.isArray(row?.answerEvents) ? row!.answerEvents : []).filter((item: unknown): item is DigestAnswer => {
    const answer = item as DigestAnswer;
    if (!answer || typeof answer.eventId !== "string" || !EVENT.test(answer.eventId) || seen.has(answer.eventId)) return false;
    seen.add(answer.eventId);
    return true;
  }).map((answer: DigestAnswer) => ({ eventId: answer.eventId, state: EVENT.exec(answer.eventId)![2] as CompanyResponseState,
    introductionOffered: answer.introductionOffered === true, questionOnPage: answer.questionOnPage === true,
    letter: EVENT.exec(answer.eventId)![1],
    ...(typeof answer.name === "string" && answer.name.trim() ? { name: answer.name.trim().slice(0, 120) } : {}),
    ...(answer.offer === true ? { offer: true } : {}) }));
}

/**
 * An answer row written as `combined` whose digest does not tell it: it ended without it (cancelled or failed, or sent
 * without it), or, still to go, it carries the company's later answer instead. The same answer given again is then told
 * (joined to the digest again, or its own email). While its digest still carries it, or once it went with it, it is not.
 * Reads only.
 */
export async function combinedAnswerUntold(tx: Tx, row: Data, eventId: string): Promise<boolean> {
  if (!db || typeof row.combinedInto !== "string") return true;
  const { CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const digest = (await tx.get(db.collection(CAPTURE_OUTBOX_COLLECTION).doc(row.combinedInto))).data();
  if (!digest) return true;
  // Still to go: told by it while it carries this answer (a company's later answer takes its place in the digest).
  if (["pending", "claimed", "dispatching", "held"].includes(String(digest.status))) return !answersOf(digest).some(answer => answer.eventId === eventId);
  const shown = Array.isArray(digest.answersShown) ? digest.answersShown as unknown[] : [];
  return !(["sent", "unknown"].includes(String(digest.status)) && shown.includes(eventId));
}

/**
 * The site's email about one answer, in the answer's transaction (`prepareSiteNotice`, after its own reads): its own row
 * when no window is open (and the window opens), else its row as `combined` and the answer joined to the window's digest.
 * Reads here; returns the writes. `notice` is the answer's own email as built; `rearm`, its cancelled row is written over.
 */
export async function planSiteAnswerEmail(tx: Tx, input: { requestId: string; eventId: string; notice: OutboxInput; rearm: boolean;
  answer: AnsweredCompany; url: string; nowMs?: number }): Promise<() => void> {
  const store = db!;
  const nowMs = input.nowMs ?? Date.now();
  const [{ buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION, outboxMessageDigest, outboxRecipientDigest }, { companyAnswersDigestCopy }] =
    await Promise.all([import("./captureOutbox"), import("./taskLifecycleNotifications")]);
  const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(input.notice.idempotencyKey);
  const windowRef = store.collection(SITE_ANSWER_DIGESTS).doc(input.requestId);
  const window = (await tx.get(windowRef)).data();
  const open = window && Number(window.windowEndsAtMs) > nowMs && isAnswersDigestKey(input.requestId, window.digestKey);
  const digestRef = open ? store.collection(CAPTURE_OUTBOX_COLLECTION).doc(String(window!.digestKey)) : null;
  const digest = digestRef ? (await tx.get(digestRef)).data() : undefined;
  // The digest takes answers only until it is first taken up for sending.
  const joins = digestRef !== null && (!digest || (digest.status === "pending" && !Number(digest.attempts ?? 0)));
  if (!joins) {
    return () => {
      if (input.rearm) tx.set(ref, buildOutboxEntry(input.notice)); else tx.create(ref, buildOutboxEntry(input.notice));
      if (!open) tx.set(windowRef, { schemaVersion: 1, windowStartIso: new Date(nowMs).toISOString(),
        windowEndsAtMs: nowMs + SITE_ANSWER_DIGEST_WINDOW_MS, digestKey: answersDigestKey(input.requestId, nowMs) });
    };
  }
  // One line per company: its latest answer takes the place of an earlier one in the same window.
  const letter = EVENT.exec(input.eventId)?.[1];
  const answers = [...answersOf(digest).filter(answer => EVENT.exec(answer.eventId)?.[1] !== letter),
    { eventId: input.eventId, ...input.answer, letter: letter ?? null }];
  const { subject, body } = companyAnswersDigestCopy(input.url, answers);
  const atIso = new Date(nowMs).toISOString();
  return () => {
    // Kept for its key alone: what it says goes in the digest, so the row holds no address, words or link.
    tx.set(ref, { ...buildOutboxEntry({ ...input.notice, to: "", subject: "", body: "", replyTo: null }), status: "combined",
      combinedInto: digestRef!.id, toDigest: outboxRecipientDigest(input.notice.to),
      messageDigest: outboxMessageDigest(input.notice.subject, input.notice.body), detailsClearedAtIso: atIso });
    const fields = { subject, body, answerEvents: answers, answersShown: answers.map(answer => answer.eventId) };
    if (digest) tx.set(digestRef!, fields, { merge: true });
    else tx.create(digestRef!, { ...buildOutboxEntry({ idempotencyKey: digestRef!.id, requestId: input.requestId, kind: "company_answered",
      to: input.notice.to, subject, body, replyTo: input.notice.replyTo ?? null }), nextAttemptAtMs: Number(window!.windowEndsAtMs), ...fields });
  };
}

/**
 * The answers a digest carries that are true now, as their own emails would be read at dispatch; and its questions whose
 * name check has not succeeded yet (the site's page does not show them), which leave it to go as their own emails (X2-4).
 */
async function digestAnswersNow(requestId: string, row: Data, tx: Tx): Promise<{ answers: DigestAnswer[]; waiting: DigestAnswer[] }> {
  const store = db!;
  const jobRef = store.collection(JOBS).doc(requestId);
  const record = (await tx.get(jobRef)).data() ?? {};
  const [{ companyNoticeStillTrue, storedAliases }, { siteQuestionNoticeWaits }] = await Promise.all([
    import("./jobCompanies"), import("./siteReplyReminders")]);
  const aliases = storedAliases(record);
  const answers: DigestAnswer[] = [];
  const waiting: DigestAnswer[] = [];
  for (const answer of answersOf(row)) {
    const key = `${requestId}:company_answered:${answer.eventId}`;
    if (!await companyNoticeStillTrue(requestId, "company_answered", key, record, tx)) continue;
    if (answer.state === "needs_something" && await siteQuestionNoticeWaits({ kind: "company_answered", requestId, idempotencyKey: key }, tx)) {
      waiting.push(answer);
      continue;
    }
    const letter = EVENT.exec(answer.eventId)![1];
    const companyId = Object.entries(aliases).find(([, alias]) => alias === letter)?.[0];
    const introduced = companyId ? (await tx.get(jobRef.collection("introductions").doc(companyId))).exists : true;
    answers.push({ ...answer, introductionOffered: !introduced, questionOnPage: answer.questionOnPage });
  }
  return { answers, waiting };
}

/** The job link the digest was built with (its private owner link), so the words are compared and rebuilt with it. */
function linkOf(row: Pick<OutboxEntry, "body">): string | null {
  return /\nOpen your job:\n(\S+)$/.exec(String(row.body ?? ""))?.[1] ?? null;
}

/**
 * Before a digest row is taken up (outside the claim, as the job link's words are read again, `jobLinkBodyNow`): its words
 * as true now, or null to send it as it stands (nothing changed, or there is nothing left to say, which the dispatch check
 * then cancels).
 */
export async function answersDigestNow(entry: OutboxEntry): Promise<{ subject: string; body: string; extra: Data } | null> {
  if (!db || entry.kind !== "company_answered" || !isAnswersDigestKey(entry.requestId, entry.idempotencyKey)) return null;
  const url = linkOf(entry);
  if (!url) return null;
  const { companyAnswersDigestCopy } = await import("./taskLifecycleNotifications");
  // A question still waiting is not in it: it leaves the digest at dispatch (`answersDigestCheck`) and goes on its own.
  const { answers } = await db.runTransaction(tx => digestAnswersNow(entry.requestId, entry as never, tx));
  if (!answers.length) return null;
  const { subject, body } = companyAnswersDigestCopy(url, answers);
  return subject === entry.subject && body === entry.body ? null
    : { subject, body, extra: { answersShown: answers.map(answer => answer.eventId) } };
}

/**
 * At dispatch, inside the outbox's transaction: for a digest row, `current` when its words are exactly what is true now
 * (it goes), `changed` when they must be built again first (the next pass does), and `none` when nothing it carries is
 * ready and true (it is cancelled). Every other row: `not_digest`. Reads only; `leave` writes, with the row's own write
 * when it is `current` or `none` (never for `changed`): each question still waiting for its name check leaves the digest
 * and its combined row is its own email again (X2-4), with its own words, the digest's address and link, and the time it
 * was asked, so the outbox holds it as before X-2 (`siteQuestionNoticeWaits`, at most three days, never sent unread).
 */
export async function answersDigestCheck(entry: Pick<OutboxEntry, "kind" | "requestId" | "idempotencyKey" | "subject" | "body">
  & { createdAtIso?: string }, tx: Tx): Promise<{ check: "current" | "changed" | "none" | "not_digest"; leave: () => void }> {
  const nothing = () => undefined;
  if (!db || entry.kind !== "company_answered" || !isAnswersDigestKey(entry.requestId, entry.idempotencyKey)) return { check: "not_digest", leave: nothing };
  const { CAPTURE_OUTBOX_COLLECTION, buildOutboxEntry } = await import("./captureOutbox");
  const outbox = db.collection(CAPTURE_OUTBOX_COLLECTION);
  const digestRef = outbox.doc(entry.idempotencyKey);
  const row = (await tx.get(digestRef)).data();
  const { answers, waiting } = await digestAnswersNow(entry.requestId, { ...row, createdAtIso: row?.createdAtIso ?? entry.createdAtIso }, tx);
  const url = linkOf(entry);
  // Each waiting question's own row, still combined into this digest (a row told elsewhere since is not this one's).
  const questions = (await Promise.all(waiting.map(async answer => {
    const ref = outbox.doc(`${entry.requestId}:company_answered:${answer.eventId}`);
    const own = (await tx.get(ref)).data();
    return own?.status === "combined" && own.combinedInto === entry.idempotencyKey ? { answer, ref, own } : null;
  }))).filter((item): item is NonNullable<typeof item> => item !== null);
  const { buildTaskLifecycleNotification, companyAnswersDigestCopy } = await import("./taskLifecycleNotifications");
  const leave = () => {
    if (!waiting.length) return;
    const left = new Set(waiting.map(answer => answer.eventId));
    tx.set(digestRef, { answerEvents: answersOf(row).filter(answer => !left.has(answer.eventId)) }, { merge: true });
    if (!url || typeof row?.to !== "string") return;
    for (const { answer, ref, own } of questions) {
      const notice = buildTaskLifecycleNotification({ requestId: entry.requestId, milestone: "company_answered", to: row.to,
        eventId: answer.eventId, captureUrl: url, companyAnswerState: answer.state, introductionOffered: answer.introductionOffered,
        questionOnPage: answer.questionOnPage, companyName: answer.name ?? null, companyLetter: answer.letter ?? null });
      const queued = buildOutboxEntry(notice);
      // Its wait runs from when the question was asked, as its own email's did before X-2.
      tx.set(ref, { ...queued, createdAtIso: typeof own.createdAtIso === "string" ? own.createdAtIso : queued.createdAtIso,
        createdAt: own.createdAt ?? queued.createdAt });
    }
  };
  if (!answers.length || !url) return { check: "none", leave };
  const { subject, body } = companyAnswersDigestCopy(url, answers);
  return subject === entry.subject && body === entry.body ? { check: "current", leave } : { check: "changed", leave: nothing };
}
