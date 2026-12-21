import { useEffect, useState, type ReactNode } from "react";
import { PAST_DEPLOYMENTS_PATH, PAST_DEPLOYMENTS_ROW_LABEL, pastDeploymentsCountLine } from "@/lib/pastDeployments";
import { Link } from "wouter";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { BOOKING_NUDGE, BOOKING_NUDGE_PRESS, PILOT_OFFER_JOB_TYPE_LABELS, PILOT_OFFER_NONE_YET, pilotOfferStatementLists, type OfferJobType,
  type PilotOfferLine, type PilotOfferView } from "@/lib/pilotOffers";
import { SITE_SAW_APPLICATION_TAG } from "@/lib/companyJobActivity";
import { RESPONDED_TAGS, STANDING_FILTER_PARAM, standingMatches, type CompanyHomeCounts, type StandingFilter } from "@/lib/companyHome";
import { JOB_PREFERENCES_PATH } from "@/lib/jobPreferences";
import { TERMS_PROMPT } from "@/lib/companyResponses";
import { ROBOT_KIND_LABELS, companyPagePath, robotKindsOf, robotKindsShown, type RobotKind } from "@/lib/companyProfiles";
import { STANDS_BEHIND_NUDGE, STANDS_BEHIND_NUDGE_PRESS, anyNotStated, sanitizeStandsBehind, type StandsBehind } from "@/lib/standsBehind";
import { jobTitleForDisplay, type TaskBrowseCard } from "@/types/taskBrowse";
import { LineIcon, type LineIconName } from "@/components/site/BenchArt";
import { OfferKindIcon } from "./BenchJobIcon";
import { CompanyAsideNav, type CompanyAsideKey } from "./CompanyAsideNav";
import "./workspaceStyles";
import "./company-home.css";

/**
 * A deployment company's home (`/app`), drawn as Bench draws it (2026-12-11; before that the home of a deployment team,
 * owner, 2026-12-01): its name with Find jobs; on the left the places it can open and its public company page; on the
 * right what waits on its press, the new jobs that fit its offers, the responses it sent and the sites it agreed to meet
 * (each opening Find jobs filtered to them), its deployment offers, and what it did lately.
 *
 * Only the company's own data, read with its own sign-in: Find jobs' own cards and counts (`/api/site-worlds/tasks`, the
 * same cards and the same fields Find jobs shows it) and its own offers (`/api/site-worlds/pilot-offer`). Nothing about a
 * site beyond what Find jobs already shows the company.
 */

/* ------------------------------------------------------------------ words */

/**
 * With no published offer, publishing it is the company's one primary action (C2-4, owner-approved 2026-11-30); its own
 * optional action, not the first thing a new company is told to do (the "first yes" design, 2026-12-14).
 */
export const PUBLISH_OFFER_LABEL = "Publish your offer";
export const PUBLISH_OFFER_WHY = "Once it is published, you see the jobs that fit it.";
export const PUBLISH_CALLOUT_HEADING = "Publish a deployment offer";
export const NO_JOB_FITS_YET = "No live job fits your deployment offer yet.";
/** Jobs fit, and the company has answered or agreed to meet on every one of them. */
export const NO_NEW_JOB_FITS = "No new job fits your deployment offer.";
export const HOME_EYEBROW = "Your deployment team's home";

export type StatKey = "new" | "waiting" | "responded" | "introduced";

export const WAITING_HEADING = "Waiting on you";
export const WAITING_EMPTY = "Nothing waits on you.";
export const SITE_ASKED_LINE = "A site asked for your offer";
/** Bench's words for the press that opens the job at its response, where Confirm is. */
export const REVIEW_REQUEST = "Review request";
export const REVIEW_JOB = "Review job";
export const NEW_JOBS_HEADING = "New jobs that fit";
/** Neither an offer nor job preferences (2026-12-14): the way to job preferences. */
export const NEW_JOBS_NO_PREFERENCES = "Tell us which jobs you want, and the new ones that match show here.";
export const SET_JOB_PREFERENCES = "Set job preferences";
/** Job preferences and no published offer, and no new job matches them. */
export const NO_NEW_JOB_MATCHES = "No new job matches your job preferences yet.";
export const SEE_ALL = "See all";
/** Bench's quiet link under a section's rows: the count, opening Find jobs filtered to those jobs ("See all 4 in Find
 * jobs"); a screen reader also hears what it counts. */
