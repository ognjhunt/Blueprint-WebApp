import { useState } from "react";
import { linkEmailTryAgain, YOUR_JOBS_FAILED, YOUR_JOBS_LINK, YOUR_JOBS_SENT } from "@/lib/siteJobs";

/**
 * "Your jobs ›" near "Job settings" on the site's own job page (owner, 2026-11-28): one press emails the job's own address
 * a link to the list of all its jobs (`POST /api/site-task-brief/:token/your-jobs`). The page then says the one answer the
 * server always gives; the list itself is never opened from this job's link.
 */
export function YourJobsLink({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // Owner decision 7: the address had today's emails; said with when to try again.
  const [failure, setFailure] = useState(YOUR_JOBS_FAILED);
  async function press() {
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/your-jobs`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: "{}", referrerPolicy: "no-referrer" });
      const result = await response.json().catch(() => null);
      setFailure(response.status === 429 && Number(result?.retryAfterSeconds) > 0 ? linkEmailTryAgain(Number(result.retryAfterSeconds)) : YOUR_JOBS_FAILED);
      setState(response.ok ? "sent" : "failed");
    } catch { setState("failed"); }
  }
  return <nav className="bare-links site-your-jobs" aria-label={YOUR_JOBS_LINK}>
    {state === "sent" ? <p role="status" className="bare-helper">{YOUR_JOBS_SENT}</p>
      : <button type="button" className="bare-link" onClick={() => void press()} disabled={state === "sending"} data-opens="your-jobs">
        {state === "sending" ? "Sending…" : `${YOUR_JOBS_LINK} ›`}</button>}
    {state === "failed" && <p role="alert" className="bare-helper">{failure}</p>}
  </nav>;
}
