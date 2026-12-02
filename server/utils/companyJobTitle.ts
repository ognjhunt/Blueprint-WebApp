/**
 * One title per job for deployment companies (owner-approved 2026-11-30; round 2 friction audit C2-2 and X2-6). A job was
 * named three ways: its new-job email by its summary line, the first Find jobs view (read before the brief's words were
 * screened) by its category title, and later views and its page by the job brief's short title. So a card's title changed
 * between two visits, and the email named the job differently from the page it opened.
 *
 * Which title, in one order (`companyJobTitleOf`): the job brief's short title once its words are cleared by the name
 * check (`companyBriefTitle`), else the summary line's action and item (`summaryLineTitle`), else the category title (for a
 * job with a video, the title its reading gives, `companyJobHeadline`). Each is only words already cleared for companies,
 * never the site's words unscreened.
 *
 * Settled once (`companyJobTitleToSettle`): when the job is sent to companies (`jobAutoSend.ts`), which waits a few seconds
 * for a brief still being written and for the name check over its words, the title is stored on the job
 * (`company_job_title = { schemaVersion: 1, title, source, descriptionKey, nameCheck, settledAtIso }`). Every reader then
 * reads that title (`companyJobTitle`, `companyJobTitleFor`): the new-job email and the daily digest, the Find jobs card,
 * the job page's heading and its PDF summary, the introduction email, the site's request to a company and its reminder
 * (C2-8: their subjects name the job, their first line the job and the offer), the simulation-ready email and "More
 * from this site". A title stored for another description is not read: the description changed, and the next
 * send settles the new one (the site's "Change my job description" calls it). The site's "Remove it" on the summary line
 * settles a title again when the stored one came from it (`jobSummaryLine.ts`). Until one is settled (a job listed and
 * not sent yet, or sent before this rule), readers pick in the same order from what is cleared at that read. A title
 * settled from a fallback, because the brief or its name check took longer than the send waits, gives way once to the
 * brief's title when that is cleared (`settledGivesWay`): every reader applies the same rule, so they agree at each read.
 * A title settled from the summary line stands only while the summary line read now still gives it (owner, 2026-12-01;
 * `settledSummaryTitleGone`): a stored summary the stricter check no longer keeps takes its title with it.
 *
 * Privacy (a hard stop), kept as it was: a stored title is read only while the site's identity is readable and leaves it
 * whole (`identifyingDetailsRemoved`), as every other word of the site is read again on each read; one cleared by the
 * rule-based screening alone (a described job with its name check off) is not read once the name check is on. The
 * withdrawal notice keeps its closed category title (`withdrawalCompanyNotice.ts`): it goes after the site withdrew.
 */
