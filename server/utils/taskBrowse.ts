import { createHmac } from "node:crypto";
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { sharedOpenNowScan, refreshSharedOpenNowScan } from "./openNowDemand";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import type { InboundRequest } from "../types/inbound-request";
import { jobTitleForDisplay, type LibraryJobStage, type PublicLiveJob, type TaskBrowseCard, type TaskCardDetail } from "../../client/src/types/taskBrowse";
export type { PublicLiveJob } from "../../client/src/types/taskBrowse";
import { jobCardAnswerShared, loadJobCardAnswerHeadline } from "./jobCardAnswer";
import { listedAsCardOnly, loadCompanyJobAccess, taskThumbnailUrl, teamJobAccess, thumbnailSourceOf, type TeamJobAccess,
  type TeamJobAccessContext } from "./teamJobAccess";
import { JOB_SHARED_LISTING_VERSION } from "./taskListingDetails";
import { companyBriefTitle, companyFitSummary, companyJobHeadline, companyPlaceOf, companyStateOf, countryOf, knownSiteIdentity, siteSentenceForCompany,
  siteSentenceSource, summaryLineForCompany } from "./companyJobPage";
import { readJobFacts } from "./jobFacts";
import { cardKeyFacts, jobHeadline, publicJobKind, rateInWords } from "../../client/src/lib/companyJobPage";
import { robotPreferenceOf } from "../../client/src/lib/robotPreference";
import { openToOf } from "../../client/src/lib/openTo";
import { jobDatesOf } from "./jobDates";
import { companyJobTitle } from "./companyJobTitle";
import { KINDS_OF_JOB_TYPE, type JobFactKey } from "../../client/src/lib/jobFacts";
import type { FitSummaryRow } from "../../client/src/lib/companyJobPage";
import { jobReadingOf } from "./siteRobotFit";
import { siteWalkthroughIdentity } from "./siteWalkthrough";
import { storedCompanySimulation } from "./websiteCompanySimulation";
import { loadScreenings, NOTHING_SCREENED, screenAndWait, screenInBackground, type Screenings } from "./freeTextScreening";
import { siteGroupsForList } from "./sitePoster";
import { companyValidatedFacts } from "./jobValidated";
import type { OpenNowRow } from "./openNowDemand";

/**
 * The job card approved deployment companies see in the library: category title and stage (the site's sentence is added
 * in `libraryCard`). Whether it appears is
 * `teamJobAccess`. Pass the access `loadCompanyJobAccess` decided (the whole E2 rule), or a context; without either,
 * the two checks that live outside the record are skipped (see `teamJobAccess`).
 */
export function projectTaskBrowseCard(id: string, record: InboundRequest, decided?: TeamJobAccess | TeamJobAccessContext): TaskBrowseCard | null {
  const access = decided && "listed" in decided ? decided : teamJobAccess(record, decided as TeamJobAccessContext | undefined);
  if (!access.listed) return null;
  const raw = record as unknown as Record<string, any>;
  // While simulation is switched off (owner, 2026-12-24) a listed job with its video is finished, with no package.
  const ready = access.evaluationAvailable || !simulationOn() && access.reason === "simulation_not_ready";
  const captured = Boolean(raw.capture_privacy_screen?.screened_at_iso || raw.capture_coverage
    || record.pipeline?.artifacts?.worldlabs_world_manifest_uri);
  // No price, not even 0: no price is stated anywhere (owner, 2026-11-12). The card's old `costUsd` went on 2026-11-19.
  // An older job listed as its card only (`olderJobCard.ts`): no thumbnail (a frame of footage), and marked as a card.
  const card = listedAsCardOnly(access);
  const thumbnailUrl = card ? null : taskThumbnailUrl(id, record);
  return { ...access.details, id, stage: ready ? "ready" : captured && !card ? "preparing" : "capture",
    evaluationAvailable: ready,
    publishedAtIso: raw.public_task_listing.approvedAtIso, jobUrl: `/jobs/${encodeURIComponent(id)}`,
    thumbnailUrl,
    ...(thumbnailUrl ? { thumbnailSource: thumbnailSourceOf(record) } : {}),
    ...("described" in access && access.described ? { described: true as const } : {}),
    ...(card ? { card: true as const } : {}) };
}

