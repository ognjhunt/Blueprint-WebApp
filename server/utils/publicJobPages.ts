/**
 * Public pages per job, with identity removed (owner, 2026-12-08): an open job can be found from Google and AI search as a
 * job on a job board can. A page shows only what the job's site agreed to list publicly and what has passed the same
 * free-text screening the other side reads: the screened summary, the kind of robot wanted, the state, a few fact values
 * and the day it was posted. Never the site's name, a person's name, a street, a city, contact details, a link, the video,
 * an internal id, or any word that has not passed the screening (`siteWordsStateForCompany`).
 *
 * A job gets a page only when ALL hold: it is posted under a statement that says so (`publicPageStatementVersion`, v10 or v11),
 * it is listed to companies by the one rule companies and "Open now" use (`teamJobAccess`, a described job, never an older
 * job's card or an internal test job), it is in the United States, and its words read "shown" (not pending, not held at a
 * limit, not failed): until then it has no page and no raw fallback.
 *
 * One index of every such job is kept at most ten minutes and shared by every reader (`sharedRead`), so the unauthenticated
 * routes never scan per request. The web process builds the next one a little before that (`startPublicJobIndexRefresh`),
 * so no visitor waits for it; a withdrawal still empties the kept one and any build under way. The page's address is an HMAC of the job id (`publicJobSlug`), never the id; the map back
 * to the job stays inside this module (`jobIdForPublicSlug`, for an approved company opening its own page of the job).
 */
