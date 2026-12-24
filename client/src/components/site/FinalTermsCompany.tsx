import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { CHARGE_MODELS, CHARGE_MODEL_LABELS, type ChargeModel } from "@/lib/companyResponses";
import { PILOT_PAY_KINDS, PILOT_PAY_UNITS, SITE_PROVIDES, SITE_PROVIDES_LABELS, SET_UP_AS, PAYS_AS, type PilotPayKind, type PilotSitePays,
  type SiteProvides } from "@/lib/pilotOffers";
import { isEstimateAmount } from "@/lib/companyResponses";
import { typedEstimate } from "@/lib/typedEstimate";
import {
  FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION, FINAL_TERMS_COMPANY_LEAD, FINAL_TERMS_COMPANY_STATEMENT_TEXTS, FINAL_TERMS_FAILED, FINAL_TERMS_HEADING, FINAL_TERMS_INVALID,
  FINAL_TERMS_ROBOT_NAME_MAX, FINAL_TERMS_ROBOTS_MAX, FINAL_TERMS_ROBOTS_MIN, FINAL_TERMS_TEXT_MAX, FINAL_TERMS_URL_MAX, SEND_FINAL_TERMS_AGAIN_LABEL,
  SEND_FINAL_TERMS_LABEL, WITHDRAW_FINAL_TERMS_LABEL, acceptedContractUrl, finalTermsStatementShown, latestFinalTerms, openFinalTerms, sanitizeFinalTerms, agreedFinalTerms,
  type CompanyFinalTerms, type FinalTerms,
} from "@/lib/finalTerms";
import type { IfItStops } from "@/lib/ifItStops";
import { DeploymentMarks, FinalTermsFacts, VersionStatus } from "@/components/site/FinalTerms";
import { IfItStopsFields } from "@/components/site/IfItStopsFields";

type PaysChoice = "nothing" | PilotPayKind | "by_robot";
/** Not chosen yet (first-yes design, 2026-12-14): the form no longer starts on Nothing; the company chooses before it sends. */
export const FINAL_TERMS_PAYS_CHOOSE = "Choose one";
const PAYS_CHOICE_LABELS: Readonly<Record<PaysChoice, string>> = { nothing: "Nothing", once: "An amount, once", monthly: "An amount, monthly",
  per_item: "An amount, per item", by_robot: "Rates per robot, from your deployment offer" };

/** The form's fields as typed, turned into terms, or null with what is wrong (`FINAL_TERMS_INVALID`). */
export interface FinalTermsDraft {
  startDate: string; lengthKind: "dates" | "weeks"; endDate: string; weeks: string; count: string; which: string; work: string; successRule: string;
  provides: SiteProvides[]; pays: PaysChoice | ""; low: string; high: string; setUp: string; afterPilot: ChargeModel; contractUrl: string; note: string;
  /** Only the parts chosen; optional. */
  ifItStops?: IfItStops;
}

export function finalTermsFromDraft(draft: FinalTermsDraft, ownFleet: CompanyFinalTerms["ownFleet"]): FinalTerms | null {
  let sitePays: PilotSitePays;
  if (!draft.pays) return null;
  const setUpTyped = draft.pays === "nothing" || !draft.setUp.trim() ? null : typedEstimate("purchase", draft.setUp, draft.setUp);
  if (setUpTyped === "invalid" || (setUpTyped && !isEstimateAmount(setUpTyped.lowUsd, SET_UP_AS))) return null;
  const setUp = setUpTyped ? { setUp: setUpTyped.lowUsd } : {};
  if (draft.pays === "nothing") sitePays = { kind: "nothing" };
  else if (draft.pays === "by_robot") sitePays = { kind: "by_robot", ...setUp };
  else {
    const estimate = typedEstimate(PAYS_AS[draft.pays], draft.low, draft.high);
    if (!estimate || estimate === "invalid") return null;
    sitePays = { kind: draft.pays, low: estimate.lowUsd, high: estimate.highUsd, ...setUp };
  }
  const count = Number(draft.count);
  const raw = { startDate: draft.startDate, ...(draft.lengthKind === "dates" ? { endDate: draft.endDate } : { weeks: Number(draft.weeks) }),
    robots: { count, which: draft.which.trim() }, work: draft.work.trim(), successRule: draft.successRule.trim(), siteProvides: draft.provides,
    sitePays, ...(draft.pays === "by_robot" ? { fleet: ownFleet } : {}), afterPilot: draft.afterPilot,
    ...(draft.contractUrl.trim() ? { contractUrl: draft.contractUrl.trim() } : {}), ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    ...(draft.ifItStops ? { ifItStops: draft.ifItStops } : {}) };
  return sanitizeFinalTerms(raw);
}

