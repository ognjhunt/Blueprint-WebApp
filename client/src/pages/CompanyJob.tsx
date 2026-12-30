import { SiteVisitCompanySection } from "@/components/site/SiteVisitCompany";
import { FinalTermsCompanySection } from "@/components/site/FinalTermsCompany";
import { agreedFinalTerms, siteAgreedCount } from "@/lib/finalTerms";
import { CompanyDeploymentRecord } from "@/components/site/DeploymentRecord";
import { typedEstimate } from "@/lib/typedEstimate";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { sendRetryingOnce503 } from "@/lib/retryOnce503";
import { useParams } from "wouter";
import { Box, Building2, Camera, Check, CircleAlert, CircleCheck, Clock, Eye, Handshake, MapPin, Send, Sparkles } from "lucide-react";
import { LineIcon } from "@/components/site/BenchArt";
import type { User } from "firebase/auth";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { withCsrfHeader } from "@/lib/csrf";
import { companyApplicationHref, companyJobReturnPath, companyJobSignInHref } from "@/lib/authReturnPath";
import { CHARGE_MODELS, CHARGE_MODEL_LABELS, ESTIMATE_LABEL, ESTIMATE_LIMITS, ESTIMATE_UNITS, INTRODUCIBLE_RESPONSE_STATES, SIMILAR_JOBS, SIMILAR_JOBS_LABELS,
  VISIT_NOTE_LIMIT, estimateInWords, isApplicationEstimate, type ApplicationEstimate, type ChargeModel, type SimilarJobs } from "@/lib/companyResponses";
import { INTRODUCED_EMAILED_LINE, INTRODUCED_EMAILING_LINE, INTRODUCTION_PENDING_LINE, JOB_CARD_TAG_LABELS, NO_SITE_ANSWER_YET,
  WHAT_YOU_SENT_LABEL, introductionSubjectLine, jobCardTagOf, noSiteAnswerYet, offerActivityOf, siteSawApplicationLine } from "@/lib/companyJobActivity";
import { COMPANY_QUESTION_LIMIT, COMPANY_RESPONSE_LABELS, COMPANY_START_LABELS, COMPANY_START_WINDOWS, FIT_RESPONSE_STATES,
  COMPANY_ESTIMATE_STATEMENT_VERSIONS, companyQuestionOverdue, companyQuestionWaiting, companyFormAnswerNeedsWords, COMPANY_WORDS_MIN, APPROACH_LABEL, APPROACH_HINT, type CompanyReplyDetails, type CompanyResponseState,
  type CompanyStartWindow } from "@/lib/companyResponses";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { CompanyTermsPrompt } from "@/components/site/CompanyTermsPrompt";
import { RobotTeamEarlyAccess } from "@/components/site/RobotTeamEarlyAccess";
import { jobTitleForDisplay, type CompanyJobPage, type MoreFromSite } from "@/types/taskBrowse";
import { TaskThumbnail } from "@/components/site/TaskThumbnail";
import { MORE_FROM_SITE_LABEL, SITE_FILTER_PARAM, seeAllSiteJobs, siteHereElsewhereLine, siteOtherJobsLine } from "@/lib/siteJobs";
import { STANDING_FILTER_PARAM } from "@/lib/companyHome";
import { JOB_PAGE_HEADINGS, JOB_SUMMARY_DOWNLOAD_LABEL, JOB_SUMMARY_UNAVAILABLE, NOTHING_TESTED_AT_SITE, NOT_STATED, NOT_STATED_YET,
  PACKET_FACTS_PENDING, SIMULATION_DOWNLOAD_HINT, SIMULATION_NOT_FINISHED, SIMULATION_WITHOUT_OBJECT, SIMULATION_WITHOUT_RULE,
  SITE_ANSWERS_HINT, SITE_DESCRIPTION_CANT_BE_SHOWN, SITE_PERMISSION_HINT, VIDEO_NOT_PREPARED, VIDEO_NOT_PREPARED_NEXT, VIDEO_PREPARING,
  VIDEO_PREPARING_REFRESH_MS, fitRowMarks, fitRowValue, fitRowsHoldPermissionAnswers, fitRowsHoldSiteAnswers, fitRowsShown, jobSummaryFileName,
  SIMULATION_DOWNLOAD_HINT_V2, postedOnInWords, simulationDownloadLabel, type FitSummaryRow } from "@/lib/companyJobPage";
import { SITE_REPLY_BEING_PREPARED, SITE_REPLY_LIMIT, SUCCESS_RULE_CANT_BE_SHOWN } from "@/lib/companiesRead";
import { SUMMARY_LINE_LABEL, isJobSummaryFields } from "@/lib/jobSummaryLine";
import { ValidatedLine } from "@/components/site/ValidatedLine";
import { sanitizeValidatedFacts } from "@/lib/jobValidated";
import { REQUEST_ACCESS, VISIT_WORTH_IT_LINE } from "@/lib/publicCopy";
import { SummaryLine } from "@/components/site/SummaryLine";
import { FoldedDescription } from "@/components/site/FoldedDescription";
import { JobDescriptionDetails } from "@/components/site/JobDescriptionDetails";
import { jobDescriptionParts, withoutRepeatedAnswers } from "@/lib/jobDescriptionParts";
import { answersShownIn } from "@/lib/jobValidated";
import { BROWSE_JOBS_PATH, DEPLOYMENT_COMPANIES_ONLY_LINE, type LibraryAccess } from "@/lib/robotTeamAccess";
import { askForCompanySignInLink, CompanySignInLinkFailure, EMAIL_LINK_LABEL, emailedLinkShape, LINK_ASK_FAILED, LINK_EXPIRED_HEADING,
  LINK_UNREADABLE_HEADING, LINK_USED_HEADING, NEW_LINK_BY_EMAIL, NEW_LINK_LABEL, NEW_LINK_TO_ITS_ADDRESS, readSignInLinkFromAddress,
  SIGN_IN_TRY_AGAIN, signInWithCompanyLink, stripSignInLinkFromAddress } from "@/lib/companySignInLink";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { COMPANY } from "@/data/company";
import { PILOT_COMPANY_CONFIRMED_PENDING, PILOT_COMPANY_DECLINED, PILOT_COMPANY_DECLINED_SENT, PILOT_COMPANY_QUESTION,
  PILOT_COMPANY_QUESTION_SENT, PILOT_CONFIRM_FAILED, PILOT_CONFIRM_LABEL, PILOT_CONFIRM_OTHER_ANSWERS, PILOT_OFFER_FITS_HEADING,
  PILOT_OFFER_SENT_HEADING, PILOT_REQUEST_BANNER, PILOT_SEND_FAILED, SEND_OFFER_LABEL, pilotCompanyConfirmedLine, pilotCompanyRefusedLine,
  pilotOfferSentLine, pilotRequestAskedLine } from "@/lib/pilotOffers";
import { PilotSheet } from "@/components/site/PilotSheet";
import { PilotTerms } from "@/components/site/PilotTerms";
import { ASK_FOR_SIMULATION_LABEL, SIMULATION_ASK_FAILED, SIMULATION_ON_REQUEST_COMPANY, simulationOn } from "@/lib/simulationRequest";
import { ASK_FOR_VIDEO_LABEL, ASK_FOR_VIDEO_LINE, NO_VIDEO_YET, VIDEO_ASK_FAILED, VIDEO_ASK_VIDEO_CODES, videoAskedLine } from "@/lib/videoAsk";
import { JOB_CARD_ONLY_LINE } from "@/lib/olderJobCard";
import { busyButton } from "@/lib/keepFocus";
import { SEO } from "@/components/SEO";
import { COMPANY_RESPONSE_SECTION } from "@/lib/jobPageSections";
import { useLandOnSection } from "@/lib/useLandOnSection";
import "@/components/workspace/workspaceStyles";
import { simulationPackageLines } from "@/lib/simulationContents";
import { messageOf } from "@/lib/messageOf";
import { COMPANY_NOTE_DRAFT_PREFIX } from "@/lib/companyNoteDraft";
import { calendarDateInWords, momentInWords } from "@/lib/dateWords";
// three.js comes with the 3D view, only for a job that has one, and only once a company opens it.
const SimulationViewer = lazy(() => import("@/components/site/SimulationViewer"));

/** Beside "How you charge" and "Earliest start" while they hold the company's published offer's own answers (C-12). */
export const FROM_YOUR_OFFER = "How you charge and Earliest start are filled in from your deployment offer. Change them for this job if you need to.";
/** The same where the offer states only one of them. */
const oneFromYourOffer = (label: string) => `${label} is filled in from your deployment offer. Change it for this job if you need to.`;
/** The section an email about the job links to (`toSection`). */
const COMPANY_SECTIONS = [COMPANY_RESPONSE_SECTION] as const;

/**
 * The job page for a visitor who is not signed in: what the job holds and how to see it (owner, 2026-11-23). No first
 * look: it is the site's own, and the company's page does not show it (owner, 2026-11-25).
 */
/**
 * Signed out with no link (owner-approved, C-3, 2026-11-30): an approved company whose session ended reads the emailed
 * sign-in link to this job first; a new company's application follows, under its own heading.
 */
export const GATE_SIGN_IN_LINE = "Approved deployment company? We email you a sign-in link to this job. No password needed.";
export const GATE_PASSWORD_LINE = "Have a password?";
export const GATE_APPLY_HEADING = `New deployment company? ${REQUEST_ACCESS}`;
export const GATE_WHAT_YOU_SEE = "Approved companies see:";
const GATE_SIMULATION_LINE = "A simulation of the site to open in your own tools, when one has been built";
export const GATE_UNLOCKS = [
  // A video is optional (owner, 2026-11-29): a job posted from its description has none until its site adds one.
  "The site's description of the job, and its video without sound when it has one",
  "Its answers about weight, size, rate and hours",
  GATE_SIMULATION_LINE,
] as const;
/** A signed-out company that opened a new-job email's link: one press spends the link and opens the job. */
export const LINK_SIGN_IN_HEADING = "Sign in to see this job";
export const LINK_SIGN_IN_LINE = "The link in your email signs you in once.";
/** The page's one heading while it shows only the Terms prompt, and when the job could not be loaded (owner-approved, H-20). */
export const TERMS_HEADING = "Agree to the Terms to see this job";
export const LOAD_FAILED_HEADING = "This job could not be loaded";
/** The page's own tab title and description (owner-approved, stress test J-23): never the home page's, written for sites. */
export const COMPANY_JOB_SEO_TITLE = "Job | Fullshift";
export const COMPANY_JOB_SEO_DESCRIPTION = "One job a site posted on Fullshift. Approved deployment companies see the site's description and answers, and can apply.";
/** A declined company opening a job: why it cannot see it, and where to write (stress test, 2026-11-24). */
export const DECLINED_COMPANY_LINE = "Only approved deployment companies can see jobs, and we cannot offer your company access yet. "
  + "We will email you if that changes, and you can reach us at";
