import { TaskThumbnail } from "./TaskThumbnail";
import { LineIcon } from "./BenchArt";
import { Box, Building2, Check, CircleCheck, CircleHelp, CircleX, Clock, Handshake, Search, Send, Sparkles, Video, VideoOff, X,
  type LucideIcon } from "lucide-react";
import { taskFactEntries } from "./TaskFacts";
import { useEffect, useRef, useState, type ComponentType } from "react";
import type { User as FirebaseUser } from "firebase/auth";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH, type LibraryAccess } from "@/lib/robotTeamAccess";
import { RobotTeamEarlyAccess } from "./RobotTeamEarlyAccess";
import { CompanyTermsPrompt } from "./CompanyTermsPrompt";
import { jobTitleForDisplay, libraryStageLabels, type TaskBrowseCard } from "@/types/taskBrowse";
import { OFFER_FIT_FILTER_LABEL } from "@/lib/pilotOffers";
import { JOB_CARD_TAG_LABELS, NO_SITE_ANSWER_YET, type JobCardTag } from "@/lib/companyJobActivity";
import { SITE_FILTER_LABEL, SITE_FILTER_PARAM, SITE_REF_PATTERN, siteJobsChip } from "@/lib/siteJobs";
import { isStandingFilter, STANDING_FILTER_LABELS, STANDING_FILTER_PARAM, standingMatches, type StandingFilter } from "@/lib/companyHome";
import { HAS_VIDEO_FILTER, HAS_VIDEO_LABEL, NO_VIDEO_YET } from "@/lib/videoAsk";
import { JOB_CARD_TAG } from "@/lib/olderJobCard";
import { SUMMARY_LINE_LABEL, isJobSummaryFields } from "@/lib/jobSummaryLine";
import { SummaryLine } from "./SummaryLine";
import { listingMatchesTerms, searchTerms } from "@/lib/jobSearch";
import { JobDescriptionDetails } from "./JobDescriptionDetails";
import { jobDescriptionParts, withoutRepeatedAnswers } from "@/lib/jobDescriptionParts";
import { answersShownIn } from "@/lib/jobValidated";
import { ValidatedLine } from "./ValidatedLine";
import { SITE_DESCRIPTION_CANT_BE_SHOWN } from "@/lib/companyJobPage";
import { AGREE_TO_MEET, ASKED_TO_MEET_YOU, OFFER_REQUEST_ANCHOR, OWN_RATE_NOTE, ownRateLine } from "@/lib/ownRateLine";
import { simulationOn } from "@/lib/simulationRequest";

/**
 * The mark on a card for what the company did on the job (owner-approved, C-13, 2026-11-30) or its deployment offer (owner,
 * 2026-11-28). Decoration: the tag says it in words.
 */
const JOB_TAG_ICONS: Readonly<Record<JobCardTag, LucideIcon>> = { fits: Sparkles, asked: Clock, sent: Send, introduced: Handshake,
  applied: CircleCheck, not_a_fit: CircleX, asked_question: CircleHelp, asked_video: Video };
/** One tag per card: the server's, what the company did, the latest (`jobCardTagOf`); else what passed on its offer, else a fit. */
const jobTagOf = (item: TaskBrowseCard): JobCardTag | null => item.tag ?? item.offerState ?? (item.offerFit === "fits" ? "fits" : null);
/**
 * The site asked for the company's offer and the company has not answered (owner, 2026-12-16, the approved mockup): the
 * card says "Asked to meet you" whatever tag would win otherwise, has "Agree to meet", and comes first.
 */
const askedToMeet = (item: TaskBrowseCard): boolean => item.offerState === "asked";

function browseParam(key: string) {
  return typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get(key) ?? "";
}

/**
 * The job-preferences card (`JobPreferences.tsx`), with its styles: shown only to a signed-in company, so a visitor's Find
 * jobs downloads none of it. Asked for as soon as the browser holds a session or an account is signed in, before the jobs,
 * so it is normally there when they are.
 */
type JobPreferencesAskCard = ComponentType<{ user: FirebaseUser }>;
let jobPreferencesAskLoad: Promise<JobPreferencesAskCard> | null = null;
function loadJobPreferencesAsk(): Promise<JobPreferencesAskCard> {
  if (!jobPreferencesAskLoad) {
    jobPreferencesAskLoad = import("@/components/workspace/JobPreferences").then(module => module.JobPreferencesAsk);
    // A failed download is tried again next time; the list never waits for it.
    jobPreferencesAskLoad.catch(() => { jobPreferencesAskLoad = null; });
  }
  return jobPreferencesAskLoad;
}

