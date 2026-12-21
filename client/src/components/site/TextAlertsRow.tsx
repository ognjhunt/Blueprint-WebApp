/**
 * The optional text alerts' one row (owner, 2026-11-28): a phone icon, the title, a phone field with the consent
 * sentence in small print and "Text me a code"; then a six-digit field and "Confirm"; then "Texts on · number ending 12"
 * with "Turn off". Shown only when the server says the feature is on (its view arrives only then). The number typed here
 * is sent once, in a request body, and never kept on the page after it is sent; the page is told only its last two digits.
 *
 * `SiteTextAlerts` is the site's (its job page, owner link); `CompanyTextAlerts` the company's (Settings, signed in).
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Smartphone } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { useAuth } from "@/contexts/AuthContext";
import {
  COMPANY_TEXT_ALERTS_STATEMENT, COMPANY_TEXT_ALERTS_STATEMENT_VERSION, COMPANY_TEXT_ALERTS_TITLE, SITE_TEXT_ALERTS_STATEMENT,
  SITE_TEXT_ALERTS_STATEMENT_VERSION, SITE_TEXT_ALERTS_TITLE, TEXT_ALERTS_CODE_LABEL, TEXT_ALERTS_CODE_SENT, TEXT_ALERTS_CONFIRM,
  TEXT_ALERTS_FAILED, TEXT_ALERTS_NOT_US, TEXT_ALERTS_NUMBER_FAILED, TEXT_ALERTS_PHONE_LABEL, TEXT_ALERTS_STOPPED,
  TEXT_ALERTS_TURN_OFF, TEXT_ALERTS_TURN_ON_AGAIN, TEXT_ALERTS_WRONG_CODE, TEXT_ME_A_CODE, sanitizeTextAlertsView, textAlertsCode,
  textAlertsOnLine, usMobileNumber, type TextAlertsView,
} from "@/lib/textAlerts";
// Its styles come with it: the job page downloads it on its own when it first shows it (`jobPageLaterSections.ts`).
import "./jobPageStyles";
import { messageOf } from "@/lib/messageOf";

type Send = (method: "POST" | "DELETE", path: "" | "/confirm", body?: unknown) => Promise<Response>;

/** The row itself: the view it was given, and how to reach its own routes. */
export function TextAlertsRow({ view: given, title, statement, statementVersion, send }: { view: TextAlertsView; title: string;
  statement: string; statementVersion: string; send: Send }) {
  const [view, setView] = useState(given);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // "Turn texts on again" after a STOP opens the phone field; it starts over with a new code.
  const [again, setAgain] = useState(false);
  const statementId = useId();
  // Texts turned on here stay on: a "waiting for the code" read that lands afterwards was taken before the confirmation.
  useEffect(() => { setView(held => held.state === "on" && given.state === "code_sent" ? held : given); },
    [given.state, given.ending, given.stopReason]);

  async function call(method: "POST" | "DELETE", path: "" | "/confirm", body?: unknown, fallback = TEXT_ALERTS_FAILED) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await send(method, path, body);
      const result = await response.json().catch(() => null);
      const next = sanitizeTextAlertsView(result?.textAlerts);
      if (!response.ok || !next) throw new Error(typeof result?.error === "string" ? result.error : fallback);
      setView(next); setPhone(""); setCode(""); setAgain(false);
    } catch (failure) { setError(messageOf(failure, fallback)); }
    finally { setBusy(false); }
  }
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = usMobileNumber(phone);
    if (!number) { setError(TEXT_ALERTS_NOT_US); return; }
    void call("POST", "", { phone: number, statementVersion });
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const typed = textAlertsCode(code);
    if (!typed) { setError(TEXT_ALERTS_WRONG_CODE); return; }
    void call("POST", "/confirm", { code: typed });
  }

  const showStart = view.state === "off" || (view.state === "stopped" && again);
  return <section className="text-alerts-row" aria-label={title}>
    <p className="text-alerts-title"><Smartphone size={16} aria-hidden="true" /> {title}</p>
    {view.state === "on" && <div className="text-alerts-line">
      <span role="status">{textAlertsOnLine(view.ending ?? "")}</span>
      <button type="button" className="bare-quiet-button" disabled={busy} onClick={() => void call("DELETE", "")}>{TEXT_ALERTS_TURN_OFF}</button>
    </div>}
    {view.state === "stopped" && !again && <div className="text-alerts-line">
      <span role="status">{view.stopReason === "number_failed" ? TEXT_ALERTS_NUMBER_FAILED : TEXT_ALERTS_STOPPED}</span>
      <button type="button" className="bare-quiet-button" onClick={() => setAgain(true)}>{TEXT_ALERTS_TURN_ON_AGAIN}</button>
    </div>}
    {showStart && <form className="text-alerts-form" onSubmit={start} noValidate>
      <label>
        <span className="text-alerts-label">{TEXT_ALERTS_PHONE_LABEL}</span>
        <input type="tel" inputMode="tel" autoComplete="tel-national" value={phone} maxLength={20} aria-describedby={statementId}
          onChange={event => setPhone(event.target.value)} />
      </label>
      <button type="submit" className="bare-quiet-button" disabled={busy || !phone.trim()}>{busy ? "Sending…" : TEXT_ME_A_CODE}</button>
      <p className="text-alerts-fine" id={statementId}>{statement}</p>
    </form>}
    {view.state === "code_sent" && <form className="text-alerts-form" onSubmit={confirm} noValidate>
      <p className="text-alerts-fine">{TEXT_ALERTS_CODE_SENT(view.ending ?? "")}</p>
      <label>
        <span className="text-alerts-label">{TEXT_ALERTS_CODE_LABEL}</span>
        <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} value={code}
          onChange={event => setCode(event.target.value)} />
      </label>
      <button type="submit" className="bare-quiet-button" disabled={busy || code.trim().length < 6}>{TEXT_ALERTS_CONFIRM}</button>
      <button type="button" className="bare-quiet-button" disabled={busy} onClick={() => setView({ available: true, state: "off" })}>
        {TEXT_ME_A_CODE}
      </button>
    </form>}
    {error && <p role="alert" className="text-alerts-error">{error}</p>}
  </section>;
}

