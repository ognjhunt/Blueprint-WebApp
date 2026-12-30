import { useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { useWorkspace } from "@/lib/workspace";
import { WorkspaceRequestError } from "@/lib/workspaceRequest";
import { messageOf } from "@/lib/messageOf";
import { Frame, ActionLink, Empty, Feedback, Tag } from "@/components/workspace/WorkspaceUI";
import { CompanyHome, CompanyHomeHeading, useCompanyHome, useCompanyOffers } from "@/components/workspace/CompanyHome";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { simulationOn } from "@/lib/simulationRequest";
import { jobDrawingFor } from "@/lib/jobDrawings";
import { SITE_ACTION } from "@/lib/publicCopy";
import { placeLine, rowTitle } from "@/lib/yourJobsRow";
import type { WorkspaceTask } from "@/types/workspace";
import "@/components/workspace/workspaceStyles";

/**
 * A row's picture, about 96x64 (64x44 on a phone): the job's own video frame, or the render of its simulation, when the
 * server gave one (this is the site's own account, so its own footage is fine to show it); else the drawing of its kind,
 * worked out from the job's words (decoration, never a photo of any site).
 */
function RowPicture({ task, title }: { task: WorkspaceTask; title: string }) {
  const [failed, setFailed] = useState(false);
  // A render of a simulation is not shown while simulation is switched off (owner, 2026-12-24).
  if (task.thumbnailUrl && !failed && (task.thumbnailSource !== "simulation_render" || simulationOn())) {
    return <img className="ws-task-pic" src={task.thumbnailUrl} alt={task.thumbnailSource === "simulation_render" ? "Simulation of your site" : "Frame from your video"}
      width={96} height={64} loading="lazy" onError={() => setFailed(true)} />;
  }
  return <span className="ws-task-pic" data-drawing=""><JobDrawing kind={jobDrawingFor({ title, taskFamily: "" })} /></span>;
}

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
      // The server's or the page's own sentence; never the browser's for a lost connection.
      setError({ id: taskId, message: failure instanceof WorkspaceRequestError ? failure.message
        : messageOf(failure, "The job page could not be opened. Please try again.") });
    } finally {
      setOpening(null);
    }
  }
  return (
    <div>
      {tasks.map((task) => {
        const title = rowTitle(task.title, task.createdAt);
        return (
        <article className="ws-task-row" key={task.id}>
          <RowPicture task={task} title={task.title.trim() ? task.title : ""} />
          <div className="ws-task-copy">
            <h3 className="ws-task-title" title={title}>{title}</h3>
            <p className="ws-muted">{placeLine(task.siteName, task.location)}</p>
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
        );
      })}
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
      const { sendAccountVerification } = await import("@/lib/accountAuth");
      await sendAccountVerification(currentUser);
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
  // Measured 2026-12-12 (a deployment company's cold load of `/app`, phone 390x844, throttled): while the account loaded,
  // the page was the title and "Loading…", and the frame put the footer at the foot of the screen (y=666); the company's
  // home then pushed it below the screen, CLS 0.064. The page now holds the screen's height from its first render
  // (`held`), so the footer starts below the screen, and keeps it once the account is in, so a home or a list shorter than
  // the screen does not bring the footer back up.
  return (
    <Frame
      held
      query={query}
      active="overview"
      title={site ? "Your jobs" : "Overview"}
      heading={company ? <CompanyHomeHeading offers={offers} organization={query.data?.profile.organization ?? ""}
        primaryFindJobs={!publishFirst} /> : undefined}
      action={site ? <ActionLink href="/post" primary>{SITE_ACTION}</ActionLink> : undefined}
    >
      {company && <CompanyHome home={home} offers={offers}>
        {tasks.length > 0 && (
          <section className="ch-sent" aria-labelledby="ch-sent">
            <h2 id="ch-sent">Jobs you sent</h2>
            <TaskRows tasks={tasks} request={query.request} />
          </section>
        )}
      </CompanyHome>}
      {site && (tasks.length ? (
        <section className="ws-site-jobs">
          <TaskRows tasks={tasks} request={query.request} />
        </section>
      ) : currentUser && !currentUser.emailVerified ? (
        <VerifyToSeeJobs />
      ) : (
        <Empty title="No jobs yet" href="/post" action={SITE_ACTION}>
          {/* A job is posted from its description (owner, 2026-11-29); a video is optional (stress test C-9). */}
          Jobs saved to your account open from here.
        </Empty>
      ))}
    </Frame>
  );
}
