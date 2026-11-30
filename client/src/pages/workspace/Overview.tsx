import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { useEffect, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { PILOT_OFFER_FORM_LEAD, PILOT_OFFER_PAUSED, PILOT_OFFER_PUBLISHED, PILOT_OFFER_SETTINGS_LINK } from "@/lib/pilotOffers";
import { useWorkspace } from "@/lib/workspace";
import { Frame, ActionLink, Empty, Feedback, Tag } from "@/components/workspace/WorkspaceUI";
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
      if (active) setOffer(!body?.offer ? "none" : body.offer.published ? "published" : "paused");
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

export default function Overview() {
  const query = useWorkspace(),
    currentUser = useOptionalAuth()?.currentUser ?? null,
    site = query.data?.role === "site_operator",
    tasks = (query.data?.tasks || []).filter((task) => !task.archived);
  return (
    <Frame
      query={query}
      active="overview"
      title={site ? "Your jobs" : "Overview"}
      action={
        <ActionLink href={site ? "/contact/site-operator" : BROWSE_JOBS_PATH} primary>
          {site ? "Start a job" : BROWSE_JOBS_LABEL}
        </ActionLink>
      }
    >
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
        <Empty title="Jobs from sites" href={BROWSE_JOBS_PATH} action={BROWSE_JOBS_LABEL}>
          See the jobs sites have sent and answer each one.
        </Empty>
      )}
      {!site && query.data && <DeploymentOfferRow />}
    </Frame>
  );
}
