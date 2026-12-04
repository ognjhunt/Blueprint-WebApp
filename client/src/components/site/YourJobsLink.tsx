import { useLayoutEffect, useRef, useState } from "react";
import { YOUR_JOBS_FAILED, YOUR_JOBS_LINK, YOUR_JOBS_SENT } from "@/lib/siteJobs";

/**
 * "Your jobs ›" near "Job settings" on the site's own job page (owner, 2026-11-28): one press emails the job's own address
 * a link to the list of all its jobs (`POST /api/site-task-brief/:token/your-jobs`). The page then says the one answer the
 * server always gives; the list itself is never opened from this job's link.
 */
export function YourJobsLink({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // The answer replaces the button the keyboard was on: it is said in a status region that is on the page from the
  // start (one created with its words is not reliably read out), and it takes focus in the commit that draws it (a layout
  // effect): an effect after the commit left focus on the page's body for a moment, longer on a busy machine.
  const answer = useRef<HTMLParagraphElement | null>(null);
  useLayoutEffect(() => { if (state === "sent") answer.current?.focus(); }, [state]);
  async function press() {
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/your-jobs`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: "{}", referrerPolicy: "no-referrer" });
      setState(response.ok ? "sent" : "failed");
    } catch { setState("failed"); }
  }
  return <nav className="bare-links site-your-jobs" aria-label={YOUR_JOBS_LINK}>
    <p role="status" className="bare-helper" ref={answer} tabIndex={-1}>{state === "sent" ? YOUR_JOBS_SENT : ""}</p>
    {state !== "sent" && <button type="button" className="bare-link" onClick={() => void press()} disabled={state === "sending"} data-opens="your-jobs">
        {state === "sending" ? "Sending…" : `${YOUR_JOBS_LINK} ›`}</button>}
    {state === "failed" && <p role="alert" className="bare-helper">{YOUR_JOBS_FAILED}</p>}
  </nav>;
}
