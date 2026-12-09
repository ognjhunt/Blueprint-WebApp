/**
 * The company's page for one job (package E, E3): what a signed-in, approved deployment company sees at `/jobs/:jobId`.
 *
 * Built field by field. It reads the site's own sentence (the brief's summary), the site's quick answers (`job_facts`),
 * the country (decrypted from the place's country alone, else the capture region; with the state or city only under a
 * statement listed in `RECORDING_VERSION_PLACE_LEVEL`), the job packet's media identities and the Pipeline's facts
 * about the job's object (`packetFactsForCompany`), and the job's brief (`server/utils/jobBrief.ts`: its rows as "At a
 * glance" and, since 2026-11-30 (owner), its concise title as the heading, each word screened as the site's words are,
 * `companyFitSummary`, `companyBriefTitle`). Not the first look: it stays on the site's own pages (owner,
 * 2026-11-25). It never reads the site's name, typed address, email, phone or the submitter's name, so none can
 * reach the payload; plant-and-prove tests keep it so. Media are tickets bound to this viewer, re-checked on every
 * request (`companyMediaAllowed`).
 */
import { siteSeenAtOf } from "./siteSawApplication";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { jobTitleForDisplay, type CompanyJobPage } from "../../client/src/types/taskBrowse";
import { COMPANY_RESPONSE_STATEMENT, COMPANY_RESPONSE_STATEMENT_VERSION, isCompanyResponseState, replyByIso } from "../../client/src/lib/companyResponses";
import { JOB_FACT_SHORT_LABELS, SPACE_JOB_FACT_KEYS, jobFactLabel, jobFactsInWords, sanitizeJobFacts } from "../../client/src/lib/jobFacts";
import { SIMULATION_STATUS, SITE_IDENTITY_RULE, answerSpeedInWords, fitObjectRow, fitSummary,
  jobDatesRow, jobHeadline, rateInWords, robotsWantedRow, visitMustConfirm, type FitSummaryRow } from "../../client/src/lib/companyJobPage";
import { jobDatesOf } from "./jobDates";
import { factsWithStartTiming, type JobDates } from "../../client/src/lib/jobDates";
import { robotPreferenceOf } from "../../client/src/lib/robotPreference";
import type { RobotKind } from "../../client/src/lib/companyProfiles";
import { jobBriefFitSummary, jobBriefWords, type JobBriefEstimates, type StoredJobBrief } from "../../client/src/lib/jobBrief";
import { readJobFacts } from "./jobFacts";
import { jobThumbnailViewUrl } from "./jobThumbnailTicket";
import { jobReadingOf, readingActionsOf } from "./siteRobotFit";
import { companySimulationFileName, companySimulationUrl, storedCompanySimulation } from "./websiteCompanySimulation";
import { REMOVED, identifyingDetailsRemoved } from "../../client/src/lib/contactRedaction";
import { clarificationOnReply, questionOnReply, queueClarificationNotice } from "./jobClarifications";
import { knownSiteIdentity } from "./siteIdentity";
import { listedAsCardOnly, loadCompanyJobAccess, RECORDING_VERSION_PLACE_LEVEL, taskThumbnailUrl, thumbnailSourceOf } from "./teamJobAccess";
import { recordingStatementShares } from "./jobSharedListing";
import { describedJobModelScreening, describedJobWordsForCompany } from "./describedJob";
import { describedJobShares } from "./describedJob";
import { siteWalkthroughIdentity } from "./siteWalkthrough";
import { companyClipUrl } from "./websiteCompanyClip";
import { viewableWebsiteScenePreview, websiteScenePreviewCompanyViewerUrl } from "./websiteScenePreview";
import { logger } from "../logger";
import { decryptFieldValue } from "./field-encryption";
import { companyMaySeeJobs } from "./companyTerms";
import { hasInternalTestCompanyMarker, isInternalTestCompanyRow } from "./internalTestCompany";
import { internalTestJobCreatedAtIso, isInternalTestJob } from "./internalTestJob";
import { storedPacketFacts, type PacketFacts, type PACKET_FACT_QUESTIONS } from "./websitePreparationStatus";
import type { JobFactKey, JobFacts, JobReading } from "../../client/src/lib/jobFacts";
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { loadScreenings, NOTHING_SCREENED, screenAndWait, siteReplyStateForCompany, siteWordsDeterministic, siteWordsForCompany,
  siteWordsStateForCompany, type Screenings } from "./freeTextScreening";
export { siteWordsDeterministic, siteWordsForCompany };
import type { CompaniesReadSiteWords } from "../../client/src/lib/companiesRead";
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";
import { simulationContentsOf } from "../../client/src/lib/simulationContents";
import { usStateCodeOf } from "../../client/src/lib/pilotOffers";
import { companySimulationStatus, simulationBuildUntilEpoch } from "./simulationRequest";
import { companyValidatedFacts } from "./jobValidated";
import { companyJobTitle } from "./companyJobTitle";
import { storedCityOf } from "./typedPlaceState";
import type { SiteRecord } from "../../client/src/lib/siteRecord";

/**
 * The company still stands approved as a deployment company (never a technology partner: the site agreed to share its
 * job with robot deployment companies) AND has accepted the current Terms and Privacy Policy (`companyMaySeeJobs`).
 * Read on every page, media request and introduction.
 */
export async function companyStillApproved(companyId: string, tx?: FirebaseFirestore.Transaction): Promise<boolean> {
  return (await companyReaderOf(companyId, tx)).approved;
}

/**
 * Who reads a job page or its media: an approved deployment company under the current Terms (`companyMaySeeJobs`), or
 * Blueprint's own internal test company (`internalTestCompany.ts`), which is shown internal test jobs only: its reads pass
 * `internalTestCompany` to `loadCompanyJobAccess`, which closes every real job to it.
 */
export async function companyReaderOf(companyId: string, tx?: FirebaseFirestore.Transaction):
  Promise<{ approved: boolean; internalTestCompany: boolean; record: Record<string, any> | undefined }> {
  if (!db || !/^[a-f0-9]{64}$/.test(companyId)) return { approved: false, internalTestCompany: false, record: undefined };
  const ref = db.collection("robotTeamAccess").doc(companyId);
  const record = (tx ? await tx.get(ref) : await ref.get()).data();
  const internalTestCompany = isInternalTestCompanyRow(companyId, record);
  return { approved: internalTestCompany || companyMaySeeJobs(record), internalTestCompany, record };
}

/**
 * Every company media request, every byte range: the whole sharing rule (`loadCompanyJobAccess`), the viewer's
 * approval, and the capture is the job's current one.
 */
export async function companyMediaAllowed(requestId: string, captureId: string, companyId: string,
  record?: Record<string, any> | null): Promise<boolean> {
  return (await companyMediaRefusal(requestId, captureId, companyId, record)) === null;
}

/**
 * The same check, saying why: null when allowed; `terms_acceptance_required` for an approved deployment company that
 * has not accepted the current Terms (checked first, so the answer says nothing about the job); else `unavailable`.
 */
export async function companyMediaRefusal(requestId: string, captureId: string, companyId: string,
  record?: Record<string, any> | null,
  /** `clip`: the job's sound-free video, which may be the earlier capture's while a new one is prepared (finding D-8). */
  media: "clip" | "other" = "other"): Promise<null | "terms_acceptance_required" | "unavailable"> {
  if (!db || !/^[a-f0-9]{64}$/.test(companyId)) return "unavailable";
  const company = (await db.collection("robotTeamAccess").doc(companyId).get()).data();
  // Blueprint's own internal test company: an internal test job's media only, and no Terms asked of it.
  const internalTestCompany = isInternalTestCompanyRow(companyId, company);
  if (!internalTestCompany && company?.status === "approved" && company.partnerRole !== "technology"
    && !hasInternalTestCompanyMarker(company) && !companyMaySeeJobs(company)) return "terms_acceptance_required";
  if (!internalTestCompany && !companyMaySeeJobs(company)) return "unavailable";
  const { record: job, access, clipShown } = await loadCompanyJobAccess(requestId, record === undefined ? undefined : record ?? null, undefined,
    internalTestCompany ? { internalTestCompany } : undefined);
  const served = media === "clip" && clipShown ? clipShown.captureId : siteWalkthroughIdentity(requestId, job ?? undefined).captureId;
  // An older job listed as its card only (`olderJobCard.ts`): its footage and reconstruction stay restricted.
  return Boolean(job) && access.listed && !listedAsCardOnly(access) && served === captureId ? null : "unavailable";
}

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