export const countLinkWords = (count: number) => count === 1 ? "See 1" : `${SEE_ALL} ${count}`;
/** The two folds under the new jobs (Bench): what the company sent, and the sites it agreed to meet. */
export const RESPONSES_HEADING = "Responses sent";
export const RESPONSES_EMPTY = "No responses sent yet.";
export const MEET_HEADING = "Agreed to meet";
export const MEET_EMPTY = "No meetings yet.";
export const OPEN_IN_FIND_JOBS = "Open them in Find jobs";
export const OFFERS_HEADING = "Your deployment offers";
export const ADD_ANOTHER_OFFER = "Add another offer";
export const ONE_PER_KIND = "One per kind of job, up to three.";
export const NO_ROBOTS_SAID = "No robots said yet";
export const ACTIVITY_HEADING = "Recent activity";
export const ACTIVITY_EMPTY = "Nothing yet.";
/** The left column (Bench): where the company can go (`CompanyAsideNav.tsx`), then its public page. */
export { ASIDE_HEADING, ASIDE_LINKS } from "./CompanyAsideNav";
export const PAGE_HEADING = "Public company page";
export const PAGE_LISTED = "Listed";
/**
 * Who sees the company's terms (owner, 2026-12-16): sites whose job fits, under every offer statement, and anyone who
 * describes a job of a kind it takes, under `deployment-offer-2026-12-16.6` only. True for an offer under either.
 */
export const PAGE_WHAT_ANYONE_SEES = "Anyone can see it. Your terms are not on it. Sites whose job fits see them, and once you publish under the current statement, so does anyone who describes a job you take.";
export const PAGE_NOT_LISTED = "Not listed yet. Publish an offer and anyone can see your company page.";
export const NOT_APPROVED_HEADING = "Not approved yet";
/** Where to look (the page's own Find jobs press), not how approval works (owner, 2026-12-01). */
export const NOT_APPROVED_LINE = "Find jobs says where your company stands.";
/** A read that failed says nothing about the company, so the home does not either. */
export const JOBS_UNAVAILABLE = "Jobs could not be loaded.";
export const OFFERS_UNAVAILABLE = "Your deployment offers could not be loaded. Reload the page to try again.";

/* ------------------------------------------------------------------ paths */

/** Where the company's offer form is: one press from its home. */
export const DEPLOYMENT_OFFER_PATH = "/settings/deployment-offer";
export const offerPath = (index: number) => index === 1 ? DEPLOYMENT_OFFER_PATH : `${DEPLOYMENT_OFFER_PATH}?offer=${index}`;
/** Find jobs filtered to one of the home's counts (`TaskBrowse`'s `standing=`, and `fits=1` for the fit). */
export const standingJobsPath = (filter: StandingFilter, fits = false) =>
  `${BROWSE_JOBS_PATH}?${fits ? "fits=1&" : ""}${STANDING_FILTER_PARAM}=${filter}`;
/** The company's own page for a job, at its response, where Confirm is. */
export const jobResponsePath = (jobId: string) => `/jobs/${encodeURIComponent(jobId)}#your-response`;
const jobPath = (item: TaskBrowseCard) => item.jobUrl ?? `/jobs/${encodeURIComponent(item.id)}`;

/* ------------------------------------------------------------------ reading */

const NO_COUNTS: CompanyHomeCounts = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
const countOf = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
function countsOf(home: unknown): CompanyHomeCounts {
  if (!home || typeof home !== "object") return NO_COUNTS;
  const read = home as Record<string, unknown>;
  return { waiting: countOf(read.waiting), newFits: countOf(read.newFits), introduced: countOf(read.introduced),
    fitsUnanswered: countOf(read.fitsUnanswered), fits: countOf(read.fits),
    firstWaitingJobId: typeof read.firstWaitingJobId === "string" && read.firstWaitingJobId ? read.firstWaitingJobId : null };
}
const isCard = (value: unknown): value is TaskBrowseCard => Boolean(value) && typeof value === "object"
  && typeof (value as { id?: unknown }).id === "string";

export type CompanyHomeState = { state: "reading" } | { state: "not_approved" } | { state: "terms" }
  | { state: "unavailable"; retry: () => void }
  | { state: "ready"; offerPublished: boolean; counts: CompanyHomeCounts; items: TaskBrowseCard[];
    /** The company has job preferences that state something (2026-12-14): its new jobs read them when it has no offer. */
    preferencesSaved?: boolean };

/**
 * Find jobs' own list with the company's sign-in, and the counts the server made from those same cards (`home`,
 * `companyHomeCounts`). Nothing for a company that is not approved, one that has the current Terms to accept, or while the
 * list cannot be read; each said as what it is, as Find jobs says it.
 */
