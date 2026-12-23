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
    <button type="button" className="staff-text-button" onClick={() => {
      fail(false);
      set({ from: "2027-01-04T20:04", until: "2027-01-11T20:04", zone: "America/Chicago" });
    }}>Fill scheduled TX + CA week · Jan 4–11, 2027, Central time</button>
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
const fields = { impressions: "Impressions", reach: "Reach", clicks: "Link clicks", outbound: "Outbound clicks", landings: "Landing views" } as const;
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
  const adSessions = metaAds.reduce((n, row) => n + row.sessions, 0);
  const waitlistJoined = metaAds.reduce((n, row) => n + row.waitlistJoined, 0);
  const verified = metaAds.reduce((n, row) => n + row.verified, 0);
  const facilities = partial ? null : data.facilities;
  const qualified = facilities?.reduce((sum, r) => sum + r.qualified, 0) ?? 0;
  const pending = facilities?.reduce((sum, r) => sum + r.pending, 0) ?? 0;
  const linked = facilities?.reduce((sum, r) => sum + r.linked, 0) ?? 0;
  const covered = !partial && ads.every(id => entries.some(entry => entry.ad === id));
  return <>
    <h3>Campaign performance</h3>
    <p>Consenting sessions only. Known tests excluded. Delivery may be uneven. Facility counts reflect waitlist or historically verified requests with separate permission and a staff review for adaptive robot fit within 18 months.</p>
    <dl className="visit-metrics visit-ad-metrics">
      <div><dt>Ad sessions</dt><dd>{adSessions}</dd></div>
      <div><dt>Checks completed</dt><dd>{metaAds.reduce((n, row) => n + row.checks, 0)}</dd></div>
      <div><dt>Waitlist signups from ads</dt><dd>{waitlistJoined}</dd></div>
      <div><dt>Ad waitlist signup rate</dt><dd>{!partial && adSessions ? (100 * waitlistJoined / adSessions).toFixed(1) + "%" : "—"}</dd></div>
      <div><dt>Verified sessions</dt><dd>{verified}</dd></div>
      <div><dt>Entered spend</dt><dd>{entries.length && !costs?.truncated ? money(spent) : "—"}</dd></div>
      <div><dt>Cost per waitlist signup</dt><dd>{covered && waitlistJoined ? money(spent / waitlistJoined) : "—"}</dd></div>
      <div><dt>Cost per verified</dt><dd>{covered && verified ? money(spent / verified) : "—"}</dd></div>
      <div><dt>Linked requests</dt><dd>{linked || "—"}</dd></div>
      <div><dt>Qualified facilities</dt><dd>{linked ? qualified : "—"}</dd></div>
      <div><dt>Cost per qualified facility</dt><dd>{covered && qualified && !pending ? money(spent / qualified) : "—"}</dd></div>
    </dl>
    <p>{!facilities ? "Facility reporting unavailable." : !linked ? "No eligible linked requests in this interval." :
      `${linked} linked requests, ${pending} awaiting review. Each facility counts once, under its earliest qualifying request in the selected interval.`}</p>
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
    <details className="visit-panel"><summary>Delivery and signups by ad</summary>
    <div className="visit-table" role="region" aria-label="Delivery and signups by ad" tabIndex={0}>
      <table className="staff-table"><thead><tr>{["Ad", "Spend", "Sessions", "Checks", "Waitlist signups", "Waitlist signup rate", "Cost / waitlist signup", "Verified", "Verification rate", "Cost / verified", "CTR", "CPC", "CPM", "Reach", "Frequency", "Outbound clicks", "Landing views", "Landing / outbound"].map(title =>
        <th key={title} scope="col">{title}</th>)}</tr></thead><tbody>
        {ads.map(ad => {
          const row = metaAds.find(r => r.ad === ad);
          const entry = entries.find(e => e.ad === ad);
          const cost = entry && costMetrics(entry, row ?? { waitlistJoined: 0, verified: 0 }, partial);
          return <tr key={ad}><th scope="row">{creativeNames[ad] ?? ad}{creativeNames[ad] && <small className="visit-id">{ad}</small>}</th>
            <td>{entry ? money(entry.cents / 100) : "—"}</td><td>{row?.sessions ?? "—"}</td>
            <td>{row?.checks ?? "—"}</td><td>{row?.waitlistJoined ?? "—"}</td>
            <td>{!partial && row?.sessions ? (100 * row.waitlistJoined / row.sessions).toFixed(1) + "%" : "—"}</td>
            <td>{money(cost?.perWaitlistSignup ?? null)}</td>
            <td>{row?.verified ?? "—"}</td>
            <td>{!partial && row?.sessions ? (100 * row.verified / row.sessions).toFixed(1) + "%" : "—"}</td>
            <td>{money(cost?.perVerified ?? null)}</td>
            <td>{cost?.ctr != null ? (cost.ctr * 100).toFixed(2) + "%" : "—"}</td>
            <td>{money(cost?.cpc ?? null)}</td><td>{money(cost?.cpm ?? null)}</td><td>{entry?.reach ?? "—"}</td>
            <td>{entry?.reach && entry.impressions !== undefined ? (entry.impressions / entry.reach).toFixed(2) : "—"}</td>
            <td>{entry?.outbound ?? "—"}</td><td>{entry?.landings ?? "—"}</td>
            <td>{entry?.outbound && entry.landings !== undefined ? (100 * entry.landings / entry.outbound).toFixed(1) + "%" : "—"}</td></tr>;
        })}
      </tbody></table>
    </div>
    <p>Totals cover the ads shown. Combined costs require spend for each ad. Enter 0 for an ad with confirmed zero spend. Signup and verification rates each use all measured sessions for the ad.</p>
    </details>
    {costs && !costs.truncated && save && <EntryForm ads={ads} entries={entries} save={save} />}
    {costs?.history?.length ? <details className="visit-panel"><summary>Previous spend entries</summary>
      <p>Up to 20 earlier revisions per ad in this interval. Only the current revision counts toward total spend.</p>
      <div className="visit-table" tabIndex={0} role="region" aria-label="Spend history">
        <table className="staff-table"><thead><tr>{["Ad", "Revision", "Saved (UTC)", "Spend", ...Object.values(fields)].map(field => <th key={field}>{field}</th>)}</tr></thead>
        <tbody>{costs.history.map(r => <tr key={r.ad + "-" + r.revision}>
          <th scope="row">{creativeNames[r.ad] ?? r.ad}</th><td>{r.revision}</td><td>{new Date(r.updatedAt).toISOString().slice(0, 16).replace("T", " ")}</td>
          <td>{money(r.cents / 100)}</td>{keys.map(k => <td key={k}>{r[k] ?? "—"}</td>)}
        </tr>)}</tbody></table>
      </div>
    </details> : null}
    <details className="visit-panel"><summary>Tasks submitted by ad</summary>
      <p>Consented checks with a current ad link, grouped by the task the assessment identified. Counts include retries and exclude staff tests and video supplements. One visit can include multiple checks.</p>
      {!usage?.tasks ? <p>Task breakdown unavailable.</p> : !usage.tasks.length ? <p>No eligible checks in this interval.</p> :
        <div className="visit-table" tabIndex={0} role="region" aria-label="Task mix"><table className="staff-table">
          <thead><tr>{["Ad", "Task category", "Checks", "Failed", "Retries", "Retry share"].map(field => <th key={field}>{field}</th>)}</tr></thead>
          <tbody>{usage.tasks.map(row => <tr key={row.ad + row.category}><th scope="row">{creativeNames[row.ad] ?? row.ad}</th>
            <td>{row.category}</td><td>{row.checks}</td><td>{row.failures}</td><td>{row.retries}</td><td>{(100 * row.retries / row.checks).toFixed(1)}%</td>
          </tr>)}</tbody>
        </table></div>}
    </details>
    <details className="visit-panel"><summary>AI usage and estimated cost</summary>
      <p>All archived job check attempts during this interval, including retries. Separate video processing charges are excluded.</p>
      {usage ? <>
        {usage.truncated && <p role="alert">Only the first 10,000 attempts are included.</p>}
        <p>{usage.attempts} attempts · {usage.completed} completed · {usage.failed} failed · {usage.slow} over 10 seconds · {usage.retries} retries · {usage.videoPasses} video rechecks</p>
        <p>{usage.staff ?? 0} marked staff attempts included in operational usage.
          {usage.p50Ms !== undefined && usage.p95Ms !== undefined && <> Median {(usage.p50Ms / 1000).toFixed(1)} s · 95th percentile {(usage.p95Ms / 1000).toFixed(1)} s for timed attempts.</>}</p>
        {usage.models.map(model => <ModelEstimate key={model.model} usage={model} />)}
      </> : <p>Usage unavailable.</p>}
    </details>
  </>;
}
