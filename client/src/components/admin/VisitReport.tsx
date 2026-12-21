import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAdminFetch } from "./adminFetch";
import type { VisitDayCount, VisitReportData } from "@/types/measurementReport";
import { POSTING_OPEN } from "@/lib/client-env";
import "./visitReport.css";

const rate = (count: number, base: number) => base ? `${Math.round(100 * count / base)}%` : "—";
const duration = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
const outcome = (count: number, base: number) => base ? `${count} (${rate(count, base)})` : "—";

function Table({ title, columns, rows }: { title: string; columns: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return <p className="staff-muted">No observations in this window.</p>;
  return <div className="visit-table" tabIndex={0} role="region" aria-label={title}>
    <table className="staff-table" aria-label={title}>
      <thead><tr>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr></thead>
      <tbody>{rows.map(([first, ...cells], index) => <tr key={index}><th scope="row">{first}</th>
        {cells.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table></div>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <details className="visit-panel"><summary>{title}</summary><div>{children}</div></details>;
}

function Playback({ recordings }: Pick<VisitReportData, "recordings">) {
  const [index, setIndex] = useState(0);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const recording = recordings[index] ?? recordings[0];
  const steps = recording?.steps;
  const current = Math.min(position, Math.max(0, (steps?.length ?? 1) - 1));
  useEffect(() => {
    if (!playing || !steps || position >= steps.length - 1) return;
    const timer = window.setTimeout(() => {
      setPosition(position + 1);
      if (position + 1 === steps.length - 1) setPlaying(false);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [playing, steps, position]);
  if (!steps?.length) return <p>No opted-in visits in this window.</p>;
  return <><p className="staff-small">Recent opted-in visits. Each step shows a recorded action and time since the first shared action.</p>
    <label>Visit <select value={index} onChange={event => {
      setIndex(Number(event.target.value)); setPosition(0); setPlaying(false);
    }}>{recordings.map((_, i) => <option key={i} value={i}>Visit {i + 1}</option>)}</select></label>
    <div className="staff-actions">
      <button type="button" className="staff-button-second" disabled={steps.length < 2} onClick={() => {
        if (current === steps.length - 1) setPosition(0);
        setPlaying(!playing);
      }}>{playing ? "Pause" : "Play steps"}</button>
      <label>Step {current + 1} of {steps.length} <input aria-label="Timeline step" type="range" min={0}
        max={steps.length - 1} value={current} onChange={event => { setPlaying(false); setPosition(Number(event.target.value)); }} /></label>
    </div>
    <output className="visit-step">+{duration(steps[current].second)} · {steps[current].page} · {steps[current].action}</output>
    {recording.shortened && <p className="staff-small">Showing the first {steps.length} steps.</p>}
  </>;
}

function Heatmaps({ heatmaps }: Pick<VisitReportData, "heatmaps">) {
  const [selected, setSelected] = useState(0);
  const map = heatmaps[selected] ?? heatmaps[0];
  if (!map) return <p>No click locations in this window.</p>;
  const side = Math.sqrt(map.cells.length);
  const max = Math.max(1, ...map.cells);
  return <><label>Page <select value={selected} onChange={event => setSelected(Number(event.target.value))}>
    {heatmaps.map((item, i) => <option key={item.page} value={i}>{item.page}</option>)}</select></label>
    <p className="staff-small">Clicks by document region for opted-in visits. The top row represents the top of the page. Darker cells received more clicks.</p>
    <div className="visit-map" style={{ gridTemplateColumns: `repeat(${side}, 1fr)` }} role="group" aria-label={map.page + " click counts"}>
      {map.cells.map((count, i) => <span key={i} aria-label={`Row ${Math.floor(i / side) + 1}, column ${i % side + 1}, ${count} clicks`}
        style={{ backgroundColor: `rgba(22, 83, 61, ${count ? 0.14 + 0.8 * count / max : 0.04})`, color: count / max > 0.55 ? "white" : "inherit" }}>{count}</span>)}
    </div></>;
}

function AdCosts({ ads, from, through }: { ads: VisitReportData["metaAds"]; from: string; through: string }) {
  const [selected, setSelected] = useState("");
  const [inputs, setInputs] = useState<Record<string, { spend: string; qualified: string }>>({});
  const row = ads.find(ad => ad.ad === selected) ?? ads[0];
  if (!row) return <p className="staff-small">No numeric Meta ad IDs were observed in this window.</p>;
  const input = inputs[row.ad] ?? { spend: "", qualified: "" };
  const update = (field: "spend" | "qualified", value: string) => setInputs(prev => ({ ...prev, [row.ad]: { ...input, [field]: value } }));
  const spend = /^\d+(?:\.\d{1,2})?$/.test(input.spend) ? Number(input.spend) : NaN;
  const qualified = /^\d+$/.test(input.qualified) ? Number(input.qualified) : NaN;
  const validQualified = Number.isSafeInteger(qualified) && qualified <= row.verified;
  const cost = (base: number) => Number.isFinite(spend) && base > 0
    ? (spend / base).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—";
  return <><p className="staff-small">Use Ads Manager spend for {from} – {through} UTC. Enter the verified sessions your team qualified after review. Entries stay on this screen and clear when the window changes.</p>
    <div className="visit-cost-inputs">
      <label>Meta ad ID<select value={row.ad} onChange={e => setSelected(e.target.value)}>
        {ads.map(ad => <option key={ad.ad}>{ad.ad}</option>)}</select></label>
      <label>Ad spend (USD)<input type="number" min="0" step="0.01" inputMode="decimal" value={input.spend}
        onChange={e => update("spend", e.target.value)} /></label>
      <label>Manually qualified sessions<input type="number" min="0" max={row.verified} step="1" inputMode="numeric" value={input.qualified}
        onChange={e => update("qualified", e.target.value)} /></label>
    </div>
    {input.spend && !Number.isFinite(spend) && <p role="alert">Enter a nonnegative dollar amount with up to two decimal places.</p>}
    {input.qualified && !validQualified && <p role="alert">Enter a whole number from 0 to {row.verified} verified sessions.</p>}
    <dl className="visit-metrics"><div><dt>Verified sessions</dt><dd>{row.verified}</dd></div>
      <div><dt>Cost per verified session</dt><dd>{cost(row.verified)}</dd></div>
      <div><dt>Cost per qualified session</dt><dd>{cost(validQualified ? qualified : 0)}</dd></div></dl>
  </>;
}

export function VisitReportBody({ data }: { data: VisitReportData }) {
  const { totals } = data;
  const measures = [["Visitors", totals.visitors], ["Sessions", totals.sessions], ["Returning visitors", totals.returning],
    ["Bounce rate", rate(totals.bounced, totals.sessions)], ["Page views", totals.views], ["Active time", duration(totals.activeSeconds)]];
  return <>
    <p className="staff-small">{data.from} – {data.through} UTC · Consenting visits only. The current day is incomplete.</p>
    {data.truncated && <p role="status" className="staff-alert">The event limit was reached. All figures cover a partial sample.</p>}
    <dl className="visit-metrics">{measures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="staff-small">A visitor is one browser. Returning browsers report a prior visit or have multiple sessions in this window. A bounce is a session with one page view, under 10 active seconds and no click or funnel action.</p>
    <div className="visit-findings"><h3>What stands out</h3>{data.findings.map(message => <p key={message}>{message}</p>)}</div>
    <Panel title="Conversion and drop-off"><p className="staff-small">Each session counts once per step. Drop-off counts eligible sessions that did not reach the next step in order. Email and job outcomes can overlap.</p>
      {!POSTING_OPEN && <p className="staff-small">Public job posting is closed. Verified email is the current signup goal. Job totals include any previously observed posting activity.</p>}
      <h3>Job description to check</h3>
      <Table title="Typing funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={data.typingFunnel.map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      <h3>Check and outcome</h3>
      <Table title="Session funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={data.funnel.filter(row => POSTING_OPEN || !row.label.startsWith("Job posting") || row.reached > 0).map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      <h3>All observed actions</h3><p className="staff-small">Share of all sessions with each action, including visits that began partway through a check.</p>
      <Table title="Observed steps" columns={["Action", "Sessions", "Share"]} rows={data.interactions.filter(row =>
        POSTING_OPEN || !row.label.startsWith("Job posting") || row.sessions > 0).map(row =>
        [row.label, row.sessions, rate(row.sessions, totals.sessions)])} /></Panel>
    <Panel title="Campaigns and ads"><p className="staff-small">Up to 50 groups by session count. Outcomes as a share of sessions. Campaign and ad reflect the session’s first observed attribution.</p>
      <Table title="Campaign performance" columns={["Source / medium", "Campaign", "Ad", "Sessions", "Checks", "Verified emails", "Jobs", "Video selected", "Video uploaded"]} rows={data.campaigns.map(row =>
        [row.source + " / " + row.medium, row.campaign, row.ad, row.sessions, outcome(row.checks, row.sessions), outcome(row.verified, row.sessions), outcome(row.jobs, row.sessions), outcome(row.videosSelected, row.sessions), outcome(row.videosUploaded, row.sessions)])} /></Panel>
    <Panel title="Meta ad costs"><p className="staff-small">A verified email is a signup. Lead qualification requires a separate review.</p><AdCosts ads={data.metaAds} from={data.from} through={data.through} /></Panel>
    <Panel title="Daily performance"><p className="staff-small">Each action counts on its UTC date. Visits spanning midnight count once on each active day and once in the period total.</p>
      <Table title="Daily performance" columns={["Day (UTC)", "Sessions", "Views", "Checks", "Verified emails", "Jobs"]} rows={data.daily.map(row =>
        [row.date, row.sessions, row.views, outcome(row.checks, row.sessions), outcome(row.verified, row.sessions), outcome(row.jobs, row.sessions)])} /></Panel>
    <Panel title="Page engagement"><p className="staff-small">Active time totals foreground activity. Deep scroll counts sessions reaching at least 75% of the page.</p>
      <Table title="Page engagement" columns={["Page", "Views", "Sessions", "Active time", "Active / view", "Deep scroll"]} rows={data.pages.map(row =>
        [row.page, row.views, row.sessions, duration(row.activeSeconds), row.views ? duration(Math.round(row.activeSeconds / row.views)) : "—", outcome(row.deepScrolls, row.sessions)])} /></Panel>
    <Panel title="Clicks and devices"><Table title="Click targets" columns={["Page", "Target", "Clicks"]} rows={data.clicks.map(row => [row.page, row.target, row.count])} />
      <Table title="Device mix" columns={["Device", "Sessions", "Share", "Checks", "Verified emails", "Jobs", "Video selected", "Video uploaded"]} rows={data.devices.map(row =>
        [row.device, row.sessions, rate(row.sessions, totals.sessions), outcome(row.checks, row.sessions), outcome(row.verified, row.sessions),
          outcome(row.jobs, row.sessions), outcome(row.videosSelected, row.sessions), outcome(row.videosUploaded, row.sessions)])} /></Panel>
    <Panel title="Click heatmap"><Heatmaps heatmaps={data.heatmaps} /></Panel>
    <Panel title="Visit playback"><Playback recordings={data.recordings} /></Panel>
  </>;
}

export function VisitReport() {
  const [days, setDays] = useState<VisitDayCount>(7);
  const api = useAdminFetch();
  const report = useQuery({ queryKey: ["staff-measurement", api.currentUser?.uid, days], enabled: Boolean(api.currentUser),
    queryFn: () => api.get<VisitReportData>(`/api/admin/measurement?days=${days}`), staleTime: 60_000 });
  return <section className="staff-section visit-report" aria-label="Visit analytics">
    <div className="visit-heading"><h2>Visit analytics</h2><div className="visit-period" role="group" aria-label="Visit analytics window">
      {([1, 7, 30] as const).map(day => <button key={day} type="button" aria-pressed={days === day} onClick={() => setDays(day)}>
        {day === 1 ? "Today" : `${day} days`}</button>)}</div></div>
    {report.isError ? <p role="alert">Visit analytics are unavailable. <button type="button" className="staff-text-button" onClick={() => void report.refetch()}>Try again</button></p>
      : report.data ? <VisitReportBody key={days} data={report.data} /> : <p role="status">Loading visits…</p>}
  </section>;
}