export function useCompanyHome(enabled: boolean): CompanyHomeState {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [home, setHome] = useState<CompanyHomeState>({ state: "reading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    setHome({ state: "reading" });
    const unavailable = () => { if (active) setHome({ state: "unavailable", retry: () => setAttempt(count => count + 1) }); };
    (async () => {
      const response = await fetch("/api/site-worlds/tasks", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = await response.json().catch(() => null);
      if (!active) return;
      if (response.status === 403 && body?.code === "terms_acceptance_required") { setHome({ state: "terms" }); return; }
      if (!response.ok || !body) { unavailable(); return; }
      if (body.access?.allowed === false) { setHome({ state: "not_approved" }); return; }
      if (body.access?.allowed !== true || !Array.isArray(body.items)) { unavailable(); return; }
      setHome({ state: "ready", offerPublished: body.offerPublished === true, counts: countsOf(body.home),
        items: body.items.filter(isCard), preferencesSaved: body.jobPreferencesSaved === true });
    })().catch(unavailable);
    return () => { active = false; };
  }, [enabled, currentUser?.uid, attempt]);
  return home;
}

export type CompanyOffersState = { state: "reading" } | { state: "failed" } | { state: "ready"; offer: PilotOfferView | null; lines: PilotOfferLine[];
  company: { name: string; website: string | null } | null; markSrc: string | null; hasMark: boolean;
  /** The company's own standing statements as sites see them (spec 2026-12-09); absent when the read did not say. */
  standsBehind?: StandsBehind };

const isLine = (value: unknown): value is PilotOfferLine => Boolean(value) && typeof value === "object"
  && [1, 2, 3].includes((value as { index?: unknown }).index as number) && Array.isArray((value as { kinds?: unknown }).kinds);

/**
 * The company's own offers, as its offer form reads them (`/api/site-worlds/pilot-offer`, its own sign-in): offer 1 with the
 * company's own fields, each offer in one line, its name and website as a site sees them, and its website icon, loaded with
 * the sign-in and shown from memory (never the company's server). A company that may not offer (403) reads as having none;
 * a read that failed is `failed`, never none.
 */
export function useCompanyOffers(enabled: boolean): CompanyOffersState {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [read, setRead] = useState<CompanyOffersState>({ state: "reading" });
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const response = await fetch("/api/site-worlds/pilot-offer", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      if (!body && response.status !== 403) { setRead({ state: "failed" }); return; }
      const offer: PilotOfferView | null = body?.offer && typeof body.offer === "object" ? body.offer : null;
      const lines: PilotOfferLine[] = Array.isArray(body?.offers) ? body.offers.filter(isLine)
        : offer ? [{ index: 1, published: offer.published === true, kinds: offer.kinds }] : [];
      const company = typeof body?.company?.name === "string" && body.company.name.trim()
        ? { name: body.company.name as string, website: typeof body.company.website === "string" ? body.company.website as string : null } : null;
      const digest = typeof body?.mark?.digest === "string" && /^[a-f0-9]{64}$/.test(body.mark.digest) ? body.mark.digest as string : null;
      setRead({ state: "ready", offer, lines, company, markSrc: null, hasMark: Boolean(digest),
        ...(body && "standsBehind" in body ? { standsBehind: sanitizeStandsBehind(body.standsBehind) } : {}) });
      if (digest && typeof URL.createObjectURL === "function") {
        // Any failure leaves the initials.
        const image = await withFirebaseAuthHeaders(currentUser)
          .then(headers => fetch(`/api/site-worlds/pilot-offer/mark?v=${digest}`, { headers }))
          .then(reply => reply.ok && (reply.headers.get("content-type") ?? "").startsWith("image/png") ? reply.blob() : null).catch(() => null);
        if (active && image) {
          objectUrl = URL.createObjectURL(image);
          const src = objectUrl;
          setRead(current => current.state === "ready" ? { ...current, markSrc: src } : current);
        }
      }
    })().catch(() => { if (active) setRead({ state: "failed" }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [enabled, currentUser?.uid]);
  return read;
}

/* ------------------------------------------------------------------ helpers */

const dayMs = 24 * 60 * 60 * 1000;
/** "today", "yesterday", "3 days ago", else the date ("Nov 12", with the year when it is not this year). */
export function whenWords(iso: string | null | undefined, now: Date = new Date()): string | null {
  const at = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(at)) return null;
  const startOfDay = (ms: number) => { const day = new Date(ms); return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()); };
  const days = Math.round((startOfDay(now.getTime()) - startOfDay(at)) / dayMs);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const date = new Date(at);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC",
    ...(date.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });
}
const publishedMs = (item: TaskBrowseCard) => Date.parse(String(item.publishedAtIso ?? "")) || 0;
const cardTitle = (item: TaskBrowseCard) => item.headline || jobTitleForDisplay(item.title);
/** The card's place without the country every listed job shares ("Charlotte, NC"). */
const placeOf = (item: TaskBrowseCard) => String(item.region ?? "").replace(/,\s*United States$/, "").trim();
const kindsInWords = (kinds: readonly OfferJobType[]) => kinds.map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind] ?? kind).join(", ");

