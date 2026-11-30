import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { useEffect, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { PILOT_CONFIRM_LABEL, PILOT_OFFER_FORM_LEAD, PILOT_OFFER_PAUSED, PILOT_OFFER_PUBLISHED, PILOT_OFFER_SETTINGS_LINK }
  from "@/lib/pilotOffers";
import { introducedLine, newFitsLine, STANDING_FILTER_PARAM, waitingForYouLine, type CompanyHomeCounts, type StandingFilter }
  from "@/lib/companyHome";
import { useWorkspace } from "@/lib/workspace";
import { Frame, ActionLink, Empty, Feedback, Tag } from "@/components/workspace/WorkspaceUI";
import { Link } from "wouter";
import type { WorkspaceTask } from "@/types/workspace";

/**
 * The account's one list of jobs. Each job opens on its job page, which says
 * where it stands. The emailed link expires; the account mints a fresh one.
 */
export function TaskRows({ tasks, request }: {
  tasks: WorkspaceTask[];
  request: ReturnType<typeof useWorkspace>["request"];
}) {
  const [opening, setOpening] = useState<string | null>(null),
    [error, setError] = useState<{ id: string; message: string } | null>(null);
  async function openJobPage(taskId: string) {
    if (opening) return;
    setOpening(taskId);
    setError(null);
    try {
      const { url } = await request<{ url: string }>(
        `/tasks/${encodeURIComponent(taskId)}/task-link`, "POST", {}, { timeoutMs: 15000 });
      if (typeof url !== "string" || !url.trim()) throw new Error("The job page link was missing. Please try again.");
      window.location.assign(url);
    } catch (failure) {
      setError({ id: taskId, message: failure instanceof Error ? failure.message : "The job page could not be opened. Please try again." });
    } finally {
      setOpening(null);
    }
  }
  return (
    <div>
      {tasks.map((task) => (
        <article className="ws-task-row" key={task.id}>
          <div className="ws-task-copy">
            <h3>{task.title}</h3>
            <p className="ws-muted">
              {task.siteName}
              {task.location ? ` · ${task.location}` : ""}
            </p>
            {task.recordingPermissionWithdrawn ? (
              <p><Tag>Video withdrawn</Tag></p>
            ) : null}
            {error?.id === task.id ? <p role="alert">{error.message}</p> : null}
          </div>
          <button
            className="ws-primary"
            type="button"
            onClick={() => void openJobPage(task.id)}
            disabled={opening !== null}
          >
            {opening === task.id ? "Opening…" : "Open your job page"}
          </button>
        </article>
      ))}
    </div>
  );
}

/**
 * The server lists a site's jobs only once its email is verified, so an unverified site is asked to verify instead of
 * being told to start a job it already sent.
 */
function VerifyToSeeJobs() {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [sending, setSending] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function send() {
    if (!currentUser || sending) return;
    setSending(true); setError(""); setNotice("");
    try {
      const { sendEmailVerification } = await import("firebase/auth");
      await sendEmailVerification(currentUser);
      setNotice("Verification email sent. Follow the link, then sign in again.");
    } catch {
      setError("Could not send a verification email. Please try again.");
    } finally {
      setSending(false);
    }
  }
  return (
    <section className="ws-empty">
      <h2>Verify your email to see your jobs</h2>
      <p>Open the verification link we email you, then sign in again.</p>
      <button className="ws-primary" type="button" disabled={sending} onClick={() => void send()}>
        {sending ? "Sending…" : "Send verification email"}
      </button>
      <Feedback error={error} notice={notice} />
    </section>
  );
}

/** Where the company's offer form is: one press from its home. */
export const DEPLOYMENT_OFFER_PATH = "/settings/deployment-offer";

/**
 * "Your deployment offer" (owner, 2026-11-30; friction audit C-10): on a company's home, one press to its offer, "Publish
 * one" while it has none and "Edit" once it has one, with where the offer stands. The offer is read with the company's
 * own sign-in, as its form reads it; until that read answers the row has no press, so it never says the wrong one. While
 * the home's own "Publish your offer" shows, the row has no second press (C2-4, owner-approved 2026-11-30).
 */
function DeploymentOfferRow({ publishShown }: { publishShown: boolean }) {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [offer, setOffer] = useState<"reading" | "none" | "published" | "paused">("reading");
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    (async () => {
      const response = await fetch("/api/site-worlds/pilot-offer", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      // Any of its up to three offers (owner, 2026-11-30): published when one is, paused when it has only paused ones.
      const lines: Array<{ published?: unknown }> = Array.isArray(body?.offers) ? body.offers : body?.offer ? [body.offer] : [];
      if (active) setOffer(!lines.length ? "none" : lines.some(line => line.published === true) ? "published" : "paused");
    })().catch(() => { if (active) setOffer("none"); });
    return () => { active = false; };
  }, [currentUser?.uid]);
  const has = offer === "published" || offer === "paused";
  return (
    <section className="ws-section ws-offer-row">
      <h2>{PILOT_OFFER_SETTINGS_LINK}</h2>
      <p className="ws-note">{offer === "published" ? PILOT_OFFER_PUBLISHED : offer === "paused" ? PILOT_OFFER_PAUSED : PILOT_OFFER_FORM_LEAD}</p>
      {offer !== "reading" && !(publishShown && !has) && (
        <ActionLink href={DEPLOYMENT_OFFER_PATH}>
          {has ? "Edit" : "Publish one"}<span className="sr-only">{has ? " your deployment offer" : " deployment offer"}</span>
        </ActionLink>
      )}
    </section>
  );
}

