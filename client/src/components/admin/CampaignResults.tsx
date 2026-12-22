import { useState, type FormEvent } from "react";
import type { AdEntry, VisitReportData } from "@/types/measurementReport";
import { costMetrics, creativeNames, estimateCost, type ModelUsage } from "@/lib/campaignCosts";
import { parseWindow, wallTime, DAY, type WindowInput } from "@/lib/reportWindow";
import { numericAd, testCampaign } from "@/lib/paidSource";

export function RangePicker({ apply }: { apply: (range: WindowInput) => void }) {
  const end = Math.floor(Date.now() / DAY) * DAY;
  const [draft, set] = useState<WindowInput>({ from: wallTime(end - 7 * DAY, "UTC"), until: wallTime(end, "UTC"), zone: "UTC" });
  const [error, fail] = useState(false);
  return <details className="visit-panel"><summary>Campaign performance · custom dates and costs</summary>
    <p>Choose a completed interval within the last 30 days. Use the same clock as your spend report. Changing the zone keeps the clock times you entered.</p>
    <form className="visit-cost-inputs" onSubmit={e => {
      e.preventDefault();
      if (!parseWindow(draft, Date.now())) return fail(true);
      fail(false);
      apply(draft);
    }}>
      <label>From<input type="datetime-local" required value={draft.from} onChange={e => set({ ...draft, from: e.target.value })} /></label>
      <label>Until (exclusive)<input type="datetime-local" required value={draft.until} onChange={e => set({ ...draft, until: e.target.value })} /></label>
      <label>Time zone<select value={draft.zone} onChange={e => set({ ...draft, zone: e.target.value as WindowInput["zone"] })}>
        <option>UTC</option><option>America/Chicago</option></select></label>
      <button type="submit" className="staff-button-second">Apply range</button>
    </form>
    {error && <p role="alert">Check the dates and times. Use UTC for an ambiguous clock change.</p>}
  </details>;
}

const money = (n: number | null) => n === null ? "—" : n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const fields = { impressions: "Impressions", reach: "Reach", clicks: "Link clicks", landings: "Landing views" } as const;
const keys = Object.keys(fields) as (keyof typeof fields)[];
type Save = (row: AdEntry) => Promise<boolean>;

function EntryForm({ ads, entries, save }: { ads: string[]; entries: AdEntry[]; save: Save }) {
  const [ad, setAd] = useState(ads[0] ?? "");
  const current = entries.find(row => row.ad === ad);
  const [busy, setBusy] = useState(false);
  const [message, say] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const amount = String(values.get("spend"));
    if (!numericAd.test(ad) || testCampaign({ ad }) || !/^\d+(\.\d{1,2})?$/.test(amount)) return say("Check the ad ID and spend.");
    const entry: AdEntry = { ad, cents: Math.round(Number(amount) * 100), revision: current?.revision ?? 0 };
    for (const key of keys) if (values.get(key)) entry[key] = Number(values.get(key));
    if (entry.impressions !== undefined && (entry.reach ?? 0) > entry.impressions) return say("Reach cannot exceed impressions.");
    setBusy(true);
    try { say(await save(entry) ? "Ad results saved." : "Couldn’t save. Check access and reload the latest entry."); }
    catch { say("Couldn’t confirm the save. Reload this interval before trying again."); }
    finally { setBusy(false); }
  }
  return <details className="visit-panel"><summary>Enter ad results</summary>
    <p>One entry per ad and exact window. Saving updates that entry. No connection to an advertising account.</p>
    <form onSubmit={submit} onChange={() => say("")}>
      <fieldset disabled={busy} className="visit-cost-inputs visit-ad-form">
        <label>Ad ID<input list="known-ads" inputMode="numeric" required value={ad}
          onChange={e => { setAd(e.target.value); say(""); }} /></label>
        <datalist id="known-ads">{ads.map(id => <option value={id} key={id}>{creativeNames[id] ?? id}</option>)}</datalist>
        <label>Spend (USD)<input key={ad + "-spend-" + current?.revision} required name="spend" type="number" min="0" max="10000000" step=".01"
          defaultValue={current ? (current.cents / 100).toFixed(2) : ""} /></label>
        {keys.map(key => <label key={ad + key + current?.revision}>{fields[key]}<input type="number" min="0" step="1" name={key} defaultValue={current?.[key]} /></label>)}
        <button type="submit" className="staff-button-second">Save ad results</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}