/** A two-letter country code as its English name; anything else (a name, free text, an unknown code) is no country. */
export function countryName(value: string): string | null {
  const code = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  try {
    const name = REGION_NAMES.of(code);
    return name && name !== code && name !== "Unknown Region" ? name : null;
  } catch { return null; }
}

/**
 * The country only: the place's decrypted country field when it is a two-letter code, shown as its English name; else
 * the closed region the site chose (`capture_region`, "us"). Never the address or any free text.
 */
export async function countryOf(record: Record<string, any>): Promise<string | null> {
  const stored = record.request?.siteLocationMetadata?.country;
  if (stored) {
    try {
      const value = String(await decryptFieldValue(stored) ?? "").trim();
      const name = countryName(value);
      if (name) return name;
    } catch (error) {
      logger.warn({ error }, "Could not read the job's country");
    }
  }
  return record.request?.capture_region === "us" ? "United States" : null;
}

/** A decrypted city or state field when it looks like a place name (no digit, at most 60 characters); else null. */
async function placeField(stored: unknown): Promise<string | null> {
  if (!stored) return null;
  try {
    const value = String(await decryptFieldValue(stored as any) ?? "").trim();
    return value && value.length <= 60 && !/\d/.test(value) ? value : null;
  } catch (error) {
    logger.warn({ error }, "Could not read the job's place");
    return null;
  }
}

/**
 * The city and state the site gave for its job, as the job brief reads them for context (`server/utils/jobBrief.ts`): the
 * structured fields only, each a place-shaped name (`placeField`) or null; never the address, postal code or typed place.
 * Null when neither is on record.
 */
export async function jobCityState(record: Record<string, any>): Promise<{ city: string | null; state: string | null } | null> {
  const metadata = record.request?.siteLocationMetadata;
  const [city, state] = await Promise.all([placeField(storedCityOf(metadata)), placeField(metadata?.state)]);
  return city || state ? { city, state } : null;
}

/**
 * The place as a company reads it: the country (`countryOf`), with the state, or the city and state, before it only
 * when the recording statement the site accepted is listed in `RECORDING_VERSION_PLACE_LEVEL`. Reads only the
 * structured city and state fields, never the address, postal code, typed place, site name or coordinates. A field that
 * is missing, unreadable or not place-shaped gives the coarser level, and in the end the country alone.
 */
export async function companyPlaceOf(record: Record<string, any>,
  levels: Readonly<Record<string, "state" | "city">> = RECORDING_VERSION_PLACE_LEVEL): Promise<string | null> {
  const country = await countryOf(record);
  const level = placeLevelOf(record, levels);
  if (!country || !level) return country;
  const metadata = record.request?.siteLocationMetadata;
  const state = await placeField(metadata?.state);
  if (!state) return country;
  const city = level === "city" ? await placeField(storedCityOf(metadata)) : null;
  return city ? `${city}, ${state}, ${country}` : `${state}, ${country}`;
}

/**
 * How much of the place the site agreed a company sees: by its sharing recording statement (`RECORDING_VERSION_PLACE_LEVEL`),
 * or "city" for a described job, whose statement (description authority v7) names "the city and state it is in". Null:
 * the country alone.
 */
function placeLevelOf(record: Record<string, any>, levels: Readonly<Record<string, "state" | "city">>): "state" | "city" | null {
  if (describedJobShares(record)) return "city";
  if (!recordingStatementShares(record)) return null;
  const level = levels[String(record.request?.consent_attestation?.statement_version ?? "")];
  return level === "state" || level === "city" ? level : null;
}

/**
 * The job's US state as a two-letter code, for the pilot-offer fit (`pilotOfferFit.ts`), under exactly the rule of
 * `companyPlaceOf`: a job in the United States whose recording statement shares its place at state level or finer, read
 * from the structured state field only. Null for anything else, never a guess.
 */
export async function companyStateOf(record: Record<string, any>,
  levels: Readonly<Record<string, "state" | "city">> = RECORDING_VERSION_PLACE_LEVEL): Promise<string | null> {
  if (await countryOf(record) !== "United States") return null;
  const level = placeLevelOf(record, levels);
  if (!level) return null;
  return usStateCodeOf(await placeField(record.request?.siteLocationMetadata?.state));
}

/** Everything the job record holds that names or reaches the site (`siteIdentity.ts`). */
export { knownSiteIdentity };

/** The site's quick question each Pipeline estimate answers (`PACKET_FACT_QUESTIONS`), as the job page keys it. */
const SITE_QUESTION: Readonly<Record<(typeof PACKET_FACT_QUESTIONS)[number], JobFactKey>> = {
  item_weight: "weight", item_size_longest_side: "size", items_per_hour: "perHour", hours_per_day: "hours" };

/**
 * Words from a model reading of the site's video and sentence, as a company may read them (round 2, 2026-11-24: an
 * object's name such as "Harbor Fresh Foods produce crate" and a place such as "Dana Whitfield's returns cart" reached
 * companies through the identity pass alone). Shown only exactly as written, and only when nothing would be taken out of
 * them: not by the site's known identity (`identifyingDetailsRemoved`) and not by the model pass over free text, which
 * judges a name the record does not hold (owner, 2026-11-27) (`server/utils/freeTextScreening.ts`, the site's words and budget). A text any of
 * them would change is left out whole rather than shown with a gap; until the model pass has succeeded for the exact
 * text nothing is shown (it fails closed). Blueprint's own name is read by the model pass as "the company", a phrase it
 * leaves alone, so "Blueprint's estimate" is never taken for a business that may name the site; "Blueprint" followed
 * by another capitalised word ("Blueprint Bakery") is read as written.
 */
const OUR_NAME = /\bBlueprint\b(?![^\S\n]*\p{Lu})/gu;
const asScreened = (text: string) => text.replace(OUR_NAME, "the company");
/** Untouched by the site's identity: the text as written could be shown, once the model pass keeps it too. A name the
 * record does not hold is the model pass's to judge (owner, 2026-11-27), not the name-shape pass's. */
function deterministicPassesKeep(text: string, known: KnownSiteIdentity): boolean {
  return Boolean(text.trim()) && !text.includes(REMOVED) && !identifyingDetailsRemoved(text, known);
}
type ScreenedLines = { state: "shown"; kept: boolean[] } | { state: "pending" };
/**
 * Lines read by the model pass as one text, one line each (one pass for a whole set, so the site's budget is not spent
 * line by line). Each line is kept only when the pass left it exactly as it was; a result whose lines no longer line
 * up keeps none.
 */
function modelPassKeeps(lines: readonly string[], screenings: Screenings): ScreenedLines {
  if (!lines.length) return { state: "shown", kept: [] };
  const read = lines.map(line => asScreened(line).replace(/\s*\n\s*/g, " "));
  const screened = screenings.stateOf("site", read.join("\n"), "site");
  if (screened.state !== "shown") return { state: "pending" };
  const back = screened.text.split("\n");
  return { state: "shown", kept: back.length === read.length ? read.map((line, index) => back[index] === line && !line.includes(REMOVED))
    : read.map(() => false) };
}