/** The four counts, from the server's (`home`) where it has them, else from the cards themselves. */
export function statCounts(home: Extract<CompanyHomeState, { state: "ready" }>): Record<StatKey, number> {
  return { new: home.counts.newFits, waiting: home.counts.waiting, introduced: home.counts.introduced,
    responded: home.items.filter(item => (RESPONDED_TAGS as readonly string[]).includes(String(item.tag ?? ""))).length };
}

/** One entry of the timeline: the company's own step, when it happened, and where it opens. */
/** `seen`: the site opened its job page and saw the application (owner, 2026-12-07). */
export interface ActivityEntry { key: string; atIso: string; text: string; detail: string; href: string; icon: LineIconName; seen?: true }
const ACTIVITY_WORDS: Readonly<Partial<Record<NonNullable<TaskBrowseCard["tag"]>, { text: string; icon: LineIconName }>>> = {
  applied: { text: "You applied", icon: "next" }, sent: { text: "You sent your offer", icon: "next" },
  asked_question: { text: "You asked the site a question", icon: "mail" }, not_a_fit: { text: "You said not a fit", icon: "close" },
  asked_video: { text: "You asked for a video", icon: "play" }, introduced: { text: "You agreed to meet the site", icon: "tick" },
  asked: { text: SITE_ASKED_LINE, icon: "warn" },
};

/**
 * What the company did lately, newest first, from its own records: each job card's latest step and when (`tag`,
 * `tagAtIso`), and each offer's publishing and last save.
 */
export function recentActivity(items: readonly TaskBrowseCard[], lines: readonly PilotOfferLine[], limit = 6): ActivityEntry[] {
  const entries: ActivityEntry[] = [];
  for (const item of items) {
    const words = item.tag ? ACTIVITY_WORDS[item.tag] : undefined;
    if (!words || !item.tagAtIso || !Number.isFinite(Date.parse(item.tagAtIso))) continue;
    entries.push({ key: `job-${item.id}`, atIso: item.tagAtIso, text: words.text, detail: cardTitle(item),
      href: item.tag === "asked" ? jobResponsePath(item.id) : jobPath(item), icon: words.icon,
      ...(item.siteSeen && (item.tag === "applied" || item.tag === "sent") ? { seen: true as const } : {}) });
  }
  for (const line of lines) {
    const detail = `Offer ${line.index} · ${kindsInWords(line.kinds)}`;
    const published = line.publishedAtIso && Number.isFinite(Date.parse(line.publishedAtIso)) ? line.publishedAtIso : null;
    const saved = line.updatedAtIso && Number.isFinite(Date.parse(line.updatedAtIso)) ? line.updatedAtIso : null;
    if (published) entries.push({ key: `offer-${line.index}-published`, atIso: published, text: `You published offer ${line.index}`,
      detail, href: offerPath(line.index), icon: "doc" });
    if (saved && saved !== published) entries.push({ key: `offer-${line.index}-saved`, atIso: saved,
      text: line.published ? `You edited offer ${line.index}` : published ? `You paused offer ${line.index}` : `You saved offer ${line.index}`,
      detail, href: offerPath(line.index), icon: "edit" });
  }
  return entries.sort((a, b) => Date.parse(b.atIso) - Date.parse(a.atIso) || a.key.localeCompare(b.key)).slice(0, limit);
}

/* ------------------------------------------------------------------ pieces */

type ReadyHome = Extract<CompanyHomeState, { state: "ready" }>;

function SeeInFindJobs({ count, filter, what }: { count: number; filter: StandingFilter; what: readonly [string, string] }) {
  // One inline run inside the link (a flex box), so the hidden words add no gap to the visible line.
  return <Link className="cw-link" href={standingJobsPath(filter)}>
    <span>{countLinkWords(count)}<span className="sr-only"> {count === 1 ? what[0] : what[1]}</span> in Find jobs</span>
  </Link>;
}