import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { REMOVED, identifyingDetailsRemoved, type KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { isJobSummaryFields, type JobSummaryFields } from "../../client/src/lib/jobSummaryLine";
import { jobHeadline, summaryLineTitle } from "../../client/src/lib/companyJobPage";
import { jobTitleForDisplay } from "../../client/src/types/taskBrowse";
import { logger } from "../logger";
import type { Screenings } from "./freeTextScreening";

export const COMPANY_JOB_TITLE_FIELD = "company_job_title";
export type CompanyJobTitleSource = "brief" | "summary" | "category";
export type StoredCompanyJobTitle = { schemaVersion: 1; title: string; source: CompanyJobTitleSource; descriptionKey: string;
  /** Cleared by the model name check (true), or by the rule-based screening alone (a described job with the check off). */
  nameCheck: boolean; settledAtIso: string };
/** What a reader has cleared for companies at this read, each null while it is not. */
export type CompanyJobTitleWords = { briefTitle: string | null; summaryLine: JobSummaryFields | null | undefined; categoryTitle: string };

/** How long the send waits, at most, for each of a brief being written, the name check and the summary line. */
export const TITLE_SETTLE_WAIT_MS = 5_000;
const JOB_ID = /^[A-Za-z0-9_-]{1,200}$/;

/** The one order: the brief's title once cleared, else the summary line's action and item, else the category title. */
export function companyJobTitleOf(words: CompanyJobTitleWords): { title: string; source: CompanyJobTitleSource } {
  if (words.briefTitle?.trim()) return { title: words.briefTitle.trim(), source: "brief" };
  if (isJobSummaryFields(words.summaryLine)) return { title: summaryLineTitle(words.summaryLine), source: "summary" };
  return { title: words.categoryTitle, source: "category" };
}

/** The digest of the job's description as stored (the brief's summary): a title is settled for one description. */
export function jobDescriptionKey(brief: { summary?: unknown } | null | undefined): string {
  return createHash("sha256").update(`company-job-title.v1\n${String(brief?.summary ?? "").trim()}`).digest("hex");
}

function storedOf(record: Record<string, any> | null | undefined): StoredCompanyJobTitle | null {
  const stored = record?.[COMPANY_JOB_TITLE_FIELD];
  return stored && stored.schemaVersion === 1 && typeof stored.title === "string" && stored.title.trim()
    && ["brief", "summary", "category"].includes(stored.source) && typeof stored.descriptionKey === "string"
    ? stored as StoredCompanyJobTitle : null;
}

/**
 * The title settled for the job, or null: none stored, stored for another description, cleared by the rules alone while
 * the name check is on now (`nameCheck`), or one the site's identity as the record holds it now would change.
 */
export function settledCompanyJobTitle(record: Record<string, any> | null | undefined, brief: { summary?: unknown } | null | undefined,
  known: KnownSiteIdentity | null, nameCheck: boolean): string | null {
  const stored = storedOf(record);
  if (!stored || !known || stored.descriptionKey !== jobDescriptionKey(brief) || (nameCheck && !stored.nameCheck)) return null;
  const title = stored.title.trim();
  return title.includes(REMOVED) || identifyingDetailsRemoved(title, known) ? null : title;
}

/**
 * Whether a settled title gives way to the job brief's title cleared since (a review of PR #1491, core journey): a title
 * settled from a fallback (the summary line or the category title, when the brief or its name check took longer than the
 * send waits) is not final. Once the brief's title is cleared for companies every reader takes it, the same rule in each,
 * so the title changes at most once, from the fallback to the brief's, and all of them agree at every read.
 */
function settledGivesWay(record: Record<string, any> | null | undefined, briefTitle: string | null | undefined): boolean {
  return storedOf(record)?.source !== "brief" && Boolean(briefTitle?.trim());
}

/**
 * Whether a title settled from the summary line no longer stands (owner, 2026-12-01: chips such as "warehouse floors every
 * night after the" on the cards). Every read checks the stored summary line again with the stricter rules
 * (`jobSummaryCheck`), so a summary whose action or item is no label is gone at once, and the title made from them goes
 * with it: such a title stands only while the summary line read now gives the same title (`summaryTitleNow`: that
 * summary line's title, or null when there is none). Every reader applies it, so they agree at each read.
 */
function settledSummaryTitleGone(record: Record<string, any> | null | undefined, settled: string, summaryTitleNow: string | null): boolean {
  return storedOf(record)?.source === "summary" && summaryTitleNow !== settled;
}

/** The title a company reads: the settled one (or the brief's cleared since a fallback), else the one order now. */
export function companyJobTitle(record: Record<string, any> | null | undefined, brief: { summary?: unknown } | null | undefined,
  known: KnownSiteIdentity | null, nameCheck: boolean, words: CompanyJobTitleWords): string {
  const settled = settledCompanyJobTitle(record, brief, known, nameCheck);
  if (settled && settledGivesWay(record, words.briefTitle)) return words.briefTitle!.trim();
  // A summary line not read here (undefined) leaves a settled title as it is.
  if (settled && words.summaryLine !== undefined && settledSummaryTitleGone(record, settled,
    isJobSummaryFields(words.summaryLine) ? summaryLineTitle(words.summaryLine) : null)) return companyJobTitleOf(words).title;
  return settled ?? companyJobTitleOf(words).title;
}

type Loaded = { record: Record<string, any>; brief: Record<string, any> | undefined; known: KnownSiteIdentity | null;
  details: { title: string; taskFamily: string }; described: boolean; nameCheck: boolean;
  /** An older job listed as its card only (`olderJobCard.ts`): its title is the category title, and nothing is started. */
  card: boolean };

/** The job as a company may read it (an internal test job as Blueprint's internal test company does), or null. */
async function loadForTitle(requestId: string): Promise<Loaded | null> {
  if (!db || !JOB_ID.test(requestId)) return null;
  const [{ loadCompanyJobAccess }, { knownSiteIdentity }, { describedJobModelScreening }, { isInternalTestJob }] = await Promise.all([
    import("./teamJobAccess"), import("./siteIdentity"), import("./describedJob"), import("./internalTestJob")]);
  const stored = (await db.collection("inboundRequests").doc(requestId).get()).data() ?? null;
  if (!stored) return null;
  const { record, access, brief } = await loadCompanyJobAccess(requestId, stored, undefined,
    isInternalTestJob(stored) ? { internalTestCompany: true } : {});
  if (!record || !access.listed) return null;
  const described = "described" in access && access.described === true;
  return { record, brief, known: await knownSiteIdentity(record).catch(() => null), details: access.details, described,
    nameCheck: !described || describedJobModelScreening(), card: "card" in access && access.card === true };
}

/**
 * The title in the one order from what is cleared now. With `waitMs`, as the send reads it: a brief still being written
 * is waited for, and the name check over the job's words and the summary line are started and waited for, each at most
 * `waitMs`. Without, nothing is started or waited for.
 */
async function titleNow(requestId: string, loaded: Loaded, waitMs: number): Promise<{ title: string; source: CompanyJobTitleSource }> {
  // A card: the category title, as its page and its Find jobs card name it; no brief, no summary line, nothing spent.
  if (loaded.card) return { title: jobHeadline({ kind: null, object: null, actions: [], taskFamily: loaded.details.taskFamily,
    fallback: jobTitleForDisplay(loaded.details.title) }), source: "category" };
  const [{ companyBriefTitle, companyJobHeadline, siteSentenceForCompany, siteSentenceSource }, { describedJobWordsForCompany },
    { loadScreenings, screenAndWait, NOTHING_SCREENED }, { ensureJobBrief, jobBriefOfRecord, jobBriefPending },
    { readSummaryLine, summaryLineForNewJob }] = await Promise.all([import("./companyJobPage"), import("./describedJob"),
    import("./freeTextScreening"), import("./jobBrief"), import("./jobSummaryLine")]);
  const { brief, known, details, described, nameCheck } = loaded;
  let record = loaded.record;
  if (waitMs > 0 && await jobBriefPending(record, brief)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([ensureJobBrief(requestId), new Promise(resolve => { timer = setTimeout(resolve, waitMs); timer.unref?.(); })]);
    if (timer) clearTimeout(timer);
    record = (await db!.collection("inboundRequests").doc(requestId).get()).data() ?? record;
  }
  const jobBrief = jobBriefOfRecord(record, brief).current;
  const fallback = jobTitleForDisplay(details.title);
  // A described job's page reads no video reading for its title: the category title, as its card and page always have.
  const category = (screenings: Screenings) => described
    ? jobHeadline({ kind: null, object: null, actions: [], taskFamily: details.taskFamily, fallback })
    : companyJobHeadline(record, details.taskFamily, fallback, known, screenings);
  const read = (screenings: Screenings) => ({
    briefTitle: companyBriefTitle(jobBrief, known, screenings, !nameCheck), categoryTitle: category(screenings),
    sentence: nameCheck ? siteSentenceForCompany(brief, known, screenings) : describedJobWordsForCompany(siteSentenceSource(brief), known) });
  let screenings = nameCheck ? await loadScreenings(requestId) : NOTHING_SCREENED();
  let words = read(screenings);
  if (nameCheck && waitMs > 0 && screenings.missing.length && await screenAndWait(requestId, screenings.missing, waitMs)) {
    screenings = await loadScreenings(requestId);
    words = read(screenings);
  }
  // The summary line: at the send it is made now, as before, so the job's chips are ready on its first read; otherwise
  // read only when the brief's title does not name the job.
  const summaryLine = !words.sentence || !known ? null : waitMs > 0 ? await summaryLineForNewJob(requestId, waitMs)
    : words.briefTitle ? null
    : (await readSummaryLine(requestId, words.sentence, { start: false, known, siteSentence: siteSentenceSource(brief) }))?.fields ?? null;
  return companyJobTitleOf({ ...words, summaryLine });
}

/** A title to settle: the one to use, the entry to store (null while the stored one is current) and the stored one seen. */
export type CompanyJobTitleSettling = { title: string; entry: StoredCompanyJobTitle | null; seen: string | null };

/**
 * The job's title to settle (see the header), read outside any transaction: the stored one while it is current; else the
 * one order now, waiting as the send does (`waitMs`), as an entry for the caller's transaction to store
 * (`storeSettledCompanyJobTitle`), so a send that fails stores nothing. `replace`: a stored title from that source is
 * settled again (the site removed the summary line it came from). Null for a job no company can read, or whose site's
 * identity cannot be read now. Never throws.
 */
export async function companyJobTitleToSettle(requestId: string,
  options: { waitMs?: number; replace?: CompanyJobTitleSource } = {}): Promise<CompanyJobTitleSettling | null> {
  try {
    const loaded = await loadForTitle(requestId);
    if (!loaded || !loaded.known) return null;
    const stored = storedOf(loaded.record);
    const seen = stored?.settledAtIso ?? null;
    const current = settledCompanyJobTitle(loaded.record, loaded.brief, loaded.known, loaded.nameCheck);
    if (current && stored?.source !== options.replace && stored?.source === "brief") return { title: current, entry: null, seen };
    const picked = await titleNow(requestId, loaded, options.waitMs ?? TITLE_SETTLE_WAIT_MS);
    // A settled fallback stays as it is unless the brief's title is cleared now (`settledGivesWay`): it never moves
    // between the summary line and the category title, except that one settled from a summary line that no longer
    // stands goes (`settledSummaryTitleGone`).
    if (current && stored?.source !== options.replace && picked.source !== "brief"
      && !settledSummaryTitleGone(loaded.record, current, picked.source === "summary" ? picked.title : null))
      return { title: current, entry: null, seen };
    return { title: picked.title, seen, entry: { schemaVersion: 1, ...picked, descriptionKey: jobDescriptionKey(loaded.brief),
      nameCheck: loaded.nameCheck, settledAtIso: new Date().toISOString() } };
  } catch (error) {
    logger.warn({ err: error, requestId }, "The job's title for companies could not be settled; readers pick it as they read");
    return null;
  }
}

/**
 * In the caller's transaction, after its reads (`record` as it read the job): store the settling's entry, unless another
 * settle stored a title for the same description since it was read, which then stands. Returns the title to use.
 */
export function storeSettledCompanyJobTitle(tx: FirebaseFirestore.Transaction, ref: FirebaseFirestore.DocumentReference,
  record: Record<string, any> | null | undefined, settling: CompanyJobTitleSettling): string {
  if (!settling.entry) return settling.title;
  const stored = storedOf(record);
  if (stored && (stored.settledAtIso ?? null) !== settling.seen && stored.descriptionKey === settling.entry.descriptionKey
    && stored.nameCheck === settling.entry.nameCheck) return stored.title.trim();
  tx.set(ref, { [COMPANY_JOB_TITLE_FIELD]: settling.entry }, { mergeFields: [COMPANY_JOB_TITLE_FIELD] });
  return settling.entry.title;
}

/** Settle the job's title in a transaction of its own (the site's "Remove it" on the summary line). Never throws. */
export async function settleCompanyJobTitle(requestId: string,
  options: { waitMs?: number; replace?: CompanyJobTitleSource } = {}): Promise<string | null> {
  const settling = await companyJobTitleToSettle(requestId, options);
  if (!settling?.entry || !db) return settling?.title ?? null;
  const store = db;
  const ref = store.collection("inboundRequests").doc(requestId);
  try {
    return await store.runTransaction(async tx => storeSettledCompanyJobTitle(tx, ref, (await tx.get(ref)).data(), settling));
  } catch (error) {
    logger.warn({ err: error, requestId }, "The job's title for companies could not be stored; readers pick it as they read");
    return null;
  }
}

/**
 * The job's title as a company reads it, for an email about one job (the request, reminder, introduction and
 * simulation-ready emails, the daily digest as it goes, "More from this site"): the settled title, else the one order
 * over what is cleared now, starting nothing. Null for a job no company can read. Never throws.
 */
export async function companyJobTitleFor(requestId: string): Promise<string | null> {
  try {
    const loaded = await loadForTitle(requestId);
    if (!loaded) return null;
    const settled = settledCompanyJobTitle(loaded.record, loaded.brief, loaded.known, loaded.nameCheck);
    if (settled && storedOf(loaded.record)?.source === "brief") return settled;
    const now = await titleNow(requestId, loaded, 0);
    if (settled && settledSummaryTitleGone(loaded.record, settled, now.source === "summary" ? now.title : null)) return now.title;
    return settled && now.source !== "brief" ? settled : now.title;
  } catch (error) {
    logger.warn({ err: error, requestId }, "Could not read the job's title for companies");
    return null;
  }
}