/**
 * The Pipeline's packet facts as a company reads them. Blueprint's estimate of a question the site answered on its job
 * page is left out (the site's own answer is shown; "Not sure" answers nothing). The object's name, the place's label,
 * the material and the basis of an estimate are a model's reading of the site's video and sentence, written into
 * Blueprint's own lines, so every line is read as words that may echo the site's (`deterministicPassesKeep`,
 * `modelPassKeeps`): a line any pass would change is left out whole. Until the model pass over the lines has succeeded,
 * none is shown and `pending` says so. `estimated` names the site's questions that a line Blueprint shows does answer,
 * so the fit summary can point to it.
 */
export function packetFactsForCompany(facts: PacketFacts | null, answers: Partial<JobFacts> | null,
  known: KnownSiteIdentity, screenings: Screenings = NOTHING_SCREENED()):
  { packetFacts: CompanyJobPage["packetFacts"]; estimated: JobFactKey[]; pending: boolean } {
  if (!facts) return { packetFacts: null, estimated: [], pending: false };
  const answered = (question: keyof typeof SITE_QUESTION) => {
    const code = answers?.[SITE_QUESTION[question]];
    return typeof code === "string" && code !== "unsure";
  };
  const sections = (["object", "measured", "estimated"] as const).map(section => ({ section,
    rows: facts[section].filter(row => !(row.answers && answered(row.answers)) && deterministicPassesKeep(row.text, known)) }));
  const screened = modelPassKeeps(sections.flatMap(({ rows }) => rows.map(row => row.text)), screenings);
  if (screened.state !== "shown") return { packetFacts: null, estimated: [], pending: true };
  let index = 0;
  const kept = sections.map(({ section, rows }) => ({ section, rows: rows.filter(() => screened.kept[index++]) }));
  const lines = (section: (typeof kept)[number]["section"]) => kept.find(item => item.section === section)!.rows.map(row => row.text);
  const estimated = new Set<JobFactKey>();
  for (const { rows } of kept) for (const row of rows) if (row.answers) estimated.add(SITE_QUESTION[row.answers]);
  return { packetFacts: { object: lines("object"), measured: lines("measured"), estimated: lines("estimated") },
    estimated: [...estimated], pending: false };
}

const isName = (value: string | null): value is string => Boolean(value);
/**
 * A name from the video reading as a company may read it: exactly as written when neither the site's identity, the name
 * pass nor the model pass would change it, else nothing (`deterministicPassesKeep`, `modelPassKeeps`).
 */
function companyJobObject(name: string | null, known: KnownSiteIdentity, screenings: Screenings): string | null {
  const clean = name?.trim() ?? "";
  if (!clean || clean !== name || !deterministicPassesKeep(clean, known)) return null;
  const screened = modelPassKeeps([clean], screenings);
  return screened.state === "shown" && screened.kept[0] ? clean : null;
}

/**
 * The "At a glance" rows as a company reads them: the job's brief (`client/src/lib/jobBrief.ts`) when it is current and
 * at least three of its rows can be shown (`jobBriefFitSummary`), else the catalog's rows (`fitSummary`). The brief's
 * labels, quotes and choices are a model's words and the site's own, so each is read as the reading's words are
 * (`deterministicPassesKeep`, then `modelPassKeeps` over all of them as one text): a word any pass would change is not
 * shown, a row whose label or value is not shown is left out, and while the model pass has not read them, or the
 * site's identity cannot be read, the catalog's rows are shown. Every value is written by code from the job record.
 */
export function companyFitSummary(input: { jobBrief: StoredJobBrief | null; estimates: JobBriefEstimates | null; sentence: string;
  facts: Partial<JobFacts> | null; taskFamily: string; reading: Pick<JobReading, "kind" | "object" | "others"> | null;
  estimated: ReadonlySet<JobFactKey>; robotKinds: readonly RobotKind[];
  /** The job's dates (owner, 2026-12-08; `jobDates.ts`): the site's own words, a row of their own, and a start date answers "when". */
  dates?: JobDates | null; now?: Date }, known: KnownSiteIdentity | null,
  screenings: Screenings = NOTHING_SCREENED(), deterministicOnly = false): FitSummaryRow[] {
  // With a start date, "when" is read from it by plain code (`timingFromStart`), whatever was tapped; a start beyond this year
  // fits none of the four answers, so no "when" row is named as not stated beside the dates.
  const facts = input.dates?.start ? factsWithStartTiming(input.facts, input.dates, input.now) : input.facts;
  const dropUnstatedWhen = (rows: FitSummaryRow[]) => input.dates?.start
    ? rows.filter(row => !(row.key === "timing" && row.state === "not_stated")) : rows;
  const dates = jobDatesRow(input.dates);
  // The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), after the rows: one of the site's answers,
  // in fixed words, whichever rows are shown. None when the site wants any kind.
  const robots = robotsWantedRow(input.robotKinds);
  const withRobots = (rows: FitSummaryRow[]) => [...dropUnstatedWhen(rows), ...(dates ? [dates] : []), ...(robots ? [robots] : [])];
  const catalog = () => withRobots(fitSummary(facts, input.taskFamily, input.reading, input.estimated));
  if (!input.jobBrief || !known) return catalog();
  const kept = briefWordsKept(input.jobBrief, known, screenings, deterministicOnly);
  if (!kept) return catalog();
  const brief = jobBriefFitSummary(input.jobBrief, { facts, estimates: input.estimates, sentence: input.sentence,
    estimated: input.estimated, shown: text => kept.has(text), objectRow: fitObjectRow(input.reading) });
  return brief ? withRobots(brief) : catalog();
}

/**
 * The brief's words (its labels, quotes, choices and title, `jobBriefWords`) a company may read, or null while the model
 * pass over them has not succeeded: each one the site's identity leaves untouched and the model pass keeps whole, read as
 * one text so one pass covers them all, the fit summary and the title alike. `deterministicOnly` (a described job with
 * the name check off, `describedJobModelScreening`): the deterministic screening a described job's words get then
 * (`describedJobWordsForCompany`) in place of the model pass, and nothing is spent.
 */
function briefWordsKept(brief: StoredJobBrief, known: KnownSiteIdentity, screenings: Screenings, deterministicOnly: boolean): Set<string> | null {
  const words = jobBriefWords(brief).filter(text => deterministicPassesKeep(text, known)
    && (!deterministicOnly || describedJobWordsForCompany(text, known) === text.trim()));
  if (deterministicOnly) return new Set(words);
  const screened = modelPassKeeps(words, screenings);
  return screened.state === "shown" ? new Set(words.filter((_, index) => screened.kept[index])) : null;
}

/**
 * The brief's concise title for companies (owner, 2026-11-30: "the 'title' can be made more concise by AI (for deployment
 * companies to see)"), or null: only from a brief written from what the record holds now, and only once the screening of
 * the brief's words keeps it whole (`briefWordsKept`). The first of the job's one title for companies; null leaves the
 * summary line's or the category title (`companyJobTitle.ts`).
 */
export function companyBriefTitle(jobBrief: StoredJobBrief | null, known: KnownSiteIdentity | null, screenings: Screenings = NOTHING_SCREENED(),
  deterministicOnly = false): string | null {
  if (!jobBrief?.title || !known) return null;
  return briefWordsKept(jobBrief, known, screenings, deterministicOnly)?.has(jobBrief.title) ? jobBrief.title : null;
}

/**
 * The job's title from the video reading (`jobHeadline`), with the object's name only as `companyJobObject` allows: no
 * name at all without the site's identity, or while the model pass over it has not succeeded. The category title of the
 * job's one title for companies, after the brief's title and the summary line (`companyJobTitle.ts`).
 */