/** A count beside a heading (Bench's counter): the number only, read with the heading. */
function Counter({ count }: { count: number }) {
  return <> <span className="cw-counter">{count}</span></>;
}

const robotsInWords = (kinds: readonly RobotKind[]) => kinds.length ? kinds.map(kind => ROBOT_KIND_LABELS[kind]).join(", ") : NO_ROBOTS_SAID;

function WaitingOnYou({ home }: { home: ReadyHome }) {
  const waiting = home.items.filter(item => item.standing === "waiting").sort((a, b) =>
    (Date.parse(String(b.tag === "asked" ? b.tagAtIso : "")) || publishedMs(b)) - (Date.parse(String(a.tag === "asked" ? a.tagAtIso : "")) || publishedMs(a)));
  const shown = waiting.slice(0, 5);
  return <section className="cw-priority" aria-labelledby="ch-waiting">
    <h2 id="ch-waiting">{WAITING_HEADING}{waiting.length > 0 && <Counter count={waiting.length} />}</h2>
    {!shown.length ? <p>{WAITING_EMPTY}</p> : <ul className="cw-plain">
      {shown.map(item => {
        const title = cardTitle(item), when = item.tag === "asked" ? whenWords(item.tagAtIso) : null, place = placeOf(item);
        return <li key={item.id} className="cw-decision">
          <div>
            <h3>{title}</h3>
            <p>{SITE_ASKED_LINE}{when ? ` ${when}` : ""}{place ? ` · ${place}` : ""}</p>
          </div>
          <Link className="cw-btn" href={jobResponsePath(item.id)}>{REVIEW_REQUEST}<span className="sr-only"> on {title}</span></Link>
        </li>;
      })}
    </ul>}
    {waiting.length > 0 && <SeeInFindJobs count={waiting.length} filter="waiting" what={["request waiting on you", "requests waiting on you"]} />}
  </section>;
}

/**
 * The new jobs: from its published offers, or (2026-12-14) from its job preferences when it has no offer, or either when
 * it has both (the server marks each such job `new`, `preferenceStanding`).
 */
function NewJobs({ home }: { home: ReadyHome }) {
  const fresh = home.items.filter(item => item.standing === "new").sort((a, b) => publishedMs(b) - publishedMs(a));
  const shown = fresh.slice(0, 3);
  const reads = home.offerPublished || home.preferencesSaved === true;
  return <section aria-labelledby="ch-new-jobs">
    <h2 id="ch-new-jobs">{NEW_JOBS_HEADING}{reads && fresh.length > 0 && <Counter count={fresh.length} />}</h2>
    {!reads ? <div className="ch-empty">
        <p>{NEW_JOBS_NO_PREFERENCES}</p>
        <Link className="cw-link" href={JOB_PREFERENCES_PATH}>{SET_JOB_PREFERENCES}</Link>
      </div>
      : !shown.length ? <div className="ch-empty">
        <p>{!home.offerPublished ? NO_NEW_JOB_MATCHES : home.counts.fits > 0 ? NO_NEW_JOB_FITS : NO_JOB_FITS_YET}</p>
        <Link className="cw-link" href={BROWSE_JOBS_PATH}>{BROWSE_JOBS_LABEL}</Link>
      </div>
      : <ul className="cw-plain">
        {shown.map(item => {
          const title = cardTitle(item), place = placeOf(item), posted = whenWords(item.publishedAtIso);
          const meta = [...(item.headlineFacts ?? []).slice(0, 2), place, posted ? `Posted ${posted}` : ""].filter(Boolean).join(" · ");
          return <li key={item.id} className="cw-decision">
            <div>
              <h3>{title}</h3>
              {meta && <p>{meta}</p>}
            </div>
            <Link className="cw-btn cw-btn-alt" href={jobPath(item)}>{REVIEW_JOB}<span className="sr-only"> on {title}</span></Link>
          </li>;
        })}
      </ul>}
    {reads && fresh.length > 0 && <SeeInFindJobs count={fresh.length} filter="new" what={["new job that fits", "new jobs that fit"]} />}
  </section>;
}