/** Recorded endings after which no simulation is built for the job: everything but a hold. */
const NO_SIMULATION_ENDINGS: ReadonlySet<string> = new Set(["preparation_failed", "scene_stopped", "simulation_stopped",
  "spending_cap_reached", "not_processed_in_time", "no_grant", "window_expired", "authority_ended", "job_ended",
  "window_ended_during_test", "robot_fit_only", "unsized", "no_ai_robot_scored", "run_ended"]);

/**
 * Where a listed job's simulation stands, from its real state: the stored recording, the Pipeline's rebuilt scene and
 * the job's outlook (one decision for the job page, the emails and this label). Null whenever any read is uncertain
 * or the state is one of the endings no label describes, so the card shows nothing rather than something untrue.
 */
export async function libraryJobStage(id: string, record: Record<string, any>): Promise<LibraryJobStage | null> {
  try {
    if (simulationOn() && record?.pipeline?.artifacts?.worldlabs_world_manifest_uri) return "simulation_built";
    const [{ siteWalkthroughIdentity, savedWalkthrough }, { loadJobOutlookDecision }] = await Promise.all([
      import("./siteWalkthrough"), import("./jobOutlook")]);
    const walkthrough = await savedWalkthrough(siteWalkthroughIdentity(id, record));
    if (!walkthrough) return null;
    if (!walkthrough.received) return "no_video";
    // Switched off (owner, 2026-12-24): a job with a video has no stage to label.
    if (!simulationOn()) return null;
    const decision = await loadJobOutlookDecision(id);
    if (!decision.certain) return null;
    const { phase } = decision.outlook;
    if (phase === "simulation_ready") return "simulation_built";
    // A job whose simulation waits for a company to ask (owner, 2026-11-28), and one for which none can be asked now.
    if (phase === "building" && decision.outlook.reason === "simulation_on_request") return "simulation_on_request";
    if (phase === "building" && decision.outlook.reason === "simulation_not_built") return "no_simulation";
    // Started from a video the site has since replaced, and none from the new one: no label is true of it.
    if (phase === "building" && decision.outlook.reason === "simulation_from_earlier_video") return null;
    if (phase === "building") return "simulation_building";
    if (phase === "reading" || phase === "waiting_on_site") return "video_received";
    // A recorded ending after which nothing more is built; a hold (which may resume) keeps no label.
    if (phase === "no_test" && decision.outlook.reason && NO_SIMULATION_ENDINGS.has(decision.outlook.reason)) return "no_simulation";
    return null;
  } catch {
    return null;
  }
}

/**
 * The job's brief while it was written from what the record holds now, for its title (`companyBriefTitle`) and its At a
 * glance rows (`companyFitSummary`), with the estimates and the sentence those rows read; an empty brief otherwise.
 */
async function currentJobBrief(record: Record<string, any>, brief: FirebaseFirestore.DocumentData | undefined) {
  const { jobBriefOfRecord } = await import("./jobBrief");
  try { const { current, estimates, sentence } = jobBriefOfRecord(record, brief); return { current, estimates, sentence }; }
  catch { return { current: null, estimates: null, sentence: "" }; }
}

/** The card's key facts: picked from exactly the At a glance rows the job's page shows (`companyFitSummary`), never the object row. */
function keyFactsOf(rows: Parameters<typeof cardKeyFacts>[0]) {
  const facts = cardKeyFacts(rows);
  return facts.length ? { keyFacts: facts } : {};
}

