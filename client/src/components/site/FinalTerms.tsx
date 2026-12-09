import { useState } from "react";
import { Handshake } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import {
  AGREE_FINAL_TERMS_LABEL, ASK_FOR_CHANGE_LABEL, DEPLOYMENT_MARK_LABELS, DEPLOYMENT_MARK_STATES, FINAL_TERMS_AGREED_LINE,
  FINAL_TERMS_CHANGE_ASKED_LINE, FINAL_TERMS_DECLINED_LINE, FINAL_TERMS_FAILED, FINAL_TERMS_HEADING, FINAL_TERMS_MARK_HEADING,
  FINAL_TERMS_SENT_LINE, FINAL_TERMS_TEXT_MAX, FINAL_TERMS_WITHDRAWN_LINE, NOT_GOING_AHEAD_LABEL, agreedFinalTerms, deploymentsAgreedCount,
  FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION, finalTermsDate, finalTermsFacts, finalTermsSiteStatementFor, finalTermsStatementShown, latestFinalTerms, markWords, openFinalTerms, type DeploymentMark,
  type DeploymentMarkState, type DeploymentsAgreed, type FinalTerms, type FinalTermsVersionView, type SiteFinalTerms,
} from "@/lib/finalTerms";
import { NOT_GOING_AHEAD_REASONS, NOT_GOING_AHEAD_REASON_LABELS, RATHER_NOT_SAY_LABEL } from "@/lib/jobOutcomeStates";
import {
  STOPPED_EARLY_QUESTION, STOPPED_EARLY_REASONS, STOPPED_ENDINGS, STOPPED_ENDING_QUESTION, type StoppedEarlyReason, type StoppedEnding,
} from "@/lib/deploymentRecord";

/** The terms as labelled values; a company's figure carries "<Company>'s own figure. Paid directly to <Company>, not through Blueprint." */
export function FinalTermsFacts({ terms, company, reader }: { terms: FinalTerms; company: string; reader: "site" | "company" }) {
  const label = reader === "company" ? "Your final terms" : `${company}'s final terms`;
  return <div className="pilot-terms pilot-terms-stack final-terms-facts" role="group" aria-label={label}>
    <dl className="final-terms-list">
      {finalTermsFacts(terms, company, reader).map(fact => <div key={fact.key} className={`pilot-term final-terms-${fact.key}`}>
        <dt>{fact.label}</dt>
        <dd>{fact.value}
          {fact.more?.map(line => <span key={line} className="pilot-term-more">{line}</span>)}
          {fact.note && <small>{fact.note}</small>}</dd>
      </div>)}
    </dl>
    {terms.contractUrl && <p><a className="ms-text-link" href={terms.contractUrl} target="_blank" rel="noreferrer noopener">
      {reader === "company" ? "Your own document" : `${company}'s own document`}</a></p>}
    {terms.note && <p className="final-terms-note">“{terms.note}”</p>}
  </div>;
}

/** "<n> deployments agreed on Blueprint", with a link to the company's public page when it has one; nothing for none. */
export function DeploymentsAgreedLine({ deployments }: { deployments: DeploymentsAgreed | undefined }) {
  if (!deployments || deployments.count < 1) return null;
  return <p className="bare-helper deployments-agreed-line"><Handshake size={14} aria-hidden="true" />{" "}
    {deployments.companyPath ? <a className="ms-text-link" href={deployments.companyPath}>{deploymentsAgreedCount(deployments.count)}</a>
      : deploymentsAgreedCount(deployments.count)}</p>;
}

/** Today as the date field starts: the browser's own day. */
const today = () => new Date().toISOString().slice(0, 10);

/** How a stopped deployment ended, sent with a "Stopped" mark under `.2` terms. */
export type StoppedMark = { ending: StoppedEnding; stoppedReason?: StoppedEarlyReason };

/**
 * Once the terms are agreed, either side marks "Robots on site", "Doing the job" or "Stopped", each with a date. `press`
 * records one (the side's own route); the marks of both sides are listed with whose they are. Where both sides agreed under
 * the `.2` statements (`showsEnding`), "Stopped" asks "How did it end?" and the press of an ending is the mark; "It stopped
 * early" asks why, and a reason or "Rather not say" is the mark.
 */