export const DECLINED_COMPANY_CONTACT = COMPANY.contacts.hello;

/** The site's description on the job page: its own words (folded after about six lines), then the labelled answers it gave, whole. */
function JobDescription({ text }: { text: string }) {
  const parts = jobDescriptionParts(text);
  return <>
    {parts.words && <FoldedDescription text={parts.words} />}
    <JobDescriptionDetails details={parts.details} />
  </>;
}

/**
 * A public live job's own facts on its gated page (`/jobs/<ref>`): the same kind, country, day and simulation state the
 * public list shows, read from it, nothing more. Nothing for a job address that is not a public reference.
 */
function PublicJobFacts({ jobId }: { jobId: string }) {
  const [facts, setFacts] = useState<string | null>(null);
  useEffect(() => {
    if (!/^l-[a-f0-9]{32}$/.test(jobId)) return;
    let active = true;
    fetch("/api/public/live-jobs").then(response => response.ok ? response.json() : null).then((data: { jobs?: unknown } | null) => {
      const job = Array.isArray(data?.jobs) ? (data!.jobs as Array<Record<string, unknown>>).find(row => row?.ref === jobId) : undefined;
      if (!active || !job || typeof job.kind !== "string" || typeof job.postedOn !== "string") return;
      const day = calendarDateInWords(job.postedOn, { year: "numeric", month: "long", day: "numeric" });
      setFacts([job.kind, typeof job.country === "string" ? job.country : null, day && `Posted ${day}`,
        simulationOn() && job.simulationReady === true ? "Simulation ready" : null].filter(Boolean).join(" · "));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [jobId]);
  return facts ? <p className="company-job-gate-facts">{facts}</p> : null;
}

/**
 * "Email me a sign-in link" on a job's page (owner-approved, C-3 and X-21, 2026-11-30): with a used or expired emailed
 * link, one press, the new link going to that link's own address, which the page never shows; otherwise one Email field.
 * Either way the new link opens this job, and the answer is the server's, the same for any address or link.
 */
function SignInLinkAsk({ jobId, link, label }: { jobId: string; link: string | null; label: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const next = companyJobReturnPath(`/jobs/${jobId}`);
  async function ask(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (!link && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setProblem(email.trim() ? "Enter a valid email address." : "Enter your email."); return; }
    setBusy(true); setProblem(null); setAnswer(null);
    try { setAnswer(await askForCompanySignInLink(link ? { link } : { email: email.trim() }, next) || null); }
    catch (error) { setProblem(messageOf(error, LINK_ASK_FAILED)); }
    finally { setBusy(false); }
  }
  const said = <>{answer && <p role="status">{answer}</p>}{problem && <p role="alert" id={`company-job-link-ask-${link ? "link" : "email"}`}>{problem}</p>}</>;
  if (link) return <div className="company-job-link-ask">
    <button type="button" className="ms-button" onClick={() => void ask()} disabled={busy}>{busy ? "Sending…" : label}</button>{said}</div>;
  return <form className="ms-form company-job-link-ask" aria-label={label} onSubmit={event => void ask(event)} noValidate method="post">
    <label>Email<input type="email" name="email" autoComplete="email" autoCapitalize="none" inputMode="email" maxLength={320} value={email}
      onChange={event => { setEmail(event.target.value); setProblem(null); }} aria-invalid={problem ? true : undefined}
      aria-describedby={problem ? "company-job-link-ask-email" : undefined} /></label>
    <button type="submit" className="ms-button" disabled={busy}>{busy ? "Sending…" : label}</button>{said}</form>;
}

/** The job library: the signed-in list on the companies' page, at its own section. */
export const JOB_LIBRARY_URL = BROWSE_JOBS_PATH;
/** Under the words box: the site reads them, with the company's identity and people's names taken out first
 * (`jobCompanies.companyWordsForSite`). */
export const WORDS_REACH_SITE = "The site reads these words, with your company's name, people's names and contact details taken out.";
/** The page's words the job summary repeats live in `@/lib/companyJobPage`, so the two say the same thing. */
export { SIMULATION_DOWNLOAD_HINT, SIMULATION_NOT_FINISHED, SITE_ANSWERS_HINT, VIDEO_NOT_PREPARED, VIDEO_PREPARING };

/**
 * The video's and the download's addresses carry a short ticket (`expires`, in seconds; `server/utils/
 * taskEvaluationResultDownloadTicket.ts`). The page asks for fresh ones this long before the first ends, and a failing
 * video asks again only once its address is at least this old, so a fault that is not the ticket never loops.
 */
export const TICKET_REFRESH_MARGIN_MS = 60_000;

/** How long until the page should ask for fresh tickets, or null when no address carries one. Never sooner than the margin. */
export function ticketRefreshDelayMs(urls: readonly (string | null | undefined)[], nowMs = Date.now()): number | null {
  const ends = urls.map(url => url ? Number(new URL(url, "https://blueprint.invalid").searchParams.get("expires")) : NaN)
    .filter(seconds => Number.isFinite(seconds) && seconds > 0);
  if (ends.length === 0) return null;
  return Math.max(TICKET_REFRESH_MARGIN_MS, Math.min(...ends) * 1000 - nowMs - TICKET_REFRESH_MARGIN_MS);
}

/** The wait before a failed ticket refresh is asked again: 30 seconds, doubling, at most five minutes. */
export function ticketRetryDelayMs(failures: number): number {
  return Math.min(5 * 60_000, (TICKET_REFRESH_MARGIN_MS / 2) * 2 ** Math.max(0, failures - 1));
}

type LoadedJob = { kind: "ready"; item: CompanyJobPage } | { kind: "missing"; access: LibraryAccess | null } | { kind: "terms" };

/** The one authorised page request: every access check runs again on each call, and it issues the media tickets. */
async function loadCompanyJob(user: User, jobId: string): Promise<LoadedJob> {
  const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}`, { headers: await withFirebaseAuthHeaders(user) });
  if (response.status === 404) {
    const body = await response.json().catch(() => null) as { access?: LibraryAccess } | null;
    return { kind: "missing", access: body?.access ?? null };
  }
  if (response.status === 403) {
    const body = await response.json().catch(() => ({})) as { code?: string };
    if (body.code === "terms_acceptance_required") return { kind: "terms" };
  }
  if (!response.ok) throw new Error("unavailable");
  const body = await response.json() as { item?: CompanyJobPage };
  if (!body.item) throw new Error("invalid");
  return { kind: "ready", item: body.item };
}

function dateInWords(value: string): string {
  return momentInWords(value, { year: "numeric", month: "long", day: "numeric" }) ?? "";
}

/**
 * The company's page for one job (package E, E3), cut to the one thing a company decides on it: whether to apply (owner,
 * 2026-11-25). Everything on it comes from the server's closed payload (`server/utils/companyJobPage.ts`): the site's
 * sentence, its quick answers, the country, the video, what the video shows of the object and how sure each figure is,
 * and the simulation, each when it exists, and the answer form. No first look: it stays on the site's own pages. Two
 * downloads are offered: the simulation package (E9) and the job summary, a PDF of the page's words
 * (`JobSummaryDownload`). The video is played, with its download control hidden (which discourages saving; it cannot
 * prevent it), so the site keeps custody of it.
 */
export default function CompanyJob() {
  const { jobId = "" } = useParams();
  const signInHref = companyJobSignInHref(jobId);
  // A job is one of Find jobs' pages: signed in, the header marks Find jobs, as the signed-in pages' own header does.
  return <MinimalSiteLayout signInHref={signInHref} browseCurrent>
    <SEO noIndex title={COMPANY_JOB_SEO_TITLE} description={COMPANY_JOB_SEO_DESCRIPTION} />
    <div className="bare-page"><CompanyJobBody jobId={jobId} signInHref={signInHref} /></div>
  </MinimalSiteLayout>;
}

function CompanyJobBody({ jobId, signInHref }: { jobId: string; signInHref: string }) {
  const auth = useOptionalAuth();
  const user = auth?.currentUser ?? null;
  const [state, setState] = useState<"loading" | "ready" | "missing" | "signed_out" | "error" | "terms">("loading");
  const [page, setPage] = useState<CompanyJobPage | null>(null);
  const [access, setAccess] = useState<LibraryAccess | null>(null);
  const [retry, setRetry] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const loadGeneration = useRef(0);
  // Back to the gated page after signing in elsewhere in this tab (stress test, 2026-11-24): a page the browser restores
  // from its back-forward cache still holds the signed-out gate, so it loads again and reads the account as it is now.
  const shownState = useRef(state);
  shownState.current = state;
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => { if (event.persisted && shownState.current === "signed_out") window.location.reload(); };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  function show(loaded: LoadedJob) {
    if (loaded.kind === "missing") { setAccess(loaded.access); setState("missing"); }
    else if (loaded.kind === "terms") setState("terms");
    else {
      setPage(loaded.item); setState("ready");
      // Opened from a public live job's reference: the address becomes the job's own.
      if (loaded.item.id !== jobId && typeof window !== "undefined")
        window.history.replaceState(window.history.state, "", `/jobs/${encodeURIComponent(loaded.item.id)}${window.location.search}`);
    }
  }
  // A new-job email's link (owner, 2026-11-23): it signs a signed-out company in on the way to this job. A company
  // already signed in goes straight to the job and the link stays unspent. It is spent only on the company's press of
  // Sign in (outreach gap 1, 2026-11-27): a mail scanner that loads the page and runs its scripts spends nothing. The
  // link is read without changing the address and taken out of the address bar in an effect, so React's second mount
  // pass in development still holds it.
  const [link] = useState(readSignInLinkFromAddress);
  useEffect(() => { stripSignInLinkFromAddress(); }, []);
  const [linkState, setLinkState] = useState<"unused" | "signing_in" | "ended">("unused");
  // A press that failed for a moment (a 503, no answer): the link is kept and the page says to try again (review,
  // 2026-11-27). Only the server's sign_in_link_invalid ends it.
  const [linkRetry, setLinkRetry] = useState<string | null>(null);
  const from = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("from");
  const browseQuery = new URLSearchParams();
  if (from && from.length <= 1200) {
    const previous = new URLSearchParams(from);
    // Every filter Find jobs keeps in its address (`TaskBrowse`), "Has a video" (`video`) among them.
    for (const key of ["q", "type", "region", "view", "test", "fits", "video", SITE_FILTER_PARAM, STANDING_FILTER_PARAM]) {
      const value = previous.get(key);
      if (value) browseQuery.set(key, value.slice(0, 100));
    }
  }
  const backHref = browseQuery.size ? `${JOB_LIBRARY_URL}?${browseQuery}#job-${encodeURIComponent(jobId)}` : JOB_LIBRARY_URL;
  const spendLink = () => {
    if (!link || user || linkState !== "unused") return;
    setLinkState("signing_in");
    setLinkRetry(null);
    // Signing in changes the account, and the job loads for it below.
    signInWithCompanyLink(link).catch((error: unknown) => {
      if (error instanceof CompanySignInLinkFailure && error.ended) { setLinkState("ended"); return; }
      setLinkRetry(error instanceof CompanySignInLinkFailure ? error.message : SIGN_IN_TRY_AGAIN);
      setLinkState("unused");
    });
  };
  useEffect(() => {
    const signingIn = Boolean(link) && linkState === "signing_in";
    // Every change of account or job starts a new generation, signing out too: a ticket refresh still on its way
    // for the account before can never put the job back on the page.
    const generation = ++loadGeneration.current;
    // A held session that is slow to answer is not signed out yet.
    const finding = auth?.loading || (auth?.authPending && auth.sessionHeld);
    if (!user) { setState(auth && !finding && !signingIn ? "signed_out" : "loading"); return; }
    let cancelled = false;
    setState("loading");
    loadCompanyJob(user, jobId).then(loaded => { if (!cancelled && generation === loadGeneration.current) show(loaded); })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [jobId, user?.uid, retry, auth?.loading, auth?.authPending, linkState]);
  // Fresh tickets for the video and the download, from the same page request: a withdrawn job or a lost approval is
  // refused there and the page says so; a failed request leaves the page as it is, and the next failure asks again.
  const refreshing = useRef(false);
  // Refreshes that failed in a row (the network, a 503): each one is asked again after a wait that doubles, at most
  // every five minutes, so the download's link does not stay ended once the service answers again.
  const [refreshFailures, setRefreshFailures] = useState(0);
  const refreshTickets = useCallback(async () => {
    if (!user || refreshing.current) return;
    refreshing.current = true;
    const generation = loadGeneration.current;
    try {
      const loaded = await loadCompanyJob(user, jobId);
      if (generation === loadGeneration.current) { setRefreshFailures(0); show(loaded); }
    } catch { if (generation === loadGeneration.current) setRefreshFailures(count => count + 1); }
    finally { refreshing.current = false; }
  }, [user, jobId]);
  const videoUrl = page?.video.state === "ready" ? page.video.url : null;
  const downloadUrl = page?.simulationDownload?.state === "ready" ? page.simulationDownload.url : null;
  // The viewer's ticket is inside its `content` address: read there, so a page with only the viewer still refreshes it.
  const viewerContentUrl = page?.simulation.state === "ready" && "viewerUrl" in page.simulation
    ? new URL(page.simulation.viewerUrl, "https://blueprint.invalid").searchParams.get("content") : null;
  const glbUrl = page?.simulation.state === "ready" && "glbUrl" in page.simulation ? page.simulation.glbUrl : null;
  useEffect(() => {
    if (state !== "ready") return;
    const delay = refreshFailures > 0 ? ticketRetryDelayMs(refreshFailures)
      : ticketRefreshDelayMs([videoUrl, downloadUrl, viewerContentUrl, glbUrl]);
    if (delay === null) return;
    const timer = setTimeout(() => { void refreshTickets(); }, delay);
    return () => clearTimeout(timer);
  }, [state, videoUrl, downloadUrl, viewerContentUrl, glbUrl, refreshTickets, refreshFailures]);
  // While the site's video is being prepared the page reads the job again now and then (owner, 2026-12-02), so the video,
  // or the line saying it could not be prepared, appears without a reload.
  const videoPreparing = page?.video.state === "preparing";
  useEffect(() => {
    if (state !== "ready" || !videoPreparing) return;
    const timer = setTimeout(() => { void refreshTickets(); }, VIDEO_PREPARING_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [state, videoPreparing, page, refreshTickets]);

  // An emailed link (`#your-response`, owner 2026-11-30; X-8) lands on the company's response once the job is on the page:
  // on Confirm when the site asked for its offer and waits on it, else on the response form.
  useLandOnSection(COMPANY_SECTIONS, state === "ready",
    () => document.querySelector<HTMLElement>(".company-pilot-request[data-awaits-confirm]"));

  // The loading line has the ready page's frame (`company-job-loading`, not the ready page's classes) and holds the screen's
  // height (`bare-site-loading`), so neither the job nor the footer moves when the job arrives. Its own key: React would
  // otherwise move this node into the narrow screens below (signed out, terms, missing) across the page.
  if (state === "loading") return <div key="loading" className="bare-screen company-job company-job-loading bare-site-loading"><p role="status">Loading…</p></div>;
  if (state === "signed_out" && link && linkState === "unused") return <div className="bare-screen company-job">
    <h1>{LINK_SIGN_IN_HEADING}</h1><p>{LINK_SIGN_IN_LINE}</p>
    {linkRetry && <p role="status">{linkRetry}</p>}
    <button type="button" className="ms-button" onClick={spendLink}>Sign in</button></div>;
  if (state === "terms" && user) return <div className="bare-screen company-job"><h1>{TERMS_HEADING}</h1>
    <CompanyTermsPrompt user={user} onAccepted={() => setRetry(retry + 1)} /></div>;
  // An emailed link that was used or has expired (owner-approved, C-3 and X-21, 2026-11-30): one press emails a new one
  // to the address it was made for, back to this job. Never the application form: the link went to an approved company.
  if (state === "signed_out" && link && linkState === "ended") {
    const shape = emailedLinkShape(link);
    // A link past the server's renewal window asks for the email, as an unreadable one does.
    const renewable = Boolean(shape?.renewable);
    return <div className="bare-screen company-job company-job-gate">
      <h1>{!shape ? LINK_UNREADABLE_HEADING : shape.expired ? LINK_EXPIRED_HEADING : LINK_USED_HEADING}</h1>
      <p>{renewable ? NEW_LINK_TO_ITS_ADDRESS : NEW_LINK_BY_EMAIL}</p>
      <SignInLinkAsk jobId={jobId} link={renewable ? link : null} label={NEW_LINK_LABEL} />
      <p className="company-job-gate-other">{GATE_PASSWORD_LINE} <a href={signInHref}>Sign in</a></p>
      <p className="company-job-gate-other">New deployment company? <a href={companyApplicationHref(jobId)}>{REQUEST_ACCESS}</a></p></div>;
  }
  // Signed out (owner, 2026-11-23: a tap on a public live job): what the job holds, the one step to see it, and the way
  // back here. Nothing of the job itself is shown: the site agreed to share it with approved companies only. An approved
  // company whose session ended asks for its emailed link first (C-3); a new company's application follows, right here,
  // pointed back at this job (research, 2026-11-23: ask at the point of acting, keep the place).
  if (state === "signed_out") return <div className="bare-screen company-job company-job-gate"><h1>{LINK_SIGN_IN_HEADING}</h1>
    <PublicJobFacts jobId={jobId} />
    <p>{GATE_SIGN_IN_LINE}</p>
    <SignInLinkAsk jobId={jobId} link={null} label={EMAIL_LINK_LABEL} />
    <p className="company-job-gate-other">{GATE_PASSWORD_LINE} <a href={signInHref}>Sign in</a></p>
    <section className="company-job-gate-apply" aria-labelledby="company-job-gate-apply">
      <h2 id="company-job-gate-apply">{GATE_APPLY_HEADING}</h2>
      <p>{GATE_WHAT_YOU_SEE}</p>
      <ul aria-label="What an approved company sees">{GATE_UNLOCKS.filter(line => simulationOn() || line !== GATE_SIMULATION_LINE).map(line => <li key={line}>{line}</li>)}</ul>
      <div className="company-job-gate-form"><PartnerApplication returnToJob={`/jobs/${jobId}`} heading="Your company" /></div>
    </section></div>;
  if (state === "missing" && access && (access.status === "applied" || (access.status === "approved" && !access.emailVerified)))
    return <div className="bare-screen company-job"><RobotTeamEarlyAccess access={access} email={user?.email ?? null}
      returnTo={companyJobReturnPath(`/jobs/${jobId}`) ?? JOB_LIBRARY_URL} onVerified={() => setRetry(value => value + 1)} /></div>;
  // The page knows the account's access, so it says which case this is instead of guessing. An approved account that is
  // not a deployment company sees no site's job, and is told why in one line (C-7).
  if (state === "missing" && access?.notDeploymentCompany)
    return <div className="bare-screen company-job"><h1>{DEPLOYMENT_COMPANIES_ONLY_LINE}</h1></div>;
  if (state === "missing" && (access?.status === "approved" || access?.staff))
    return <div className="bare-screen company-job"><h1>This job is no longer available</h1>
      <p><a className="company-job-text-link" href={backHref}>Back to jobs</a></p></div>;
  if (state === "missing" && access?.status === "none") return <div className="bare-screen company-job"><h1>This job is not available</h1>
    <p>Only approved deployment companies can see jobs. <a href={companyApplicationHref(jobId)}>{REQUEST_ACCESS}</a></p></div>;
  // A company Fullshift did not approve: said as that, in the words of its application page (`RobotTeamEarlyAccess`).
  if (state === "missing" && access?.status === "declined") return <div className="bare-screen company-job"><h1>This job is not available</h1>
    <p>{DECLINED_COMPANY_LINE} <a href={`mailto:${DECLINED_COMPANY_CONTACT}`}>{DECLINED_COMPANY_CONTACT}</a>.</p></div>;
  if (state === "missing") return <div className="bare-screen company-job"><h1>This job is not available</h1>
    <p>It may no longer be shared, or your account may not be approved. <a href={backHref}>Back to jobs</a></p></div>;
  if (state === "error" || !page) return <div className="bare-screen company-job"><div role="alert"><h1>{LOAD_FAILED_HEADING}</h1>
    <button className="ms-button" onClick={() => setRetry(retry + 1)}>Try again</button></div></div>;

  // Simulation is switched off (owner, 2026-12-24): no view, download, button or line of one, whatever the page is sent.
  const simulation = simulationOn();
  const simulationReady = simulation && page.simulationDownload?.state === "ready";
  // "At a glance" leaves out a row of the site's own words that the labelled answers under the description repeat, and the
  // header line leaves out the answers "At a glance" already shows.
  const glanceRows = withoutRepeatedAnswers(page.fitSummary, row => row.source === "site_sentence" && row.value ? row.value : "",
    jobDescriptionParts(page.sentence ?? "").details);
  const glanceAnswers = answersShownIn(glanceRows.filter(row => row.state === "stated").map(row => row.key));
  const title = page.headline || jobTitleForDisplay(page.title);
  // One date, said one way: the "Validated" line's "Posted today"; only without that line, the day it was posted.
  const postedOn = sanitizeValidatedFacts(page.validated) ? null : postedOnInWords(page.publishedAtIso);
  const canAskForSimulation = simulation && Boolean(user) && !simulationReady && page.simulationRequest?.state === "can_ask";
  const deploymentAgreed = Boolean(user && page.finalTerms && agreedFinalTerms(page.finalTerms.versions));
  // One column of what the job is, beside the form; the page ends with the form (owner, 2026-11-25: the cards that sat
  // below the form were missed, and took more room than they were worth).
  // Bench's job page (2026-12-11, `company-workspace.css`): the parts Bench draws sit in `.cw` blocks; the deployment
  // record, the summary line and the steps after a meeting keep their own look between them.
  return <div className="bare-screen company-job company-job-ready cw-job" role="region" aria-label="Job">
    <div className="cw cw-job-top">
    <a className="company-job-back cw-back" href={backHref}><LineIcon name="prev" />Back to jobs</a>
    {/* The job's header, as its Find jobs card (owner, 2026-12-01): the same picture (its video's frame, or the labelled
        drawing of its kind of job when it has no video) beside its title, where it is and what makes it real. */}
    <div className="company-job-head cw-jobsummary">
      <TaskThumbnail src={page.thumbnailUrl} title={title} taskFamily={page.taskFamily} source={page.thumbnailSource} drawing={page.drawing} />
      <div className="company-job-head-text">
        <h1>{title}</h1>
        {(page.country || page.headlineFacts.length > 0 || postedOn) && <div className="opportunity-meta">
          {page.country && <span><LineIcon name="location" />{page.country}</span>}
          {page.headlineFacts.map(fact => <span key={fact}>{fact}</span>)}
          {postedOn && <span>{postedOn}</span>}
        </div>}
        {/* What makes the job real, in one line, as on its Find jobs card (owner-approved, 2026-11-30); it says when it was posted. */}
        <ValidatedLine validated={page.validated} publishedAtIso={page.publishedAtIso} omitAnswers={glanceAnswers} />
      </div>
    </div>
    </div>
    {/* Terms agreed: the deployment record leads the job (spec 2026-12-09, "The deployment record"). */}
    {user && deploymentAgreed && page.finalTerms && <CompanyDeploymentRecord user={user} jobId={page.id} data={page.finalTerms}
      onChanged={refreshTickets} />}
    {/* The job in one standard shape, Fullshift's and labelled so, picked from the site's words shown below (owner, 2026-11-29). */}
    {isJobSummaryFields(page.summaryLine) && page.sentence && <SummaryLine fields={page.summaryLine} label={SUMMARY_LINE_LABEL} />}
    {(page.aboutSite.length > 0 || (page.siteAgreed ?? 0) > 0) && <ul className="company-job-about" aria-label="About the site">
      {page.aboutSite.map(line => <li key={line}>{line}</li>)}
      {(page.siteAgreed ?? 0) > 0 && <li>{siteAgreedCount(page.siteAgreed!)}</li>}</ul>}
    <div className="cw cw-job-presses">
    <div className="company-job-actions cw-actions">
      {/* Once introduced there is nothing to apply for (C-2): the button leads to what the response section says. */}
      {user && <a className="cw-btn cw-btn-alt" href={`#${COMPANY_RESPONSE_SECTION}`}>{page.introduction?.emailedAtIso ? "Your response" : "Apply or respond"}</a>}
      {/* Seen in the browser first, with no download (owner, 2026-11-25). */}
      {/* A package built with SpAItial Proxima-1 names its own 3D view: opened on this page, drawn here (`SimulationViewer`). */}
      {!simulation ? null : page.simulation.state === "ready" && "glbUrl" in page.simulation
        ? <button type="button" className="company-job-download cw-link" aria-expanded={viewerOpen}
          onClick={() => setViewerOpen(open => !open)}><Eye size={16} aria-hidden="true" />View the simulation</button>
        : page.simulation.state === "ready" && <a className="company-job-download cw-link" href={page.simulation.viewerUrl}><Eye size={16} aria-hidden="true" />View the simulation</a>}
      {/* Named by the package's version and sized, so an old and a new package are never confused (owner, 2026-11-25). */}
      {simulation && page.simulationDownload?.state === "ready" && <a className="company-job-download cw-link" href={page.simulationDownload.url}
        download={page.simulationDownload.fileName ?? ""}><LineIcon name="download" />{simulationDownloadLabel(page.simulationDownload.sizeBytes)}</a>}
      {user && <JobSummaryDownload user={user} jobId={page.id} onRefused={refreshTickets} />}
      {/* A simulation that is built when a company asks (owner, 2026-11-28): one more button in the row. */}
      {canAskForSimulation && <AskForSimulation user={user!} jobId={page.id} onChanged={refreshTickets} />}
    </div>
    {simulation && viewerOpen && glbUrl && <Suspense fallback={<p className="ms-field-hint" role="status">Loading the 3D view.</p>}>
      <SimulationViewer url={glbUrl} /></Suspense>}
    {/* What the download holds, or where the simulation stands, in a line under its buttons. */}
    {/* A described job has no video yet (owner, 2026-11-29): no simulation can be asked for, so none is spoken of. */}
    {simulation && !page.described && (simulationReady || page.simulation.state !== "ready") && <section className="company-job-simulation" aria-label="Simulation of the site">
      {simulationReady
        ? <p className="ms-field-hint">{page.simulationDownload?.state === "ready" && page.simulationDownload.version2 ? SIMULATION_DOWNLOAD_HINT_V2 : SIMULATION_DOWNLOAD_HINT}</p>
        // Where a company can ask, the button above says it: the line is kept for a screen reader, not shown twice.
        : <p className={canAskForSimulation ? "sr-only" : "ms-field-hint"} role="status">{page.simulationStatus ?? SIMULATION_NOT_FINISHED}</p>}
      {page.simulationDownload?.state === "ready" && page.simulationDownload.objectIncluded === false ? <p className="ms-field-hint" role="note">{SIMULATION_WITHOUT_OBJECT}</p> : null}
      {/* A package built with SpAItial Proxima-1: every filmed object is a body of its own; the job's object is among them. */}
      {page.simulationDownload?.state === "ready" && page.simulationDownload.version2
        ? simulationPackageLines({ separateObjects: true, flags: page.simulationDownload.version2.flags }, "company")
          .map(line => <p key={line} className="ms-field-hint" role="note">{line}</p>) : null}
      {/* What a package that stopped short is missing, plainly (owner, 2026-12-02). */}
      {page.simulationDownload?.state === "ready" && page.simulationDownload.successRuleIncluded === false ? <p className="ms-field-hint" role="note">{SIMULATION_WITHOUT_RULE}</p> : null}
    </section>}
    </div>

    {user && (page.pilotRequest || page.pilotOfferFit) && <PilotRequestBanner user={user} page={page} onChanged={refreshTickets} />}

    {/* The site visit, once the site and this company agreed to meet (owner, 2026-12-08). */}
    {user && page.siteVisit && <SiteVisitCompanySection user={user} jobId={page.id} check={page.myAnswer?.details?.visitMustConfirm ?? ""}
      data={page.siteVisit} onChanged={refreshTickets} />}

    {/* Final terms, once the site and this company agreed to meet (owner, 2026-12-08). */}
    {user && page.finalTerms && <FinalTermsCompanySection user={user} jobId={page.id} title={title} successRule={page.successRule ?? ""}
      data={page.finalTerms} onChanged={refreshTickets} recordShown={deploymentAgreed} />}

    <div className="cw cw-split company-job-grid">
      <div className="company-job-overview">
        <section aria-label="The job">
          <h2>{JOB_PAGE_HEADINGS.job}</h2>
          {/* Whole, folded after about six lines (owner, 2026-11-30: a description as detailed as the site likes). */}
          {page.sentence ? <JobDescription text={page.sentence} /> : <p className="cw-quote">{SITE_DESCRIPTION_CANT_BE_SHOWN}</p>}
          {/* Only when the site said, or while its rule is being prepared: no box saying the site has not said. */}
          {(page.successRule || page.successRulePending) && <div className="company-job-success"><h3>{JOB_PAGE_HEADINGS.done}</h3>
            <p>{page.successRule || SUCCESS_RULE_CANT_BE_SHOWN}</p></div>}
        </section>

        <section aria-label="At a glance">
          <h2>{JOB_PAGE_HEADINGS.glance}</h2>
          <FitSummary rows={glanceRows} />
          {fitRowsHoldSiteAnswers(glanceRows) && <p className="ms-field-hint">{SITE_ANSWERS_HINT}</p>}
          {/* Beside the site's recording answers: an answer to a question, never a permission. */}
          {fitRowsHoldPermissionAnswers(glanceRows) && <p className="ms-field-hint" role="note">{SITE_PERMISSION_HINT}</p>}
        </section>

        {/* The Pipeline's facts about the object, only once there are some (or while they are being checked). */}
        {(page.packetFacts || page.packetFactsPending) && <section aria-label="The object and how sure we are">
          <h2>{JOB_PAGE_HEADINGS.object}</h2>
          {page.packetFacts ? <>
            {page.packetFacts.object.length > 0 && <ul aria-label="The object and where it goes">
              {page.packetFacts.object.map(line => <li key={line}>{line}</li>)}</ul>}
            {page.packetFacts.measured.length > 0 && <><h3>{JOB_PAGE_HEADINGS.measured}</h3>
              <ul aria-label="Measured">{page.packetFacts.measured.map(line => <li key={line}>{line}</li>)}</ul></>}
            {page.packetFacts.estimated.length > 0 && <><h3>{JOB_PAGE_HEADINGS.estimated}</h3>
              <ul aria-label="Estimated">{page.packetFacts.estimated.map(line => <li key={line}>{line}</li>)}</ul></>}
          </> : <p role="status">{PACKET_FACTS_PENDING}</p>}
        </section>}

        <section aria-label="The video">
          <h2>{JOB_PAGE_HEADINGS.video}</h2>
          {page.video.state === "ready"
            ? <CompanyJobVideo url={page.video.url} poster={page.thumbnailUrl ?? undefined} width={page.video.width}
                height={page.video.height} onTicketEnded={refreshTickets} />
            // An older job listed as its card only (owner, 2026-12-02): said plainly, with no "Ask for a video".
            : page.card ? <p className="dj-novideo" data-testid="job-card-only">{JOB_CARD_ONLY_LINE}</p>
            : page.video.state === "none" ? <NoVideoYet user={user} jobId={page.id} askedAtIso={page.videoAsk?.askedAtIso ?? null}
              onChanged={refreshTickets} />
            // The server knows the copy will not come (owner, 2026-12-02): said for good, with what the company can do next.
            : page.video.state === "not_prepared" ? <><p>{VIDEO_NOT_PREPARED}</p><p className="ms-field-hint">{VIDEO_NOT_PREPARED_NEXT}</p></>
            : <p>{VIDEO_PREPARING}</p>}
        </section>

        {/* The same for every job of its kind, so folded: one line until a company opens it. */}
        <section aria-label="A visit must confirm" className="company-job-visit">
          {/* What the packet is for (owner, 2026-11-30): whether the visit is worth making; the visit confirms. */}
          <p className="ms-field-hint">{VISIT_WORTH_IT_LINE}</p>
          <details>
            <summary>{JOB_PAGE_HEADINGS.visit}</summary>
            <ul aria-label="What a visit must confirm">{page.visitMustConfirm.map(line => <li key={line}>{line}</li>)}</ul>
          </details>
          <p className="ms-field-hint">{NOTHING_TESTED_AT_SITE}</p>
        </section>
      </div>

      {user && <CompanyAnswerForm key={`${user.uid}:${page.id}`} jobId={page.id} user={user} page={page} />}
    </div>
    {page.moreFromSite && <MoreFromThisSite more={page.moreFromSite} />}
  </div>;
}

/**
 * "More from this site" (owner, 2026-11-28), as a job board shows a client's other open jobs: one count line, then small
 * cards, each opening that job's page. Only listed jobs of the same proven poster, never the site's name or address
 * (`server/utils/sitePoster.ts`). "See all" opens Find jobs filtered to this site.
 */
function MoreFromThisSite({ more }: { more: MoreFromSite }) {
  const split = siteHereElsewhereLine(more.here, more.elsewhere);
  const seeAll = more.others > more.jobs.length || more.capped;
  return <section className="company-site-jobs" aria-label={MORE_FROM_SITE_LABEL}>
    <h2><Building2 size={18} aria-hidden="true" />{siteOtherJobsLine(more.others, more.capped === true)}</h2>
    {split && <p className="company-site-jobs-split">{split}</p>}
    <ul className="company-site-jobs-list">{more.jobs.map(job => {
      const title = job.headline || jobTitleForDisplay(job.taskFamily);
      return <li key={job.id}>
        <a href={`/jobs/${encodeURIComponent(job.id)}`} className="company-site-job">
          <TaskThumbnail src={job.thumbnailUrl} title={title} taskFamily={job.taskFamily} source={job.thumbnailSource} drawing={job.drawing} />
          <span className="company-site-job-words">
            <strong>{title}</strong>
            <span className="company-site-job-meta">
              {job.taskFamily && job.taskFamily !== "Other" && <span>{job.taskFamily}</span>}
              {job.place && <span><MapPin size={13} aria-hidden="true" />{job.place}</span>}
            </span>
          </span>
        </a>
      </li>;
    })}</ul>
    {seeAll && <a className="company-site-jobs-all" href={`${JOB_LIBRARY_URL}?${SITE_FILTER_PARAM}=${encodeURIComponent(more.siteRef)}`}>
      {seeAllSiteJobs(more.others, more.capped === true)}</a>}
  </section>;
}

/**
 * Where the video would be, on a described job (owner, 2026-11-29): a quiet panel with a camera icon, "No video yet", and
 * "Ask for a video". One press per company; the first ask on the job emails the site once. After asking, the date.
 */
function NoVideoYet({ user, jobId, askedAtIso, onChanged }: { user: User | null; jobId: string; askedAtIso: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string | null>(askedAtIso);
  const [message, setMessage] = useState("");
  useEffect(() => { if (askedAtIso) setAsked(askedAtIso); }, [askedAtIso]);
  // The line that replaces the button takes focus after the press (the button the keyboard was on is gone).
  const pressed = useRef(false);
  const askedLine = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => { if (asked && pressed.current) { pressed.current = false; askedLine.current?.focus(); } }, [asked]);
  async function ask() {
    if (busy || !user) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}/video-ask`, { method: "POST",
        credentials: "include", headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: "{}" });
      const body = await response.json().catch(() => null);
      // The site's video arrived after this page opened (finding D-10): said in the server's words, and the job read again.
      if ((VIDEO_ASK_VIDEO_CODES as readonly string[]).includes(body?.code) && typeof body?.error === "string") {
        setMessage(body.error); onChanged(); return;
      }
      if (!response.ok || body?.ok !== true) { setMessage(typeof body?.error === "string" ? body.error : VIDEO_ASK_FAILED); return; }
      pressed.current = true;
      setAsked(typeof body.askedAtIso === "string" ? body.askedAtIso : new Date().toISOString());
      onChanged();
    } catch { setMessage(VIDEO_ASK_FAILED); }
    finally { setBusy(false); }
  }
  return <div className="dj-novideo" data-testid="no-video-yet">
    <span className="dj-novideo-icon" aria-hidden="true"><Camera size={26} /></span>
    <strong>{NO_VIDEO_YET}</strong>
    {asked ? <p className="dj-asked" role="status" tabIndex={-1} ref={askedLine}><Check size={16} aria-hidden="true" />{videoAskedLine(asked)}</p> : <>
      {user && <button type="button" onClick={() => void ask()} disabled={busy}><Camera size={17} aria-hidden="true" />
        {busy ? "Asking…" : ASK_FOR_VIDEO_LABEL}</button>}
      <p>{ASK_FOR_VIDEO_LINE}</p>
    </>}
    {message && <p role="alert">{message}</p>}
  </div>;
}

/**
 * "Ask for a simulation" (owner, 2026-11-28): one press asks for the job's simulation for every company. The page then
 * reads the job again and says when it was asked.
 */
function AskForSimulation({ user, jobId, onChanged }: { user: User; jobId: string; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function ask() {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}/simulation-request`, { method: "POST",
        credentials: "include", headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: "{}" });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok !== true) { setMessage(typeof body?.error === "string" ? body.error : SIMULATION_ASK_FAILED); return; }
      onChanged();
    } catch { setMessage(SIMULATION_ASK_FAILED); }
    finally { setBusy(false); }
  }
  return <>
    {/* The page's second-rank button, as the downloads are: applying stays the one filled button at the top. */}
    <button type="button" className="company-job-download cw-link" onClick={() => void ask()} disabled={busy} title={SIMULATION_ON_REQUEST_COMPANY}>
      <Box size={16} aria-hidden="true" />{busy ? "Saving…" : ASK_FOR_SIMULATION_LABEL}</button>
    {message && <p className="company-job-actions-note" role="status">{message}</p>}
  </>;
}

/**
 * The company's deployment offer on this job (owner, 2026-11-28), one banner in four states, each with an icon: the job
 * fits and nothing is sent ("Send my offer"); the company sent it and waits for the site; the site asked for it (Confirm);
 * and introduced, with the sheet. Send and Confirm are an Apply under the company's response line, shown beside the
 * button and recorded with the answer. Need more details and Not a fit are the form's own answers below, unchanged.
 */
function PilotRequestBanner({ user, page, onChanged }: { user: User; page: CompanyJobPage; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const request = page.pilotRequest;
  // "Send my offer" (the company first) and Confirm (the site first) are one press on one route, under the response line.
  async function press(decision: "confirm" | "offer") {
    if (busy) return;
    setBusy(true); setMessage("");
    const failed = decision === "offer" ? PILOT_SEND_FAILED : PILOT_CONFIRM_FAILED;
    try {
      const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(page.id)}/pilot-request`, { method: "POST", credentials: "include",
        headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ decision, statementVersion: page.responseStatement.version }) });
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok !== true) { setMessage(typeof body?.error === "string" ? body.error : failed); return; }
      // The page reads the job again and says where it stands.
      onChanged();
    } catch { setMessage(failed); }
    finally { setBusy(false); }
  }
  const sent = request?.origin === "company";
  const introducedLine = request?.state === "confirmed" ? (request.introducedAtIso ? pilotCompanyConfirmedLine(request.introducedAtIso)
    : PILOT_COMPANY_CONFIRMED_PENDING) : null;
  const status = introducedLine ?? (request?.state === "refused" ? pilotCompanyRefusedLine(request.refusal, request.final === true) : null);
  // The site asked and waits on this company: Confirm.
  const asked = !sent && (request?.state === "requested" || request?.state === "question" || request?.state === "declined");
  // Nothing sent yet, or a sent offer the company's own later answer set aside: Send my offer.
  const canSend = !request || (sent && (request.state === "question" || request.state === "declined"));
  const heading = !request ? PILOT_OFFER_FITS_HEADING : sent ? PILOT_OFFER_SENT_HEADING : PILOT_REQUEST_BANNER;
  const HeadingIcon = !request ? Sparkles : sent ? Send : Handshake;
  const terms = request?.terms ?? page.pilotOfferFit?.terms;
  const note = request?.state === "question" ? (sent ? PILOT_COMPANY_QUESTION_SENT : PILOT_COMPANY_QUESTION)
    : request?.state === "declined" ? (sent ? PILOT_COMPANY_DECLINED_SENT : PILOT_COMPANY_DECLINED) : null;
  // The site asked and waits on this company's Confirm: an email's `#your-response` lands here, on the press it is about.
  return <section className="company-pilot-request" aria-label="Your deployment offer" data-awaits-confirm={asked || undefined}>
    <h2><HeadingIcon size={18} aria-hidden="true" />{heading}</h2>
    {request?.state === "offered" && request.offeredAtIso && <p className="pilot-status pilot-status-offered" role="status">
      <Clock size={15} aria-hidden="true" />{pilotOfferSentLine(request.offeredAtIso)}</p>}
    {/* After the introduction the sheet below holds the terms as of the request: they are not shown twice. */}
    {!page.pilotSheet && terms && <>
      {!sent && request?.requestedAtIso && <p className="ms-field-hint">{pilotRequestAskedLine(request.requestedAtIso)}</p>}
      <PilotTerms terms={terms} reader="company" label="Your terms" />
    </>}
    {note && <p className="ms-field-hint">{note}</p>}
    {status && <p className={`pilot-status pilot-status-${request!.state}`} role="status">
      {request!.state === "confirmed" ? <CircleCheck size={15} aria-hidden="true" /> : <CircleAlert size={15} aria-hidden="true" />}{status}</p>}
    {(asked || canSend) && <>
      <div className="company-pilot-confirm">
        <button type="button" className="ms-button" onClick={() => void press(asked ? "confirm" : "offer")} disabled={busy}
          aria-describedby="company-pilot-statement">{busy ? "Saving…" : asked ? PILOT_CONFIRM_LABEL : SEND_OFFER_LABEL}</button>
        <p className="ms-field-hint" id="company-pilot-statement">{page.responseStatement.text}</p>
      </div>
      <p className="ms-field-hint">{PILOT_CONFIRM_OTHER_ANSWERS}</p>
    </>}
    {message && <p role="status">{message}</p>}
    {page.pilotSheet && <PilotSheet sheet={page.pilotSheet} />}
  </section>;
}

/**
 * The site's answers as fields a company scans like a load post. Each answer and each "Not sure" is a row; the questions
 * the site skipped are named on one line under them, not given a row each (owner, 2026-11-25: five "Not stated" rows).
 * A skipped question Fullshift estimated keeps its row, pointing at the estimate.
 */
function FitSummary({ rows }: { rows: FitSummaryRow[] }) {
  if (rows.length === 0) return <p>{NOT_STATED}.</p>;
  const { shown, skipped } = fitRowsShown(rows);
  return <div className="company-fit" aria-label="The site's answers">
    {shown.length > 0 && <dl className="company-fit-summary">{shown.map(row => <div key={row.key}
      className={row.state === "stated" || row.state === "from_video" ? undefined : "company-fit-missing"}>
      <dt>{row.label}</dt>
      <dd>{fitRowValue(row)}{fitRowMarks(row).map(mark => <span key={mark} className="ms-field-hint">{mark}</span>)}</dd>
    </div>)}</dl>}
    {skipped.length > 0 && <p className="company-fit-skipped"><strong>{NOT_STATED_YET}</strong> {skipped.map(row => row.label).join(" · ")}</p>}
  </div>;
}

/**
 * How long a saved file's object URL lives after the save starts. Revoking it at once can cancel the save in Safari and
 * older Firefox; FileSaver.js waits 40 seconds for the same reason (as the job console's package download does).
 */
export const SAVED_FILE_URL_REVOKE_DELAY_MS = 40_000;

/**
 * "Download the job summary (PDF)": the page's words as a PDF a company can forward inside its own team
 * (`server/utils/companyJobSummary.ts`). Fetched with the account's sign-in (an address alone cannot carry it), under
 * every check the page itself has, and saved as `job-summary-<short job ref>.pdf`. A refusal (a withdrawn job, the Terms)
 * reloads the page, which then says why.
 */
function JobSummaryDownload({ user, jobId, onRefused }: { user: User; jobId: string; onRefused: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download() {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}/summary.pdf`, { headers: await withFirebaseAuthHeaders(user) });
      if (!response.ok) {
        setFailed(true);
        if (response.status === 403 || response.status === 404) onRefused();
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = jobSummaryFileName(jobId);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), SAVED_FILE_URL_REVOKE_DELAY_MS);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return <>
    <button type="button" className="company-job-download cw-link" onClick={() => void download()} disabled={busy}>
      <LineIcon name="download" />{JOB_SUMMARY_DOWNLOAD_LABEL}</button>
    {failed && <p className="company-job-actions-note ms-field-hint" role="alert">{JOB_SUMMARY_UNAVAILABLE}</p>}
  </>;
}

/** Said when the estimate's two ends cannot be read as US dollars from low to high. */
export const ESTIMATE_INVALID = "Enter the estimate in US dollars, such as 1,200 or 0.35, with at most two decimals and the lower "
  + `amount first, or leave both empty. ${ESTIMATE_LIMITS}`;

export { typedEstimate };

/** Which end of a refused estimate to point at: "To" when only it fails on its own, else "From". */
export function estimateEndToFix(model: ChargeModel | undefined, low: string, high: string): "low" | "high" {
  const alone = (value: string) => typedEstimate(model, value, value);
  return alone(low) !== "invalid" && low.trim() !== "" && alone(high) === "invalid" ? "high" : "low";
}

/** Under "What a visit must confirm" (stress test round 2, 2026-11-24: the field had no hint). */
export const VISIT_NOTE_HINT = `What you would need to see at the site before you commit, in ${VISIT_NOTE_LIMIT} characters at most. `
  + "The site reads it with your application.";

/** The fields a refusal can point at: marked invalid, focused and scrolled into view (stress test round 2, 2026-11-24). */
type AnswerField = "inputs" | "low" | "high" | "visit" | "question";
/** The field a server refusal names (`interestRefusal`'s `field`), as this form holds it. */
const SERVER_FIELDS: Readonly<Record<string, AnswerField>> = { inputs: "inputs", estimate: "low", visitMustConfirm: "visit",
  question: "question" };

/**
 * The job's video. Its address carries a short ticket; when the page brings a fresh address the video continues from
 * the same place, playing if it was. A failure once its address is a minute old asks the page for a fresh ticket.
 */
function CompanyJobVideo({ url, poster, width, height, onTicketEnded }: { url: string; poster?: string; width: number; height: number;
  onTicketEnded: () => void }) {
  const element = useRef<HTMLVideoElement>(null);
  const place = useRef({ time: 0, playing: false });
  const resume = useRef<{ time: number; playing: boolean } | null>(null);
  const receivedAt = useRef(Date.now());
  const firstUrl = useRef(url);
  useEffect(() => {
    receivedAt.current = Date.now();
    if (url !== firstUrl.current) resume.current = { ...place.current };
  }, [url]);
  const remember = () => { const video = element.current; if (video && !resume.current) place.current.time = video.currentTime; };
  return <video ref={element} src={url} poster={poster} controls controlsList="nodownload noremoteplayback" disablePictureInPicture preload="metadata"
    playsInline onContextMenu={event => event.preventDefault()} width={width} height={height} aria-label="The site's video, without sound"
    onTimeUpdate={remember} onSeeking={remember}
    onPlay={() => { place.current.playing = true; }} onPause={() => { if (!resume.current) place.current.playing = false; }}
    onEnded={() => { place.current.playing = false; }}
    onLoadedMetadata={() => {
      const video = element.current, from = resume.current;
      resume.current = null;
      if (!video || !from) return;
      if (from.time > 0) video.currentTime = from.time;
      if (from.playing) void video.play()?.catch(() => undefined);
    }}
    onError={() => { if (Date.now() - receivedAt.current >= TICKET_REFRESH_MARGIN_MS) onTicketEnded(); }} />;
}

/**
 * A note typed and not sent yet, kept for this tab (sessionStorage) so a reload does not lose it (finding H-15, owner
 * 2026-11-29); dropped once the answer is saved, and at sign-out. It is one account's own words, so it is kept under that
 * account. A browser that keeps nothing simply starts from the answer on record.
 */
const noteDraftKey = (uid: string, jobId: string) => `${COMPANY_NOTE_DRAFT_PREFIX}${uid}:${jobId}`;
function readNoteDraft(uid: string, jobId: string): string | null {
  try { const value = window.sessionStorage.getItem(noteDraftKey(uid, jobId)); return typeof value === "string" ? value.slice(0, 2000) : null; }
  catch { return null; }
}
function writeNoteDraft(uid: string, jobId: string, value: string) {
  try { if (value) window.sessionStorage.setItem(noteDraftKey(uid, jobId), value); else window.sessionStorage.removeItem(noteDraftKey(uid, jobId)); }
  catch { /* the note is kept only on the page */ }
}

/**
 * The one answer form: Apply, Not a fit or Need more details and the company's words, with the recorded line under it
 * (E5). It offers no tested answer (owner, 2026-11-25). Nothing is chosen for the company: a first answer starts empty
 * and the browser asks for one; a later visit shows the answer it gave, and a stored tested answer, which the form no
 * longer offers, is named above the form and left unchosen.
 */
function CompanyAnswerForm({ jobId, user, page }: { jobId: string; user: User; page: CompanyJobPage }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const prior = page.myAnswer;
  const [answer, setAnswer] = useState<CompanyResponseState | null>(prior && FIT_RESPONSE_STATES.includes(prior.state) ? prior.state : null);
  const [inputs, setInputs] = useState(() => readNoteDraft(user.uid, jobId) ?? prior?.inputs ?? "");
  const [details, setDetails] = useState<CompanyReplyDetails>(prior?.details ?? {});
  // The estimate's two ends as typed (dollars and cents; a dollar sign and thousands commas allowed), kept apart from the
  // stored numbers until sent.
  const [estimateLow, setEstimateLow] = useState(prior?.details?.estimate ? String(prior.details.estimate.lowUsd) : "");
  const [estimateHigh, setEstimateHigh] = useState(prior?.details?.estimate ? String(prior.details.estimate.highUsd) : "");
  // The answer on record: the one just saved here until the page brings a record other than the one it replaced (the
  // banner's Confirm writes one too), then the page's. Told by which record it replaced, not by this computer's clock.
  const [savedHere, setSavedHere] = useState<{ answer: NonNullable<CompanyJobPage["myAnswer"]>; replaced: string | undefined } | null>(null);
  const mine = savedHere && savedHere.replaced === prior?.updatedAtIso ? savedHere.answer : prior;
  // A form nobody has typed in follows a new record; one being filled in is left as it is.
  const touched = useRef(readNoteDraft(user.uid, jobId) !== null);
  const drawnFrom = useRef(prior?.updatedAtIso);
  useEffect(() => {
    if (drawnFrom.current === prior?.updatedAtIso) return;
    drawnFrom.current = prior?.updatedAtIso;
    if (touched.current || !prior) return;
    setAnswer(FIT_RESPONSE_STATES.includes(prior.state) ? prior.state : null);
    setInputs(prior.inputs);
    setDetails(prior.details ?? {});
    setEstimateLow(prior.details?.estimate ? String(prior.details.estimate.lowUsd) : "");
    setEstimateHigh(prior.details?.estimate ? String(prior.details.estimate.highUsd) : "");
  }, [prior]);
  // Apply asks how the company would handle the job, required (design 2026-12-14, "A proposed approach").
  const approachAsked = answer === "interested";
  const noteRequired = answer !== null && companyFormAnswerNeedsWords(answer);
  const noteLabel = approachAsked ? APPROACH_LABEL : noteRequired ? "What details would help you decide?" : "Note to the site";
  const formLabel = "Your response";
  // The field a refusal points at, with a count so the same field is focused again on the next refusal.
  const [invalid, setInvalid] = useState<{ field: AnswerField; n: number } | null>(null);
  const fieldRefs = { inputs: useRef<HTMLTextAreaElement>(null), low: useRef<HTMLInputElement>(null), high: useRef<HTMLInputElement>(null),
    visit: useRef<HTMLInputElement>(null), question: useRef<HTMLInputElement>(null) };
  const optional = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!invalid) return;
    if (invalid.field === "question" && optional.current) optional.current.open = true;
    const field = fieldRefs[invalid.field].current;
    field?.scrollIntoView?.({ block: "center" });
    field?.focus();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalid]);
  const refuse = (field: AnswerField | null, text: string) => {
    setMessage(text);
    setInvalid(field ? current => ({ field, n: (current?.n ?? 0) + 1 }) : null);
  };
  /** A field's own description, and the refusal's message while the refusal points at it. */
  const invalidProps = (field: AnswerField, describedBy?: string) => {
    const marked = invalid?.field === field;
    const ids = [describedBy, marked ? "company-answer-message" : undefined].filter(Boolean).join(" ");
    return { "aria-invalid": marked ? true : undefined, ...(ids ? { "aria-describedby": ids } : {}) };
  };
  const edited = (field: AnswerField) => { if (invalid?.field === field) setInvalid(null); };
  function choose(state: CompanyResponseState) { setAnswer(state); setMessage(""); setInvalid(null); }
  // Owner, 2026-11-30 (friction audit C-12): an application starts from the company's published deployment offer where both
  // ask the same thing, its "How you charge after the first stage" and "Earliest start", once Apply is chosen; only a
  // field still empty is filled (an earlier answer's own value stays), and both stay the company's to change for the job.
  const [offerTerms, setOfferTerms] = useState<{ chargeModel?: ChargeModel; startWindow?: CompanyStartWindow } | null>(null);
  const filledFromOffer = useRef(false);
  const applying = answer !== null && INTRODUCIBLE_RESPONSE_STATES.includes(answer);
  // Read once, when Apply is first chosen: a page only looked at asks nothing more.
  const offerRead = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // The terms of the offer behind this job (the site's request, or the offer that fits), which the page already shows above.
  const jobTerms = page.pilotRequest?.terms ?? page.pilotOfferFit?.terms;
  useEffect(() => {
    if (!applying || offerRead.current) return;
    offerRead.current = true;
    const take = (terms: { earliestStart?: string; afterPilot?: string } | undefined) => {
      // Each on its own: an offer need not state when it can start.
      const chargeModel = (CHARGE_MODELS as readonly string[]).includes(terms?.afterPilot ?? "") ? terms!.afterPilot as ChargeModel : undefined;
      const startWindow = (COMPANY_START_WINDOWS as readonly string[]).includes(terms?.earliestStart ?? "") ? terms!.earliestStart as CompanyStartWindow : undefined;
      if (chargeModel || startWindow) setOfferTerms({ chargeModel, startWindow });
    };
    if (jobTerms) { take(jobTerms); return; }
    (async () => {
      const read = async (query: string) => {
        const response = await fetch(`/api/site-worlds/pilot-offer${query}`, { headers: await withFirebaseAuthHeaders(user) });
        return response.ok ? response.json().catch(() => null) : null;
      };
      const first = await read("");
      // With no offer fitting this job, only a single published offer says which terms to start from.
      const published = (first?.offers as Array<{ index: number; published: boolean }> | undefined)?.filter(line => line.published);
      if (published && published.length !== 1) return;
      const offer = published && published[0].index !== 1 ? (await read(`?offer=${published[0].index}`))?.offer : first?.offer;
      if (mounted.current && offer?.published === true) take(offer.terms);
    })().catch(() => undefined);
  }, [applying, user, jobTerms]);
  useEffect(() => {
    if (filledFromOffer.current || !offerTerms || !applying) return;
    filledFromOffer.current = true;
    setDetails(current => ({ ...current, chargeModel: current.chargeModel ?? offerTerms.chargeModel,
      startWindow: current.startWindow ?? offerTerms.startWindow }));
  }, [offerTerms, applying]);
  const fromOffer = (field: "chargeModel" | "startWindow") => filledFromOffer.current && offerTerms?.[field] !== undefined
    && details[field] === offerTerms[field];
  const fromOfferProps = (field: "chargeModel" | "startWindow") => fromOffer(field) ? { "aria-describedby": "company-from-offer-hint" } : {};

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (saving || !answer) return;
    const application = INTRODUCIBLE_RESPONSE_STATES.includes(answer);
    // Only an estimate the company can see counts: one typed under a way of charging it then changed to one with no
    // unit ("Not decided yet", "Not specified") is hidden, so it is left out rather than blocking the application.
    const shown = application && details.chargeModel !== undefined && ESTIMATE_UNITS[details.chargeModel] !== null;
    const estimate = shown ? typedEstimate(details.chargeModel, estimateLow, estimateHigh) : null;
    if (estimate === "invalid") { refuse(estimateEndToFix(details.chargeModel, estimateLow, estimateHigh), ESTIMATE_INVALID); return; }
    setSaving(true); setMessage(""); setInvalid(null);
    // What is typed from here on is not in this send, so it counts as typing again.
    touched.current = false;
    let saved = false;
    try {
      const question = answer === "needs_something" ? undefined : details.question?.trim() || undefined;
      const visit = application ? details.visitMustConfirm?.trim() || undefined : undefined;
      const sent: CompanyReplyDetails = { ...(question ? { question } : {}), ...(details.startWindow ? { startWindow: details.startWindow } : {}),
        ...(application && details.chargeModel ? { chargeModel: details.chargeModel } : {}), ...(estimate ? { estimate } : {}),
        ...(application && details.similarJobs ? { similarJobs: details.similarJobs } : {}), ...(visit ? { visitMustConfirm: visit } : {}) };
      // A 503 ("could not be saved just now": store contention) is sent once more after about a second before any message.
      const response = await sendRetryingOnce503(async () => fetch(`/api/site-worlds/tasks/${encodeURIComponent(jobId)}/interest`, { method: "POST", credentials: "include",
        headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ state: answer, inputs, statementVersion: page.responseStatement.version,
          ...(answer !== "declined" && Object.keys(sent).length ? { details: sent } : {}),
        }) }));
      const body = await response.json();
      if (!response.ok) refuse(typeof body.field === "string" ? SERVER_FIELDS[body.field] ?? null : null, body.error || "Your answer was not saved.");
      else setMessage(body.nextAction);
      if (response.ok) { saved = true; setSavedHere({ replaced: prior?.updatedAtIso, answer: { state: answer, inputs, details: sent,
        updatedAtIso: new Date().toISOString(), statementVersion: page.responseStatement.version,
        ...(mine?.siteSeenAtIso ? { siteSeenAtIso: mine.siteSeenAtIso } : {}) } });
        writeNoteDraft(user.uid, jobId, ""); }
    } catch { setMessage("We could not reach Fullshift. Check your connection and try again."); }
    finally { if (!saved) touched.current = true; setSaving(false); }
  }
  const introduction = page.introduction;
  // Introduced once the company's own introduction email has gone, as the site's page counts it (`jobIntroductionGate.ts`,
  // H2). Until then the form stays: a changed answer still cancels the introduction before any detail is sent.
  const introduced = introduction?.emailedAtIso ? { ...introduction, emailedAtIso: introduction.emailedAtIso } : null;
  // What the company did on this job, in its Find jobs card's tag (owner-approved, C-13, 2026-11-30): the same function
  // over the same records, with the answer just saved. The site's request and a fit are said by the offer banner above.
  const tagged = jobCardTagOf({ introduced: Boolean(introduced), answer: mine ? { state: mine.state, atIso: mine.updatedAtIso } : null,
    videoAskedAtIso: page.videoAsk?.askedAtIso ?? null, offer: offerActivityOf(page.pilotRequest) });
  const own = tagged && tagged.tag !== "asked" && tagged.tag !== "fits" ? tagged : null;
  const ownDate = own?.atIso ? dateInWords(own.atIso) : "";
  // An answer from before 2026-11-25, when the form offered tested answers, reads as it was given (owner, 2026-11-25).
  const tested = mine?.state === "tested_can_do" || mine?.state === "tested_cannot_yet";
  const applyAgain = Boolean(mine && (mine.state === "interested" || mine.state === "tested_can_do")
    && !COMPANY_ESTIMATE_STATEMENT_VERSIONS.includes(mine.statementVersion ?? ""));
  // `your-response`: the stable id every email about a job links to (owner, 2026-11-30; X-8).
  return <section id={COMPANY_RESPONSE_SECTION} className="cw-panel" aria-label={formLabel} tabIndex={-1}>
    <h2 tabIndex={-1}>Your response</h2>
    {/* Introduced (owner-approved, C-2, 2026-11-30): said first, in the introduction email's words, with that email's
        subject. The site's details themselves go by email only. */}
    {introduced ? <p className="company-response-status company-response-introduced" role="status">
      <strong className="company-response-tag">{JOB_CARD_TAG_LABELS.introduced}</strong>
      {` on ${dateInWords(introduced.emailedAtIso)}. `}{INTRODUCED_EMAILED_LINE}</p>
    : own && <p className="company-response-status"><strong className={`company-response-tag company-response-tag-${own.tag}`}>{JOB_CARD_TAG_LABELS[own.tag]}</strong>
      {ownDate ? ` on ${ownDate}.` : "."}</p>}
    {/* The site opened its job page and saw the application, before any introduction (owner, 2026-12-07). */}
    {!introduced && !introduction && mine?.siteSeenAtIso && INTRODUCIBLE_RESPONSE_STATES.includes(mine.state)
      && <p className="ms-field-hint" role="status">{siteSawApplicationLine(mine.siteSeenAtIso)}</p>}
    {/* An application the site has not decided on for fourteen days: said plainly, with no promise (C2-10). */}
    {!introduction && noSiteAnswerYet(own) && <p className="ms-field-hint">{NO_SITE_ANSWER_YET}</p>}
    {introduction && !introduced && <p className="company-response-introduced" role="status">{INTRODUCTION_PENDING_LINE} {INTRODUCED_EMAILING_LINE}</p>}
    {introduction && <p className="ms-field-hint">{introductionSubjectLine(introduction.path)}</p>}
    {mine && !introduced && (tested || applyAgain) && <p className="ms-field-hint">{[tested
      ? `You answered “${COMPANY_RESPONSE_LABELS[mine.state]}”${mine.updatedAtIso ? ` on ${dateInWords(mine.updatedAtIso)}` : ""}.` : "",
      applyAgain ? `${mine.state === "interested" ? "Send it again" : "Apply"} below so the site sees your company's name, website and any estimate with it.` : ""]
      .filter(Boolean).join(" ")}</p>}
    {page.pendingQuestion && <p className="ms-field-hint" role="status">{Date.parse(page.pendingQuestion.replyByIso) <= Date.now()
      ? companyQuestionOverdue(dateInWords(page.pendingQuestion.replyByIso), page.pendingQuestion.reminded)
      : companyQuestionWaiting(dateInWords(page.pendingQuestion.askedAtIso), dateInWords(page.pendingQuestion.replyByIso))}</p>}
    {page.clarification && <div className="company-question" role="region" aria-label="Answer from the site">
      <dl className="company-response-facts">
        <div><dt>Your question</dt><dd>{page.clarification.question}</dd></div>
        <div><dt>Answer from the site</dt><dd>{page.clarification.answer ?? (page.clarification.limitReached ? SITE_REPLY_LIMIT : SITE_REPLY_BEING_PREPARED)}</dd></div>
      </dl>
    </div>}
    {introduced ? <WhatYouSent answer={mine} /> : <form onSubmit={submit} onChange={() => { touched.current = true; }}
      className="ms-form" aria-label={formLabel}>
      <fieldset className="company-answer-options"><legend>Will you apply for this job?</legend>
        <div className="cw-choices">{FIT_RESPONSE_STATES.map(state => <label key={state}><input type="radio" name="state" value={state} required
          checked={answer === state} onChange={() => choose(state)} /> {COMPANY_RESPONSE_LABELS[state]}</label>)}</div>
      </fieldset>
      <label>{noteLabel}
        <textarea ref={fieldRefs.inputs} name="inputs" required={noteRequired} minLength={noteRequired ? COMPANY_WORDS_MIN : undefined} maxLength={2000} value={inputs}
          onChange={event => { setInputs(event.target.value); writeNoteDraft(user.uid, jobId, event.target.value); edited("inputs"); }}
          {...invalidProps("inputs", approachAsked ? "company-approach-hint company-answer-words-hint" : "company-answer-words-hint")} /></label>
      {approachAsked && <p className="ms-field-hint" id="company-approach-hint">{APPROACH_HINT}</p>}
      <p className="ms-field-hint" id="company-answer-words-hint">{WORDS_REACH_SITE}</p>
      {answer && INTRODUCIBLE_RESPONSE_STATES.includes(answer) && <fieldset className="company-application" aria-describedby="company-application-hint">
        <legend>Your application at a glance</legend>
        <p className="ms-field-hint" id="company-application-hint">Every field is optional.</p>
        {(fromOffer("chargeModel") || fromOffer("startWindow")) && <p className="ms-field-hint" id="company-from-offer-hint">{fromOffer("chargeModel")
          && fromOffer("startWindow") ? FROM_YOUR_OFFER : oneFromYourOffer(fromOffer("chargeModel") ? "How you charge" : "Earliest start")}</p>}
        <label>How you charge<select value={details.chargeModel ?? ""} {...fromOfferProps("chargeModel")}
          onChange={event => setDetails({ ...details, chargeModel: (event.target.value || undefined) as ChargeModel | undefined })}>
          <option value="">Not specified</option>
          {CHARGE_MODELS.map(model => <option key={model} value={model}>{CHARGE_MODEL_LABELS[model]}</option>)}
        </select></label>
        {details.chargeModel && ESTIMATE_UNITS[details.chargeModel] && <div className="company-estimate" role="group" aria-label="Estimate before a site visit">
          {/* Each end names its unit and the estimate's line to a screen reader (stress test round 2, 2026-11-24). */}
          <span className="company-estimate-title" id="company-estimate-unit">Estimate, in US dollars {ESTIMATE_UNITS[details.chargeModel]}</span>
          <label>From<input ref={fieldRefs.low} inputMode="decimal" value={estimateLow}
            onChange={event => { setEstimateLow(event.target.value); edited("low"); }}
            {...invalidProps("low", "company-estimate-unit company-estimate-hint")} /></label>
          <label>To<input ref={fieldRefs.high} inputMode="decimal" value={estimateHigh}
            onChange={event => { setEstimateHigh(event.target.value); edited("high"); }}
            {...invalidProps("high", "company-estimate-unit company-estimate-hint")} /></label>
          <p className="ms-field-hint" id="company-estimate-hint">{ESTIMATE_LABEL} Leave it empty if you would rather not give one before a visit.</p>
        </div>}
        <label>Similar jobs you have done<select value={details.similarJobs ?? ""}
          onChange={event => setDetails({ ...details, similarJobs: (event.target.value || undefined) as SimilarJobs | undefined })}>
          <option value="">Not specified</option>
          {SIMILAR_JOBS.map(band => <option key={band} value={band}>{SIMILAR_JOBS_LABELS[band]}</option>)}
        </select></label>
        <label>Earliest start<select value={details.startWindow ?? ""} {...fromOfferProps("startWindow")}
          onChange={event => setDetails({ ...details, startWindow: event.target.value as CompanyStartWindow || undefined })}>
          <option value="">Not specified</option>
          {COMPANY_START_WINDOWS.map(window => <option key={window} value={window}>{COMPANY_START_LABELS[window]}</option>)}
        </select></label>
        <label>What a visit must confirm<input ref={fieldRefs.visit} maxLength={VISIT_NOTE_LIMIT} value={details.visitMustConfirm ?? ""}
          onChange={event => { setDetails({ ...details, visitMustConfirm: event.target.value }); edited("visit"); }}
          {...invalidProps("visit", "company-visit-hint")} /></label>
        <p className="ms-field-hint" id="company-visit-hint">{VISIT_NOTE_HINT}</p>
      </fieldset>}
      {answer && answer !== "declined" && <details className="company-reply-optional" ref={optional}>
        <summary className="ms-inline-link">Add details</summary>
        {answer !== "needs_something" && <label>Question for the site<input ref={fieldRefs.question} minLength={4} maxLength={COMPANY_QUESTION_LIMIT}
          value={details.question ?? ""} onChange={event => { setDetails({ ...details, question: event.target.value }); edited("question"); }}
          {...invalidProps("question")} /></label>}
        {!INTRODUCIBLE_RESPONSE_STATES.includes(answer) && <label>Earliest start<select value={details.startWindow ?? ""}
          onChange={event => setDetails({ ...details, startWindow: event.target.value as CompanyStartWindow || undefined })}>
          <option value="">Not specified</option>
          {COMPANY_START_WINDOWS.map(window => <option key={window} value={window}>{COMPANY_START_LABELS[window]}</option>)}
        </select></label>}
      </details>}
      {/* Keeps the keyboard while it saves (`busyButton`); `submit` ignores a press while saving. */}
      <button className="ms-button cw-btn" {...busyButton(saving)} aria-describedby="company-answer-statement">{saving ? "Saving…" : "Send"}</button>
      {message && <p role="status" id="company-answer-message">{message}</p>}
      <p className="ms-field-hint cw-legal" id="company-answer-statement">{page.responseStatement.text}</p>
    </form>}
  </section>;
}

/**
 * Where the Apply form was, once the company is introduced (C-2): what it sent, read-only. Its own words and fields only;
 * an estimate keeps its line that it is not a quote.
 */
function WhatYouSent({ answer }: { answer: CompanyJobPage["myAnswer"] }) {
  if (!answer) return null;
  const details = answer.details ?? {};
  const estimate = details.chargeModel && details.estimate ? estimateInWords(details.chargeModel, details.estimate) : null;
  const rows: Array<[string, string]> = [["Your answer", COMPANY_RESPONSE_LABELS[answer.state]]];
  if (answer.inputs.trim()) rows.push([answer.state === "interested" ? "How you would handle this job" : "Note to the site", answer.inputs.trim()]);
  if (details.chargeModel) rows.push(["How you charge", CHARGE_MODEL_LABELS[details.chargeModel]]);
  if (estimate) rows.push([ESTIMATE_LABEL, estimate]);
  if (details.similarJobs) rows.push(["Similar jobs you have done", SIMILAR_JOBS_LABELS[details.similarJobs]]);
  if (details.startWindow) rows.push(["Earliest start", COMPANY_START_LABELS[details.startWindow]]);
  if (details.visitMustConfirm?.trim()) rows.push(["What a visit must confirm", details.visitMustConfirm.trim()]);
  if (details.question?.trim()) rows.push(["Question for the site", details.question.trim()]);
  return <section className="company-response-sent" aria-labelledby="company-response-sent">
    <h3 id="company-response-sent">{WHAT_YOU_SENT_LABEL}</h3>
    <dl className="company-response-facts">{rows.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
  </section>;
}