import { createHmac } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import type { InboundRequest } from "../types/inbound-request";
import { forgetWhenPublicListsChange } from "./publicListsChanged";
import { sharedRead } from "./sharedRead";
import { jobTitleForDisplay } from "../../client/src/types/taskBrowse";
import { PUBLIC_PAGE_AUTHORITY_VERSIONS, publicPageStatementVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { robotPreferenceOf } from "../../client/src/lib/robotPreference";
import { ROBOT_KIND_LABELS, robotKindsShown, type RobotKind } from "../../client/src/lib/robotKinds";
import { US_STATE_NAMES } from "../../client/src/lib/pilotOffers";
import { JOB_FACT_SHORT_LABELS, KINDS_OF_JOB_TYPE, jobFactLabel, type JobFactKey } from "../../client/src/lib/jobFacts";
import { publicJobKind } from "../../client/src/lib/companyJobPage";
import { readJobFacts } from "./jobFacts";
import { jobReadingOf } from "./siteRobotFit";
import { loadCompanyJobAccess, teamJobAccess } from "./teamJobAccess";
import { projectTaskBrowseCard, sharedOpenNowEntries, refreshOpenNowEntries } from "./taskBrowse";
import { resetOpenNowDemandCache } from "./openNowDemand";
import { companyBriefTitle, companyStateOf, countryOf, knownSiteIdentity, siteSentenceSource, summaryLineForCompany } from "./companyJobPage";
import { describedJobModelScreening, describedJobSentenceHold } from "./describedJob";
import { companyJobTitle } from "./companyJobTitle";
import { loadScreenings, screenInBackground, siteWordsDeterministic, siteWordsStateForCompany } from "./freeTextScreening";


/** A public page's address segment: an opaque reference, not the job's id. */
export const PUBLIC_JOB_SLUG = /^j-[a-f0-9]{32}$/;
/** The longest an index is served (owner, 2026-12-08: the routes are unauthenticated and reads cost money). */
export const PUBLIC_JOB_INDEX_FRESH_MS = 10 * 60_000;
/** How often the web process builds the next one: with half a minute to spare, far more than a build takes. */
export const PUBLIC_JOB_INDEX_REFRESH_MS = PUBLIC_JOB_INDEX_FRESH_MS - 30_000;
/** The longest summary a page shows; longer words are cut at a word. */
export const PUBLIC_SUMMARY_MAX = 900;
/** Records read at a time while the index is built, so they are never all held at once. */
const BUILD_PAGE_SIZE = 200;
/** Jobs read at once while the index is built. */
const BUILD_CONCURRENCY = 12;

export interface PublicJobFact { label: string; value: string }

/** One open job as the public sees it. No id, no name, no place below the state, no link, no media. */
export interface PublicJob {
  slug: string;
  title: string;
  /** The kind of job in fixed words (`publicJobKind`), for the page's structured data. */
  jobKind: string;
  /** The kind's fixed key (`publicJobKind`), for the drawing the list shows beside the job. */
  jobKindKey: string;
  /** The kinds of robot the site wants; empty is any kind. */
  robotKinds: RobotKind[];
  robotLabel: string;
  stateCode: string | null;
  /** The US state's name, or "United States" when the job gives none. */
  stateName: string;
  /** The screened words, paragraphs apart by a blank line. */
  summary: string;
  facts: PublicJobFact[];
  /** Day posted, `YYYY-MM-DD`, and the full time, for the sitemap's lastmod. */
  postedOn: string;
  postedAtIso: string;
}

/** Why a job that once could have a page has none now (the page answers 410). */
const GONE_REASONS: ReadonlySet<string> = new Set(["consent_withdrawn", "closed_by_site", "job_ended", "blueprint_hold", "authority_ended",
  "operator_paused", "rights_blocked", "rights_needs_review", "not_listed", "kept_private", "restricted_to_named_teams", "described_words_held"]);

export interface PublicJobIndex {
  /** Open jobs, newest first. */
  open: PublicJob[];
  bySlug: Map<string, PublicJob>;
  /** Slugs of jobs posted under the public-page statement that are closed, withdrawn or no longer listed. */
  gone: Set<string>;
  builtAtIso: string;
}

type IndexInternals = PublicJobIndex & { jobIdBySlug: Map<string, string> };

/** The page address of a job: an HMAC of its id under the server's signing secret; null when none is configured (no pages then). */
export function publicJobSlug(jobId: string): string | null {
  const secret = String(process.env.TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET || "").trim();
  return secret ? `j-${createHmac("sha256", secret).update(`public-job-page:${jobId}`).digest("hex").slice(0, 32)}` : null;
}

const FACT_KEYS: readonly JobFactKey[] = ["maxLoadedWeightKg", "weight", "size", "perHour", "hours", "pickupHandoff"];
const FACT_LABELS: Partial<Record<JobFactKey, string>> = { maxLoadedWeightKg: "Heaviest item", weight: "Heaviest item", size: "Item size",
  perHour: "How often", hours: "Hours", pickupHandoff: "Pickup" };

/** A few of the site's answers as values only (fixed choices or a typed number), never a quote of its words. */
export function publicFactsOf(record: Record<string, any>): PublicJobFact[] {
  const facts = readJobFacts(record);
  if (!facts) return [];
  const out: PublicJobFact[] = [];
  const said = new Set<string>();
  for (const key of FACT_KEYS) {
    const code = (facts as Record<string, unknown>)[key];
    if (typeof code !== "string" || code === "unsure") continue;
    const value = jobFactLabel(key, code);
    const label = FACT_LABELS[key] ?? JOB_FACT_SHORT_LABELS[key];
    if (!value || said.has(label)) continue;
    said.add(label);
    out.push({ label, value });
  }
  return out;
}

/** The words cut at a word, with an ellipsis; whole when short. */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

/**
 * One job as a public page reads it, or why it has none: "open" with the page, "gone" for a job that was listed and is
 * not now, "none" for anything else (not under the statement, not in the United States, words not shown yet).
 */
async function classify(id: string, record: Record<string, any>):
  Promise<{ kind: "open"; job: PublicJob } | { kind: "gone" } | { kind: "none" }> {
  const slug = publicJobSlug(id);
  if (!slug) return { kind: "none" };
  const request = record?.request;
  // Posted (or agreed on its page) under the statement that says the job is listed publicly: nothing else gets a page.
  if (request?.buyerType !== "site_operator" || request.capture_region !== "us"
    || !publicPageStatementVersion(request.description_authority?.statement_version)) return { kind: "none" };
  // A job already withdrawn, closed or held says so on its own record: nothing else is read for it. Everything that would
  // be read beside it can only close it for another of the same reasons.
  const settled = teamJobAccess(record);
  if (!settled.listed && GONE_REASONS.has(settled.reason)) return { kind: "gone" };
  const { access, brief } = await loadCompanyJobAccess(id, record);
  if (!access.listed) return GONE_REASONS.has(access.reason) || request.description_authority?.revoked_at_iso
    || request.description_authority?.withdrawn_at_iso ? { kind: "gone" } : { kind: "none" };
  const listed = projectTaskBrowseCard(id, record as unknown as InboundRequest, access);
  // Only a described job (never an older job's card), listed with a posting day, in the United States.
  if (!listed || listed.card || !listed.described || !/^\d{4}-\d{2}-\d{2}/.test(String(listed.publishedAtIso ?? ""))) return { kind: "none" };
  // The deterministic name check is not enough for a public page: the model pass over the words must have run.
  if (!describedJobModelScreening()) return { kind: "none" };
  const source = siteSentenceSource(brief);
  if (describedJobSentenceHold(source)) return { kind: "none" };
  // Reads that need nothing from each other, started together; each keeps its own handling of a failure.
  const [country, known, screenings] = await Promise.all([countryOf(record).catch(() => null),
    knownSiteIdentity(record).catch(() => null), loadScreenings(id)]);
  if (country !== "United States" || !known) return { kind: "none" };
  const read = siteWordsStateForCompany(source, known, screenings);
  // Not shown (pending, held at a limit, failed): no page yet, never a raw fallback. The pass starts now, as it does when a company reads.
  if (read.state !== "shown") { screenInBackground(id, screenings.missing); return { kind: "none" }; }
  if (!read.text.trim()) return { kind: "none" };
  const summary = cutAtWord(read.text.trim(), PUBLIC_SUMMARY_MAX);
  if (describedJobSentenceHold(summary)) return { kind: "none" };
  // The job's one title for companies (`companyJobTitle.ts`), read exactly as the company's card reads it; only words that
  // the deterministic pass leaves whole stand, else the category title in fixed words.
  let jobBrief: ReturnType<(typeof import("./jobBrief"))["jobBriefOfRecord"]> | null = null;
  try { jobBrief = (await import("./jobBrief")).jobBriefOfRecord(record, brief); } catch { jobBrief = null; }
  const categoryTitle = jobTitleForDisplay(listed.title);
  const summaryLine = await summaryLineForCompany(id, read.text, known, source).catch(() => null);
  const briefTitle = companyBriefTitle(jobBrief?.current ?? null, known, screenings);
  let title = companyJobTitle(record, brief, known, true, { briefTitle, summaryLine, categoryTitle }).trim();
  if (!title || describedJobSentenceHold(title) || siteWordsDeterministic(title, known).trim() !== title) title = categoryTitle;
  const { kind, kindKey } = publicJobKind({ taskFamily: listed.taskFamily, categoryTitle, readerKind: jobReadingOf(record)?.kind ?? null,
    categoryKinds: KINDS_OF_JOB_TYPE[listed.taskFamily] });
  const stateCode = await companyStateOf(record).catch(() => null);
  const robotKinds = robotKindsShown(robotPreferenceOf(record));
  return { kind: "open", job: { slug, title, jobKind: kind, jobKindKey: kindKey, robotKinds,
    robotLabel: robotKinds.length ? robotKinds.map(item => ROBOT_KIND_LABELS[item]).join(", ") : "Any kind of robot",
    stateCode: stateCode && US_STATE_NAMES[stateCode] ? stateCode : null,
    stateName: stateCode && US_STATE_NAMES[stateCode] ? US_STATE_NAMES[stateCode] : "United States", summary,
    facts: publicFactsOf(record), postedOn: listed.publishedAtIso.slice(0, 10), postedAtIso: listed.publishedAtIso } };
}

async function buildIndex(): Promise<IndexInternals> {
  if (!db) throw new Error("Public jobs unavailable");
  // One query (a single-field `in`, served by the automatic index) for every job posted under a public-page statement (v10 or v11), open or closed (a closed one answers 410).
  const query = db.collection("inboundRequests")
    .where("request.description_authority.statement_version", "in", [...PUBLIC_PAGE_AUTHORITY_VERSIONS])
    .orderBy("__name__").limit(BUILD_PAGE_SIZE);
  const open: PublicJob[] = [];
  const gone = new Set<string>();
  const jobIdBySlug = new Map<string, string>();
  const classifyAll = async (docs: FirebaseFirestore.QueryDocumentSnapshot[]) => {
    for (let at = 0; at < docs.length; at += BUILD_CONCURRENCY) await Promise.all(docs.slice(at, at + BUILD_CONCURRENCY).map(async doc => {
      try {
        const result = await classify(doc.id, doc.data() as Record<string, any>);
        const slug = publicJobSlug(doc.id);
        if (result.kind === "open") { open.push(result.job); jobIdBySlug.set(result.job.slug, doc.id); }
        else if (result.kind === "gone" && slug) { gone.add(slug); jobIdBySlug.set(slug, doc.id); }
      } catch (error) {
        // One job that cannot be read has no page for now; the others are served.
        logger.warn({ err: error, requestId: doc.id }, "Could not read a job for its public page");
      }
    }));
  };
  for (let after: string | null = null; ;) {
    const page: FirebaseFirestore.QuerySnapshot = await (after ? query.startAfter(after) : query).get();
    await classifyAll(page.docs);
    if (page.docs.length < BUILD_PAGE_SIZE) break;
    after = page.docs[page.docs.length - 1].id;
  }
  open.sort((a, b) => b.postedAtIso.localeCompare(a.postedAtIso) || a.slug.localeCompare(b.slug));
  return { open, bySlug: new Map(open.map(job => [job.slug, job])), gone, jobIdBySlug, builtAtIso: new Date().toISOString() };
}

const shared = sharedRead(buildIndex, PUBLIC_JOB_INDEX_FRESH_MS);

/** The index of public jobs, shared by every reader for ten minutes. */
export async function publicJobIndex(nowMs?: number): Promise<PublicJobIndex> {
  await forgetIfChanged(nowMs);
  const { jobIdBySlug: _private, ...index } = await shared.get(nowMs);
  void _private;
  return index;
}

/** Builds the next index beside the kept one (`sharedRead.refresh`), which is served until it lands. */
export async function refreshPublicJobIndex(): Promise<void> {
  await forgetIfChanged();
  // With the count of jobs shown only to approved companies, which /jobs and /jobs.json read beside the index.
  await Promise.all([shared.refresh(), refreshOpenNowEntries()]);
}

/**
 * For the web process: an index built as it starts and again before each runs out. Returns how to stop it. Does nothing
 * where Firebase is not configured.
 */
export function startPublicJobIndexRefresh(): () => void {
  if (!db) return () => undefined;
  const failed = (error: unknown) => { logger.warn({ err: error }, "Could not build the public job index ahead of a visitor"); };
  moreForApprovedCompanies().catch(failed);
  const timer = setInterval(() => { refreshPublicJobIndex().catch(failed); }, PUBLIC_JOB_INDEX_REFRESH_MS);
  timer.unref?.();
  return () => clearInterval(timer);
}

/** The next reader reads again (a withdrawal calls it, so its page answers 410 at once). */
export function forgetPublicJobIndex(): void { shared.forget(); resetOpenNowDemandCache(); }
/** A withdrawal another process took empties these too (`publicListsChanged.ts`). */
const forgetIfChanged = forgetWhenPublicListsChange(forgetPublicJobIndex);

/**
 * How many jobs are listed to approved companies right now and have no public page (owner, 2026-12-10: "+ N more shown only
 * to approved companies" on Find jobs). "Listed" is exactly what "Open now" counts (`listOpenNowEntries`), so a closed or
 * withdrawn job is never in it; a job with a public page is taken out by its id, so no job is counted twice and the number
 * is never negative. A total only: no state, no kind, no id leaves this function.
 */
export async function moreForApprovedCompanies(): Promise<number> {
  await forgetIfChanged();
  const [index, listed] = await Promise.all([shared.get(), sharedOpenNowEntries()]);
  const withPage = new Set(index.open.map(job => index.jobIdBySlug.get(job.slug)));
  return new Set(listed.entries.map(entry => entry.id).filter(id => !withPage.has(id))).size;
}

/** The job a page address names, for an approved company opening the job's own page, from the same index; null otherwise. */
export async function jobIdForPublicSlug(slug: string): Promise<string | null> {
  if (!PUBLIC_JOB_SLUG.test(slug)) return null;
  await forgetIfChanged();
  return (await shared.get()).jobIdBySlug.get(slug) ?? null;
}

/** A job's public page address while it is open: for the site's own job page. Null when it has none. */
export async function publicJobPathFor(jobId: string): Promise<string | null> {
  const slug = publicJobSlug(jobId);
  if (!slug) return null;
  await forgetIfChanged();
  const index = await shared.get();
  return index.bySlug.has(slug) ? `/jobs/${slug}` : null;
}

/** What `/jobs` lists: jobs filtered by robot kind and state, newest first, a page at a time. */
export const PUBLIC_JOBS_PAGE_SIZE = 20;
export interface PublicJobsQuery { robot?: string | null; state?: string | null; kind?: string | null; page?: number; pageSize?: number }
export interface PublicJobsPage { jobs: PublicJob[]; total: number; page: number; pages: number;
  robot: RobotKind | null; state: string | null; kind: string | null;
  /** What the filters offer: only kinds and states with an open job. */
  kindOptions: Array<{ value: string; count: number }>;
  robotOptions: Array<{ value: RobotKind; label: string; count: number }>; stateOptions: Array<{ code: string; name: string; count: number }> }

export function queryPublicJobs(index: PublicJobIndex, query: PublicJobsQuery = {}): PublicJobsPage {
  const robot = ROBOT_KIND_LABELS[query.robot as RobotKind] ? query.robot as RobotKind : null;
  const state = query.state && US_STATE_NAMES[String(query.state).toUpperCase()] ? String(query.state).toUpperCase() : null;
  // The kind of job is matched by its words, any case; a kind no open job has matches nothing (an empty list, not an error).
  const wanted = typeof query.kind === "string" && query.kind.trim() ? query.kind.trim().toLowerCase() : null;
  const kindCounts = new Map<string, number>();
  for (const job of index.open) kindCounts.set(job.jobKind, (kindCounts.get(job.jobKind) ?? 0) + 1);
  const kind = wanted ? [...kindCounts.keys()].find(value => value.toLowerCase() === wanted) ?? "" : null;
  const matches = index.open.filter(job => (!robot || job.robotKinds.includes(robot)) && (!state || job.stateCode === state) && (kind === null || job.jobKind === kind));
  const size = Math.min(100, Math.max(1, Math.floor(Number(query.pageSize) || PUBLIC_JOBS_PAGE_SIZE)));
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(query.page) || 1)));
  const robotCounts = new Map<RobotKind, number>(), stateCounts = new Map<string, number>();
  for (const job of index.open) {
    for (const kind of job.robotKinds) robotCounts.set(kind, (robotCounts.get(kind) ?? 0) + 1);
    if (job.stateCode) stateCounts.set(job.stateCode, (stateCounts.get(job.stateCode) ?? 0) + 1);
  }
  return { jobs: matches.slice((page - 1) * size, page * size), total: matches.length, page, pages, robot, state, kind,
    kindOptions: [...kindCounts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    robotOptions: [...robotCounts].map(([value, count]) => ({ value, label: ROBOT_KIND_LABELS[value], count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    stateOptions: [...stateCounts].map(([code, count]) => ({ code, name: US_STATE_NAMES[code], count }))
      .sort((a, b) => a.name.localeCompare(b.name)) };
}

/** Whole days since a job was posted, for "Posted N days ago". */
export function daysSincePosted(postedAtIso: string, nowMs = Date.now()): number {
  const posted = Date.parse(postedAtIso);
  return Number.isFinite(posted) ? Math.max(0, Math.floor((nowMs - posted) / 86_400_000)) : 0;
}
export function postedAgo(postedAtIso: string, nowMs = Date.now()): string {
  const days = daysSincePosted(postedAtIso, nowMs);
  return days === 0 ? "Posted today" : days === 1 ? "Posted 1 day ago" : `Posted ${days} days ago`;
}