function ModelEstimate({ usage }: { usage: ModelUsage }) {
  const [rates, change] = useState({ input: "", cached: "", output: "" });
  const number = (raw: string) => raw.trim() ? Number(raw) : NaN;
  const amount = estimateCost(usage, { input: number(rates.input), cached: number(rates.cached), output: number(rates.output) });
  return <div>
    <h3>{usage.model} · {usage.metered} of {usage.attempts} attempts with full token counts</h3>
    <p>{usage.input} input tokens including {usage.cached} cached · {usage.output} output tokens</p>
    <p>Enter your model rates in USD per million tokens for this interval. Rates stay on this screen.</p>
    <div className="visit-cost-inputs">{(["input", "cached", "output"] as const).map(k => <label key={k}>{k === "input" ? "Uncached input" : k === "cached" ? "Cached input" : "Output"}
      <input type="number" min={0} step="any" value={rates[k]} onChange={e => change({ ...rates, [k]: e.target.value })} /></label>)}</div>
    <output>Estimated cost for metered attempts · {amount === null ? "Unavailable" : "$" + amount.toFixed(4)}</output>
  </div>;
}

export function CampaignResults({ data, save }: { data: VisitReportData; save?: Save }) {
  const { usage, costs, metaAds } = data;
  const entries = costs?.entries ?? [];
  const ads = [...new Set([...metaAds.map(row => row.ad), ...entries.map(e => e.ad), ...(data.facilities ?? []).map(r => r.ad), ...Object.keys(creativeNames)])];
  const partial = data.truncated || !!costs?.truncated || metaAds.length === 50;
  const spent = entries.reduce((n, e) => n + e.cents, 0) / 100;
  const verified = metaAds.reduce((n, row) => n + row.verified, 0);
  const facilities = partial ? null : data.facilities;
  const qualified = facilities?.reduce((sum, r) => sum + r.qualified, 0) ?? 0;
  const pending = facilities?.reduce((sum, r) => sum + r.pending, 0) ?? 0;
  const linked = facilities?.reduce((sum, r) => sum + r.linked, 0) ?? 0;
  const covered = !partial && ads.every(id => entries.some(entry => entry.ad === id));
  return <>
    <h3>Campaign performance</h3>
    <p>Consenting sessions only. Known tests excluded. Delivery may be uneven. Facility counts include only verified requests with separate permission and a staff review for adaptive robot fit within 18 months.</p>
    <dl className="visit-metrics visit-ad-metrics">
      <div><dt>Ad sessions</dt><dd>{metaAds.reduce((n, row) => n + row.sessions, 0)}</dd></div>
      <div><dt>Checks completed</dt><dd>{metaAds.reduce((n, row) => n + row.checks, 0)}</dd></div>
      <div><dt>Verified sessions</dt><dd>{verified}</dd></div>
      <div><dt>Entered spend</dt><dd>{entries.length && !costs?.truncated ? money(spent) : "—"}</dd></div>
      <div><dt>Cost per verified</dt><dd>{covered && verified ? money(spent / verified) : "—"}</dd></div>
      <div><dt>Linked requests</dt><dd>{linked || "—"}</dd></div>
      <div><dt>Qualified facilities</dt><dd>{linked ? qualified : "—"}</dd></div>
      <div><dt>Cost per qualified facility</dt><dd>{covered && qualified && !pending ? money(spent / qualified) : "—"}</dd></div>
    </dl>
    <p>{!facilities ? "Facility reporting unavailable." : !linked ? "No eligible linked requests in this interval." :
      `${linked} linked requests, ${pending} awaiting review. Each facility counts once, under its earliest qualifying verification in the selected interval.`}</p>
    {partial && <p role="alert">Partial data. Acquisition costs are unavailable.</p>}
    {!costs && <p role="alert">Spend entries unavailable.</p>}
    <div className="visit-table visit-facilities" role="region" aria-label="Qualified facilities by ad" tabIndex={0}>
      <table className="staff-table"><thead><tr>{["Ad", "Spend", "Qualified facilities", "Cost / facility", "Robot arm sites", "Linked requests", "Awaiting review"].map(title =>
        <th key={title} scope="col">{title}</th>)}</tr></thead><tbody>
        {ads.map(ad => {
          const entry = entries.find(e => e.ad === ad);
          const sites = facilities?.find(r => r.ad === ad);
          return <tr key={ad}><th scope="row">{creativeNames[ad] ?? ad}</th>
            <td data-label="Spend">{entry ? money(entry.cents / 100) : "—"}</td>
            <td data-label="Qualified facilities">{sites?.qualified ?? "—"}</td>
            <td data-label="Cost per facility">{entry && sites?.qualified && !pending ? money(entry.cents / 100 / sites.qualified) : "—"}</td>
            <td data-label="Robot arm sites">{sites?.arms ?? "—"}</td>
            <td data-label="Linked requests">{sites?.linked ?? "—"}</td>
            <td data-label="Awaiting review">{sites?.pending ?? "—"}</td></tr>;
        })}
      </tbody></table>
    </div>
    <p>The arm count includes fixed and mobile arms on the credited task. Cost divides spend by linked, qualified sites. Pending reviews can change which ad gets credit, so costs wait for all linked reviews. A dash means insufficient data.</p>
    <details className="visit-panel"><summary>Delivery and verified signups by ad</summary>
    <div className="visit-table" role="region" aria-label="Campaign performance" tabIndex={0}>
      <table className="staff-table"><thead><tr>{["Ad", "Spend", "Sessions", "Checks", "Verified", "Signup rate", "Cost / verified", "CTR", "CPC", "CPM", "Reach", "Landing views"].map(title =>
        <th key={title} scope="col">{title}</th>)}</tr></thead><tbody>
        {ads.map(ad => {
          const row = metaAds.find(r => r.ad === ad);
          const entry = entries.find(e => e.ad === ad);
          const cost = entry && costMetrics(entry, row?.verified ?? 0, partial);
          return <tr key={ad}><th scope="row">{creativeNames[ad] ?? ad}{creativeNames[ad] && <small className="visit-id">{ad}</small>}</th>
            <td>{entry ? money(entry.cents / 100) : "—"}</td><td>{row?.sessions ?? "—"}</td>
            <td>{row?.checks ?? "—"}</td><td>{row?.verified ?? "—"}</td>
            <td>{!partial && row?.sessions ? (100 * row.verified / row.sessions).toFixed(1) + "%" : "—"}</td>
            <td>{money(cost?.perVerified ?? null)}</td>
            <td>{cost?.ctr != null ? (cost.ctr * 100).toFixed(2) + "%" : "—"}</td>
            <td>{money(cost?.cpc ?? null)}</td><td>{money(cost?.cpm ?? null)}</td><td>{entry?.reach ?? "—"}</td><td>{entry?.landings ?? "—"}</td></tr>;
        })}
      </tbody></table>
    </div>
    <p>Totals cover the ads shown. Combined costs require spend for each ad. Enter 0 for an ad with confirmed zero spend. Missing spend or zero signups leave the comparison inconclusive.</p>
    </details>
    {costs && !costs.truncated && save && <EntryForm ads={ads} entries={entries} save={save} />}
    <details className="visit-panel"><summary>AI usage and estimated cost</summary>
      <p>All archived job check attempts during this interval, including retries. Separate video processing charges are excluded.</p>
      {usage ? <>
        {usage.truncated && <p role="alert">Only the first 10,000 attempts are included.</p>}
        <p>{usage.attempts} attempts · {usage.completed} completed · {usage.failed} failed · {usage.slow} over 10 seconds · {usage.retries} retries · {usage.videoPasses} video rechecks</p>
        {usage.models.map(model => <ModelEstimate key={model.model} usage={model} />)}
      </> : <p>Usage unavailable.</p>}
    </details>
  </>;
}