/** One of Bench's folds under the new jobs: the jobs it counts, newest first, and the rest in Find jobs. */
function JobsFold({ id, heading, empty, jobs, filter }: { id: string; heading: string; empty: string; jobs: TaskBrowseCard[];
  filter: StandingFilter }) {
  const shown = [...jobs].sort((a, b) => (Date.parse(String(b.tagAtIso ?? "")) || 0) - (Date.parse(String(a.tagAtIso ?? "")) || 0)).slice(0, 5);
  return <details className="cw-fold" id={id}>
    <summary>{heading} · {jobs.length}</summary>
    <div className="cw-reveal">
      {!shown.length ? <p>{empty}</p> : <>
        <ul className="cw-plain ch-fold-list">
          {shown.map(item => {
            const when = whenWords(item.tagAtIso), place = placeOf(item);
            return <li key={item.id}>
              <Link href={jobPath(item)}>{cardTitle(item)}</Link>
              {(place || when) && <small>{[place, when].filter(Boolean).join(" · ")}</small>}
            </li>;
          })}
        </ul>
        <Link className="cw-link" href={standingJobsPath(filter)}>{OPEN_IN_FIND_JOBS}</Link>
      </>}
    </div>
  </details>;
}

function YourOffers({ offers, publishFirst }: { offers: CompanyOffersState; publishFirst: boolean }) {
  const lines = offers.state === "ready" ? [...offers.lines].sort((a, b) => a.index - b.index).slice(0, 3) : [];
  return <section aria-labelledby="ch-offers">
    <h2 id="ch-offers">{OFFERS_HEADING}</h2>
    {offers.state === "reading" ? <p className="ch-muted" role="status">Loading…</p>
      : offers.state === "failed" ? <p className="ch-muted">{OFFERS_UNAVAILABLE}</p>
      : !lines.length ? <div className="ch-empty">
        <p>{PILOT_OFFER_NONE_YET}</p>
        {!publishFirst && <Link className="cw-link" href={DEPLOYMENT_OFFER_PATH}>{PUBLISH_OFFER_LABEL}</Link>}
      </div>
      : <ul className="cw-plain ch-offers">
        {lines.map(line => {
          const kind = line.kinds[0] ?? "other";
          return <li key={line.index} className="cw-decision ch-offer">
            <div>
              <h3><OfferKindIcon kind={kind} />{kindsInWords(line.kinds)}</h3>
              <p>{robotsInWords(robotKindsShown(line.robotKinds))} · {line.published ? "Published" : "Paused"}</p>
            </div>
            <Link className="cw-link" href={offerPath(line.index)}>Edit<span className="sr-only"> offer {line.index}</span></Link>
          </li>;
        })}
      </ul>}
    {offers.state === "ready" && lines.length > 0 && lines.length < 3 && <>
      <Link className="cw-btn cw-btn-alt" href={offerPath(lines.length + 1)}>{ADD_ANOTHER_OFFER}</Link>
      <p><small>{ONE_PER_KIND}</small></p>
    </>}
  </section>;
}

function RecentActivity({ home, offers }: { home: CompanyHomeState; offers: CompanyOffersState }) {
  const entries = recentActivity(home.state === "ready" ? home.items : [], offers.state === "ready" ? offers.lines : []);
  return <details className="cw-fold ch-activity" id="ch-activity">
    <summary>{ACTIVITY_HEADING}</summary>
    <div className="cw-reveal">
      {!entries.length ? <p>{ACTIVITY_EMPTY}</p> : <ol className="cw-plain ch-timeline">
        {entries.map(entry => <li key={entry.key}>
          <LineIcon name={entry.icon} />
          <div>
            <p className="ch-timeline-text">{entry.text}<time dateTime={entry.atIso}> · {whenWords(entry.atIso)}</time></p>
            <p className="ch-timeline-detail"><Link href={entry.href}>{entry.detail}</Link>
              {entry.seen && <span className="ch-seen">{SITE_SAW_APPLICATION_TAG}</span>}</p>
          </div>
        </li>)}
      </ol>}
    </div>
  </details>;
}

type CheckItem = { key: string; done: boolean; title: string; line: string; href?: string; press?: string };