export function companyJobHeadline(record: Record<string, any>, taskFamily: string, fallback: string,
  known: KnownSiteIdentity | null, screenings: Screenings = NOTHING_SCREENED()): string {
  const reading = jobReadingOf(record);
  const object = known ? companyJobObject(reading?.object ?? null, known, screenings) : null;
  return jobHeadline({ kind: reading?.kind ?? null, object, actions: readingActionsOf(record), taskFamily, fallback });
}

/**
 * About the site, with nothing that identifies it: that its identity comes only with an introduction it asks for, and
 * how quickly it has answered companies' questions here (the median, from questions asked and answered on this job;
 * nothing when none has been). That the site agreed to share the job is not said to the company (owner, 2026-11-25:
 * the page said more than a company acts on). Then the site's answers about the space (`SPACE_JOB_FACT_KEYS`, spec
 * 2026-12-09), each once given, from `facts`: the caller passes none for a job shown as its card only.
 */
export async function aboutTheSite(requestId: string, facts?: unknown): Promise<string[]> {
  const answers = sanitizeJobFacts(facts);
  const space = SPACE_JOB_FACT_KEYS.flatMap(key => {
    const value = answers?.[key] ? jobFactLabel(key, answers[key]!) : null;
    return value ? [`${JOB_FACT_SHORT_LABELS[key]}: ${value}`] : [];
  });
  const lines: string[] = [SITE_IDENTITY_RULE];
  if (!db) return [...lines, ...space];
  try {
    // One row per company that answered this job; bounded, as the job page reads it on every visit.
    const replies = await db.collection("inboundRequests").doc(requestId).collection("robotTeamInterest").limit(200).get();
    const hours: number[] = [];
    for (const doc of replies.docs) {
      const reply = doc.data();
      const asked = Date.parse(String(reply?.questionAskedAtIso ?? ""));
      const answered = Date.parse(String(reply?.siteClarification?.answeredAtIso ?? ""));
      if (reply?.siteClarification?.questionId === reply?.questionId && Number.isFinite(asked) && Number.isFinite(answered)
        && answered >= asked) hours.push((answered - asked) / 3_600_000);
    }
    hours.sort((a, b) => a - b);
    const median = hours.length ? hours[Math.floor((hours.length - 1) / 2)] : null;
    const speed = answerSpeedInWords(median);
    if (speed) lines.push(speed);
  } catch (error) {
    logger.warn({ error, requestId }, "Could not read how quickly the site answers questions");
  }
  return [...lines, ...space];
}

/** The site's sentence as the deterministic pass reads it: the brief's summary, at most the one description limit. */
export const siteSentenceSource = (brief: { summary?: unknown } | undefined | null) => String(brief?.summary ?? "").trim().slice(0, JOB_DESCRIPTION_MAX_LENGTH);
/** The site's success rule as the deterministic pass reads it, or "" when the site said it does not know. */
export const siteSuccessRuleSource = (brief: { successCriteria?: any } | undefined | null) =>
  brief?.successCriteria?.unknown ? "" : String(brief?.successCriteria?.successDefinition ?? "").trim().slice(0, 1000);

/**
 * The site's own sentence as a deployment company reads it, on the job page and on its card in the list
 * (`siteWordsForCompany`). Empty while its model pass has not succeeded, or when the identity cannot be read.
 */
export function siteSentenceForCompany(brief: { summary?: unknown } | undefined | null, known: KnownSiteIdentity | null,
  screenings: Screenings): string {
  return siteWordsForCompany(siteSentenceSource(brief), known, screenings);
}

/**
 * What deployment companies read of the site's own sentence and success rule, for the site's own page (2026-11-24):
 * exactly the words a company's page shows (`siteWordsForCompany`), or `pending` while the model pass over them has not
 * succeeded. A text the pass has not read yet is screened now, waiting at most `waitMs`. Null when the site's identity
 * cannot be read (a company then reads none of its words either).
 */
export async function companiesReadSiteWords(requestId: string, record: Record<string, any>,
  brief: { summary?: unknown; successCriteria?: any } | null | undefined, waitMs = 5_000,
  /** An older job listed as its card only (`olderJobCard.ts`): companies read its sentence alone, with no summary line. */
  card = false): Promise<CompaniesReadSiteWords | null> {
  const known = await knownSiteIdentity(record).catch(() => null);
  if (!known) return null;
  const fields = card ? [["sentence", siteSentenceSource(brief)]] as const
    : [["sentence", siteSentenceSource(brief)], ["successRule", siteSuccessRuleSource(brief)]] as const;
  const read = (screenings: Screenings) => {
    const view: CompaniesReadSiteWords = {};
    for (const [field, source] of fields) {
      if (!siteWordsDeterministic(source, known).trim()) continue;
      const read = siteWordsStateForCompany(source, known, screenings);
      // Shown, being prepared, could not be checked yet after three failed passes (F-10), or held at a limit: each said
      // plainly on the site's page.
      view[field] = read.state === "shown" && read.text ? { text: read.text } : read.state === "limit" ? { limit: true }
        : read.state === "pending" && read.checkFailed ? { pending: true, checkFailed: true } : { pending: true };
    }
    return view;
  };
  const first = await loadScreenings(requestId);
  // `read` records the texts still to screen in `first.missing`, so it is read first. Read again once the passes it
  // started have answered or failed, so the page says where they stand now.
  const firstView = read(first);
  if (first.missing.length) await screenAndWait(requestId, first.missing, waitMs);
  const view = first.missing.length ? read(await loadScreenings(requestId)) : firstView;
  return card ? view : withSummaryLine(requestId, view, known, siteSentenceSource(brief));
}

/**
 * The site's view with the job's summary line beside the sentence when there is one (`jobSummaryLine.ts`), read for
 * exactly the sentence a company reads; one is started in the background when none is stored. `siteSentence`: the
 * site's own sentence (`siteSentenceSource`), whose removal by the site holds however it is screened (F-6).
 */
export async function withSummaryLine(requestId: string, view: CompaniesReadSiteWords, known: KnownSiteIdentity,
  siteSentence: string): Promise<CompaniesReadSiteWords> {
  const text = view.sentence && "text" in view.sentence ? view.sentence.text : "";
  if (!text) return view;
  const { readSummaryLine } = await import("./jobSummaryLine");
  const summary = await readSummaryLine(requestId, text, { known, siteSentence });
  return summary ? { ...view, summary: { ...summary.fields, key: summary.key } } : view;
}

/**
 * The job's summary line for a company's page or card, for exactly the sentence it shows (`jobSummaryLine.ts`), read
 * from the site's own sentence `siteSentence` (`siteSentenceSource`).
 */
export async function summaryLineForCompany(requestId: string, sentence: string, known: KnownSiteIdentity | null, siteSentence: string) {
  if (!sentence || !known) return null;
  const { readSummaryLine } = await import("./jobSummaryLine");
  return (await readSummaryLine(requestId, sentence, { known, siteSentence }))?.fields ?? null;
}

/**
 * This company's introduction on this job, as its own page says it (owner-approved, C-2, 2026-11-30): when the site's press
 * made it, when the company's introduction email went (null until it has) and how it was made. Nothing of the site: its
 * details go by email only. None for an introduction cancelled at dispatch, or none at all.
 */
export async function companyIntroductionOf(requestId: string, companyId: string): Promise<CompanyJobPage["introduction"]> {
  if (!db) return undefined;
  const instant = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
  const intro = (await db.collection("inboundRequests").doc(requestId).collection("introductions").doc(companyId).get()).data();
  const requestedAtIso = instant(intro?.requestedAtIso);
  if (!intro || typeof intro.cancelledAtIso === "string" || !requestedAtIso) return undefined;
  const [{ CAPTURE_OUTBOX_COLLECTION }, { introductionAttemptOf, introductionCompanyKey }, { isIntroductionPath }] = await Promise.all([
    import("./captureOutbox"), import("./jobIntroductionGate"), import("../../client/src/lib/siteIntroductions")]);
  const row = (await db.collection(CAPTURE_OUTBOX_COLLECTION).doc(introductionCompanyKey(requestId, companyId,
    introductionAttemptOf(intro))).get()).data();
  return { requestedAtIso, emailedAtIso: row?.status === "sent" ? instant(row.sentAtIso) ?? requestedAtIso : null,
    path: isIntroductionPath(intro.path) ? intro.path : "accepted" };
}