/**
 * The company's home, after approval (owner-approved, 2026-11-30): how many live jobs fit its offer, or the way to one.
 * Friction audit C2-4 and C2-5 (owner-approved, 2026-11-30): the publish button is short enough for a phone, with its
 * reason on a line under it; the count is of the jobs the company has not answered or been introduced on; and rows say
 * what waits on the company, each opening Find jobs filtered to the jobs it counts.
 */
export const PUBLISH_OFFER_LABEL = "Publish your offer";
export const PUBLISH_OFFER_WHY = "Once it is published, you see the jobs that fit it.";
export const NO_JOB_FITS_YET = "No live job fits your deployment offer yet.";
/** Jobs fit, and the company has answered or been introduced on every one of them. */
export const NO_NEW_JOB_FITS = "No new job fits your deployment offer.";
export const liveJobsFitLine = (count: number) => `${count} live ${count === 1 ? "job fits" : "jobs fit"} your deployment offer`;
export const WAITS_ON_YOU_LABEL = "What waits on you";
/** Find jobs filtered to one of the home's counts (`TaskBrowse`'s `standing=`, and `fits=1` for the fit). */
export const standingJobsPath = (filter: StandingFilter, fits = false) =>
  `${BROWSE_JOBS_PATH}?${fits ? "fits=1&" : ""}${STANDING_FILTER_PARAM}=${filter}`;
/** The headline's list: the jobs that fit and that the company has not answered or been introduced on. */
export const FITTING_JOBS_PATH = standingJobsPath("unanswered", true);
/** The company's own page for a job, at its response, where Confirm is. */
export const jobResponsePath = (jobId: string) => `/jobs/${encodeURIComponent(jobId)}#your-response`;

const NO_COUNTS: CompanyHomeCounts = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
const countOf = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
function countsOf(home: unknown): CompanyHomeCounts {
  if (!home || typeof home !== "object") return NO_COUNTS;
  const read = home as Record<string, unknown>;
  return { waiting: countOf(read.waiting), newFits: countOf(read.newFits), introduced: countOf(read.introduced),
    fitsUnanswered: countOf(read.fitsUnanswered), fits: countOf(read.fits),
    firstWaitingJobId: typeof read.firstWaitingJobId === "string" && read.firstWaitingJobId ? read.firstWaitingJobId : null };
}

type CompanyHome = { state: "reading" | "not_approved" } | { state: "ready"; offerPublished: boolean; counts: CompanyHomeCounts };
/**
 * What waits on an approved deployment company now: Find jobs' own list with the company's sign-in, and the counts the
 * server made from those same cards (`home`, `companyHomeCounts`), so each count is exactly the cards Find jobs shows for
 * it. Nothing for a company that is not approved (or not yet under the current Terms), or while the list cannot be read.
 */