export function DeploymentMarks({ marks, company, reader, press, onChanged, showsEnding, primary = null, listed = true }: {
  marks: readonly DeploymentMark[]; company: string;
  reader: "site" | "company"; press: (state: DeploymentMarkState, date: string, stopped?: StoppedMark) => Promise<string | null>;
  onChanged?: () => void; showsEnding?: boolean;
  /** The mark drawn as the screen's one primary button (`DeploymentRecord`); the others stay quiet. */
  primary?: DeploymentMarkState | null;
  /** False where the page lists the marks elsewhere (the deployment record's "What has happened"). */
  listed?: boolean }) {
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState<DeploymentMarkState | null>(null);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState<"ending" | "early" | null>(null);
  async function mark(state: DeploymentMarkState, stopped?: StoppedMark) {
    if (busy) return;
    setBusy(state); setError("");
    const refused = await press(state, date, stopped);
    setBusy(null);
    if (refused) setError(refused); else { setAsking(null); onChanged?.(); }
  }
  const pressMark = (state: DeploymentMarkState) => showsEnding && state === "robot_stopped"
    ? setAsking(asking ? null : "ending") : void mark(state);
  return <div className="final-terms-marks" role="group" aria-label={FINAL_TERMS_MARK_HEADING}>
    <h4>{FINAL_TERMS_MARK_HEADING}</h4>
    {listed && marks.length > 0 && <ul>{marks.map((mark, index) => <li key={`${mark.state}-${mark.atIso}-${index}`}>
      {markWords(mark, company, reader)}, <time dateTime={mark.atIso}>{finalTermsDate(mark.atIso)}</time></li>)}</ul>}
    <label className="final-terms-date">Date <input type="date" value={date} max={today()} onChange={event => setDate(event.target.value)} /></label>
    <div className="final-terms-mark-buttons">
      {DEPLOYMENT_MARK_STATES.map(state => <button key={state} type="button" className={state === primary ? "ms-button" : "site-job-progress-mark"}
        disabled={busy !== null}
        aria-expanded={showsEnding && state === "robot_stopped" ? asking !== null : undefined}
        onClick={() => pressMark(state)}>{busy === state ? "Saving…" : DEPLOYMENT_MARK_LABELS[state]}</button>)}
    </div>
    {asking === "ending" && <div className="final-terms-mark-buttons" role="group" aria-label={STOPPED_ENDING_QUESTION}>
      <p>{STOPPED_ENDING_QUESTION}</p>
      {STOPPED_ENDINGS.map(ending => <button key={ending.code} type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => ending.code === "early" ? setAsking("early") : void mark("robot_stopped", { ending: ending.code })}>{ending.label}</button>)}
    </div>}
    {asking === "early" && <div className="final-terms-mark-buttons" role="group" aria-label={STOPPED_EARLY_QUESTION}>
      <p>{STOPPED_EARLY_QUESTION}</p>
      {STOPPED_EARLY_REASONS.map(reason => <button key={reason.code} type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => void mark("robot_stopped", { ending: "early", stoppedReason: reason.code })}>{reason.label}</button>)}
      <button type="button" className="site-job-progress-mark" disabled={busy !== null}
        onClick={() => void mark("robot_stopped", { ending: "early" })}>{RATHER_NOT_SAY_LABEL}</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

/**
 * One press on the site's final-terms routes (`/api/site-task-brief/:token/final-terms/<path>`), authorized by the owner
 * link: null when recorded, else the route's own words (or `FINAL_TERMS_FAILED`). The answer and mark routes say
 * `ok: true`; the problem and review routes answer with the new view, so only a refusal (`ok: false`) or an error status fails.
 */