/**
 * The site's record for a company reading its job (`siteRecordFor`, null when none), and for the reading company's own
 * offer that fits the job, what the site says it has of what the offer asks (`siteHasOf`). `none`: neither (Blueprint's
 * internal test company, or an older job listed as its card only). Never fails the page.
 */
async function siteProfileFor(requestId: string, offerFit: { terms: { siteProvides?: readonly string[] } } | null, facts: Partial<JobFacts> | null,
  none: boolean): Promise<{ siteRecord: SiteRecord | null; siteHas?: CompanyJobPage["siteHas"] }> {
  if (none) return { siteRecord: null };
  try {
    const { siteRecordFor, siteHasOf } = await import("./siteRecord");
    return { siteRecord: await siteRecordFor(requestId), siteHas: siteHasOf(offerFit, facts) };
  } catch (error) {
    logger.warn({ error, requestId }, "The site's record could not be read; the company's page shows none");
    return { siteRecord: null };
  }
}

/** The page payload for one viewer, or null when the job is not listed (refused alike with a job that does not exist). */
export async function loadCompanyJobPage(requestId: string, viewer: { companyId: string }): Promise<CompanyJobPage | null> {
  if (!db) throw new Error("company_job_store_unavailable");
  // The viewer must still be an approved deployment company, whatever the library gate decided, or Blueprint's internal
  // test company, which reads an internal test job only (`companyReaderOf`).
  const reader = await companyReaderOf(viewer.companyId);
  if (!reader.approved) return null;
  const { record, access, brief, session, clipShown } = await loadCompanyJobAccess(requestId, undefined, undefined,
    reader.internalTestCompany ? { internalTestCompany: true } : undefined);
  if (!record || !access.listed) return null;
  // A described job (owner, 2026-11-29): its own page (`describedJob.ts`).
  if ("described" in access && access.described === true)
    return loadDescribedCompanyJobPage(requestId, viewer, record, access.details, brief, listedAsCardOnly(access));
  const { captureId } = siteWalkthroughIdentity(requestId, record);
  const facts = readJobFacts(record);
  const [answerRow, country, known, about, stage, screenings, introduction] = await Promise.all([
    db.collection("inboundRequests").doc(requestId).collection("robotTeamInterest").doc(viewer.companyId).get().then(doc => doc.data()),
    companyPlaceOf(record),
    knownSiteIdentity(record).catch(() => null),
    aboutTheSite(requestId, facts),
    import("./taskBrowse").then(({ libraryJobStage }) => libraryJobStage(requestId, record)).catch(() => null),
    loadScreenings(requestId),
    companyIntroductionOf(requestId, viewer.companyId),
  ]);
  const storedFacts = storedPacketFacts(session?.website_preparation);
  const reading = jobReadingOf(record);
  // The job's brief, when it was written from what the record holds now; a job with a reading and none gets one
  // written in the background, never waited for (the catalog's rows are shown meanwhile).
  const { jobBriefOfRecord, requestJobBrief } = await import("./jobBrief");
  const jobBrief = jobBriefOfRecord(record, brief);
  if (jobBrief.wanted) requestJobBrief(requestId);
  const taskFamily = access.details.taskFamily;
  // The current video's clip, or while a new one is prepared the one it replaces (finding D-8; `companyClipShown`).
  const clip = clipShown?.clip ?? null;
  const clipUrl = clipShown ? companyClipUrl(requestId, clipShown.captureId, viewer.companyId) : null;
  const preview = viewableWebsiteScenePreview(record, session, captureId);
  const simulationPackage = storedCompanySimulation(session, captureId);
  const simulationUrl = simulationPackage ? companySimulationUrl(requestId, captureId, viewer.companyId) : null;
  const viewerUrl = preview ? websiteScenePreviewCompanyViewerUrl(requestId, captureId, viewer.companyId) : null;
  const question = questionOnReply(answerRow);
  const clarification = question ? clarificationOnReply(answerRow, question.id) : undefined;
  // The site's words as this company reads them (`siteWordsForCompany`, `siteReplyForCompany`): each empty (or the reply
  // null) while the model pass over it has not succeeded. Words it has not read yet are screened now, the page waiting
  // a few seconds for them; a pass still running then goes on, and a later visit shows its result.
  // The words a model read from the site's video and sentence go the same way: the Pipeline's packet facts and the
  // reading's object names (`packetFactsForCompany`, `companyJobObject`). Identity that cannot be read right now: no
  // sentence, no packet facts and no object name this time, never one that might name the site.
  const siteWords = (results: Screenings) => {
    const packet = known ? packetFactsForCompany(storedFacts, facts, known, results)
      : { packetFacts: null, estimated: [] as JobFactKey[], pending: Boolean(storedFacts) };
    const readingShown = reading && known ? { ...reading, object: companyJobObject(reading.object, known, results),
      others: reading.others.map(item => companyJobObject(item, known, results)).filter(isName) }
      : reading ? { ...reading, object: null, others: [] } : null;
    return {
      sentence: siteSentenceForCompany(brief, known, results),
      successRule: siteWordsStateForCompany(siteSuccessRuleSource(brief), known, results),
      clarification: clarification === undefined ? undefined : siteReplyStateForCompany(clarification, known, results),
      packet,
      // The brief's title and the title from the reading, each once screened, for the job's one title (below).
      briefTitle: companyBriefTitle(jobBrief.current, known, results),
      categoryTitle: companyJobHeadline(record, taskFamily, jobTitleForDisplay(access.details.title), known, results),
      // The job's brief, else the questions the site's page asked, chosen the same way, "Not stated" where the site
      // skipped one; the object's name only as `companyJobObject` allows it (`companyFitSummary`).
      fit: companyFitSummary({ jobBrief: jobBrief.current, estimates: jobBrief.estimates, sentence: jobBrief.sentence, facts,
        taskFamily, reading: readingShown, estimated: new Set(packet.estimated), robotKinds: robotPreferenceOf(record), dates: jobDatesOf(record) }, known, results),
    };
  };
  let words = siteWords(screenings);
  if (screenings.missing.length && await screenAndWait(requestId, screenings.missing, 4_000))
    words = siteWords(await loadScreenings(requestId));
  const { sentence, successRule: successRead, clarification: clarificationRead, packet, briefTitle, categoryTitle, fit } = words;
  // The company reads the site's reply now: its "The site answered your question" is queued if it is not yet (G-8).
  if (clarificationRead?.state === "shown") await queueClarificationNotice(requestId, viewer.companyId);
  // The job's summary line, picked from exactly this sentence, shown above it (`jobSummaryLine.ts`); none: nothing.
  const summaryLine = await summaryLineForCompany(requestId, sentence, known, siteSentenceSource(brief));
  // The job's one title for companies (C2-2, X2-6; `companyJobTitle.ts`): the one settled when it was sent, as its email,
  // its card and its PDF name it; else the brief's title once screened, else the summary line, else the reading's title.
  const headline = companyJobTitle(record, brief, known, true, { briefTitle, summaryLine, categoryTitle });
  const successRule = successRead.state === "shown" ? successRead.text : "";
  // A rule the site gave that is not shown yet is said so, never as "The site has not said what counts as done yet"
  // (a review of PR #1437).
  const successRulePending = successRead.state !== "shown" && Boolean(siteSuccessRuleSource(brief));
  // The simulation says where it stands instead of showing an empty box.
  // A job whose simulation is built only when a company asks (owner, 2026-11-28; `simulationRequest.ts`): the button while
  // one can be asked for, and when it was asked once it has been, until the simulation is built or has ended. Every other
  // job, and this one once built or ended, keeps the lines above.
  // A request still waiting says the one true bound on its build, the end of the job's grant window, when it has one.
  const buildUntilEpoch = simulationUrl || viewerUrl ? null : await simulationBuildUntilEpoch(record, requestId);
  const { simulationStatus, simulationRequest } = simulationUrl || viewerUrl ? { simulationStatus: null, simulationRequest: undefined }
    : companySimulationStatus(record, requestId, stage, undefined, buildUntilEpoch);
  // The site's request for this company's pilot, if it made one (owner, 2026-11-28): the company's own terms as of the
  // request, never anything of the site. The pilot sheet once the introduction is made, with the site's words exactly as
  // this page already shows them.
  const pilot = reader.internalTestCompany ? null : await import("./pilotOffers").then(({ companyPilotRequestOf }) =>
    companyPilotRequestOf(requestId, viewer.companyId, answerRow)).catch(error => {
    logger.warn({ error, requestId }, "Could not read the site's pilot request"); return null; });
  const pilotSheet = pilot?.request.introducedAtIso ? await import("./pilotOffers").then(({ pilotSheetOf }) =>
    pilotSheetOf(pilot.stored, { sentence, done: successRule || null })) : null;
  // This company's own published offer when it fits this job on paper and nothing has passed between them on it yet
  // (Part 1, owner 2026-11-28): the page offers "Send my offer". Only the company's own terms; nothing of the site.
  const pilotOfferFit = reader.internalTestCompany || pilot || isInternalTestJob(record) ? null
    : await import("./pilotOffers").then(({ companyOfferFitFor }) => companyOfferFitFor(requestId, viewer.companyId, record, taskFamily))
      .catch(error => { logger.warn({ error, requestId }, "Could not read the company's own offer"); return null; });
  // Why its offer fits and what to check on the visit (spec 2026-12-09, part D): the site's words only as this page sends them.
  const fitLines = reader.internalTestCompany || isInternalTestJob(record) ? null
    : await import("./pilotOffers").then(({ companyFitLinesFor }) => companyFitLinesFor(requestId, viewer.companyId, record, taskFamily, sentence))
      .catch(error => { logger.warn({ error, requestId }, "Could not say why the company's offer fits"); return null; });
  // The site's other listed jobs (owner, 2026-11-28): counts and small cards, linked only by the same proven poster and
  // only from jobs this company could open by itself (`sitePoster.ts`). Never for an internal test job or company.
  // With them, read together: the site's record (spec 2026-12-09, "The site profile comes back"; `siteRecord.ts`), null where
  // the job's Terms do not cover it or a read behind it failed, and with this company's own offer that fits, what the site
  // says it has of what it asks.
  const [moreFromSite, { siteRecord, siteHas }] = await Promise.all([reader.internalTestCompany || isInternalTestJob(record) ? undefined
    : import("./sitePoster").then(({ moreFromSiteForCompany }) => moreFromSiteForCompany(requestId, record, viewer.companyId))
      .catch(error => { logger.warn({ error, requestId }, "Could not read the site's other jobs"); return undefined; }),
  siteProfileFor(requestId, reader.internalTestCompany ? null : pilotOfferFit, facts, reader.internalTestCompany)]);
  return {
    schemaVersion: "company_job_page.v1",
    id: requestId,
    title: access.details.title,
    // The title built from the job's facts ("Scrape and scoop cake batter"); the category title until a reading names it.
    headline,
    headlineFacts: rateInWords(facts),
    taskFamily,
    // When the job was shared: its listing's approval; an internal test job, never listed, from its creation, as the
    // site's own page dates it (`jobSharingOf`).
    publishedAtIso: String(record.public_task_listing?.approvedAtIso ?? internalTestJobCreatedAtIso(record) ?? ""),
    // The site's own words, with its own known name, organisation, typed address, email and phone, any street-shaped
    // text and any other contact detail removed (`removeIdentifyingDetails`), then whatever the model pass finds (a name
    // the record does not hold is its to judge, owner 2026-11-27), then the first pass again (`siteWordsForCompany`):
    // a company gets the site's name only through an introduction the site asks for. Empty until the model pass is done.
    sentence,
    ...(summaryLine ? { summaryLine } : {}),
    ...(successRule ? { successRule } : {}),
    ...(successRulePending ? { successRulePending: true as const } : {}),
    // The questions the site's page asked, chosen the same way: the reading's kind of job, else the keyword match.
    jobFacts: jobFactsInWords(facts, taskFamily, reading),
    // The facts that decide this job, from its brief (`companyFitSummary`), else the catalog's: "Not stated" where the
    // site skipped one; the object's name only as `companyJobObject` allows it.
    fitSummary: fit,
    country,
    video: clip && clipUrl ? { state: "ready", url: clipUrl, width: clip.width, height: clip.height, durationSeconds: clip.duration_seconds }
      : { state: "preparing" },
    // The ticketed address this company's browser can load as the video's poster (`jobThumbnailViewUrl`).
    thumbnailUrl: taskThumbnailUrl(requestId, record) ? jobThumbnailViewUrl(requestId, viewer.companyId) : null,
    thumbnailSource: taskThumbnailUrl(requestId, record) ? thumbnailSourceOf(record) : null,
    // The drawing the job's current brief chose for its picture, when it kept one (`jobDrawings.ts`).
    ...(jobBrief.current?.drawing ? { drawing: jobBrief.current.drawing } : {}),
    // Whether the package holds the job's object: the Pipeline's `object_included`, else its files (`simulationContentsOf`;
    // 5 of the 7 room packages built before 2026-11-27 carry no flag); said only when it does not. The
    // button says the stored size, and the file is saved under the package's version (owner, 2026-11-25).
    simulationDownload: simulationUrl && simulationPackage ? { state: "ready", url: simulationUrl,
      sizeBytes: simulationPackage.size_bytes, fileName: companySimulationFileName(simulationPackage),
      ...(!simulationContentsOf(simulationPackage).objectIncluded ? { objectIncluded: false as const } : {}),
      // What a package that stopped short (at the job's cap it ships what it has, flagged) is missing, said plainly.
      ...(!simulationContentsOf(simulationPackage).successRuleIncluded ? { successRuleIncluded: false as const } : {}) }
      : { state: "not_finished" },
    simulation: viewerUrl ? { state: "ready", viewerUrl } : { state: "not_finished" },
    simulationStatus,
    ...(simulationRequest ? { simulationRequest } : {}),
    packetFacts: packet.packetFacts,
    ...(packet.pending ? { packetFactsPending: true as const } : {}),
    visitMustConfirm: [...visitMustConfirm(reading?.kind ?? null, taskFamily)],
    aboutSite: about,
    siteRecord,
    ...(siteHas ? { siteHas } : {}),
    myAnswer: answerRow && isCompanyResponseState(answerRow.state) ? { state: answerRow.state,
      inputs: typeof answerRow.inputs === "string" ? answerRow.inputs : "", updatedAtIso: String(answerRow.updatedAtIso ?? ""),
      statementVersion: typeof answerRow.statementVersion === "string" ? answerRow.statementVersion : null,
      ...(answerRow.details ? { details: answerRow.details } : {}),
      ...(siteSeenAtOf(answerRow) ? { siteSeenAtIso: siteSeenAtOf(answerRow)! } : {}) } : null,
    // The site's reply: null while the model pass over it has not succeeded (the page says it is being prepared).
    ...(question && clarification ? { clarification: { question: question.text,
      answer: clarificationRead?.state === "shown" ? clarificationRead.text : null,
      ...(clarificationRead?.state === "limit" ? { limitReached: true as const } : {}) } } : {}),
    // The company's own question while the site has not replied, with its reply date (`REPLY_WINDOW_MS`).
    ...(question && !clarification && replyByIso(answerRow?.questionAskedAtIso) ? { pendingQuestion: {
      askedAtIso: String(answerRow!.questionAskedAtIso), replyByIso: replyByIso(answerRow!.questionAskedAtIso)!,
      reminded: answerRow?.replyReminder?.questionId === question.id } } : {}),
    responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT },
    ...(introduction ? { introduction } : {}),
    ...(pilot ? { pilotRequest: pilot.request } : {}),
    ...(pilotSheet ? { pilotSheet } : {}),
    ...(pilotOfferFit ? { pilotOfferFit } : {}),
    ...(fitLines ? { fitLines } : {}),
    ...(moreFromSite ? { moreFromSite } : {}),
    // The "Validated" line, as on the job's Find jobs card (owner-approved, 2026-11-30).
    validated: companyValidatedFacts(record, { described: false, taskFamily, reading, video: true }),
  };
}

