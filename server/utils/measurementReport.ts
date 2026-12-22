import {
  CLIENT_EVENTS, CLICK_TARGETS, DEVICES, MEASURE_PAGES, OUTCOMES,
  type MeasurementEvent, type MeasurePage,
} from "../../client/src/lib/measurementContract";
import type { VisitOutcomes, VisitReportData } from "../../client/src/types/measurementReport";

const DAY = 86400000;
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
const names = new Set<string>([...CLIENT_EVENTS, ...OUTCOMES]);
const pages: Record<MeasurePage, string> = { home: "Home", post: "Job check", jobs: "Jobs", companies: "Companies", questions: "Questions", beta: "Beta" };
const label = (name: string) => name.replaceAll("_", " ");
const tag = (value: unknown, fallback: string) => typeof value === "string" && /^[a-z0-9_-]{1,64}$/.test(value) ? value : fallback;
const empty = (): VisitOutcomes => ({ sessions: 0, videosSelected: 0, videosUploaded: 0, checks: 0, verified: 0, jobs: 0 });
function addSession(group: VisitOutcomes, seen: Set<string>) {
  group.sessions++;
  if (seen.has("video_selected")) group.videosSelected++;
  if (seen.has("video_uploaded")) group.videosUploaded++;
  if (seen.has("check_completed")) group.checks++;
  if (seen.has("email_verified")) group.verified++;
  if (seen.has("job_posted")) group.jobs++;
}

const stages = [
  ["Started a check", "check_started", -1],
  ["Check completed", "check_completed", 0],
  ["Result shown", "check_result", 1],
  ["Requested an email", "email_requested", 2],
  ["Verified email", "email_verified", 3],
  ["Job posting started", "post_started", 2],
  ["Job posting completed", "job_posted", 5],
] as const;

const interactions = [
  ["job_typing", "Typed a job description"], ["video_selected", "Selected a video"], ["video_uploaded", "Uploaded a video"],
  ["check_clicked", "Pressed check"], ["check_started", "Check started"], ["check_failed", "Check failed"],
  ["check_completed", "Check completed"], ["check_result", "Saw the result"], ["email_started", "Started an email signup"],
  ["email_requested", "Requested an email"], ["email_verified", "Verified email"], ["post_started", "Job posting started"],
  ["job_posted", "Job posting completed"],
] as const;

function summarizeFunnel(report: VisitReportData, events: MeasurementEvent[]) {
  const positions: number[] = [];
  stages.forEach(([, name, parent], i) => {
    const from = parent === -1 ? 0 : positions[parent] + 1;
    const eligible = parent === -1 || positions[parent] >= 0;
    positions[i] = eligible ? events.findIndex((event, j) => j >= from && event.name === name) : -1;
    if (eligible) report.funnel[i].eligible++;
    if (positions[i] >= 0) report.funnel[i].reached++;
  });
}

function summarizeFindings(report: VisitReportData) {
  if (!report.totals.sessions) return ["No consenting visits were observed in this window."];
  const latest = report.daily[report.daily.length - 1];
  const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
  const result = [`So far today, we observed ${count(latest.sessions, "session")}, ${count(latest.checks, "completed check")} and ${count(latest.verified, "verified email")}.`];
  const comparable = [...report.typingFunnel, ...report.funnel.slice(0, 5)].filter(row => row.eligible >= 20);
  if (!comparable.length || report.truncated) {
    result.push(report.truncated ? "The partial sample limits comparisons." : "Interpret small counts cautiously. A drop-off comparison needs at least 20 eligible sessions per step.");
  } else {
    const [step] = comparable.sort((a, b) => (a.reached / a.eligible) - (b.reached / b.eligible));
    if (step.eligible === step.reached) {
      result.push("Every eligible session reached the next step among check and email steps with at least 20 eligible sessions.");
      return result;
    }
    result.push(`Largest observed drop-off among measured check and email steps with 20 or more eligible sessions: ${step.label.toLowerCase()} (${step.eligible - step.reached} of ${step.eligible} did not reach this step).`);
  }
  return result;
}