/** Report whether the library is visible so the page can show the right heading. */
export function TaskBrowse({ onLibrary }: { onLibrary?: (shown: boolean, applied?: boolean, company?: boolean) => void }) {
  const [items, setItems] = useState<TaskBrowseCard[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error" | "terms">("loading");
  const [retry, setRetry] = useState(0);
  const [search, setSearch] = useState(() => browseParam("q").slice(0, 100));
  const [readyToTest, setReadyToTest] = useState(() => simulationOn() && browseParam("test") === "1");
  const [fitsOffer, setFitsOffer] = useState(() => browseParam("fits") === "1");
  // Jobs that have a video (owner, 2026-11-29): a described job has none until its site adds one.
  const [hasVideo, setHasVideo] = useState(() => browseParam("video") === "1");
  // One site's listed jobs (owner, 2026-11-28): the opaque reference a card's chip or a job page's "See all" sets.
  const [siteFilter, setSiteFilter] = useState(() => { const value = browseParam(SITE_FILTER_PARAM); return SITE_REF_PATTERN.test(value) ? value : ""; });
  // The company's standing on each job (owner-approved, C2-5, 2026-11-30): its home's rows open the list filtered to them.
  const [standing, setStanding] = useState<StandingFilter | "">(() => { const value = browseParam(STANDING_FILTER_PARAM);
    return isStandingFilter(value) ? value : ""; });
  // Only a company with a published offer is offered the filter (`offerPublished`).
  const [offerPublished, setOfferPublished] = useState(false);
  // "What jobs should we send you?" (the "first yes" design, 2026-12-14): the server asks an approved company that has
  // neither saved its job preferences nor skipped; the card sits above the list and never holds it back.
  const [askPreferences, setAskPreferences] = useState(false);
  const [access, setAccess] = useState<LibraryAccess | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const auth = useOptionalAuth();
  const currentUser = auth?.currentUser ?? null;
  // Drawn while the sign-in is checked (`/contact/robot-team`): the list is read once it is known, with the account
  // when there is one, never first as a signed-out visitor and again signed in.
  const authLoading = auth?.loading === true;
  // A browser that holds a saved session, while its sign-in is checked: the page draws the board's loading layout
  // (`Contact`), so the list shows its loading line there, not the application a visitor gets.
  const restoringSession = authLoading && !currentUser && auth?.sessionHeld === true;
  const [JobPreferencesAsk, setJobPreferencesAsk] = useState<JobPreferencesAskCard | null>(null);
  const signedIn = Boolean(currentUser) || restoringSession;
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    loadJobPreferencesAsk().then(card => { if (active) setJobPreferencesAsk(() => card); }).catch(() => undefined);
    return () => { active = false; };
  }, [signedIn]);
  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();
    setState("loading");
    const timeout = window.setTimeout(() => {
      controller.abort();
      setState("error");
    }, 15_000);
    // Early access: the server returns tasks only to an approved team, so the
    // request carries the signed-in account when there is one.
    withFirebaseAuthHeaders(currentUser).catch(() => ({})).then(headers =>
      fetch("/api/site-worlds/tasks", { signal: controller.signal, headers })).then(async response => {
      // An approved company that has not accepted the current Terms: the prompt, and nothing about any job.
      if (response.status === 403) {
        const body = await response.json().catch(() => ({}));
        if (body?.code === "terms_acceptance_required") { if (!controller.signal.aborted) setState("terms"); return; }
      }
      if (!response.ok) throw new Error("unavailable");
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.items)) throw new Error("invalid library");
      setAccess(data.access ?? null);
      setOfferPublished(data.offerPublished === true);
      setAskPreferences(data.jobPreferencesAsk === true);
      setItems(data.items); setState("ready");
    }).catch(() => { if (!controller.signal.aborted) setState("error"); })
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [retry, currentUser?.uid, authLoading]);
  // An emailed link to one job (`#job-…`) scrolls to its card.
  const hash = typeof window === "undefined" ? "" : window.location.hash;
  const linkedItem = items.find(item => hash === `#job-${item.id}`);
  useEffect(() => {
    if (state === "ready" && linkedItem) document.getElementById(`job-${linkedItem.id}`)?.scrollIntoView?.({ block: "start" });
  }, [state, linkedItem]);
  useEffect(() => {
    // `applied`: a company that has applied (in review, declined, or approved and verifying) is not asked to apply again.
    const applied = Boolean(access && ["applied", "declined", "approved"].includes(access.status));
    // An approved deployment company, not staff or a technology partner: the page adds its own links beside the jobs.
    const company = state === "ready" && access !== null && access.allowed && !access.staff && access.notDeploymentCompany !== true;
    if (state !== "loading") onLibrary?.(state === "ready" ? access === null || access.allowed : Boolean(currentUser), applied, company);
  }, [state, access, currentUser, onLibrary]);
  const fitsFilter = fitsOffer && offerPublished;
  const filterParams = { q: search, test: readyToTest ? "1" : "", fits: fitsFilter ? "1" : "", video: hasVideo ? "1" : "", [SITE_FILTER_PARAM]: siteFilter,
    [STANDING_FILTER_PARAM]: standing };
  const filtersQuery = new URLSearchParams(Object.entries(filterParams).filter(([, value]) => value !== "")).toString();
  useEffect(() => {
    if (state !== "ready" || access?.allowed === false || window.location.pathname !== BROWSE_JOBS_PATH) return;
    const url = new URL(window.location.href);
    const selected = new URLSearchParams(filtersQuery);
    // "view" was the open/past toggle, and "type" and "region" were filters; an old link's values are dropped.
    for (const key of ["q", "type", "region", "view", "test", "fits", "video", SITE_FILTER_PARAM, STANDING_FILTER_PARAM]) {
      const value = selected.get(key);
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [state, access, filtersQuery]);
  const terms = searchTerms(search);
  const filtered = items.filter(item => {
    if (readyToTest && item.simulationDownloadAvailable !== true) return false;
    if (fitsFilter && item.offerFit !== "fits") return false;
    if (hasVideo && item.hasVideo === false) return false;
    if (siteFilter && item.siteRef !== siteFilter) return false;
    if (standing && !standingMatches(item, standing)) return false;
    const listing = [item.headline, item.title, jobTitleForDisplay(item.title), item.sentence, item.taskFamily, item.region, item.objects,
      item.siteType, ...(item.keyFacts ?? []).map(fact => fact.value)].join(" ");
    return listingMatchesTerms(listing, terms);
  }).sort((left, right) => Number(askedToMeet(right)) - Number(askedToMeet(left))
    || (Date.parse(right.publishedAtIso) || 0) - (Date.parse(left.publishedAtIso) || 0));
  const ownRateShown = filtered.some(item => ownRateLine(item) !== null);
  const filtersActive = Boolean(terms.length || readyToTest || fitsFilter || hasVideo || siteFilter || standing);
  function clearFilters() {
    setSearch(""); setReadyToTest(false); setFitsOffer(false); setHasVideo(false); setSiteFilter(""); setStanding("");
    searchInput.current?.focus();
  }
  // Nothing library-shaped renders until the server has said who may see it,
  // so a visitor outside early access never sees the library flash by.
  // The way to apply is useful without that lookup. Render the same component
  // on the server, while loading and on failure so a text reader can inspect
  // the first step.
  if ((state === "loading" || state === "error") && !currentUser && !restoringSession) {
    return <RobotTeamEarlyAccess access={null} email={null} />;
  }
  if (state === "loading" || restoringSession) return <section aria-label={BROWSE_JOBS_LABEL}><p role="status">Loading…</p></section>;
  if (state === "terms" && currentUser) return <section aria-label={BROWSE_JOBS_LABEL}>
    <CompanyTermsPrompt user={currentUser} onAccepted={() => setRetry(retry + 1)} /></section>;
  if (state === "error") return <section aria-label={BROWSE_JOBS_LABEL}><div role="alert"><p>Jobs could not be loaded.</p>
    <button className="ms-button" onClick={() => setRetry(retry + 1)}>Try again</button>
    <p><a href="mailto:hello@tryblueprint.io">Email us about a job or your application</a></p></div></section>;
  // Anything other than an explicit "allowed" is the early-access page.
  const gated = state === "ready" && access !== null && !access.allowed;
  if (gated) return <RobotTeamEarlyAccess access={access} email={currentUser?.email ?? null} onVerified={() => setRetry(value => value + 1)} />;
  // Staff see exactly what an approved company sees, with no hint of their own on this page.
  const tick = <Check size={14} strokeWidth={3} className="opportunities-tick" aria-hidden="true" />;
  return <section aria-label={BROWSE_JOBS_LABEL} className="opportunities">
    {askPreferences && currentUser && JobPreferencesAsk && <JobPreferencesAsk user={currentUser} />}
    {items.length === 0 ? <div className="opportunities-empty">
      <Box size={24} aria-hidden="true" />
      <h2>No jobs yet.</h2>
      <p>New jobs appear here as sites post them.</p>
    </div> : <>
      <div className="opportunities-toolbar">
        <div className="opportunities-filters">
          <label className="opportunities-search">
            <span className="sr-only">Search jobs</span>
            <Search size={18} aria-hidden="true" />
            <input ref={searchInput} type="search" value={search} maxLength={100} placeholder="Search jobs" onChange={event => setSearch(event.currentTarget.value)} />
          </label>
          <label className="opportunities-ready">
            <input type="checkbox" checked={hasVideo} onChange={event => setHasVideo(event.currentTarget.checked)} />
            {tick}<Video size={15} aria-hidden="true" />{HAS_VIDEO_FILTER}
          </label>
          {simulationOn() && <label className="opportunities-ready">
            <input type="checkbox" checked={readyToTest} onChange={event => setReadyToTest(event.currentTarget.checked)} />
            {tick}Simulation ready
          </label>}
          {offerPublished && <label className="opportunities-ready">
            <input type="checkbox" checked={fitsOffer} onChange={event => setFitsOffer(event.currentTarget.checked)} />
            {tick}{OFFER_FIT_FILTER_LABEL}
          </label>}
          {siteFilter && <button type="button" className="opportunities-ready opportunities-site-filter" aria-pressed="true"
            onClick={() => setSiteFilter("")}><Building2 size={16} aria-hidden="true" />{SITE_FILTER_LABEL}
            <X size={15} aria-hidden="true" /><span className="sr-only">Remove this filter</span></button>}
          {standing && <button type="button" className="opportunities-ready opportunities-site-filter" aria-pressed="true"
            onClick={() => setStanding("")}>{STANDING_FILTER_LABELS[standing]}
            <X size={15} aria-hidden="true" /><span className="sr-only">Remove this filter</span></button>}
        </div>
      </div>
      <div className="opportunities-result-line">
        <p role="status">{filtered.length} {filtered.length === 1 ? "job" : "jobs"}</p>
        {filtersActive && <button type="button" className="ms-inline-link" onClick={clearFilters}>Clear filters</button>}
      </div>
      {filtered.length === 0 ? <div className="opportunities-empty">
        <Search size={24} aria-hidden="true" />
        <h2>No jobs match these filters.</h2>
      </div> : <ul className="opportunities-list">{filtered.map(item => {
        const title = item.headline || jobTitleForDisplay(item.title);
        // Simulation is switched off (owner, 2026-12-24): no label of one, whatever the card carries.
        const ready = simulationOn() && item.simulationDownloadAvailable === true;
        // No label when the stage is unknown, or built but not yet downloadable.
        // A described job's card says "No video yet" by its video label, so no stage label repeats it.
        const simulationStatus = ready ? "Simulation ready" : simulationOn() && item.simulationStage && item.simulationStage !== "simulation_built"
          && item.simulationStage !== "no_video" ? libraryStageLabels[item.simulationStage] : null;
        const videoTag = item.card ? <span className="dj-video-tag dj-video-tag-none"><VideoOff size={13} aria-hidden="true" />{JOB_CARD_TAG}</span>
          : item.hasVideo === false ? <span className="dj-video-tag dj-video-tag-none"><VideoOff size={13} aria-hidden="true" />{NO_VIDEO_YET}</span>
          : item.hasVideo === true ? <span className="dj-video-tag"><Video size={13} aria-hidden="true" />{HAS_VIDEO_LABEL}</span> : null;
        const asked = askedToMeet(item);
        const offerTag = asked ? "asked" : jobTagOf(item);
        const OfferIcon = offerTag ? JOB_TAG_ICONS[offerTag] : null;
        const ownRate = ownRateLine(item);
        const jobHref = `${item.jobUrl ?? `/jobs/${encodeURIComponent(item.id)}`}${filtersQuery ? `?from=${encodeURIComponent(filtersQuery)}` : ""}`;
        const siteChip = item.siteRef && (item.siteJobs ?? 0) > 1 ? siteJobsChip(item.siteJobs!) : null;
        // The job's facts beside its picture (owner, 2026-12-01): up to three of its page's At a glance answers, then the
        // business answers the site gave (owner, 2026-12-07), then the listing's own facts; none, and no row, when there are none.
        const parts = jobDescriptionParts(item.sentence ?? "");
        // A key fact that quotes the same words as one of the labelled answers below is left out: the answer's row says it.
        const keyFacts = withoutRepeatedAnswers(item.keyFacts ?? [], fact => fact.value, parts.details);
        const facts = [...keyFacts.map(fact => [fact.label, fact.value] as const), ...taskFactEntries(item, true)];
        // How often and how long, in the line under the title, only where the facts do not say it already (the robots the
        // site wants and the business answers say neither).
        const meta = item.keyFacts?.some(fact => fact.kind !== "robots" && fact.kind !== "business" && fact.kind !== "dates") ? [] : item.headlineFacts ?? [];
        return <li key={item.id} id={`job-${item.id}`} className="opportunity-card">
          {/* Every card has a picture (owner, 2026-11-28): the job's own thumbnail, or a labelled drawing of its kind of job. */}
          <TaskThumbnail src={item.thumbnailUrl} title={title} taskFamily={item.taskFamily} source={item.thumbnailSource}
            drawing={item.drawing} />
          <div className="opportunity-content">
            <div className="opportunity-head">
              <h2 id={`job-title-${item.id}`}>{title}</h2>
              <div className="opportunity-meta">
                {item.taskFamily !== "Other" && item.taskFamily && <span>{item.taskFamily}</span>}
                {item.region && <span><LineIcon name="location" />{item.region}</span>}
                {meta.map(fact => <span key={fact}>{fact}</span>)}
              </div>
              {/* What makes the job real, in one line (owner-approved, 2026-11-30); "Video" is said once, by its label below. */}
              <ValidatedLine validated={item.validated} publishedAtIso={item.publishedAtIso} omitVideo={item.hasVideo === true}
                omitAnswers={answersShownIn(keyFacts.filter(fact => fact.kind === "business").map(fact => fact.key))} />
              {/* What the job is worth at the company's own rate (owner, 2026-12-16); only the company sees it. */}
              {ownRate && <p className="opportunity-own-rate">{ownRate}</p>}
            </div>
            {facts.length > 0 && <dl className="opportunity-facts" aria-label="Key facts">
              {facts.map(([label, value], index) => <div key={`${index}-${label}`}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
            {/* A sentence still in the name check says so, in the job page's words, instead of nothing (C-8). */}
            {/* The site's words, then its labelled answers as rows, so a label never reads as the site's own sentence. */}
            {item.sentence ? <>
              {parts.words && <p className="opportunity-sentence">{parts.words}</p>}
              <JobDescriptionDetails details={parts.details} compact />
            </> : <p className="opportunity-sentence opportunity-sentence-pending">{SITE_DESCRIPTION_CANT_BE_SHOWN}</p>}
            {/* The job in one standard shape, beside the site's sentence, never in its place (owner, 2026-11-29). */}
            {item.sentence && isJobSummaryFields(item.summaryLine) && <SummaryLine fields={item.summaryLine} label={SUMMARY_LINE_LABEL} compact />}
            {(videoTag || simulationStatus || offerTag || siteChip) && <div className="opportunity-labels">
              {videoTag}
              {simulationStatus && <span className={ready ? "opportunity-label-ready" : undefined}>{simulationStatus}</span>}
              {offerTag && OfferIcon && <span className={`opportunity-label-offer opportunity-label-offer-${offerTag}`}>
                <OfferIcon size={13} aria-hidden="true" />{asked ? ASKED_TO_MEET_YOU : JOB_CARD_TAG_LABELS[offerTag]}</span>}
              {/* An application the site has not decided on for fourteen days: said beside it, with no promise (C2-10). */}
              {offerTag === "applied" && item.noSiteAnswer && <span>{NO_SITE_ANSWER_YET}</span>}
              {/* A site with other listed jobs: the chip shows them all (the same filter as a job page's "See all"). */}
              {siteChip && !siteFilter && <button type="button" className="opportunity-label-site" onClick={() => setSiteFilter(item.siteRef!)}>
                <Building2 size={13} aria-hidden="true" />{siteChip}</button>}
              {siteChip && siteFilter && <span className="opportunity-label-site"><Building2 size={13} aria-hidden="true" />{siteChip}</span>}
            </div>}
          </div>
          {asked ? <div className="opportunity-actions">
            {/* The job page's request banner holds the press and its sentence (`PilotRequestBanner`). */}
            <a className="cw-btn" aria-describedby={`job-title-${item.id}`} href={`${jobHref}#${OFFER_REQUEST_ANCHOR}`}>{AGREE_TO_MEET}</a>
            <a className="opportunity-open cw-btn cw-btn-alt" aria-describedby={`job-title-${item.id}`} href={jobHref}>View job</a>
          </div> : <a className="opportunity-open cw-btn cw-btn-alt" aria-describedby={`job-title-${item.id}`} href={jobHref}>
            View job
          </a>}
        </li>;
      })}</ul>}
      {ownRateShown && <p className="opportunity-own-rate-note">{OWN_RATE_NOTE}</p>}
    </>}
  </section>;
}
