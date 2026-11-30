/**
 * "Email me links to my jobs" on the sign-in page (stress test S-3, owner-approved 2026-11-30). A site that lost its tab
 * and its emails used to read "Lost your job link? Email hello@…": a person stood between it and its job. Now it types
 * the email it posted with, and Blueprint sends the existing "Your jobs" email (the list of that address's jobs, each with
 * its own private link) to that address only (`server/utils/yourJobsByEmail.ts`). The answer is the same whether or not
 * the address has jobs.
 */
import { useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail, EMAIL_REFUSAL_SENTENCES } from "@/lib/emailAddress";

export const LOST_JOB_LINK_LABEL = "Lost your job link? Enter the email you posted with.";
export const LOST_JOB_LINK_BUTTON = "Email me links to my jobs";
/** The one answer, whatever the address: it never says whether the address has jobs. */
export const LOST_JOB_LINK_ANSWER = "If that address has jobs on Blueprint, we've emailed links to them.";
export const LOST_JOB_LINK_FAILED = "We could not send that just now. Try again shortly.";

export function LostJobLinkForm() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "asked" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  async function ask(event: FormEvent) {
    event.preventDefault();
    if (state === "sending") return;
    const checked = checkEmail(email);
    if (!checked.ok) { setError(EMAIL_REFUSAL_SENTENCES[checked.reason]); return; }
    setError(null); setState("sending");
    try {
      const response = await fetch("/api/your-jobs/by-email", {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ email: checked.email }),
      });
      setState(response.ok ? "asked" : "failed");
    } catch { setState("failed"); }
  }
  return <form className="auth-form auth-lost-link" onSubmit={ask} noValidate aria-label={LOST_JOB_LINK_BUTTON}>
    <div>
      <label htmlFor="lost-job-link-email">{LOST_JOB_LINK_LABEL}</label>
      <input id="lost-job-link-email" name="lostJobLinkEmail" type="email" autoComplete="email" autoCapitalize="none" inputMode="email"
        maxLength={320} value={email} onChange={event => { setEmail(event.target.value); if (error) setError(null); if (state !== "sending") setState("idle"); }}
        aria-invalid={error ? true : undefined} aria-describedby={error ? "lost-job-link-error" : undefined} />
      {error && <p id="lost-job-link-error" className="auth-field-error">{error}</p>}
    </div>
    <button type="submit" className="auth-google" disabled={state === "sending"}>{state === "sending" ? "Sending…" : LOST_JOB_LINK_BUTTON}</button>
    {state === "asked" && <p role="status" className="auth-account-link">{LOST_JOB_LINK_ANSWER}</p>}
    {state === "failed" && <p role="alert" className="auth-error">{LOST_JOB_LINK_FAILED}</p>}
  </form>;
}