/** The site's row on its job page (owner link). Renders nothing unless the status read carried the view. */
export function SiteTextAlerts({ token, view }: { token: string; view: TextAlertsView | null | undefined }) {
  if (!view) return null;
  const send: Send = async (method, path, body) => fetch(`/api/site-task-brief/${encodeURIComponent(token)}/text-alerts${path}`, {
    method, referrerPolicy: "no-referrer", headers: await withCsrfHeader({ "Content-Type": "application/json" }),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return <TextAlertsRow view={view} title={SITE_TEXT_ALERTS_TITLE} statement={SITE_TEXT_ALERTS_STATEMENT}
    statementVersion={SITE_TEXT_ALERTS_STATEMENT_VERSION} send={send} />;
}

/** The company's row in Settings. Asks the server first; a 404 (the feature is off) renders nothing. */
export function CompanyTextAlerts() {
  const { currentUser } = useAuth();
  const [view, setView] = useState<TextAlertsView | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const response = await fetch("/api/site-worlds/text-alerts", { headers: await withFirebaseAuthHeaders(currentUser) });
        // The body is read whatever the answer, so the request ends; a 404 (the feature is off) shows nothing.
        const body = await response.json().catch(() => null);
        if (!response.ok) return;
        const next = sanitizeTextAlertsView(body?.textAlerts);
        if (live) setView(next);
      } catch { /* nothing to show */ }
    })();
    return () => { live = false; };
  }, [currentUser]);
  if (!view) return null;
  const send: Send = async (method, path, body) => fetch(`/api/site-worlds/text-alerts${path}`, { method, credentials: "include",
    headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return <TextAlertsRow view={view} title={COMPANY_TEXT_ALERTS_TITLE} statement={COMPANY_TEXT_ALERTS_STATEMENT}
    statementVersion={COMPANY_TEXT_ALERTS_STATEMENT_VERSION} send={send} />;
}