async function libraryCard(card: TaskBrowseCard, record: Record<string, any>,
  session?: FirebaseFirestore.DocumentData, brief?: FirebaseFirestore.DocumentData,
  /** How long one card's own read waits for a model pass its sentence still needs; the whole list waits for none. */
  screeningWaitMs = 0): Promise<TaskBrowseCard> {
  const { captureId } = siteWalkthroughIdentity(card.id, record);
  // An older job listed as its card only (owner, 2026-12-02; `olderJobCard.ts`): its name-screened sentence, its kind and
  // the country, as its page reads them; nothing else of it, and nothing started for it but that name check.
  if (card.card) {
    const [country, known, { describedJobModelScreening, describedJobWordsForCompany }, { siteSentenceSource }] = await Promise.all([
      companyPlaceOf(record), knownSiteIdentity(record).catch(() => null), import("./describedJob"), import("./companyJobPage")]);
    let sentence: string;
    if (!describedJobModelScreening()) sentence = describedJobWordsForCompany(siteSentenceSource(brief), known);
    else {
      const screenings = await loadScreenings(card.id);
      sentence = siteSentenceForCompany(brief, known, screenings);
      if (screenings.missing.length && screeningWaitMs > 0) {
        if (await screenAndWait(card.id, screenings.missing, screeningWaitMs)) sentence = siteSentenceForCompany(brief, known, await loadScreenings(card.id));
      } else screenInBackground(card.id, screenings.missing);
    }
    return { ...card, region: country || "", sentence, simulationStage: "no_video", simulationDownloadAvailable: false, hasVideo: false,
      headline: jobHeadline({ kind: null, object: null, actions: [], taskFamily: card.taskFamily, fallback: jobTitleForDisplay(card.title) }),
      headlineFacts: [] };
  }
  // A described job (owner, 2026-11-29): no video yet; its words as its page reads them (`describedJob.ts`).
  if (card.described) {
    const [country, known, { describedJobModelScreening, describedJobWordsForCompany }, { siteSentenceSource }, jobBrief] = await Promise.all([
      companyPlaceOf(record), knownSiteIdentity(record).catch(() => null), import("./describedJob"), import("./companyJobPage"), currentJobBrief(record, brief)]);
    let sentence: string, briefTitle: string | null;
    // The name check off: the deterministic screening alone. On (the default): the sentence as a video job's card reads
    // it, empty until the model pass over it has succeeded, which starts now. The brief's title goes the same way.
    // The At a glance rows as the job's page reads them (`loadDescribedCompanyJobPage`), for the card's key facts.
    const fitInput = { jobBrief: jobBrief.current, estimates: null, sentence: jobBrief.sentence, facts: readJobFacts(record),
      taskFamily: card.taskFamily, reading: null, estimated: new Set<JobFactKey>(), robotKinds: robotPreferenceOf(record),
      dates: jobDatesOf(record), openTo: openToOf(record) };
    let fit: FitSummaryRow[];
    if (!describedJobModelScreening()) {
      sentence = describedJobWordsForCompany(siteSentenceSource(brief), known);
      briefTitle = companyBriefTitle(jobBrief.current, known, NOTHING_SCREENED(), true);
      fit = companyFitSummary(fitInput, known, NOTHING_SCREENED(), true);
    } else {
      const read = (results: Screenings) => ({ sentence: siteSentenceForCompany(brief, known, results),
        title: companyBriefTitle(jobBrief.current, known, results), fit: companyFitSummary(fitInput, known, results) });
      const screenings = await loadScreenings(card.id);
      let words = read(screenings);
      if (screenings.missing.length && screeningWaitMs > 0) {
        if (await screenAndWait(card.id, screenings.missing, screeningWaitMs)) words = read(await loadScreenings(card.id));
      } else screenInBackground(card.id, screenings.missing);
      ({ sentence, title: briefTitle, fit } = words);
    }
    const summaryLine = await summaryLineForCompany(card.id, sentence, known, siteSentenceSource(brief));
    return { ...card, region: card.region || country || "", sentence, ...(summaryLine ? { summaryLine } : {}),
      // The drawing the job's current brief chose for its picture, when it kept one (`jobDrawings.ts`).
      ...(jobBrief?.current?.drawing ? { drawing: jobBrief.current.drawing } : {}),
      simulationStage: "no_video", simulationDownloadAvailable: false, hasVideo: false,
      // The "Validated" line (owner-approved, 2026-11-30): only what the job's page shows, or its listing says.
      validated: companyValidatedFacts(record, { described: true, taskFamily: card.taskFamily, reading: null, video: false }),
      // The job's one title for companies (C2-2, X2-6; `companyJobTitle.ts`): the one settled when it was sent, else the
      // brief's title once screened, else its summary line, else the category title.
      headline: companyJobTitle(record, brief, known, describedJobModelScreening(), { briefTitle, summaryLine,
        categoryTitle: jobTitleForDisplay(card.title) }),
      headlineFacts: rateInWords(readJobFacts(record)), ...keyFactsOf(fit) };
  }
  const simulationDownloadAvailable = simulationOn() && Boolean(storedCompanySimulation(session, captureId));
  const [country, simulationStage, known, screenings, jobBrief] = await Promise.all([
    companyPlaceOf(record),
    simulationDownloadAvailable ? "simulation_built" as const : libraryJobStage(card.id, record),
    knownSiteIdentity(record).catch(() => null),
    loadScreenings(card.id),
    currentJobBrief(record, brief),
  ]);
  // The site's sentence, the brief's title and the title from the video reading (its object name), each only once the
  // model pass over it has succeeded (`siteWordsForCompany`, `companyBriefTitle`, `companyJobHeadline`); else it starts now.
  // The At a glance rows as the job's page reads them (`loadCompanyJobPage`), with no object row (the card's title names
  // it), for the card's key facts.
  const reading = jobReadingOf(record);
  const fitInput = { jobBrief: jobBrief.current, estimates: jobBrief.estimates, sentence: jobBrief.sentence, facts: readJobFacts(record),
    taskFamily: card.taskFamily, reading: reading ? { ...reading, object: null, others: [] } : null, estimated: new Set<JobFactKey>(),
    robotKinds: robotPreferenceOf(record), dates: jobDatesOf(record), openTo: openToOf(record) };
  const read = (results: typeof screenings) => ({ sentence: siteSentenceForCompany(brief, known, results),
    briefTitle: companyBriefTitle(jobBrief.current, known, results),
    categoryTitle: companyJobHeadline(record, card.taskFamily, jobTitleForDisplay(card.title), known, results),
    fit: companyFitSummary(fitInput, known, results) });
  let words = read(screenings);
  if (screenings.missing.length && screeningWaitMs > 0) {
    if (await screenAndWait(card.id, screenings.missing, screeningWaitMs)) words = read(await loadScreenings(card.id));
  } else screenInBackground(card.id, screenings.missing);
  // The country, with the state or city only as the accepted statement allows (`companyPlaceOf`): never the site's name or address.
  // The title and how often the job runs, as its page leads with them, like a load post.
  // The job's summary line, picked from exactly the sentence the card shows (`jobSummaryLine.ts`); none: nothing.
  const summaryLine = await summaryLineForCompany(card.id, words.sentence, known, siteSentenceSource(brief));
  return { ...card, region: card.region || country || "", sentence: words.sentence, ...(summaryLine ? { summaryLine } : {}), simulationStage,
    simulationDownloadAvailable, hasVideo: true, ...(jobBrief?.current?.drawing ? { drawing: jobBrief.current.drawing } : {}),
    // The job's one title for companies (C2-2, X2-6; `companyJobTitle.ts`), as the described card's.
    headline: companyJobTitle(record, brief, known, true, { briefTitle: words.briefTitle, summaryLine, categoryTitle: words.categoryTitle }),
    headlineFacts: rateInWords(readJobFacts(record)), ...keyFactsOf(words.fit),
    validated: companyValidatedFacts(record, { described: false, taskFamily: card.taskFamily, reading, video: true }) };
}