/** What the company's public page has and lacks, from its own offer record, each missing part with a way into the form. */
export function companyPageChecklist(offers: Extract<CompanyOffersState, { state: "ready" }>): CheckItem[] {
  const offer = offers.offer;
  // The robots its page shows: those of its published offers together (each offer's own, or the company's as saved).
  const published = offers.lines.filter(line => line.published);
  const robots = robotKindsOf((published.length ? published : offers.lines).flatMap(line => line.robotKinds ?? []));
  const pastWork = offer?.pastWork?.length ?? 0;
  return [
    { key: "icon", done: offers.hasMark, title: "Website icon",
      line: offers.hasMark ? "Shown beside your name." : "Not found yet. Sites see your initials." },
    { key: "robots", done: robots.length > 0, title: "Robots",
      line: robots.length ? robotKindsShown(robots).map(kind => ROBOT_KIND_LABELS[kind]).join(", ") : "Say which robots each offer uses.",
      ...(robots.length ? {} : { href: `${DEPLOYMENT_OFFER_PATH}#offer-robots`, press: "Add robots" }) },
    // Past deployments have their own page (owner, 2026-12-16).
    { key: "past-work", done: pastWork > 0, title: PAST_DEPLOYMENTS_ROW_LABEL,
      line: pastWork ? `${pastDeploymentsCountLine(pastWork)}.` : "Deployments you did outside Fullshift.",
      ...(pastWork ? {} : { href: PAST_DEPLOYMENTS_PATH, press: "Add past deployments" }) },
    { key: "booking", done: Boolean(offer?.bookingUrl), title: "Booking link",
      line: offer?.bookingUrl ? "Sites get it once you both agree to meet." : "Your calendar page. Sites get it once you both agree to meet.",
      // The callout above already carries this press while it shows; the row keeps its line only.
      ...(offer?.bookingUrl || bookingNudgeShown(offers) ? {} : { href: `${DEPLOYMENT_OFFER_PATH}#booking-link`, press: "Add a booking link" }) },
  ];
}

/** A published offer and no booking link: the one nudge on the home and the offer form (`BOOKING_NUDGE`). */
export function bookingNudgeShown(offers: CompanyOffersState): boolean {
  return offers.state === "ready" && offers.lines.some(line => line.published) && !offers.offer?.bookingUrl;
}

/** Any of the company's five standing statements not stated, from a read that said them: the one nudge to its block. */
export function statementsNudgeShown(offers: CompanyOffersState): boolean {
  return offers.state === "ready" && offers.standsBehind !== undefined && anyNotStated(offers.standsBehind);
}

/** The company's public page, when anyone can see it: its address, or null. */
export function listedPagePath(offers: CompanyOffersState): string | null {
  if (offers.state !== "ready" || !offers.offer?.publicSlug) return null;
  const listed = offers.lines.some(line => line.published) && pilotOfferStatementLists(offers.offer.statementVersion);
  return listed ? companyPagePath(offers.offer.publicSlug) : null;
}

/** The company's public page in the left column: listed or not, what it has and lacks, and the page itself. */
function CompanyPage({ offers }: { offers: Exclude<CompanyOffersState, { state: "failed" }> }) {
  const page = listedPagePath(offers);
  return <section className="ch-page" aria-labelledby="ch-page">
    <h3 id="ch-page">{PAGE_HEADING}</h3>
    {offers.state === "reading" ? <p className="ch-muted" role="status">Loading…</p> : <>
      <p>{page ? `${PAGE_LISTED} · ${PAGE_WHAT_ANYONE_SEES}` : PAGE_NOT_LISTED}</p>
      {page && <a className="cw-link" href={page} target="_blank" rel="noreferrer">See it<span className="sr-only"> (opens in a new tab)</span></a>}
      <ul className="cw-plain ch-checklist">
        {companyPageChecklist(offers).map(item => <li key={item.key} className={item.done ? "is-done" : undefined}>
          <span className="ch-check" aria-hidden="true">{item.done ? <LineIcon name="tick" /> : null}</span>
          <div>
            <p className="ch-check-title">{item.title}<span className="sr-only">{item.done ? ": done" : ": missing"}</span></p>
            <p className="ch-check-line">{item.line}</p>
            {item.href && item.press && <Link className="cw-link ch-check-press" href={item.href}>{item.press}</Link>}
          </div>
        </li>)}
      </ul>
    </>}
  </section>;
}

/** The left column (Bench): the places a company opens from its home, and, once it may offer, its public page. */
export function CompanyAside({ current, offers }: { current?: CompanyAsideKey; offers?: CompanyOffersState }) {
  return <aside className="cw-aside" aria-labelledby="ch-aside">
    <CompanyAsideNav current={current} />
    {offers && offers.state !== "failed" && <CompanyPage offers={offers} />}
  </aside>;
}

/* ------------------------------------------------------------------ the page */

/** The head: the small line, the company's name, and Find jobs beside it. */
export function CompanyHomeHeading({ offers, organization, primaryFindJobs }: { offers: CompanyOffersState; organization: string;
  primaryFindJobs: boolean }) {
  const company = offers.state === "ready" ? offers.company : null;
  const name = company?.name || organization || "Your company";
  return <>
    <p className="cw-note">{HOME_EYEBROW}</p>
    <div className="cw-between ch-hero">
      <h1>{name}</h1>
      <Link className={primaryFindJobs ? "cw-btn" : "cw-btn cw-btn-alt"} href={BROWSE_JOBS_PATH}>{BROWSE_JOBS_LABEL}</Link>
    </div>
  </>;
}