/**
 * Whether the server knows the sound-free copy of a saved video will not come (owner, 2026-12-02), from what it records:
 * the video was too large for frame extraction (`largeVideoIngestBlock`, the marker beside the capture, or the ask the
 * no-grant sweep recorded from it), so the Pipeline never receives it; the job's no-grant ending or its window ending is
 * recorded; or the job's grant window has passed (`websiteJobWorkWindow`), after which the Pipeline starts nothing more
 * for the job. The Pipeline does not report a copy it could not make (`website_company_clip.py` retries each pass), so
 * anything else is still "being prepared". Never throws: an unreadable fact is no failure.
 */
export async function companyVideoNotPrepared(requestId: string, record: Record<string, any>, nowEpoch = Date.now() / 1000): Promise<boolean> {
  try {
    const { recordedWebsiteJobNoGrantEnding, recordedWebsiteJobWindowEnding, websiteLargeVideoAsk } = await import("./websiteJobWindowEnding");
    const identity = siteWalkthroughIdentity(requestId, record);
    if (recordedWebsiteJobWindowEnding(record) || recordedWebsiteJobNoGrantEnding(record, requestId)
      || websiteLargeVideoAsk(record, requestId, identity.captureId)) return true;
    const { websiteJobWorkWindow } = await import("./websiteSceneSponsorship");
    if ((await websiteJobWorkWindow(record, nowEpoch)).ended) return true;
    const { largeVideoIngestBlock } = await import("./websiteLargeVideoBlock");
    return Boolean(await largeVideoIngestBlock(identity));
  } catch (error) {
    logger.warn({ error, requestId }, "Could not read whether the site's video can be prepared; the page says it is being prepared");
    return false;
  }
}

