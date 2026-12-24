import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { LineIcon } from "@/components/site/BenchArt";
import { AppShell } from "@/components/blueprint/app/AppShell";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { withCsrfHeader } from "@/lib/csrf";
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, type OfferJobType } from "@/lib/pilotOffers";
import {
  PAST_WORK_LINE_MAX_CHARS, PAST_WORK_MAX, PAST_WORK_MONTHS_MAX, PAST_WORK_REFUSED, PAST_WORK_URL_MAX_CHARS, PAST_WORK_YEAR_MIN, PAST_WORK_YEAR_REFUSED,
  ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, companyPagePath, pastWorkYearOk, type PastWorkEntry, type RobotKind,
} from "@/lib/companyProfiles";
import {
  COPIED, COPY_FAILED, COPY_LINK, FIELD_KIND, FIELD_LINE, FIELD_LINE_HINT, FIELD_MONTHS, FIELD_ROBOT, FIELD_RUNNING, FIELD_URL, FIELD_YEAR,
  PAST_DEPLOYMENTS_ADD, PAST_DEPLOYMENTS_LEAD, PAST_DEPLOYMENTS_LOAD_FAILED, PAST_DEPLOYMENTS_NONE, PAST_DEPLOYMENTS_OFFER_LINK,
  PAST_DEPLOYMENTS_PUBLISH_FIRST, PAST_DEPLOYMENTS_REASONS, PAST_DEPLOYMENTS_REMOVE, PAST_DEPLOYMENTS_SAVE, PAST_DEPLOYMENTS_SAVED,
  PAST_DEPLOYMENTS_SAVE_FAILED, PAST_DEPLOYMENTS_SEO_DESCRIPTION, PAST_DEPLOYMENTS_SEO_TITLE, PAST_DEPLOYMENTS_TITLE, PAST_WORK_MONTHS_REFUSED,
  PRINT_RECORD, YOUR_RECORD_HEADING, YOUR_RECORD_LEAD, sanitizeCompanyPastDeployments, type CompanyPastDeploymentsView,
} from "@/lib/pastDeployments";
import "@/components/workspace/workspaceStyles";
import "@/components/workspace/offer-form.css";
import "@/components/workspace/past-deployments.css";

/** One entry as typed: numbers as the boxes hold them. */
export type PastDeploymentDraft = { kind: OfferJobType; robot: RobotKind; year: string; months: string; running: boolean; line: string; url: string;
  /** On a row added here: the year it was filled in with. Never sent. */
  addedYear?: string };

export const draftOfEntry = (entry: PastWorkEntry): PastDeploymentDraft => ({ kind: entry.kind, robot: entry.robot, year: String(entry.year),
  months: entry.months ? String(entry.months) : "", running: entry.running === true, line: entry.line, url: entry.url ?? "" });
const newDraft = (year = String(new Date().getFullYear())): PastDeploymentDraft => ({ kind: "pick_and_place", robot: "arm", year,
  months: "", running: false, line: "", url: "", addedYear: year });

const untouched = (draft: PastDeploymentDraft) => {
  // Against the year the row started with, not today's: a row added on 31 December is still blank on 1 January.
  const added = newDraft(draft.addedYear);
  return (Object.keys(added) as Array<keyof PastDeploymentDraft>).filter(key => key !== "addedYear").every(key => draft[key] === added[key]);
};

/** The entries as the save sends them, or the sentence that says what to fix. Only untouched rows are left out. */
export function entriesOfDrafts(drafts: readonly PastDeploymentDraft[]): { entries: Array<Record<string, unknown>> } | { error: string } {
  const said = drafts.filter(draft => !untouched(draft));
  const entries: Array<Record<string, unknown>> = [];
  for (const draft of said) {
    if (!/^\d{4}$/.test(draft.year.trim()) || !pastWorkYearOk(Number(draft.year))) return { error: PAST_WORK_YEAR_REFUSED };
    const months = draft.months.trim();
    if (months && (!/^\d{1,3}$/.test(months) || Number(months) < 1 || Number(months) > PAST_WORK_MONTHS_MAX)) return { error: PAST_WORK_MONTHS_REFUSED };
    if (!draft.line.trim()) return { error: PAST_WORK_REFUSED };
    entries.push({ kind: draft.kind, robot: draft.robot, year: Number(draft.year), line: draft.line.trim(), url: draft.url.trim() || null,
      ...(months ? { months: Number(months) } : {}), ...(draft.running ? { running: true } : {}) });
  }
  return { entries };
}

