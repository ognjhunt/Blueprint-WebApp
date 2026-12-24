import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { StaffVisitTest } from "./StaffVisitTest";
import { creativeNames, type MonthBill } from "@/lib/campaignCosts";
import { useAdminFetch } from "./adminFetch";
import type { VisitDayCount, VisitReportData } from "@/types/measurementReport";
import { CampaignResults, RangePicker } from "./CampaignResults";
import { CheckCosts } from "./CheckCosts";
import type { WindowInput } from "@/lib/reportWindow";
import type { AdEntry } from "@/types/measurementReport";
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

const internalReasons = {
  staff_test: "Marked as a staff test",
  staff_browser: "A browser where staff signed in",
  staff_network: "A network where staff recently signed in",
  not_live_site: "A copy of the site that is not the live one",
};
const automatedReasons = {
  declared_bot: "A program that says it is a bot",
  automation: "A browser driven by a script",
  meta_network: "Came from Meta’s own network, such as ad checks and previews",
  cloud_network: "Came from a data center and did nothing on the page",
  burst: "Arrived in a sudden rush from one ad placement and did nothing on the page",
};
// The report lists this many ads and places at most.
const LISTED = 50;
const countries = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => /^[A-Z]{2}$/.test(code) ? countries.of(code) ?? code : code;
// Staff sign-in leaves this marker, and the server leaves such a browser out.
const staffBrowser = () => typeof document !== "undefined" && document.cookie.split(";").some(part => part.trim().startsWith("fs_staff_browser="));

