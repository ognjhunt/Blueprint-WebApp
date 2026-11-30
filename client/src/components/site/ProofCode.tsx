/**
 * The 6-digit code from the job's link email (stress test S-2, owner-approved 2026-11-30): one field on the job page, and
 * beside a press refused for lack of proof. A correct code proves the poster exactly as opening the emailed link does and
 * marks this browser for the job's presses (`server/utils/posterEmailCode.ts`), so the tab a job was posted from can press
 * Accept, "Request this deployment" and "Accept this offer" once the site has the email on any device.
 *
 * - `ProofCodeForm`: the field and its press.
 * - `SiteProofCodeContext`: whether this page can take a code (the status read says so, `proofCodeEntry`), for the presses.
 * - `ProofRefusal`: what a refused press says: next to the code field on a page that can take one, else the old sentence.
 */
import { createContext, useContext, useId, useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { busyButton } from "@/lib/keepFocus";
import { PROOF_CODE_ASK, PROOF_CODE_BUTTON, PROOF_CODE_DONE, PROOF_CODE_FAILED, PROOF_CODE_FIELD, PROOF_CODE_PRESS_AGAIN,
  PROOF_CODE_PROMPT, PROOF_CODE_WRONG } from "@/lib/jobLinkEmail";
import { SITE_PROOF_REQUIRED } from "@/lib/siteIntroductions";

export type SiteProofCode = { token: string; offered: boolean; onProven: () => void };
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
 * A press refused because this browser has not proven the job's address. On a page that can take a code, the sentence
 * sits next to the code field; else the sentence it always said. `onProven` clears the refusal.
 */
export function ProofRefusal({ className }: { className?: string }) {
  const proof = useContext(SiteProofCodeContext);
  // Once the code was right the page is read again and stops offering it: the refusal then says to press again.
  const [accepted, setAccepted] = useState(false);
  if (accepted) return <p className={className} role="status">{PROOF_CODE_PRESS_AGAIN}</p>;
  if (!proof?.offered) return <p className={className} role="alert">{SITE_PROOF_REQUIRED}</p>;
  return <div className="proof-refusal">
    <p className={className} role="alert">{PROOF_CODE_ASK}</p>
    <ProofCodeForm token={proof.token} label={PROOF_CODE_FIELD} onProven={() => { setAccepted(true); proof.onProven(); }} />
  </div>;
}