function useCompanyHome(enabled: boolean): CompanyHome {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [home, setHome] = useState<CompanyHome>({ state: "reading" });
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    (async () => {
      const response = await fetch("/api/site-worlds/tasks", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      if (!body || body.access?.allowed !== true || !Array.isArray(body.items)) { setHome({ state: "not_approved" }); return; }
      setHome({ state: "ready", offerPublished: body.offerPublished === true, counts: countsOf(body.home) });
    })().catch(() => { if (active) setHome({ state: "not_approved" }); });
    return () => { active = false; };
  }, [enabled, currentUser?.uid]);
  return home;
}

/** The headline: the count linked to its list; or, with no offer, the one primary action and why. */
function JobsThatFit({ home }: { home: CompanyHome }) {
  if (home.state !== "ready") return null;
  const { counts } = home;
  if (!home.offerPublished) return <section className="ws-section ws-fits-row">
    <ActionLink href={DEPLOYMENT_OFFER_PATH} primary describedBy="publish-offer-why">{PUBLISH_OFFER_LABEL}</ActionLink>
    <p id="publish-offer-why" className="ws-note">{PUBLISH_OFFER_WHY}</p>
  </section>;
  return <section className="ws-section ws-fits-row">
    {counts.fitsUnanswered > 0
      ? <p><Link className="ws-link ws-fits-link" href={FITTING_JOBS_PATH}>{liveJobsFitLine(counts.fitsUnanswered)}</Link></p>
      : <p className="ws-note">{counts.fits > 0 ? NO_NEW_JOB_FITS : NO_JOB_FITS_YET}</p>}
  </section>;
}

/** What waits on the company (C2-5): only the rows above zero, each linked to Find jobs filtered to it. */
function WaitsOnYou({ home }: { home: CompanyHome }) {
  if (home.state !== "ready") return null;
  const { counts } = home;
  const waitingJob = counts.firstWaitingJobId;
  const rows = [
    counts.waiting > 0 && <li key="waiting"><Link className="ws-link" href={standingJobsPath("waiting")}>{waitingForYouLine(counts.waiting)}</Link>
      {waitingJob && <ActionLink href={jobResponsePath(waitingJob)}>{PILOT_CONFIRM_LABEL}</ActionLink>}</li>,
    counts.newFits > 0 && <li key="new"><Link className="ws-link" href={standingJobsPath("new")}>{newFitsLine(counts.newFits)}</Link></li>,
    counts.introduced > 0 && <li key="introduced"><Link className="ws-link" href={standingJobsPath("introduced")}>{introducedLine(counts.introduced)}</Link></li>,
  ].filter(Boolean);
  if (!rows.length) return null;
  return <section className="ws-section ws-waits-row"><ul className="ws-waits" aria-label={WAITS_ON_YOU_LABEL}>{rows}</ul></section>;
}

export default function Overview() {
  const query = useWorkspace(),
    currentUser = useOptionalAuth()?.currentUser ?? null,
    site = query.data?.role === "site_operator",
    tasks = (query.data?.tasks || []).filter((task) => !task.archived);
  const home = useCompanyHome(Boolean(query.data) && !site);
  // With no published offer, publishing it is the company's one primary action; Find jobs stays one press away.
  const publishFirst = !site && home.state === "ready" && !home.offerPublished;
  return (
    <Frame
      query={query}
      active="overview"
      title={site ? "Your jobs" : "Overview"}
      action={
        <ActionLink href={site ? "/contact/site-operator" : BROWSE_JOBS_PATH} primary={!publishFirst}>
          {site ? "Start a job" : BROWSE_JOBS_LABEL}
        </ActionLink>
      }
    >
      {!site && query.data && <JobsThatFit home={home} />}
      {!site && query.data && <WaitsOnYou home={home} />}
      {tasks.length ? (
        <section>
          {!site && (
            <div className="ws-section-title">
              <h2>Jobs you sent</h2>
            </div>
          )}
          <TaskRows tasks={tasks} request={query.request} />
        </section>
      ) : site && currentUser && !currentUser.emailVerified ? (
        <VerifyToSeeJobs />
      ) : site ? (
        <Empty title="No jobs yet" href="/contact/site-operator" action="Start a job">
          {/* A job is posted from its description (owner, 2026-11-29); a video is optional (stress test C-9). */}
          A job starts with a description, the place and your email. Jobs saved to your account open from here.
        </Empty>
      ) : null /* A company's home has its own Find jobs press above; no second block for it (C2-4). */}
      {!site && query.data && <DeploymentOfferRow publishShown={publishFirst} />}
    </Frame>
  );
}