function WhoVisited({ data }: { data: VisitReportData }) {
  const { traffic, paid, places, placesKnown } = data;
  const { internal, automated } = traffic;
  const leftOut = [
    ...automated.reasons.map(row => ["Suspected automated", row.sessions, automatedReasons[row.reason]]),
    ...internal.reasons.map(row => ["Internal", row.sessions, internalReasons[row.reason]]),
  ];
  return <>
    <h3>Who visited</h3>
    <dl className="visit-metrics">{[["Likely human", traffic.human], ["Suspected automated", automated.sessions], ["Internal (ours)", internal.sessions]]
      .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p className="staff-small">Each count is of visits. Likely human means nothing marked the visit as ours or automated. It is not proof of a person. The visit figures below count likely human visits only. Check costs, linked requests and tasks come from saved records, which a guess about a visit never changes.</p>
    {staffBrowser() && <p className="staff-small">This browser is left out of the numbers because staff signed in here.</p>}
    {leftOut.length > 0 && <Table title="Visits left out" columns={["Counted as", "Sessions", "Why"]} rows={leftOut} />}

    <h3>Paid visits</h3>
    <p>A tag in a link proves nothing by itself: anyone can open or share a tagged link. A visit is confirmed only up to the number of clicks Meta reports for that ad and the same dates.</p>
    {paid.schedule && <p className="staff-small">Ads are scheduled from {paid.schedule.label}. To confirm visits, choose custom dates and enter Meta’s results for them.</p>}
    {paid.rows.length ? <Table title="Paid visits" columns={["Ad", "Tagged", "Confirmed by Meta", "Waiting for Meta’s numbers", "Not confirmed"]}
      rows={paid.rows.map(row => [creativeNames[row.ad] ?? row.ad, row.tagged, row.confirmed, row.waitingForMeta, row.notConfirmed])} />
      : <p className="staff-muted">No likely human visit in this window carried a paid ad tag.</p>}
    {paid.rows.length === LISTED && <p className="staff-small">The {LISTED} ads with the most tagged visits are listed.</p>}
    {automated.adTagged > 0 && <p className="staff-small">Tagged visits left out as suspected automated: {automated.adTagged}.</p>}

    <h3>Where they came from</h3>
    {placesKnown > 0 ? <>
      <Table title="Where they came from" columns={["Country", "State", "City", "Sessions", "Checks", "Waitlist signups"]}
        rows={places.map(row => [countryName(row.country), row.region, row.city, row.sessions, row.checks, row.waitlistJoined])} />
      <p className="staff-small">Approximate, looked up from the network address, which is not kept. {traffic.human - placesKnown} of {traffic.human} likely human sessions had no place.
        {" "}<a href="https://db-ip.com" target="_blank" rel="noreferrer">IP Geolocation by DB-IP</a></p>
      {places.length === LISTED && <p className="staff-small">The {LISTED} places with the most visits are listed.</p>}
    </> : <p className="staff-muted">No places were recorded in this window.</p>}
  </>;
}

function AdJourneys({ data }: { data: VisitReportData }) {
  const report = data.analysis.journey;
  if (!report?.ads.length) return null;
  const name = (id: string) => creativeNames[id] ?? id;
  return <Panel title="Where people stop by ad">
    <p>Each column counts consenting sessions that reached that step. People may skip steps or recover after an error. A missing step can also mean the visit continued outside this window.</p>
    {report.limited && <p role="alert">Showing up to 50 ads and 150 link groups. Choose a smaller window for a complete comparison.</p>}
    <h3>From landing to result</h3>
    <Table title="Check journey by ad" columns={["Ad", "Sessions", "Viewed", "Typed", "Typed without clicking", "Previewed", "Clicked check", "Started", "Completed", "Result visible"]}
      rows={report.ads.map(r => [name(r.ad), r.sessions, r.viewed, r.typed, r.typedWithoutClick, r.previews, r.clicked, r.started, r.completed, r.visible])} />
    {!data.truncated && report.ads.some(r => r.timing) && <>
      <h3>Time from click to visible result</h3>
      <p>Approximate wait using event arrival times. Includes single checks with a completed, visible answer. Skips previews, repeated attempts and incomplete sequences.</p>
      <Table title="Wait by ad" columns={["Ad", "Timed visits", "Median", "95th percentile"]}
        rows={report.ads.map(r => [name(r.ad), r.timing?.samples ?? 0,
          r.timing ? (r.timing.medianMs / 1000).toFixed(1) + " s" : "—",
          r.timing ? (r.timing.p95Ms / 1000).toFixed(1) + " s" : "—"])} />
    </>}
    <h3>One-step waitlist signup</h3>
    <Table title="Waitlist journey by ad" columns={["Ad", "Waitlist form visible", "Waitlist signups", "Signup rate per session"]}
      rows={report.ads.map(r => [name(r.ad), r.waitlistOffered, r.waitlistJoined, data.truncated ? "—" : rate(r.waitlistJoined, r.sessions)])} />
    <h3>Historical email verification</h3>
    <Table title="Verification journey by ad" columns={["Ad", "Form visible", "Entered email", "Requested", "Code started", "Retried", "Failed", "Verified", "Requested without verification"]}
      rows={report.ads.map(r => [name(r.ad), r.offered, r.emailStarted, r.requested, r.codeStarted, r.retried, r.codeFailed, r.verified, r.requestedWithoutVerification])} />
    <h3>Check failures and repeat attempts</h3>
    <Table title="Repeated checks" columns={["Ad", "Started", "Saw a failure", "Started twice or more", "Repeat rate"]}
      rows={report.ads.map(r => [name(r.ad), r.started, r.failed, r.repeated, data.truncated ? "—" : rate(r.repeated, r.started)])} />
    <h3>Tagged links</h3>
    <p>These values come from the link. A shared URL can carry the same tags. Use Meta’s delivery report to verify impressions and the actual media shown. Unknown means the link didn’t identify it.</p>
    <Table title="Tagged placements and assets" columns={["Ad", "Source", "Revision", "Placement", "Pinned asset", "Sessions", "Checks", "Waitlist signups", "Signup rate", "Verified"]}
      rows={report.links.map(r => [name(r.ad), r.source, r.revision ?? "Unknown", r.placement.replaceAll("_", " "), r.asset, r.sessions, r.checks, r.waitlistJoined,
        data.truncated ? "—" : rate(r.waitlistJoined, r.sessions), r.verified])} />
  </Panel>;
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
  // A signup is a waitlist join now; older sessions verified an email. One that did both counts twice, so this is a ceiling.
  const signups = row.waitlistJoined + row.verified;
  const validQualified = Number.isSafeInteger(qualified) && qualified <= signups;
  const cost = (base: number) => Number.isFinite(spend) && base > 0
    ? (spend / base).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "—";
  return <><p className="staff-small">Use spend for {from} – {through} UTC. Only enter a qualified count if independently attributed to this ad. Entries stay on this screen and clear when the window changes.</p>
    <div className="visit-cost-inputs">
      <label>Meta ad ID<select value={row.ad} onChange={e => setSelected(e.target.value)}>
        {ads.map(ad => <option key={ad.ad}>{ad.ad}</option>)}</select></label>
      <label>Ad spend (USD)<input type="number" min="0" step="0.01" inputMode="decimal" value={input.spend}
        onChange={e => update("spend", e.target.value)} /></label>
      <label>Manually qualified sessions<input type="number" min="0" max={signups} step="1" inputMode="numeric" value={input.qualified}
        onChange={e => update("qualified", e.target.value)} /></label>
    </div>
    {input.spend && !Number.isFinite(spend) && <p role="alert">Enter a nonnegative dollar amount with up to two decimal places.</p>}
    {input.qualified && !validQualified && <p role="alert">Enter a whole number from 0 to {signups} sessions that signed up.</p>}
    <dl className="visit-metrics"><div><dt>Waitlist signups</dt><dd>{row.waitlistJoined}</dd></div>
      <div><dt>Cost per waitlist signup</dt><dd>{cost(row.waitlistJoined)}</dd></div>
      <div><dt>Verified sessions</dt><dd>{row.verified}</dd></div>
      <div><dt>Cost per verified session</dt><dd>{cost(row.verified)}</dd></div>
      <div><dt>Cost per qualified session</dt><dd>{cost(validQualified ? qualified : 0)}</dd></div></dl>
  </>;
}

export function VisitReportBody({ data, save, saveBill }: { data: VisitReportData; save?: (row: AdEntry) => Promise<boolean>;
  saveBill?: (bill: MonthBill) => Promise<boolean> }) {
  const { totals, range, analysis } = data;
  const zone = range?.zone ?? "UTC";
  const { paths, signupDetails, waitlistDetails, waitlistPaths } = analysis;
  // A rate worked out from a partial sample looks as good as any other, so none is shown.
  const share = (count: number) => data.truncated ? "—" : rate(count, totals.sessions);
  const measures = [["Waitlist signups", totals.waitlistJoined], ["Waitlist signup rate", share(totals.waitlistJoined)],
    ["Verified sessions", totals.verified], ["Verification rate", share(totals.verified)], ["Visitors", totals.visitors], ["Sessions", totals.sessions], ["Returning visitors", totals.returning],
    ["Bounce rate", share(totals.bounced)], ["Page views", totals.views], ["Active time", duration(totals.activeSeconds)]];
  return <>
    <p className="staff-small">{range ? <>{range.from.replace("T", " ")} until {range.until.replace("T", " ")} (exclusive) {zone}</> : <>{data.from} – {data.through} UTC · The current day is incomplete.</>} · Consenting visits only.</p>
    {data.truncated && <p role="status" className="staff-alert">The event limit was reached. All figures cover a partial sample.</p>}
    <WhoVisited data={data} />
    {data.usage !== undefined && <CheckCosts usage={data.usage} bills={data.bills ?? null} save={saveBill} />}
    {range && <CampaignResults data={data} save={save} />}
    <h3>What likely human visitors did</h3>
    <dl className="visit-metrics visit-summary">{measures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <p>{totals.waitlistJoined} sessions joined the waitlist · {waitlistPaths.afterCheck} after a check · {waitlistPaths.direct} direct · {waitlistPaths.example} example · {waitlistPaths.unknown} unclear</p>
    <p className="staff-small">A visitor is one browser. Returning browsers report a prior visit or have multiple sessions in this window. A bounce is a session with one page view, under 10 active seconds and no click or funnel action.</p>
    <div className="visit-findings"><h3>What stands out</h3>{data.findings.map(message => <p key={message}>{message}</p>)}</div>
    <AdJourneys data={data} />
    <Panel title="Conversion and drop-off"><p className="staff-small">Each session counts once per step. Drop-off counts eligible sessions that did not reach the next step in order. Outcomes can overlap.</p>
      {!POSTING_OPEN && <p className="staff-small">Waitlist signup is the current goal. Job totals include previously observed posting activity.</p>}
      <h3>Homepage and results baseline</h3>
      <p>Each row counts a browser once. An outcome must follow the view in the same session. Rows overlap and reflect observed traffic.</p>
      <Table title="Page baselines" columns={["Page", "Browsers", "Waitlist signups", "Signup rate", "Verified", "Verification rate"]} rows={analysis.baselines.map(row =>
        [row.label, row.browsers, row.waitlistJoined, data.truncated ? "—" : rate(row.waitlistJoined, row.browsers),
          row.verified, !data.truncated && row.browsers ? (100 * row.verified / row.browsers).toFixed(1) + "%" : "—"])} />
      <h3>Job description to check</h3>
      <Table title="Typing funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={data.typingFunnel.map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      <h3>Waitlist signups</h3>
      <p>Submitting the waitlist form completes signup in one step. Signups whose form view falls outside this window still count in the totals.</p>
      <Table title="Waitlist signup funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={analysis.waitlistSignup.map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      {waitlistDetails.cityKnown > 0 && <p>{waitlistDetails.withCity} of {waitlistDetails.cityKnown} waitlist signup sessions with field data included a job site city ({rate(waitlistDetails.withCity, waitlistDetails.cityKnown)}).</p>}
      <h3>Historical email verification</h3>
      <p>Starts with the email form in view. Includes direct signups. Partial paths remain in all observed actions.</p>
      <Table title="Historical verification funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={analysis.signup.map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      <p>{totals.verified} verified sessions · {paths.afterCheck} after a check · {paths.direct} direct · {paths.example} example · {paths.unknown} unclear</p>
      <h3>Code entry and city</h3>
      <p>{signupDetails.codeStarted} sessions started entering a code. {signupDetails.verifiedAfterCode} went on to a first verification.</p>
      <p>{signupDetails.cityKnown
        ? <>{signupDetails.withCity} of {signupDetails.cityKnown} verified sessions with field data included a job site city ({rate(signupDetails.withCity, signupDetails.cityKnown)}).</>
        : "No city completion data yet."} {totals.verified > signupDetails.cityKnown && <>{totals.verified - signupDetails.cityKnown} verified sessions have no field data.</>}</p>
      <h3>Job checks</h3><p>Starts on Home or Job check. Unchanged examples and local estimates skip the server.</p>
      <Table title="Session funnel" columns={["Step", "Eligible", "Reached", "Conversion", "Dropped off"]} rows={data.funnel.filter(row => POSTING_OPEN || !row.label.startsWith("Job posting") || row.reached > 0).map(row =>
        [row.label, row.eligible, row.reached, rate(row.reached, row.eligible), row.eligible - row.reached])} />
      <h3>All observed actions</h3><p className="staff-small">Share of all sessions with each action, including visits that began partway through a check.</p>
      <Table title="Observed steps" columns={["Action", "Sessions", "Share"]} rows={data.interactions.filter(row =>
        POSTING_OPEN || !row.label.startsWith("Job posting") || row.sessions > 0).map(row =>
        [row.label, row.sessions, rate(row.sessions, totals.sessions)])} /></Panel>
    <Panel title="Attribution and returning visits">
      <Table title="Attribution" columns={["Source", "Sessions", "Waitlist signups", "Verified sessions"]} rows={Object.entries(analysis.attribution).map(([name, row]) =>
        [({ ad: "Individual ad", campaign: "Campaign only", other: "Other identified", unknown: "Unknown" } as Record<string, string>)[name], row.sessions, outcome(row.waitlistJoined, row.sessions), outcome(row.verified, row.sessions)])} />
      <Table title="Recognized browsers" columns={["Visit", "Sessions", "Checks", "Waitlist signups", "Verified sessions"]} rows={[analysis.first, analysis.returning].map((row, i) =>
        [i ? "Returning" : "First observed", row.sessions, row.checks, outcome(row.waitlistJoined, row.sessions), row.verified])} />
      <Table title="Ad sets" columns={["Ad set", "Sessions", "Checks", "Waitlist signups", "Verified sessions"]} rows={analysis.bySet.map(row => [row.adset, row.sessions, row.checks, outcome(row.waitlistJoined, row.sessions), row.verified])} />
      <Table title="Ads by device" columns={["Ad", "Device", "Sessions", "Checks", "Waitlist signups", "Verified sessions"]} rows={analysis.adDevices.map(row => [row.ad, row.device, row.sessions, row.checks, outcome(row.waitlistJoined, row.sessions), row.verified])} />
    </Panel>
    <Panel title="Campaigns and ads"><p className="staff-small">Up to 50 groups by session count. Outcomes as a share of sessions. A new tagged ad starts a fresh session. Untagged navigation keeps the current visit.</p>
      <Table title="Campaign performance" columns={["Source / medium", "Campaign", "Ad", "Sessions", "Checks", "Waitlist signups", "Verified emails", "Jobs", "Video selected", "Video uploaded"]} rows={data.campaigns.map(row =>
        [row.source + " / " + row.medium, row.campaign, row.ad, row.sessions, outcome(row.checks, row.sessions), outcome(row.waitlistJoined, row.sessions), outcome(row.verified, row.sessions), outcome(row.jobs, row.sessions), outcome(row.videosSelected, row.sessions), outcome(row.videosUploaded, row.sessions)])} /></Panel>
    {!range && !data.truncated && <Panel title="Meta ad costs"><p className="staff-small">Temporary calculator only. Use custom dates to save spend. Leave qualified sessions blank without independent attribution.</p><AdCosts ads={data.metaAds} from={data.from} through={data.through} /></Panel>}
    <Panel title="Daily performance"><p className="staff-small">Each action counts on its {zone} date. Visits spanning midnight count once on each active day and once in the period total.</p>
      <Table title="Daily performance" columns={["Day (" + zone + ")", "Sessions", "Views", "Checks", "Waitlist signups", "Verified emails", "Jobs"]} rows={data.daily.map(row =>
        [row.date, row.sessions, row.views, outcome(row.checks, row.sessions), outcome(row.waitlistJoined, row.sessions), outcome(row.verified, row.sessions), outcome(row.jobs, row.sessions)])} /></Panel>
    <Panel title="Page engagement"><p className="staff-small">Active time totals foreground activity. Deep scroll counts sessions reaching at least 75% of the page.</p>
      <Table title="Page engagement" columns={["Page", "Views", "Sessions", "Active time", "Active / view", "Deep scroll"]} rows={data.pages.map(row =>
        [row.page, row.views, row.sessions, duration(row.activeSeconds), row.views ? duration(Math.round(row.activeSeconds / row.views)) : "—", outcome(row.deepScrolls, row.sessions)])} /></Panel>
    <Panel title="Clicks and devices"><Table title="Click targets" columns={["Page", "Target", "Clicks"]} rows={data.clicks.map(row => [row.page, row.target, row.count])} />
      <Table title="Device mix" columns={["Device", "Sessions", "Share", "Checks", "Waitlist signups", "Verified emails", "Jobs", "Video selected", "Video uploaded"]} rows={data.devices.map(row =>
        [row.device, row.sessions, rate(row.sessions, totals.sessions), outcome(row.checks, row.sessions), outcome(row.waitlistJoined, row.sessions), outcome(row.verified, row.sessions),
          outcome(row.jobs, row.sessions), outcome(row.videosSelected, row.sessions), outcome(row.videosUploaded, row.sessions)])} /></Panel>
    <Panel title="Click heatmap"><Heatmaps heatmaps={data.heatmaps} /></Panel>
    <Panel title="Visit playback"><Playback recordings={data.recordings} /></Panel>
  </>;
}

export function VisitReport() {
  const [days, setDays] = useState<VisitDayCount>(7);
  const [range, setRange] = useState<WindowInput>();
  const query = range ? new URLSearchParams({ ...range }).toString() : "days=" + days;
  const api = useAdminFetch();
  const report = useQuery({ queryKey: ["staff-measurement", api.currentUser?.uid, query], enabled: Boolean(api.currentUser),
    queryFn: () => api.get<VisitReportData>(`/api/admin/measurement?${query}`), staleTime: 60_000 });
  return <section className="staff-section visit-report" aria-label="Visit analytics">
    <div className="visit-heading"><h2>Visit analytics</h2><div className="visit-period" role="group" aria-label="Visit analytics window">
      {([1, 7, 30] as const).map(day => <button key={day} type="button" aria-pressed={!range && days === day} onClick={() => { setRange(undefined); setDays(day); }}>
        {day === 1 ? "Today" : `${day} days`}</button>)}</div></div>
    <StaffVisitTest post={api.post} />
    <RangePicker apply={setRange} />
    {report.isError ? <p role="alert">Visit analytics are unavailable. <button type="button" className="staff-text-button" onClick={() => void report.refetch()}>Try again</button></p>
      : report.data ? <VisitReportBody key={query} data={report.data} save={async entry => {
          const saved = await api.post("/api/admin/measurement/costs", { entry, range });
          if (saved) await report.refetch();
          return saved;
        }} saveBill={async bill => {
          const saved = await api.post("/api/admin/measurement/bills", { bill });
          if (saved) await report.refetch();
          return saved;
        }} /> : <p role="status">Loading visits…</p>}
  </section>;
}