export async function postSiteFinalTerms(token: string, path: string, body: Record<string, unknown>): Promise<string | null> {
  try {
    const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/final-terms/${path}`, { method: "POST",
      headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer", body: JSON.stringify(body) });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.ok === false) return typeof result?.error === "string" ? result.error : FINAL_TERMS_FAILED;
    return null;
  } catch { return FINAL_TERMS_FAILED; }
}

/** The lines under a version's terms: where it stands. */
function VersionStatus({ version }: { version: FinalTermsVersionView }) {
  return <>
    {version.status === "open" && <p className="ms-field-hint" role="status">{FINAL_TERMS_SENT_LINE(version.sentAtIso)}</p>}
    {version.status === "open" && version.changeAsk && <p className="ms-field-hint" role="status">
      {FINAL_TERMS_CHANGE_ASKED_LINE(version.changeAsk.atIso)} “{version.changeAsk.note}”</p>}
    {version.status === "agreed" && version.agreedAtIso && <p className="pilot-status pilot-status-confirmed" role="status">{FINAL_TERMS_AGREED_LINE(version.agreedAtIso)}</p>}
    {version.status === "declined" && version.declinedAtIso && <p className="ms-field-hint" role="status">{FINAL_TERMS_DECLINED_LINE(version.declinedAtIso)}</p>}
    {version.status === "withdrawn" && <p className="ms-field-hint">{FINAL_TERMS_WITHDRAWN_LINE}</p>}
  </>;
}
export { VersionStatus };

/**
 * A company's final terms on its card on the site's job page: the terms, and the site's three presses, "Agree to these
 * terms" (with the site statement under it, recorded with its version), "Ask for a change" and "Not going ahead". After
 * agreeing, the marks of a running deployment. The same owner link authorizes them as the marks after a meeting.
 */
export function SiteFinalTermsCard({ token, alias, company, finalTerms, marks, onChanged, recordShown = false }: { token: string; alias: string;
  company: string; finalTerms: SiteFinalTerms; marks: readonly DeploymentMark[]; onChanged?: () => void;
  /**
   * The deployment record leads the entry (`SiteDeploymentRecord`): it holds the agreed terms and the marks, so this card
   * shows only a version sent after them, and no marks.
   */
  recordShown?: boolean }) {
  const latest = latestFinalTerms(finalTerms.versions);
  const open = openFinalTerms(finalTerms.versions);
  const agreed = agreedFinalTerms(finalTerms.versions);
  // The words shown are the words of the version sent: the one the page was given, or the current one.
  const given = finalTermsStatementShown(finalTerms);
  const statementVersion = finalTermsSiteStatementFor(given, company) !== null ? given : FINAL_TERMS_SITE_CURRENT_STATEMENT_VERSION;
  const [mode, setMode] = useState<"change" | "decline" | null>(null);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = (path: string, body: Record<string, unknown>) => postSiteFinalTerms(token, path, body);
  async function answer(body: Record<string, unknown>) {
    if (busy || !open) return;
    setBusy(true); setError("");
    const refused = await post("answer", { alias, n: open.n, ...body });
    setBusy(false);
    if (refused) { setError(refused); onChanged?.(); return; }
    setMode(null); setNote(""); setReason("");
    onChanged?.();
  }
  if (!latest || (recordShown && agreed && latest.n === agreed.n)) return null;
  return <section className="final-terms-card" aria-label={`${company}'s final terms`} data-final-terms-open={open ? true : undefined}>
    <h3>{FINAL_TERMS_HEADING} from {company}</h3>
    {agreed && latest.n !== agreed.n && agreed.agreedAtIso && <p className="ms-field-hint">You agreed an earlier version on {finalTermsDate(agreed.agreedAtIso)}.</p>}
    <FinalTermsFacts terms={latest.terms} company={company} reader="site" />
    <VersionStatus version={latest} />
    {open && <div className="final-terms-answer">
      <div className="final-terms-buttons">
        <button type="button" className="ms-button" disabled={busy} aria-describedby={`final-terms-statement-${alias}`}
          onClick={() => void answer({ kind: "agree", statementVersion })}>{busy && !mode ? "Saving…" : AGREE_FINAL_TERMS_LABEL}</button>
        <button type="button" className="site-job-progress-mark" disabled={busy} onClick={() => setMode(mode === "change" ? null : "change")}
          aria-expanded={mode === "change"}>{ASK_FOR_CHANGE_LABEL}</button>
        <button type="button" className="site-job-progress-mark" disabled={busy} onClick={() => setMode(mode === "decline" ? null : "decline")}
          aria-expanded={mode === "decline"}>{NOT_GOING_AHEAD_LABEL}</button>
      </div>
      <p className="ms-field-hint" id={`final-terms-statement-${alias}`}>{finalTermsSiteStatementFor(statementVersion, company)}</p>
      {mode === "change" && <div className="final-terms-change">
        <label>What should change?<textarea value={note} maxLength={FINAL_TERMS_TEXT_MAX} rows={3} onChange={event => setNote(event.target.value)} /></label>
        <button type="button" className="ms-button" disabled={busy || !note.trim()} onClick={() => void answer({ kind: "change", note: note.trim() })}>
          Send to {company}</button>
      </div>}
      {mode === "decline" && <div className="final-terms-decline">
        <label>Why not? (optional)<select value={reason} onChange={event => setReason(event.target.value)}>
          <option value="">{RATHER_NOT_SAY_LABEL}</option>
          {NOT_GOING_AHEAD_REASONS.map(item => <option key={item} value={item}>{NOT_GOING_AHEAD_REASON_LABELS[item]}</option>)}</select></label>
        <button type="button" className="ms-button" disabled={busy} onClick={() => void answer({ kind: "decline", ...(reason ? { reason } : {}) })}>
          {NOT_GOING_AHEAD_LABEL}</button>
      </div>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {agreed && !recordShown && <DeploymentMarks marks={marks} company={company} reader="site" onChanged={onChanged} showsEnding={finalTerms.showsEnding}
      press={(state, date, stopped) => post("mark", { alias, state, date, ...stopped })} />}
  </section>;
}