/**
 * `withAnswerHeadlines` adds the answer's headline to a card whose site chose to share its answer and whose
 * current listing consent still names it (`jobCardAnswerShared`). No answer is composed for any other card.
 */
export async function listTaskBrowseCards(options: { withAnswerHeadlines?: boolean;
  /** A signed-in company: each card says whether its published offer (read once by the caller) fits, and what passed. */
  offerMarks?: { companyId: string; offers: readonly import("./companyOffers").OfferForFit[];
    /** The company's own job preferences (2026-12-14): a job that matches them with nothing passed is `new` on its home too. */
    preferences?: import("../../client/src/lib/jobPreferences").JobPreferences | null };
  /** A signed-in company: each card of a site with other listed jobs carries that site's reference for this company and
   * the count (`siteGroupsForList`), from the list's own records. */
  siteGroups?: { companyId: string } } = {}): Promise<TaskBrowseCard[]> {
  if (!db) throw new Error("Task library unavailable");
  // Only jobs shared under the current listing record can be listed (E2); older cards are not read at all. Every such
  // job is read (no cap), and the list is put in one order below: newest shared first, then by id.
  const snapshot = await db.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).get();
  const listedRecords: Array<{ id: string; record: Record<string, any> }> = [];
  const cards = await Promise.all(snapshot.docs.map(async (doc): Promise<TaskBrowseCard | null> => {
    const record = doc.data() as InboundRequest;
    const { access, session, brief } = await loadCompanyJobAccess(doc.id, record);
    const listed = projectTaskBrowseCard(doc.id, record, access);
    if (!listed) return null;
    // A card is never grouped with its site's other jobs (`olderJobCard.ts`).
    if (!listed.card) listedRecords.push({ id: doc.id, record: record as unknown as Record<string, any> });
    const marks = options.offerMarks;
    const [card, headline, offerMarks] = await Promise.all([libraryCard(listed, record, session, brief),
      options.withAnswerHeadlines && jobCardAnswerShared(record) ? loadJobCardAnswerHeadline(doc.id, record) : null,
      marks ? import("./pilotOffers").then(({ companyListMarks }) => companyListMarks(doc.id, marks.companyId,
        record as unknown as Record<string, any>, listed.taskFamily, marks.offers))
        .then(async found => marks.preferences ? { ...found, ...await import("./jobPreferences").then(({ preferenceStanding }) =>
          preferenceStanding(record as unknown as Record<string, any>, listed.taskFamily, found, marks.preferences!)) } : found)
        .catch(() => ({})) : {}]);
    return { ...card, ...offerMarks, ...(headline ? { answerHeadline: headline } : {}) };
  }));
  // Only listed cards are grouped, so a job a company could not open is never counted (`sitePoster.ts`).
  const groups = options.siteGroups ? siteGroupsForList(listedRecords, options.siteGroups.companyId) : null;
  return cards.filter((card): card is TaskBrowseCard => card !== null)
    .map(card => { const group = groups?.get(card.id); return group ? { ...card, ...group } : card; })
    .sort((a, b) => b.publishedAtIso.localeCompare(a.publishedAtIso) || a.id.localeCompare(b.id));
}