export function CompanyHome({ home, offers, children }: { home: CompanyHomeState; offers: CompanyOffersState; children?: ReactNode }) {
  if (home.state === "not_approved" || home.state === "terms" || home.state === "unavailable") return <div className="cw-workgrid ch-home">
    <CompanyAside current="overview" />
    <div className="cw-main">
      {home.state === "not_approved" ? <section className="cw-priority" aria-labelledby="ch-not-approved">
        <h2 id="ch-not-approved">{NOT_APPROVED_HEADING}</h2>
        <p>{NOT_APPROVED_LINE}</p>
      </section> : home.state === "terms" ? <section className="cw-priority" aria-labelledby="ch-terms">
        <h2 id="ch-terms">{TERMS_PROMPT}</h2>
        <Link className="cw-btn" href={BROWSE_JOBS_PATH}>{BROWSE_JOBS_LABEL}</Link>
      </section> : <section className="cw-priority" role="alert">
        <p>{JOBS_UNAVAILABLE}</p>
        <button type="button" className="cw-btn cw-btn-alt" onClick={home.retry}>Try again</button>
      </section>}
    </div>
  </div>;
  const publishFirst = home.state === "ready" && !home.offerPublished;
  // The same jobs Find jobs shows under each filter (`standingMatches`), so a fold's count and its list agree.
  const responded = home.state === "ready" ? home.items.filter(item => standingMatches(item, "responded")) : [];
  const met = home.state === "ready" ? home.items.filter(item => standingMatches(item, "introduced")) : [];
  // Two reads decide what goes above what (the publish callout and the folds from one, the offers, nudges and activity from
  // the other). Drawing each as it arrives inserted blocks above ones already on screen, so they jumped; until both have
  // answered the column is one loading line, and the blocks below it are not drawn. The phone's aside (under the column)
  // waits too (`ch-pending`, company-home.css).
  if (home.state === "reading" || offers.state === "reading") return <div className="cw-workgrid ch-home ch-pending">
    <CompanyAside current="overview" offers={offers} />
    <div className="cw-main"><p className="ch-muted" role="status">Loading…</p></div>
  </div>;
  return <div className="cw-workgrid ch-home">
    <CompanyAside current="overview" offers={offers} />
    <div className="cw-main">
      {publishFirst && <section className="cw-priority ch-publish" aria-labelledby="ch-publish">
        <h2 id="ch-publish">{PUBLISH_CALLOUT_HEADING}</h2>
        <div className="cw-decision">
          <p id="publish-offer-why">{PUBLISH_OFFER_WHY}</p>
          <Link className="cw-btn" href={DEPLOYMENT_OFFER_PATH} aria-describedby="publish-offer-why">{PUBLISH_OFFER_LABEL}</Link>
        </div>
      </section>}
      <WaitingOnYou home={home} />
      <NewJobs home={home} />
      <JobsFold id="ch-responded" heading={RESPONSES_HEADING} empty={RESPONSES_EMPTY} jobs={responded} filter="responded" />
      <JobsFold id="ch-met" heading={MEET_HEADING} empty={MEET_EMPTY} jobs={met} filter="introduced" />
      <YourOffers offers={offers} publishFirst={publishFirst} />
      {bookingNudgeShown(offers) && <section className="ch-nudge ch-booking-nudge" aria-labelledby="ch-booking-nudge">
        <p id="ch-booking-nudge">{BOOKING_NUDGE}</p>
        <Link className="cw-btn cw-btn-alt cw-btn-small" href={`${DEPLOYMENT_OFFER_PATH}#booking-link`} aria-describedby="ch-booking-nudge">{BOOKING_NUDGE_PRESS}</Link>
      </section>}
      {statementsNudgeShown(offers) && <section className="ch-nudge ch-statements-nudge" aria-labelledby="ch-statements-nudge">
        <p id="ch-statements-nudge">{STANDS_BEHIND_NUDGE}</p>
        <Link className="cw-btn cw-btn-alt cw-btn-small" href={`${DEPLOYMENT_OFFER_PATH}#company-statements`} aria-describedby="ch-statements-nudge">{STANDS_BEHIND_NUDGE_PRESS}</Link>
      </section>}
      <RecentActivity home={home} offers={offers} />
      {children}
    </div>
  </div>;
}

export default CompanyHome;
