/**
 * "Lost your link?" by phone (owner, 2026-11-28): a phone field and "Text me my link", on the page for an expired or
 * invalid link and as one small line on the start page. Shown only while the feature is on: it asks the server first,
 * and a 404 renders nothing. Whatever the number, the answer is the same sentence (`FIND_BY_PHONE_ANSWER`).
 */
import { useEffect, useState, type FormEvent } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { FIND_BY_PHONE_ANSWER, LOST_LINK_HELPER, LOST_LINK_PROMPT, TEXT_ALERTS_FAILED, TEXT_ALERTS_NOT_US, TEXT_ALERTS_PHONE_LABEL,
  TEXT_ME_MY_LINK, usMobileNumber } from "@/lib/textAlerts";

/** Whether the server offers texts at all: null while asking, false on a 404 or any failure. */
export function useTextAlertsAvailable(known?: boolean): boolean | null {
  const [available, setAvailable] = useState<boolean | null>(known ?? null);
  useEffect(() => {
    // The page already knows (the expired link's own answer says so): no request.
    if (known !== undefined) { setAvailable(known); return; }
    let live = true;
    fetch("/api/site-task-brief/text-alerts", { referrerPolicy: "no-referrer" })
      // The body is always read, a 404 too, so the request ends (a page waiting for the network to go quiet waits on it).
      .then(response => response.json().catch(() => null).then(body => response.ok ? body : null))
      .then(body => { if (live) setAvailable(body?.available === true); })
      .catch(() => { if (live) setAvailable(false); });
    return () => { live = false; };
  }, [known]);
  return available;
}

/** `available`: when the page already knows whether the feature is on; otherwise the row asks the server. */
export function LostLinkByPhone({ compact = false, available: known }: { compact?: boolean; available?: boolean }) {
  const available = useTextAlertsAvailable(known);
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