/**
 * The company's page for a described job (owner, 2026-11-29; spec 12): listed with no video yet. A company reads the
 * site's sentence and, when the site typed one under "Add details", its success rule, each after the deterministic
 * screening (`describedJobWordsForCompany`: the site's known identity, contact details and name-shaped words out; no
 * model pass, so nothing is spent; with the name check on, `describedJobModelScreening`, the video job's screening
 * instead: one pass for each exact text, under the job's one cap, nothing of it shown until that pass succeeds), the
 * site's tapped answers, the kind of job and the city and state. The success rule is shown where and as a video job's
 * is (`successRule`, `successRulePending`; owner, 2026-11-29, C-2). Never the site's name, street address, email or
 * anything else of it, and no packet facts, video reading, brief or simulation: none exists, and none is started from
 * here. Where the video would be, the page offers "Ask for a video" (`videoAsk`). Apply, Not a fit, Need more details,
 * Send my offer and Confirm work as on any listed job.
 *
 * `card`: an older job listed as its anonymized job card only (owner, 2026-12-02; `olderJobCard.ts`). The page is narrowed
 * to the card: the name-screened description (the same name check), the kind and the country, and says it is a job card
 * without a video (`card: true`). No answers, success rule, summary line, brief title or rows, "Validated" line, other
 * jobs of the site, video, "Ask for a video" or simulation; nothing is started for it but the name check.
 */
