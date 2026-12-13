/**
 * "Lost your link?" by phone (owner, 2026-11-28): a phone field and "Text me my link", on the page for an expired or
 * invalid link. Shown only while the feature is on, which that page's own answer for the link already says, so the row
 * makes no request of its own (the public start page does not carry it: every load would have asked the server). Whatever the number, the answer is the same sentence (`FIND_BY_PHONE_ANSWER`).
 */
import { useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { FIND_BY_PHONE_ANSWER, LOST_LINK_HELPER, LOST_LINK_PROMPT, TEXT_ALERTS_FAILED, TEXT_ALERTS_NOT_US, TEXT_ALERTS_PHONE_LABEL,
  TEXT_ME_MY_LINK, usMobileNumber } from "@/lib/textAlerts";
// Its styles come with it: the job page downloads it on its own when it first shows it (`jobPageLaterSections.ts`).
import "./jobPageStyles";

/** `available`: whether optional texts are on, as the page's own answer for the link said. Off: nothing is rendered. */
export function LostLinkByPhone({ compact = false, available }: { compact?: boolean; available: boolean }) {
  const [open, setOpen] = useState(!compact);
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [error, setError] = useState("");
  if (!available) return null;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = usMobileNumber(phone);
    if (!number) { setError(TEXT_ALERTS_NOT_US); return; }
    setError(""); setState("sending");
    try {
      const response = await fetch("/api/site-task-brief/find-by-phone", { method: "POST", referrerPolicy: "no-referrer",
        headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: JSON.stringify({ phone: number }) });
      setState(response.ok ? "sent" : "failed");
      if (response.ok) setPhone("");
    } catch { setState("failed"); }
  }
  return <div className="lost-link">
    {compact && !open
      ? <button type="button" className="bare-quiet-button" onClick={() => setOpen(true)}>{LOST_LINK_PROMPT}</button>
      : <>
        {compact && <p style={{ margin: 0, fontWeight: 600 }}>{LOST_LINK_PROMPT}</p>}
        <p className="text-alerts-fine" style={{ marginTop: 4 }}>{LOST_LINK_HELPER}</p>
        {state === "sent" ? <p role="status">{FIND_BY_PHONE_ANSWER}</p> : <form onSubmit={submit} noValidate>
          <label>
            <span className="text-alerts-label">{TEXT_ALERTS_PHONE_LABEL}</span>
            <input type="tel" inputMode="tel" autoComplete="tel-national" value={phone} maxLength={20}
              onChange={event => setPhone(event.target.value)} />
          </label>
          <button type="submit" className="bare-quiet-button" disabled={state === "sending" || !phone.trim()}>
            {state === "sending" ? "Sending…" : TEXT_ME_MY_LINK}
          </button>
        </form>}
        {error && <p role="alert" className="text-alerts-error">{error}</p>}
        {state === "failed" && <p role="alert" className="text-alerts-error">{TEXT_ALERTS_FAILED}</p>}
      </>}
  </div>;
}
