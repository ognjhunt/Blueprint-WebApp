import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { useEffect, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { PILOT_OFFER_FORM_LEAD, PILOT_OFFER_PAUSED, PILOT_OFFER_PUBLISHED, PILOT_OFFER_SETTINGS_LINK } from "@/lib/pilotOffers";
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
 * own sign-in, as its form reads it; until that read answers the row has no press, so it never says the wrong one.
 */
function DeploymentOfferRow() {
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
      {offer !== "reading" && (
        <ActionLink href={DEPLOYMENT_OFFER_PATH}>
          {has ? "Edit" : "Publish one"}<span className="sr-only">{has ? " your deployment offer" : " deployment offer"}</span>
        </ActionLink>
      )}
    </section>
  );
}

/** The company's home, after approval (owner-approved, 2026-11-30): how many live jobs fit its offer, or the way to one. */
export const PUBLISH_OFFER_TO_SEE_FITS = "Publish your deployment offer to see the jobs that fit it";
export const NO_JOB_FITS_YET = "No live job fits your deployment offer yet.";
export const liveJobsFitLine = (count: number) => `${count} live ${count === 1 ? "job fits" : "jobs fit"} your deployment offer`;
/** Find jobs with its "Fits my offer" filter on (`TaskBrowse`'s `fits=1`). */
export const FITTING_JOBS_PATH = `${BROWSE_JOBS_PATH}?fits=1`;

type CompanyFit = { state: "reading" | "not_approved" } | { state: "no_offer" } | { state: "offer"; count: number };
/**
 * What an approved deployment company's offer finds now: Find jobs' own list with the company's sign-in, so the count is
 * exactly the cards its "Fits my offer" filter shows (`offerFit`, the fit on paper of `pilotOfferFit.ts`). Nothing for a
 * company that is not approved (or not yet under the current Terms), or while the list cannot be read.
 */
function useCompanyFit(enabled: boolean): CompanyFit {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [fit, setFit] = useState<CompanyFit>({ state: "reading" });
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    (async () => {
      const response = await fetch("/api/site-worlds/tasks", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      if (!body || body.access?.allowed !== true || !Array.isArray(body.items)) { setFit({ state: "not_approved" }); return; }
      setFit(body.offerPublished === true
        ? { state: "offer", count: body.items.filter((item: { offerFit?: unknown }) => item?.offerFit === "fits").length }
        : { state: "no_offer" });
    })().catch(() => { if (active) setFit({ state: "not_approved" }); });
    return () => { active = false; };
  }, [enabled, currentUser?.uid]);
  return fit;
}

/** The line itself: the count, linked to the filtered list; or, with no offer, the one primary action. */
function JobsThatFit({ fit }: { fit: CompanyFit }) {
  if (fit.state === "no_offer") return <section className="ws-section ws-fits-row">
    <ActionLink href={DEPLOYMENT_OFFER_PATH} primary>{PUBLISH_OFFER_TO_SEE_FITS}</ActionLink>
  </section>;
  if (fit.state !== "offer") return null;
  return <section className="ws-section ws-fits-row">
    {fit.count > 0 ? <p><Link className="ws-link ws-fits-link" href={FITTING_JOBS_PATH}>{liveJobsFitLine(fit.count)}</Link></p>
      : <p className="ws-note">{NO_JOB_FITS_YET}</p>}
  </section>;
}

export default function Overview() {
  const query = useWorkspace(),
    currentUser = useOptionalAuth()?.currentUser ?? null,
    site = query.data?.role === "site_operator",
    tasks = (query.data?.tasks || []).filter((task) => !task.archived);
  const fit = useCompanyFit(Boolean(query.data) && !site);
  // With no published offer, publishing it is the company's one primary action; Find jobs stays one press away.
  const publishFirst = !site && fit.state === "no_offer";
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
      {!site && query.data && <JobsThatFit fit={fit} />}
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
      ) : (
        <Empty title="Jobs from sites" href={publishFirst ? undefined : BROWSE_JOBS_PATH} action={BROWSE_JOBS_LABEL}>
          See the jobs sites have sent and answer each one.
        </Empty>
      )}
      {!site && query.data && <DeploymentOfferRow />}
    </Frame>
  );
}