/**
 * The live jobs as anyone sees them on /jobs (owner, 2026-11-23: let deployment companies see that real jobs exist
 * before they apply). Exactly the jobs approved companies see (`teamJobAccess`), each with only what Fullshift itself
 * derives: its kind from the fixed categories, the country, the day it was shared and whether its simulation is ready.
 * Never the site's words, its state or city, its video, an answer or the job's id: each site agreed to share its job
 * only with deployment companies Fullshift has approved.
 */
/**
 * A live job's public reference: an HMAC of its id, never the id itself, so the public list names no job a company
 * could look up elsewhere. The row opens `/jobs/<ref>`; the job page resolves it to the job only for an approved company
 * (`resolvePublicLiveJobRef`), and a visitor who is not signed in is asked to apply and comes back to the same address.
 * Null when no signing secret is configured: the row is then shown without a link.
 */
export const PUBLIC_LIVE_JOB_REF = /^l-[a-f0-9]{32}$/;
export function publicLiveJobRef(id: string): string | null {
  const secret = String(process.env.TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET || "").trim();
  return secret ? `l-${createHmac("sha256", secret).update(`public-live-job:${id}`).digest("hex").slice(0, 32)}` : null;
}

/** The job a public reference names, while it is still listed; null otherwise. Read for an approved company only. */
export async function resolvePublicLiveJobRef(ref: string): Promise<string | null> {
  if (!db || !PUBLIC_LIVE_JOB_REF.test(ref)) return null;
  // Ids only: the reference is a hash of the id. The job's page reads the record it needs and checks access on it.
  const snapshot = await db.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).select().get();
  const match = snapshot.docs.find(doc => publicLiveJobRef(doc.id) === ref);
  return match ? match.id : null;
}

export async function listPublicLiveJobs(): Promise<PublicLiveJob[]> {
  if (!db) throw new Error("Task library unavailable");
  const snapshot = await db.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).get();
  const jobs = await Promise.all(snapshot.docs.map(async (doc): Promise<PublicLiveJob | null> => {
    const record = doc.data() as InboundRequest;
    const { access, session } = await loadCompanyJobAccess(doc.id, record);
    const listed = projectTaskBrowseCard(doc.id, record, access);
    // A card's site agreed to show it to approved companies only, never on a public page (`olderJobCard.ts`).
    if (!listed || listed.card || !/^\d{4}-\d{2}-\d{2}/.test(String(listed.publishedAtIso ?? ""))) return null;
    const raw = record as unknown as Record<string, any>;
    const { captureId } = siteWalkthroughIdentity(doc.id, raw);
    // The video reading's kind of job where the keyword category says less (owner, 2026-11-23): fixed words only.
    const { kind, kindKey } = publicJobKind({ taskFamily: listed.taskFamily, categoryTitle: jobTitleForDisplay(listed.title),
      readerKind: jobReadingOf(raw)?.kind ?? null, categoryKinds: KINDS_OF_JOB_TYPE[listed.taskFamily] });
    const ref = publicLiveJobRef(doc.id);
    return { ...(ref ? { ref } : {}), kind, kindKey, country: await countryOf(raw).catch(() => null),
      postedOn: listed.publishedAtIso.slice(0, 10), simulationReady: simulationOn() && Boolean(storedCompanySimulation(session, captureId)) };
  }));
  return jobs.filter((job): job is PublicLiveJob => job !== null)
    .sort((a, b) => b.postedOn.localeCompare(a.postedOn) || a.kind.localeCompare(b.kind));
}

