/**
 * The 6-digit code from the job's link email (stress test S-2, owner-approved 2026-11-30; owner, 2026-12-02): asked for
 * where it is needed, beside a press refused for lack of proof (Accept, "Ask to meet", "Accept this offer"), with "Email me
 * a code" beside it. A correct code proves the poster exactly as opening the emailed link does and marks this browser for
 * the job's presses (`server/utils/posterEmailCode.ts`), so the tab a job was posted from, or any other device, can press
 * once the site has the email.
 *
 * - `ProofCodeForm`: the field and its press.
 * - `EmailMeACode`: "Email me a code" (`POST /:token/link-email`): a fresh code and the job's link to the job's own address.
 * - `SiteProofCodeContext`: whether this page can take a code (the status read says so, `proofCodeEntry`), where the code
 *   went (`proofCodeTo`, only on the page the job was posted from) and whether none went yet (`proofCodeHeld`).
 * - `ProofRefusal`: what a refused press says: the code field and "Email me a code" on a page that can take one, else the
 *   old sentence.
 */
import { createContext, useContext, useId, useRef, useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { busyButton } from "@/lib/keepFocus";
import { CODE_SEND_FAILED, EMAIL_ME_A_CODE, PROOF_CODE_BUTTON, PROOF_CODE_DONE, PROOF_CODE_FAILED, PROOF_CODE_FIELD,
  PROOF_CODE_PROMPT, PROOF_CODE_WRONG, codeAsked, proofCodeAsk, type ProofCodeAction } from "@/lib/jobLinkEmail";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

export type SiteProofCode = { token: string; offered: boolean; onProven: () => void;
  /** Where the code goes, in full: only on the page the job was posted from (the site typed it there). */
  to?: string | null;
  /** The job's first email was held back by the daily limits: no code went yet. */
  held?: boolean };
export const SiteProofCodeContext = createContext<SiteProofCode | null>(null);

/** One field for the code; `onProven` once it was right. */
export function ProofCodeForm({ token, onProven, label = PROOF_CODE_PROMPT, done = PROOF_CODE_DONE }: { token: string;
  onProven: () => void; label?: string; done?: string }) {
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const digits = code.replace(/[\s-]/g, "");
    if (!/^\d{6}$/.test(digits)) { setError(PROOF_CODE_WRONG); return; }
    setBusy(true); setError(null);
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/email-code`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ code: digits }),
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result?.ok === true) { setAccepted(true); setCode(""); onProven(); return; }
      setError(typeof result?.error === "string" && result.error ? result.error : PROOF_CODE_FAILED);
    } catch { setError(PROOF_CODE_FAILED); }
    finally { setBusy(false); }
  }
  if (accepted) return <p className="dj-status-line proof-code-done" role="status">{done}</p>;
  return <form className="proof-code" onSubmit={submit} noValidate>
    <label htmlFor={`${id}-code`}>{label}</label>
    <div className="proof-code-row">
      <input id={`${id}-code`} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} pattern="[0-9 ]*"
        value={code} onChange={event => { setCode(event.target.value); if (error) setError(null); }}
        aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} />
      <button type="submit" className="bare-button" {...busyButton(busy)}>{busy ? "Checking…" : PROOF_CODE_BUTTON}</button>
    </div>
    {error && <p id={`${id}-error`} className="dj-error" role="alert">{error}</p>}
  </form>;
}

/**
 * "Email me a code" (owner, 2026-12-02): the job's link email, with a fresh 6-digit code, to the job's own address, from any
 * browser without the job's proof, within the limits one address has (`server/utils/siteLinkEmail.ts`). The answer is the
 * same whether an email went or not. A quiet link: the code field is the one solid press beside it.
 */
export function EmailMeACode({ token, to }: { token: string; to?: string | null }) {
  const [state, setState] = useState<"idle" | "sending" | "asked" | "failed">("idle");
  async function send() {
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/link-email`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer", body: "{}",
      });
      setState(response.ok ? "asked" : "failed");
    } catch { setState("failed"); }
  }
  if (state === "asked") return <p className="dj-status-line" role="status">{codeAsked(to)}</p>;
  return <>
    <button type="button" className="dj-skip" disabled={state === "sending"} onClick={() => void send()}>
      {state === "sending" ? "Sending…" : EMAIL_ME_A_CODE}</button>
    {state === "failed" && <p className="dj-error" role="alert">{CODE_SEND_FAILED}</p>}
  </>;
}

/**
 * A press refused because this browser has not proven the job's address. On a page that can take a code (any browser
 * without the job's proof, owner 2026-12-02): what the code is for and where it went, the field, and "Email me a code";
 * else the sentence it always said. A correct code carries out the refused press once (`retry`, owner 2026-12-07: no
 * second press after the code) and the press shows its own result; the page is read again as before (`onProven`).
 */
export function ProofRefusal({ className, action = "accept", retry }: { className?: string; action?: ProofCodeAction;
  /** The refused press, carried out once when the code was right: the same call the button makes. */
  retry: () => void | Promise<void> }) {
  const proof = useContext(SiteProofCodeContext);
  const latest = useRef(retry);
  latest.current = retry;
  if (!proof?.offered) return <p className={className} role="alert">{SITE_PROOF_REQUIRED}</p>;
  return <div className="proof-refusal">
    <p className={className} role="alert">{proofCodeAsk(action, proof.to, proof.held === true)}</p>
    <ProofCodeForm token={proof.token} label={PROOF_CODE_FIELD} onProven={() => { void latest.current(); proof.onProven(); }} />
    <EmailMeACode token={proof.token} to={proof.to} />
  </div>;
}