/**
 * One press on the company's job routes (`/api/site-worlds/jobs/:jobId/<path>`), signed in: null when recorded, else the
 * route's own words (or `FINAL_TERMS_FAILED`). The terms and mark routes say `ok: true`; the problem and review routes
 * answer with the new view, so only a refusal (`ok: false`) or an error status fails.
 */
export async function postCompanyJob(user: User, jobId: string, path: string, body: unknown): Promise<string | null> {
  try {
    const response = await fetch(`/api/site-worlds/jobs/${encodeURIComponent(jobId)}/${path}`, { method: "POST", credentials: "include",
      headers: await withFirebaseAuthHeaders(user, await withCsrfHeader({ "Content-Type": "application/json" })), body: JSON.stringify(body) });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.ok === false) return typeof result?.error === "string" ? result.error : FINAL_TERMS_FAILED;
    return null;
  } catch { return FINAL_TERMS_FAILED; }
}

/**
 * "Final terms" on a company's job page, once it and the site agreed to meet (owner, 2026-12-08): the form (prefilled from
 * the job's title and success rule), the terms on record with where they stand, "Withdraw", and once agreed the marks of a
 * running deployment. Amounts are typed numbers, the company's own, labelled so; money goes between the two sides.
 */
export function FinalTermsCompanySection({ user, jobId, title, successRule, data, onChanged, recordShown = false }: { user: User; jobId: string;
  title: string; successRule: string; data: CompanyFinalTerms; onChanged: () => void;
  /**
   * The deployment record leads the page (`CompanyDeploymentRecord`): it holds the agreed terms and the marks, so this
   * section shows only a version sent after them, no marks, and "Send changed terms" as a quiet button.
   */
  recordShown?: boolean }) {
  const latest = latestFinalTerms(data.versions);
  const open = openFinalTerms(data.versions);
  const agreed = agreedFinalTerms(data.versions);
  const pricedFleet = data.ownFleet.some(robot => robot.rates);
  // The words shown are the words of the version sent: the one the page was given, or the current one.
  const given = finalTermsStatementShown(data);
  const statementVersion = FINAL_TERMS_COMPANY_STATEMENT_TEXTS[given] ? given : FINAL_TERMS_COMPANY_CURRENT_STATEMENT_VERSION;
  const [editing, setEditing] = useState(!latest);
  // Withdrawing the only terms, here or in another tab, brings the form back. Not `editing || !latest`: after a first send
  // that would keep the form open until the page refreshes, and a second press would send the site a second version.
  const none = !latest;
  useEffect(() => { if (none) setEditing(true); }, [none]);
  const [draft, setDraft] = useState<FinalTermsDraft>(() => {
    // With only withdrawn terms on record, start from the company's own words.
    const base = latest?.terms ?? data.versions[data.versions.length - 1]?.terms;
    const pays = base?.sitePays;
    return { startDate: base?.startDate ?? "", lengthKind: base?.weeks !== undefined ? "weeks" : "dates", endDate: base?.endDate ?? "",
      weeks: base?.weeks !== undefined ? String(base.weeks) : "", count: base ? String(base.robots.count) : "1",
      which: base?.robots.which ?? data.ownFleet[0]?.name ?? "", work: base?.work ?? title, successRule: base?.successRule ?? successRule,
      provides: base?.siteProvides ?? [], pays: pays && pays.kind !== "after_review" ? pays.kind : "",
      low: pays && "low" in pays ? String(pays.low) : "", high: pays && "high" in pays ? String(pays.high) : "",
      setUp: pays && "setUp" in pays && pays.setUp !== undefined ? String(pays.setUp) : "",
      afterPilot: base?.afterPilot ?? "undecided", contractUrl: base?.contractUrl ?? "", note: base?.note ?? "",
      // Terms sent keep their own "If it stops"; with none sent yet, the form starts from the company's own statement.
      ...(base ? base.ifItStops ? { ifItStops: base.ifItStops } : {} : data.ifItStopsDefault ? { ifItStops: data.ifItStopsDefault } : {}) };
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const set = <K extends keyof FinalTermsDraft>(key: K, value: FinalTermsDraft[K]) => setDraft(current => ({ ...current, [key]: value }));
  const post = (path: string, body: unknown) => postCompanyJob(user, jobId, path, body);
  // The agreed terms are the record's "What you agreed": not shown twice.
  const inRecord = recordShown && agreed !== null && latest?.n === agreed.n;
  async function send() {
    if (busy) return;
    const terms = finalTermsFromDraft(draft, data.ownFleet);
    if (!terms) { setMessage(FINAL_TERMS_INVALID); return; }
    setBusy(true); setMessage("");
    const refused = await post("final-terms", { terms, statementVersion });
    setBusy(false);
    if (refused) { setMessage(refused); return; }
    setEditing(false); onChanged();
  }
  async function withdraw() {
    if (busy) return;
    setBusy(true); setMessage("");
    const refused = await post("final-terms/withdraw", {});
    setBusy(false);
    if (refused) setMessage(refused); else onChanged();
  }
  return <section className="company-final-terms" aria-label={FINAL_TERMS_HEADING} id="final-terms">
    <h2>{FINAL_TERMS_HEADING}</h2>
    {!latest && <p className="ms-field-hint">{FINAL_TERMS_COMPANY_LEAD}</p>}
    {latest && <>
      {!inRecord && <><FinalTermsFacts terms={latest.terms} company="" reader="company" />
        <VersionStatus version={latest} versions={data.versions} /></>}
      {open && <button type="button" className="site-job-progress-mark" disabled={busy} onClick={() => void withdraw()}>{WITHDRAW_FINAL_TERMS_LABEL}</button>}
      {!editing && <button type="button" className={recordShown ? "site-job-progress-mark" : "ms-button"} onClick={() => setEditing(true)}>
        {SEND_FINAL_TERMS_AGAIN_LABEL}</button>}
    </>}
    {editing && <form className="ms-form final-terms-form" onSubmit={event => { event.preventDefault(); void send(); }}>
      <div className="final-terms-row">
        <label>Start date<input type="date" required value={draft.startDate} onChange={event => set("startDate", event.target.value)} /></label>
        <label>Length<select value={draft.lengthKind} onChange={event => set("lengthKind", event.target.value as "dates" | "weeks")}>
          <option value="dates">An end date</option><option value="weeks">A number of weeks</option></select></label>
        {draft.lengthKind === "dates"
          ? <label>End date<input type="date" required min={draft.startDate || undefined} value={draft.endDate} onChange={event => set("endDate", event.target.value)} /></label>
          : <label>Weeks<input type="number" inputMode="numeric" min={1} max={156} required value={draft.weeks} onChange={event => set("weeks", event.target.value)} /></label>}
      </div>
      <div className="final-terms-row">
        <label>How many robots<input type="number" inputMode="numeric" min={FINAL_TERMS_ROBOTS_MIN} max={FINAL_TERMS_ROBOTS_MAX} required value={draft.count}
          onChange={event => set("count", event.target.value)} /></label>
        <label>Which robots<input type="text" list="final-terms-fleet" maxLength={FINAL_TERMS_ROBOT_NAME_MAX} required value={draft.which}
          onChange={event => set("which", event.target.value)} /></label>
        <datalist id="final-terms-fleet">{data.ownFleet.flatMap(robot => robot.name ? [<option key={robot.name} value={robot.name} />] : [])}</datalist>
      </div>
      <label>The work<textarea rows={3} maxLength={FINAL_TERMS_TEXT_MAX} required value={draft.work} onChange={event => set("work", event.target.value)} /></label>
      <label>Success rule<textarea rows={3} maxLength={FINAL_TERMS_TEXT_MAX} required value={draft.successRule} onChange={event => set("successRule", event.target.value)} /></label>
      <fieldset><legend>Site provides</legend>
        {SITE_PROVIDES.map(item => <label key={item} className="final-terms-check"><input type="checkbox" checked={draft.provides.includes(item)}
          onChange={event => set("provides", event.target.checked ? [...draft.provides, item] : draft.provides.filter(other => other !== item))} />{SITE_PROVIDES_LABELS[item]}</label>)}
      </fieldset>
      <fieldset><legend>Site pays</legend>
        <label>Your figure<select required value={draft.pays} onChange={event => set("pays", event.target.value as PaysChoice | "")}>
          <option value="" disabled>{FINAL_TERMS_PAYS_CHOOSE}</option>
          {(["nothing", ...PILOT_PAY_KINDS, ...(pricedFleet ? ["by_robot"] : [])] as PaysChoice[]).map(choice =>
            <option key={choice} value={choice}>{PAYS_CHOICE_LABELS[choice]}</option>)}</select></label>
        {draft.pays && draft.pays !== "nothing" && draft.pays !== "by_robot" && <div className="final-terms-row">
          <label>From, in US dollars<input type="text" inputMode="decimal" value={draft.low} onChange={event => set("low", event.target.value)} /></label>
          <label>To, in US dollars<input type="text" inputMode="decimal" value={draft.high} onChange={event => set("high", event.target.value)} /></label>
          <span className="ms-field-hint">{PILOT_PAY_UNITS[draft.pays]}</span></div>}
        {draft.pays && draft.pays !== "nothing" && <label>One-time set-up, in US dollars (optional)<input type="text" inputMode="decimal" value={draft.setUp}
          onChange={event => set("setUp", event.target.value)} /></label>}
        {draft.pays && draft.pays !== "nothing" && <p className="ms-field-hint">Your own figure, paid directly to you, not through Blueprint.</p>}
      </fieldset>
      <label>After the first stage<select value={draft.afterPilot} onChange={event => set("afterPilot", event.target.value as ChargeModel)}>
        {CHARGE_MODELS.map(model => <option key={model} value={model}>{CHARGE_MODEL_LABELS[model]}</option>)}</select></label>
      <IfItStopsFields value={draft.ifItStops} onChange={next => set("ifItStops", next)} idPrefix="final-terms-if-it-stops" />
      <label>Link to your own contract or quote (optional, https)<input type="url" maxLength={FINAL_TERMS_URL_MAX} value={draft.contractUrl}
        aria-invalid={draft.contractUrl.trim() !== "" && !acceptedContractUrl(draft.contractUrl.trim()) ? true : undefined}
        onChange={event => set("contractUrl", event.target.value)} /></label>
      <label>Note (optional)<textarea rows={2} maxLength={FINAL_TERMS_TEXT_MAX} value={draft.note} onChange={event => set("note", event.target.value)} /></label>
      <div className="final-terms-send">
        <button type="submit" className="ms-button" disabled={busy} aria-describedby="final-terms-company-statement">
          {busy ? "Saving…" : latest ? SEND_FINAL_TERMS_AGAIN_LABEL : SEND_FINAL_TERMS_LABEL}</button>
        <p className="ms-field-hint" id="final-terms-company-statement">{FINAL_TERMS_COMPANY_STATEMENT_TEXTS[statementVersion]}</p>
      </div>
    </form>}
    {message && <p role="alert">{message}</p>}
    {agreed && !recordShown && <DeploymentMarks marks={data.marks} company="the company" reader="company" onChanged={onChanged} showsEnding={data.showsEnding}
      press={async (state, date, stopped) => post("deployment-mark", { state, date, ...stopped })} />}
  </section>;
}
