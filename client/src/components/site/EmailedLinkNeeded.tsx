import { useState } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { EMAIL_ME_A_NEW_LINK, INTRODUCTION_NEEDS_EMAILED_LINK, NEW_LINK_FAILED, NEW_LINK_SENT } from "@/lib/emailedLinkNeeded";

/**
 * In place of "Introduce us", "Request this deployment" or "Accept this offer" on a link that may not press them (owner,
 * 2026-11-29): one sentence, and the page's "Email me a new link", which emails the job's own address a link that may.
 */
export function EmailedLinkNeeded({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  async function send() {
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/fresh-link`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: "{}", referrerPolicy: "no-referrer",
      });
      setState(response.ok ? "sent" : "failed");
    } catch { setState("failed"); }
  }
  return <div className="site-emailed-link-needed" data-testid="emailed-link-needed">
    <p className="bare-helper">{INTRODUCTION_NEEDS_EMAILED_LINK}</p>
    {state === "sent" ? <p className="bare-helper" role="status">{NEW_LINK_SENT}</p>
      : <button type="button" className="bare-inline-link" disabled={state === "sending"} onClick={() => void send()}>
        {state === "sending" ? "Sending…" : EMAIL_ME_A_NEW_LINK}</button>}
    {state === "failed" && <p role="alert" className="bare-helper">{NEW_LINK_FAILED}</p>}
  </div>;
}