/**
 * The jobs behind "Open now" on /jobs (`openNowDemand.ts`): exactly the jobs `listPublicLiveJobs` lists (`teamJobAccess`,
 * so never an internal test job, a withdrawn job or a card), each reduced to its kind and its US state code. Used only to
 * be counted: the rows never leave the server.
 */
export async function listOpenNowRows(options: { shared?: boolean } = {}): Promise<OpenNowRow[]> {
  const { atMs, entries } = options.shared ? await sharedOpenNowEntries() : await readOpenNow();
  // When the jobs were read, for the counts' own ten minutes (`cachedOpenNowDemand`); not one of the rows.
  return Object.defineProperty(entries.map(entry => entry.row), "readAtMs", { value: atMs });
}

/** The listed jobs as "Open now" and the public pages' count share them (`sharedOpenNowScan`). */
export const sharedOpenNowEntries = () => sharedOpenNowScan(readOpenNow);
export const refreshOpenNowEntries = () => refreshSharedOpenNowScan(readOpenNow);
async function readOpenNow() {
  return { atMs: Date.now(), entries: await listOpenNowEntries() };
}

/**
 * The same jobs as `listOpenNowRows`, each with its id. The id stays on the server: it is only for telling which of these
 * jobs have a public page (`moreForApprovedCompanies`), never sent to a reader.
 */
export async function listOpenNowEntries(): Promise<Array<{ id: string; row: OpenNowRow }>> {
  if (!db) throw new Error("Task library unavailable");
  const snapshot = await db.collection("inboundRequests")
    .where("public_task_listing.consentVersion", "==", JOB_SHARED_LISTING_VERSION).get();
  const entries = await Promise.all(snapshot.docs.map(async (doc): Promise<{ id: string; row: OpenNowRow } | null> => {
    const record = doc.data() as InboundRequest;
    const { access } = await loadCompanyJobAccess(doc.id, record);
    const listed = projectTaskBrowseCard(doc.id, record, access);
    if (!listed || listed.card || !/^\d{4}-\d{2}-\d{2}/.test(String(listed.publishedAtIso ?? ""))) return null;
    const raw = record as unknown as Record<string, any>;
    // Only jobs in the United States are counted: the state is read under the place rule companies see (`companyStateOf`).
    if (await countryOf(raw).catch(() => null) !== "United States") return null;
    const { kind, kindKey } = publicJobKind({ taskFamily: listed.taskFamily, categoryTitle: jobTitleForDisplay(listed.title),
      readerKind: jobReadingOf(raw)?.kind ?? null, categoryKinds: KINDS_OF_JOB_TYPE[listed.taskFamily] });
    return { id: doc.id, row: { kind, kindKey, state: await companyStateOf(raw).catch(() => null) } };
  }));
  return entries.filter((entry): entry is { id: string; row: OpenNowRow } => entry !== null);
}

/**
 * One listed card as an approved company opens it. Null when not listed. No first look: it stays with the site
 * (Terms 2026-11-25.2; owner, 2026-11-25), so none is composed for a company here.
 */
export async function readTaskCardDetail(id: string): Promise<TaskCardDetail | null> {
  if (!db) throw new Error("Task library unavailable");
  const { record, access, session, brief } = await loadCompanyJobAccess(id);
  const listed = record ? projectTaskBrowseCard(id, record as InboundRequest, access) : null;
  if (!listed || !record) return null;
  return libraryCard(listed, record as InboundRequest, session, brief, 4_000);
}
