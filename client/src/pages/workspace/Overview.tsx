import { useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useWorkspace } from "@/lib/workspace";
import { Frame, ActionLink, Empty, Feedback, Tag } from "@/components/workspace/WorkspaceUI";
import { CompanyHome, CompanyHomeHeading, useCompanyHome, useCompanyOffers } from "@/components/workspace/CompanyHome";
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

/**
 * A deployment company's home is its own component (`CompanyHome`; owner, 2026-12-01: "needs to be a typical 'home page' for
 * your deployment team"), from the company's own data only; this page keeps the site's list of jobs.
 */
export default function Overview() {
  const query = useWorkspace(),
    currentUser = useOptionalAuth()?.currentUser ?? null,
    site = query.data?.role === "site_operator",
    tasks = (query.data?.tasks || []).filter((task) => !task.archived);
  const company = Boolean(query.data) && !site;
  const home = useCompanyHome(company);
  const offers = useCompanyOffers(company);
  // With no published offer, publishing it is the company's one primary action; Find jobs stays one press away (C2-4).
  const publishFirst = company && home.state === "ready" && !home.offerPublished;
  return (
    <Frame
      query={query}
      active="overview"
      title={site ? "Your jobs" : "Overview"}
      contentClassName={company ? "ws-company-home" : undefined}
      heading={company ? <CompanyHomeHeading offers={offers} organization={query.data?.profile.organization ?? ""}
        primaryFindJobs={!publishFirst} /> : undefined}
      action={site ? <ActionLink href="/contact/site-operator" primary>Start a job</ActionLink> : undefined}
    >
      {company && <CompanyHome home={home} offers={offers} />}
      {company && tasks.length > 0 && (
        <section className="ws-section">
          <div className="ws-section-title">
            <h2>Jobs you sent</h2>
          </div>
          <TaskRows tasks={tasks} request={query.request} />
        </section>
      )}
      {site && (tasks.length ? (
        <section>
          <TaskRows tasks={tasks} request={query.request} />
        </section>
      ) : currentUser && !currentUser.emailVerified ? (
        <VerifyToSeeJobs />
      ) : (
        <Empty title="No jobs yet" href="/contact/site-operator" action="Start a job">
          {/* A job is posted from its description (owner, 2026-11-29); a video is optional (stress test C-9). */}
          A job starts with a description, the place and your email. Jobs saved to your account open from here.
        </Empty>
      ))}
    </Frame>
  );
}