export function buildMeasurementReport({ events, truncated, days, now }: {
  events: readonly MeasurementEvent[]; truncated: boolean; days: number; now: number;
}): VisitReportData {
  const length = days === 1 || days === 30 ? days : 7;
  const start = Math.floor(now / DAY) * DAY - (length - 1) * DAY;
  const report: VisitReportData = {
    from: date(start), through: date(now), truncated,
    totals: { ...empty(), visitors: 0, returning: 0, bounced: 0, views: 0, activeSeconds: 0 },
    daily: Array.from({ length }, (_, i) => ({ date: date(start + i * DAY), views: 0, ...empty() })),
    funnel: stages.map(([name]) => ({ label: name, eligible: 0, reached: 0 })),
    typingFunnel: [{ label: "Typed a description after opening Home or Job check", eligible: 0, reached: 0 },
      { label: "Pressed check after typing", eligible: 0, reached: 0 }],
    metaAds: [],
    interactions: interactions.map(([, title]) => ({ label: title, sessions: 0 })),
    campaigns: [], clicks: [], devices: [], pages: [], heatmaps: [], recordings: [], findings: [],
  };
  const sessions = new Map<string, MeasurementEvent[]>();
  const visitors = new Map<string, { sessions: Set<string>; returning: boolean }>();
  const duplicates = new Set<string>();
  const sorted = events.filter(e => e?.analytics === true && e.at >= start && e.at <= now && e.visitor && e.session &&
    MEASURE_PAGES.includes(e.page) && names.has(e.name)).sort((a, b) => a.at - b.at);
  for (const event of sorted) {
    const key = JSON.stringify([event.visitor, event.session]);
    const eventKey = JSON.stringify([key, event.id]);
    if (duplicates.has(eventKey)) continue;
    duplicates.add(eventKey);
    const session = sessions.get(key) ?? [];
    session.push(event);
    sessions.set(key, session);
    const visitor = visitors.get(event.visitor!) ?? { sessions: new Set<string>(), returning: false };
    visitor.sessions.add(key);
    visitor.returning ||= event.returning === true;
    visitors.set(event.visitor!, visitor);
  }
  const campaigns = new Map<string, VisitReportData["campaigns"][number]>();
  const pageRows = new Map<MeasurePage, { views: number; sessions: number; activeMs: number; deepScrolls: number }>();
  const devices = new Map<string, VisitOutcomes>();
  const ads = new Map<string, VisitOutcomes>();
  const clicks = new Map<string, VisitReportData["clicks"][number]>();
  const maps = new Map<string, number[]>();
  let allActiveMs = 0;
  for (const session of sessions.values()) {
    const first = session[0];
    const seen = new Set(session.map(e => e.name));
    // One session can contribute to more than one UTC day. Deduplicate each
    // step per active day while counting the session only once for the window.
    const byDay = new Map<number, Set<string>>();
    const touched = new Set<MeasurePage>();
    const deep = new Set<MeasurePage>();
    let views = 0, activeMs = 0;
    for (const e of session) {
      const index = Math.floor((e.at - start) / DAY);
      const steps = byDay.get(index) ?? new Set<string>();
      steps.add(e.name);
      byDay.set(index, steps);
      if (e.name === "page_view") report.daily[index].views++;
      const row = pageRows.get(e.page) ?? { views: 0, sessions: 0, activeMs: 0, deepScrolls: 0 };
      if (!touched.has(e.page)) { row.sessions++; touched.add(e.page); }
      if (e.name === "page_view") { row.views++; views++; }
      if (e.name === "active_time" && Number.isFinite(e.activeMs)) {
        const amount = Math.max(0, Math.min(e.activeMs!, 60_000));
        row.activeMs += amount; activeMs += amount;
      }
      if (e.name === "scroll" && e.depth! >= 75 && e.depth! <= 100 && !deep.has(e.page)) {
        row.deepScrolls++; deep.add(e.page);
      }
      if (e.name === "click") {
        const target = e.target && CLICK_TARGETS.includes(e.target) ? label(e.target) : "Other control";
        const key = e.page + ":" + target;
        const click = clicks.get(key) ?? { page: pages[e.page], target, count: 0 };
        click.count++; clicks.set(key, click);
        if (e.replay === true && [e.x, e.y].every(n => Number.isInteger(n) && n! >= 0 && n! < 20)) {
          // Combine 4 × 4 source cells into a coarse 5 × 5 document heatmap.
          const cells = maps.get(e.page) ?? Array<number>(25).fill(0);
          cells[Math.floor(e.y! / 4) * 5 + Math.floor(e.x! / 4)]++;
          maps.set(e.page, cells);
        }
      }
      pageRows.set(e.page, row);
    }
    for (const [index, steps] of byDay) addSession(report.daily[index], steps);
    addSession(report.totals, seen);
    allActiveMs += activeMs;
    report.totals.views += views;
    if (views === 1 && activeMs < 10_000 && [...seen].every(name => ["page_view", "active_time", "scroll"].includes(name))) report.totals.bounced++;
    const deviceEvent = session.find(e => e.device && DEVICES.includes(e.device));
    const device = deviceEvent?.device ?? "Unknown";
    const deviceRow = devices.get(device) ?? empty();
    addSession(deviceRow, seen);
    devices.set(device, deviceRow);
    const tags = first.tags;
    const source = tag(tags?.source, "Unattributed"), medium = tag(tags?.medium, "—");
    const campaign = tag(tags?.campaign, "Untagged"), ad = tag(tags?.ad, "—");
    const key = JSON.stringify([source, medium, campaign, ad]);
    const row = campaigns.get(key) ?? { source, medium, campaign, ad, ...empty() };
    addSession(row, seen);
    campaigns.set(key, row);
    if (/^[0-9]{1,32}$/.test(ad) && ["meta", "facebook", "instagram", "fb", "ig", "an", "msg", "messenger"].includes(source)) {
      const adRow = ads.get(ad) ?? empty();
      addSession(adRow, seen);
      ads.set(ad, adRow);
    }
    summarizeFunnel(report, session);
    const opened = session.findIndex(e => e.name === "page_view" && (e.page === "home" || e.page === "post"));
    if (opened !== -1) {
      report.typingFunnel[0].eligible++;
      const typed = session.findIndex((e, i) => i >= opened && e.name === "job_typing");
      if (typed !== -1) {
        report.typingFunnel[0].reached++;
        report.typingFunnel[1].eligible++;
        if (session.some((e, i) => i >= typed && e.name === "check_clicked")) report.typingFunnel[1].reached++;
      }
    }
    interactions.forEach(([name], i) => { if (seen.has(name)) report.interactions[i].sessions++; });
    const shared = session.filter(e => e.replay === true && e.name !== "active_time");
    if (shared.length) {
      report.recordings.push({ shortened: shared.length > 60, steps: shared.slice(0, 60).map(e => ({
        second: Math.floor((e.at - shared[0].at) / 1000), page: pages[e.page], action: label(e.name) +
          (e.name === "click" && e.target && CLICK_TARGETS.includes(e.target) ? " · " + label(e.target) : ""),
      })) });
      if (report.recordings.length > 8) report.recordings.shift();
    }
  }
  report.totals.visitors = visitors.size;
  report.totals.returning = [...visitors.values()].filter(v => v.returning || v.sessions.size > 1).length;
  report.totals.activeSeconds = Math.round(allActiveMs / 1000);
  report.campaigns = [...campaigns.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 50);
  report.pages = [...pageRows].map(([page, r]) => ({ page: pages[page], sessions: r.sessions, views: r.views,
    activeSeconds: Math.round(r.activeMs / 1000), deepScrolls: r.deepScrolls })).sort((a,b) => b.views - a.views);
  report.clicks = [...clicks.values()].sort((a, b) => b.count - a.count);
  report.metaAds = [...ads].map(([ad, values]) => ({ ad, ...values })).sort((a, b) => b.sessions - a.sessions).slice(0, 50);
  report.devices = [...devices].map(([device, values]) => ({ device, ...values })).sort((a, b) => b.sessions - a.sessions);
  report.heatmaps = [...maps].map(([page, cells]) => ({ page: pages[page as MeasurePage], cells }));
  report.recordings.reverse();
  report.findings = summarizeFindings(report);
  return report;
}