async function loadDescribedCompanyJobPage(requestId: string, viewer: { companyId: string }, record: Record<string, any>,
  details: { title: string; taskFamily: string }, brief: FirebaseFirestore.DocumentData | undefined, card = false): Promise<CompanyJobPage> {
  const jobRef = db!.collection("inboundRequests").doc(requestId);
  // A card shows no answers (`olderJobCard.ts`).
  const facts = card ? null : readJobFacts(record);
  const [answerRow, country, known, about, askRow, introduction] = await Promise.all([
    jobRef.collection("robotTeamInterest").doc(viewer.companyId).get().then(doc => doc.data()),
    companyPlaceOf(record),
    knownSiteIdentity(record).catch(() => null),
    aboutTheSite(requestId, facts),
    import("./videoAsks").then(({ VIDEO_ASKS_COLLECTION }) => jobRef.collection(VIDEO_ASKS_COLLECTION).doc(viewer.companyId).get())
      .then(doc => doc.data()).catch(() => undefined),
    companyIntroductionOf(requestId, viewer.companyId),
  ]);
  const taskFamily = details.taskFamily;
  const question = questionOnReply(answerRow);
  const clarification = question ? clarificationOnReply(answerRow, question.id) : undefined;
  // The job's brief, written at posting from the site's description (owner, 2026-11-30), when it was written from what the
  // record holds now; a job with none gets one written in the background, never waited for (the catalog's rows meanwhile).
  // A card neither reads nor starts one.
  const { jobBriefOfRecord, requestJobBrief } = await import("./jobBrief");
  const jobBrief = card ? { current: null, wanted: false, estimates: null, sentence: "" } : jobBriefOfRecord(record, brief);
  if (jobBrief.wanted) requestJobBrief(requestId);
  const fitInput = { jobBrief: jobBrief.current, estimates: null, sentence: jobBrief.sentence, facts, taskFamily, reading: null,
    estimated: new Set<JobFactKey>(), robotKinds: robotPreferenceOf(record), dates: jobDatesOf(record) };
  // The name check off: the deterministic screening alone, nothing spent. On (`describedJobModelScreening`, the default):
  // the sentence, the success rule and the reply as a video job's page reads them (`siteSentenceForCompany`,
  // `siteWordsStateForCompany`, `siteReplyStateForCompany`), empty or not ready until the model pass has succeeded for
  // the exact text, which is started here, waiting a little. The brief's words (its rows and title) go the same way.
  let sentence: string, successRead: ReturnType<typeof siteWordsStateForCompany>, replyRead: ReturnType<typeof siteReplyStateForCompany> | null;
  let fit: FitSummaryRow[], briefTitle: string | null;
  if (!describedJobModelScreening()) {
    sentence = describedJobWordsForCompany(siteSentenceSource(brief), known);
    successRead = card ? { state: "shown", text: "" }
      : known ? { state: "shown", text: describedJobWordsForCompany(siteSuccessRuleSource(brief), known) } : { state: "pending" };
    const text = clarification === undefined ? null : describedJobWordsForCompany(clarification, known) || null;
    replyRead = text === null ? null : { state: "shown", text };
    fit = card ? [] : companyFitSummary(fitInput, known, NOTHING_SCREENED(), true);
    briefTitle = card ? null : companyBriefTitle(jobBrief.current, known, NOTHING_SCREENED(), true);
  } else if (card) {
    // The card's one name check: its sentence and the site's own reply, nothing else of it.
    const read = (results: Screenings) => ({ sentence: siteSentenceForCompany(brief, known, results),
      reply: clarification === undefined ? null : siteReplyStateForCompany(clarification, known, results) });
    const screenings = await loadScreenings(requestId);
    let words = read(screenings);
    if (screenings.missing.length && await screenAndWait(requestId, screenings.missing, 4_000)) words = read(await loadScreenings(requestId));
    sentence = words.sentence;
    successRead = { state: "shown", text: "" };
    replyRead = words.reply;
    fit = [];
    briefTitle = null;
  } else {
    const read = (results: Screenings) => ({ sentence: siteSentenceForCompany(brief, known, results),
      successRule: siteWordsStateForCompany(siteSuccessRuleSource(brief), known, results),
      reply: clarification === undefined ? null : siteReplyStateForCompany(clarification, known, results),
      fit: companyFitSummary(fitInput, known, results), title: companyBriefTitle(jobBrief.current, known, results) });
    const screenings = await loadScreenings(requestId);
    let words = read(screenings);
    if (screenings.missing.length && await screenAndWait(requestId, screenings.missing, 4_000)) words = read(await loadScreenings(requestId));
    sentence = words.sentence;
    successRead = words.successRule;
    replyRead = words.reply;
    fit = words.fit;
    briefTitle = words.title;
  }
  const reply = replyRead?.state === "shown" ? replyRead.text : null;
  // As on a video job's page: the rule once shown; while the site gave one that is not shown yet, said so, never its words.
  const successRule = successRead.state === "shown" ? successRead.text : "";
  const successRulePending = !card && successRead.state !== "shown" && Boolean(siteSuccessRuleSource(brief));
  // The company reads the site's reply now: its "The site answered your question" is queued if it is not yet (G-8).
  if (reply !== null) await queueClarificationNotice(requestId, viewer.companyId);
  // No summary line on a card: none is picked (nothing spent) and none is shown.
  const summaryLine = card ? null : await summaryLineForCompany(requestId, sentence, known, siteSentenceSource(brief));
  const pilot = await import("./pilotOffers").then(({ companyPilotRequestOf }) => companyPilotRequestOf(requestId, viewer.companyId, answerRow))
    .catch(error => { logger.warn({ error, requestId }, "Could not read the site's pilot request"); return null; });
  const pilotSheet = pilot?.request.introducedAtIso ? await import("./pilotOffers").then(({ pilotSheetOf }) =>
    pilotSheetOf(pilot.stored, { sentence, done: successRule || null })) : null;
  const pilotOfferFit = pilot || isInternalTestJob(record) ? null
    : await import("./pilotOffers").then(({ companyOfferFitFor }) => companyOfferFitFor(requestId, viewer.companyId, record, taskFamily))
      .catch(error => { logger.warn({ error, requestId }, "Could not read the company's own offer"); return null; });
  // Why its offer fits and what to check on the visit (spec 2026-12-09, part D): the site's words only as this page sends them.
  const fitLines = isInternalTestJob(record) ? null
    : await import("./pilotOffers").then(({ companyFitLinesFor }) => companyFitLinesFor(requestId, viewer.companyId, record, taskFamily, sentence))
      .catch(error => { logger.warn({ error, requestId }, "Could not say why the company's offer fits"); return null; });
  // With them, read together: the site's record and the offer line, as on a video job's page; none on a card (its site
  // agreed to the card alone).
  const [moreFromSite, { siteRecord, siteHas }] = await Promise.all([isInternalTestJob(record) || card ? undefined
    : import("./sitePoster").then(({ moreFromSiteForCompany }) => moreFromSiteForCompany(requestId, record, viewer.companyId))
      .catch(error => { logger.warn({ error, requestId }, "Could not read the site's other jobs"); return undefined; }),
  siteProfileFor(requestId, pilotOfferFit, facts, card)]);
  const askedAtIso = typeof askRow?.askedAtIso === "string" ? askRow.askedAtIso : null;
  // The site's video is saved and its clip is being made (finding D-9): "The video is being prepared.", no "Ask for a video";
  // or, once the server knows that clip will not come, "The site's video could not be prepared." (owner, 2026-12-02).
  // A card says nothing of any video it may have: none is shared.
  const videoSaved = !card && await import("./videoAsks").then(({ describedVideoSaved }) => describedVideoSaved(requestId, record));
  const videoNotPrepared = videoSaved && await companyVideoNotPrepared(requestId, record);
  return {
    schemaVersion: "company_job_page.v1",
    id: requestId,
    title: details.title,
    // The job's one title for companies (C2-2, X2-6; `companyJobTitle.ts`): the one settled when it was sent, else the
    // brief's concise title once screened (owner, 2026-11-30), else its summary line, else the category title. A card's is
    // the category title.
    headline: card ? jobHeadline({ kind: null, object: null, actions: [], taskFamily, fallback: jobTitleForDisplay(details.title) })
      : companyJobTitle(record, brief, known, describedJobModelScreening(), { briefTitle, summaryLine,
        categoryTitle: jobHeadline({ kind: null, object: null, actions: [], taskFamily, fallback: jobTitleForDisplay(details.title) }) }),
    headlineFacts: rateInWords(facts),
    taskFamily,
    publishedAtIso: String(record.public_task_listing?.approvedAtIso ?? ""),
    sentence,
    ...(summaryLine ? { summaryLine } : {}),
    ...(successRule ? { successRule } : {}),
    ...(successRulePending ? { successRulePending: true as const } : {}),
    jobFacts: jobFactsInWords(facts, taskFamily, null),
    // The brief's rows once its words are screened, else the catalog's rows (`companyFitSummary`).
    fitSummary: fit,
    country,
    video: videoNotPrepared ? { state: "not_prepared" } : videoSaved ? { state: "preparing" } : { state: "none" },
    described: true,
    ...(card ? { card: true as const } : videoSaved ? {} : { videoAsk: { askedAtIso } }),
    thumbnailUrl: null,
    thumbnailSource: null,
    ...(jobBrief.current?.drawing ? { drawing: jobBrief.current.drawing } : {}),
    simulationDownload: { state: "not_finished" },
    simulation: { state: "not_finished" },
    simulationStatus: null,
    packetFacts: null,
    visitMustConfirm: [...visitMustConfirm(null, taskFamily)],
    aboutSite: about,
    siteRecord,
    ...(siteHas ? { siteHas } : {}),
    myAnswer: answerRow && isCompanyResponseState(answerRow.state) ? { state: answerRow.state,
      inputs: typeof answerRow.inputs === "string" ? answerRow.inputs : "", updatedAtIso: String(answerRow.updatedAtIso ?? ""),
      statementVersion: typeof answerRow.statementVersion === "string" ? answerRow.statementVersion : null,
      ...(answerRow.details ? { details: answerRow.details } : {}),
      ...(siteSeenAtOf(answerRow) ? { siteSeenAtIso: siteSeenAtOf(answerRow)! } : {}) } : null,
    ...(question && clarification ? { clarification: { question: question.text, answer: reply,
      ...(replyRead?.state === "limit" ? { limitReached: true as const } : {}) } } : {}),
    ...(question && !clarification && replyByIso(answerRow?.questionAskedAtIso) ? { pendingQuestion: {
      askedAtIso: String(answerRow!.questionAskedAtIso), replyByIso: replyByIso(answerRow!.questionAskedAtIso)!,
      reminded: answerRow?.replyReminder?.questionId === question.id } } : {}),
    responseStatement: { version: COMPANY_RESPONSE_STATEMENT_VERSION, text: COMPANY_RESPONSE_STATEMENT },
    ...(introduction ? { introduction } : {}),
    ...(pilot ? { pilotRequest: pilot.request } : {}),
    ...(pilotSheet ? { pilotSheet } : {}),
    ...(pilotOfferFit ? { pilotOfferFit } : {}),
    ...(fitLines ? { fitLines } : {}),
    ...(moreFromSite ? { moreFromSite } : {}),
    ...(card ? {} : { validated: companyValidatedFacts(record, { described: true, taskFamily, reading: null, video: videoSaved }) }),
  };
}