/**
 * "Past deployments" (owner, 2026-12-16): the company's own page for the deployments it did outside Fullshift, the one
 * place its past work is edited. The reasons first, then each entry with its facts, then "Your record": its public page's
 * address to copy, and a press that opens the page to print. Before its company page starts (an offer published under a
 * statement that lists it), one line and the way to its offer, nothing else.
 */
export default function PastDeploymentsSettings() {
  const { currentUser } = useAuth();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [refusal, setRefusal] = useState("");
  const [view, setView] = useState<CompanyPastDeploymentsView | null>(null);
  const [drafts, setDrafts] = useState<PastDeploymentDraft[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    (async () => {
      const response = await fetch("/api/past-deployments", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = await response.json().catch(() => null);
      if (!active) return;
      const read = response.ok ? sanitizeCompanyPastDeployments(body) : null;
      if (!read) { setRefusal(typeof body?.error === "string" ? body.error : PAST_DEPLOYMENTS_LOAD_FAILED); setState("error"); return; }
      setView(read);
      if (read.page) setDrafts(read.entries.map(draftOfEntry));
      setState("ready");
    })().catch(() => { if (active) { setRefusal(PAST_DEPLOYMENTS_LOAD_FAILED); setState("error"); } });
    return () => { active = false; };
  }, [currentUser?.uid]);

  const set = (at: number, change: Partial<PastDeploymentDraft>) => {
    setDrafts(current => current.map((draft, index) => index === at ? { ...draft, ...change } : draft));
    setMessage("");
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentUser || saving) return;
    const typed = entriesOfDrafts(drafts);
    if ("error" in typed) { setMessage(typed.error); return; }
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/past-deployments", { method: "PUT", credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ entries: typed.entries }) });
      const body = await response.json().catch(() => null);
      const saved = response.ok && body?.ok === true ? sanitizeCompanyPastDeployments(body.view) : null;
      if (!saved) { setMessage(typeof body?.error === "string" ? body.error : PAST_DEPLOYMENTS_SAVE_FAILED); return; }
      setView(saved);
      // The rows show what was stored, unless something was typed while the save ran.
      if (saved.page) setDrafts(current => current === drafts ? saved.entries.map(draftOfEntry) : current);
      // Saved; a line not yet checked for names is said so (E-3), never "Saved." alone.
      setMessage(typeof body.fieldError === "string" ? body.fieldError : PAST_DEPLOYMENTS_SAVED);
    } catch { setMessage(PAST_DEPLOYMENTS_SAVE_FAILED); }
    finally { setSaving(false); }
  }

  const pageUrl = view?.page && typeof window !== "undefined" ? `${window.location.origin}${companyPagePath(view.slug)}` : "";
  async function copy() {
    try { await navigator.clipboard.writeText(pageUrl); setCopied(COPIED); } catch { setCopied(COPY_FAILED); }
  }
  const thisYear = new Date().getFullYear();

  return <AppShell active="settings" breadcrumb={PAST_DEPLOYMENTS_TITLE}>
    <SEO title={PAST_DEPLOYMENTS_SEO_TITLE} description={PAST_DEPLOYMENTS_SEO_DESCRIPTION} />
    <div className="cw-narrow cw-pad cw-stack of-page pd-page">
      <Link className="cw-back" href="/app"><LineIcon name="prev" />Overview</Link>
      <h1>{PAST_DEPLOYMENTS_TITLE}</h1>
      {state === "loading" && <p role="status" className="bare-site-loading">Loading…</p>}
      {state === "error" && <p role="alert">{refusal}</p>}
      {state === "ready" && view && !view.page && <div className="pd-first">
        <p>{PAST_DEPLOYMENTS_PUBLISH_FIRST}</p>
        <p><Link className="ws-primary" href="/settings/deployment-offer">{PAST_DEPLOYMENTS_OFFER_LINK}</Link></p>
      </div>}
      {state === "ready" && view?.page && <>
        <p className="of-lead">{PAST_DEPLOYMENTS_LEAD}</p>
        <ul className="pd-reasons">{PAST_DEPLOYMENTS_REASONS.map(reason => {
          const [head, ...rest] = reason.split(". ");
          return <li key={reason}><strong>{head}.</strong> {rest.join(". ")}</li>;
        })}</ul>
        <form className="ws-form ws-section ws-pilot-offer pd-form" onSubmit={submit} aria-label={PAST_DEPLOYMENTS_TITLE} noValidate>
          <div className="ws-past-work">
            {drafts.length === 0 && <p className="ws-note">{PAST_DEPLOYMENTS_NONE}</p>}
            {drafts.map((draft, at) => <fieldset key={at} className="ws-past-entry">
              <legend>{`Past deployment ${at + 1}`}</legend>
              <div className="ws-past-row">
                <label>{FIELD_KIND}<select value={draft.kind} onChange={event => set(at, { kind: event.target.value as OfferJobType })}>
                  {PILOT_OFFER_JOB_TYPES.map(kind => <option key={kind} value={kind}>{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</option>)}</select></label>
                <label>{FIELD_ROBOT}<select value={draft.robot} onChange={event => set(at, { robot: event.target.value as RobotKind })}>
                  {ROBOT_KINDS_SHOWN.map(kind => <option key={kind} value={kind}>{ROBOT_KIND_LABELS[kind]}</option>)}</select></label>
                <label className="ws-past-year">{FIELD_YEAR}<input inputMode="numeric" maxLength={4} min={PAST_WORK_YEAR_MIN} max={thisYear}
                  value={draft.year} onChange={event => set(at, { year: event.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>
              </div>
              <div className="pd-how-long">
                <label className="pd-months">{FIELD_MONTHS}<input inputMode="numeric" maxLength={3} value={draft.months}
                  onChange={event => set(at, { months: event.target.value.replace(/\D/g, "").slice(0, 3) })} /></label>
                <label className="ws-check-row"><input type="checkbox" checked={draft.running}
                  onChange={() => set(at, { running: !draft.running })} /> {FIELD_RUNNING}</label>
              </div>
              <label>{FIELD_LINE}<input maxLength={PAST_WORK_LINE_MAX_CHARS} value={draft.line} aria-describedby={`pd-line-hint-${at}`}
                placeholder="Packed orders into cartons, two shifts" onChange={event => set(at, { line: event.target.value })} /></label>
              <p className="ws-note" id={`pd-line-hint-${at}`}>{FIELD_LINE_HINT}</p>
              <label>{FIELD_URL}<input type="url" inputMode="url" maxLength={PAST_WORK_URL_MAX_CHARS} value={draft.url} placeholder="https://"
                onChange={event => set(at, { url: event.target.value })} /></label>
              <button type="button" className="ws-link ws-past-remove" onClick={() => { setDrafts(drafts.filter((_, index) => index !== at)); setMessage(""); }}>
                <LineIcon name="close" />{PAST_DEPLOYMENTS_REMOVE}</button>
            </fieldset>)}
            {drafts.length < PAST_WORK_MAX && <button type="button" className="ws-add" onClick={() => { setDrafts([...drafts, newDraft()]); setMessage(""); }}>
              <LineIcon name="plus" />{PAST_DEPLOYMENTS_ADD}</button>}
          </div>
          <div className="ws-form-actions of-actions">
            <button className="ws-primary" disabled={saving}>{saving ? "Saving…" : PAST_DEPLOYMENTS_SAVE}</button>
            {message && <p role="status" className="ws-note">{message}</p>}
          </div>
        </form>
        <section className="ws-section pd-record" aria-labelledby="pd-record-title">
          <h2 id="pd-record-title">{YOUR_RECORD_HEADING}</h2>
          <p className="ws-note">{YOUR_RECORD_LEAD}</p>
          <p className="pd-record-url"><a href={companyPagePath(view.slug)} target="_blank" rel="noreferrer">{pageUrl}</a></p>
          <div className="pd-record-actions">
            <button type="button" className="ws-secondary" onClick={() => void copy()}>{COPY_LINK}</button>
            <a className="ws-secondary" href={`${companyPagePath(view.slug)}?print=1`} target="_blank" rel="noreferrer">{PRINT_RECORD}</a>
            {copied && <span role="status" className="ws-note">{copied}</span>}
          </div>
        </section>
      </>}
    </div>
  </AppShell>;
}
