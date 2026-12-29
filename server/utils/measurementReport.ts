import { adJourneySummary } from "./adJourney";
import { metaAd, paidVisits, sortTraffic } from "./visitTraffic";
import { campaignLanding } from "../../client/src/lib/paidSource";
import { wallTime, type ReportWindow } from "../../client/src/lib/reportWindow";
import {
  CLIENT_EVENTS, CLICK_TARGETS, DEVICES, MEASURE_PAGES, OUTCOMES,
  type MeasurementEvent, type MeasurePage,
} from "../../client/src/lib/measurementContract";
import type { AdEntry, PlaceRow, VisitOutcomes, VisitReportData } from "../../client/src/types/measurementReport";

const DAY = 86400000;
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
const names = new Set<string>([...CLIENT_EVENTS, ...OUTCOMES]);
const pages: Record<MeasurePage, string> = { home: "Home", post: "Job check", jobs: "Jobs", companies: "Companies", questions: "Questions", beta: "Beta" };
const label = (name: string) => name.replaceAll("_", " ");
const tag = (value: unknown, fallback: string) => typeof value === "string" && /^[a-z0-9_-]{1,64}$/.test(value) ? value : fallback;
const empty = (): VisitOutcomes => ({ sessions: 0, videosSelected: 0, videosUploaded: 0, checks: 0, waitlistJoined: 0, verified: 0, jobs: 0 });
function addSession(group: VisitOutcomes, seen: Set<string>) {
  group.sessions++;
  if (seen.has("video_selected")) group.videosSelected++;
  if (seen.has("video_uploaded")) group.videosUploaded++;
  if (seen.has("check_completed")) group.checks++;
  if (seen.has("waitlist_joined")) group.waitlistJoined++;
  if (seen.has("email_verified")) group.verified++;
  if (seen.has("job_posted")) group.jobs++;
}

const stages = [
  ["Requested a check", "check_clicked", -1],
  ["Started a check", "check_started", 0],
  ["Check completed", "check_completed", 1],
  ["Result received", "check_result", 2],
  ["Result in view", "result_visible", 3],
  ["Job posting started", "post_started", 3],
  ["Job posting completed", "job_posted", 5],
] as const;
const signupStages = [
  ["Form in view", "signup_shown"], ["Started typing", "email_started"],
  ["First request", "email_requested"], ["Verified in order", "email_verified"],
] as const;
const interactions = [
  ["example_preview", "Untouched example preview"], ["example_edited", "Customized example"],
  ["signup_shown", "Signup form in view"], ["signup_opened", "Expanded signup form"],
  ["verification_started", "Started entering a code"], ["verification_retry", "Retried code request"], ["verification_failed", "Verification unsuccessful"],
  ["validation_failed", "Form validation problem"], ["check_local", "Local estimate only"],
  ["result_visible", "Result in view"],
  ["job_typing", "Typed a job description"], ["video_selected", "Selected a video"], ["video_uploaded", "Uploaded a video"],
  ["check_clicked", "Pressed check"], ["check_started", "Check started"], ["check_failed", "Check failed"],
  ["check_completed", "Check completed"], ["check_result", "Received the result"], ["email_started", "Started an email signup"],
  ["waitlist_shown", "Waitlist form in view"], ["waitlist_joined", "Joined the waitlist"], ["email_requested", "Requested an email"],
  ["email_verified", "Verified email"], ["post_started", "Job posting started"],
  ["job_posted", "Job posting completed"],
] as const;

// Include an exposure once per browser, and only credit an outcome observed
// later in the same session. Never infer assignment to an experiment.
const exposures: [string, (e: MeasurementEvent) => boolean][] = [
  ["Home · all", e => e.name === "page_view" && e.page === "home"],
  ["Home · campaign", e => e.name === "page_view" && e.page === "home" && campaignLanding(e.tags)],
  ["Result in view", e => e.name === "result_visible" && e.page === "post"],
];

function signupPath(events: MeasurementEvent[], outcome: number): keyof VisitReportData["analysis"]["paths"] {
  const before = events.slice(0, outcome);
  const path = before.reverse().find(e => ["result_signup", "direct_signup", "example_signup"].includes(e.name));
  if (path?.name === "direct_signup") return "direct";
  if (path?.name === "example_signup") return "example";
  return path?.name === "result_signup" || before.some(e => e.name === "check_result") ? "afterCheck" : "unknown";
}

function summarizeFunnel(report: VisitReportData, events: MeasurementEvent[]) {
  const opened = events.findIndex(e => e.name === "page_view" && (e.page === "home" || e.page === "post"));
  const positions: number[] = [];
  stages.forEach(([, name, parent], i) => {
    const prior = parent === -1 ? opened : positions[parent];
    positions[i] = prior < 0 ? -1 : events.findIndex((event, j) => j > prior && event.name === name);
    // The public example and local-only paths deliberately skip server work.
    // Keep an unexplained missing start in the denominator.
    const bypass = name === "check_started" && positions[i] < 0 &&
      events.some((e, j) => j > prior && (e.name === "example_preview" || e.name === "check_local"));
    if (prior >= 0 && !bypass) report.funnel[i].eligible++;
    if (positions[i] >= 0) report.funnel[i].reached++;
  });
  // The signup route is independent of check eligibility. Include partial observations
  // in the outcome totals even when an earlier step is outside the observed window.
  const offered = events.findIndex(e => e.name === "signup_shown");
  let prior = offered;
  if (offered >= 0) {
    for (let i = 1; i < signupStages.length; i++) {
      const row = report.analysis.signup[i - 1];
      row.eligible++;
      prior = events.findIndex((event, j) => j > prior && event.name === signupStages[i][1]);
      if (prior < 0) break;
      row.reached++;
    }
  }
  const waitlistOffered = events.findIndex(e => e.name === "waitlist_shown");
  const joined = events.findIndex(e => e.name === "waitlist_joined");
  if (waitlistOffered >= 0) {
    const [step] = report.analysis.waitlistSignup;
    step.eligible++;
    if (events.some((e, i) => i > waitlistOffered && e.name === "waitlist_joined")) step.reached++;
  }
  if (joined >= 0) {
    const details = report.analysis.waitlistDetails;
    if (typeof events[joined].cityProvided === "boolean") {
      details.cityKnown++;
      if (events[joined].cityProvided) details.withCity++;
    }
    report.analysis.waitlistPaths[signupPath(events, joined)]++;
  }
  const details = report.analysis.signupDetails;
  const started = events.findIndex(e => e.name === "verification_started");
  if (started >= 0) {
    details.codeStarted++;
    if (events.some((e, i) => i > started && e.name === "email_verified")) details.verifiedAfterCode++;
  }
  const verified = events.findIndex(e => e.name === "email_verified");
  if (verified >= 0) {
    // Earlier releases didn't record this field. Keep those sessions unknown.
    if (typeof events[verified].cityProvided === "boolean") {
      details.cityKnown++;
      if (events[verified].cityProvided) details.withCity++;
    }
    report.analysis.paths[signupPath(events, verified)]++;
  }
}

function summarizeFindings(report: VisitReportData) {
  if (!report.totals.sessions) {
    const { internal, automated } = report.traffic;
    return [internal.sessions || automated.sessions
      ? `No likely human visits in this window. ${automated.sessions} suspected automated and ${internal.sessions} internal sessions were left out.`
      : "No consenting visits were observed in this window."];
  }
  const latest = report.daily[report.daily.length - 1];
  const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
  const result = [`On ${latest.date}, we observed ${count(latest.sessions, "likely human session")}, ${count(latest.checks, "completed check")}, ${count(latest.waitlistJoined, "waitlist signup")} and ${count(latest.verified, "verified email")}.`];
  // Describing a job, requesting a check and starting an optional signup are
  // choices. Direct signups, for example, can succeed without a check.
  const comparable = [...report.funnel.slice(1, 5), ...report.analysis.waitlistSignup, ...report.analysis.signup.slice(1)].filter(row => row.eligible >= 20);
  if (!comparable.length || report.truncated) {
    result.push(report.truncated ? "The partial sample limits comparisons." : "Interpret small counts cautiously. A drop-off comparison needs at least 20 eligible sessions per step.");
  } else {
    const [step] = comparable.sort((a, b) => (a.reached / a.eligible) - (b.reached / b.eligible));
    if (step.eligible === step.reached) {
      result.push("Every eligible session reached the next step among check and signup steps with at least 20 eligible sessions.");
      return result;
    }
    result.push(`Largest observed drop-off among measured check and signup steps with 20 or more eligible sessions: ${step.label.toLowerCase()} (${step.eligible - step.reached} of ${step.eligible} did not reach this step).`);
  }
  return result;
}

// All visit-based rates use the same consent, deduplication and traffic rules.
export function measuredSessions(events: readonly MeasurementEvent[], start: number, end: number) {
  const sessions = new Map<string, MeasurementEvent[]>();
  const duplicates = new Set<string>();
  const sorted = events.filter(e => e?.analytics === true && e.at >= start && e.at < end && e.visitor && e.session &&
    MEASURE_PAGES.includes(e.page) && names.has(e.name)).sort((a, b) => a.at - b.at);
  for (const event of sorted) {
    const key = JSON.stringify([event.visitor, event.session]);
    const eventKey = JSON.stringify([key, event.id]);
    if (duplicates.has(eventKey)) continue;
    duplicates.add(eventKey);
    const session = sessions.get(key) ?? [];
    session.push(event);
    sessions.set(key, session);
  }
  return sortTraffic(sessions.values());
}

/** `results` are Meta's own ad results for exactly this window, where staff have entered them. */
export function buildMeasurementReport({ events, truncated, days, now, range, results }: {
  events: readonly MeasurementEvent[]; truncated: boolean; days: number; now: number; range?: ReportWindow;
  results?: readonly AdEntry[];
}): VisitReportData {
  const zone = range?.zone ?? "UTC";
  const start = range?.start ?? Math.floor(now / DAY) * DAY - (days === 1 ? 0 : days === 30 ? 29 : 6) * DAY;
  const end = range?.end ?? now + 1;
  const dayOf = (at: number) => wallTime(at, zone).slice(0, 10);
  const firstDay = Date.parse(dayOf(start));
  const length = (Date.parse(dayOf(end - 1)) - firstDay) / DAY + 1;
  const report: VisitReportData = {
    from: dayOf(start), through: dayOf(end - 1), truncated, range,
    analysis: { excluded: 0, signupDetails: { cityKnown: 0, withCity: 0, codeStarted: 0, verifiedAfterCode: 0 },
      waitlistDetails: { cityKnown: 0, withCity: 0 },
      baselines: exposures.map(([label]) => ({ label, browsers: 0, waitlistJoined: 0, verified: 0 })),
      paths: { afterCheck: 0, direct: 0, example: 0, unknown: 0 },
      waitlistPaths: { afterCheck: 0, direct: 0, example: 0, unknown: 0 },
      attribution: { ad: empty(), campaign: empty(), other: empty(), unknown: empty() },
      signup: signupStages.slice(1).map(([label]) => ({ label, eligible: 0, reached: 0 })),
      waitlistSignup: [{ label: "Joined after seeing the form", eligible: 0, reached: 0 }],
      first: empty(), returning: empty(), bySet: [], adDevices: [] },
    totals: { ...empty(), visitors: 0, returning: 0, bounced: 0, views: 0, activeSeconds: 0 },
    daily: Array.from({ length }, (_, i) => ({ date: date(firstDay + i * DAY), views: 0, ...empty() })),
    funnel: stages.map(([name]) => ({ label: name, eligible: 0, reached: 0 })),
    typingFunnel: [{ label: "Typed a description after opening Home or Job check", eligible: 0, reached: 0 },
      { label: "Pressed check after typing", eligible: 0, reached: 0 }],
    metaAds: [],
    interactions: interactions.map(([, title]) => ({ label: title, sessions: 0 })),
    campaigns: [], clicks: [], devices: [], pages: [], heatmaps: [], recordings: [], findings: [],
    traffic: { human: 0, internal: { sessions: 0, reasons: [] }, automated: { sessions: 0, reasons: [], adTagged: 0 } },
    places: [], placesKnown: 0, paid: { schedule: null, rows: [] },
  };
  const visitors = new Map<string, { sessions: Set<string>; returning: boolean }>();
  const baselineVisitors = exposures.map(() => new Map<string, { waitlistJoined: boolean; verified: boolean }>());
  const campaigns = new Map<string, VisitReportData["campaigns"][number]>();
  const pageRows = new Map<MeasurePage, { views: number; sessions: number; activeMs: number; deepScrolls: number }>();
  const devices = new Map<string, VisitOutcomes>();
  const journeys = adJourneySummary();
  const ads = new Map<string, VisitOutcomes>();
  const clicks = new Map<string, VisitReportData["clicks"][number]>();
  const maps = new Map<string, number[]>();
  let allActiveMs = 0;
  const sets = new Map<string, VisitOutcomes>();
  const adDevices = new Map<string, VisitReportData["analysis"]["adDevices"][number]>();
  const { human, traffic } = measuredSessions(events, start, end);
  report.traffic = traffic;
  report.analysis.excluded = traffic.internal.sessions;
  report.paid = paidVisits(human, results);
  const places = new Map<string, PlaceRow>();
  for (const session of human) {
    const first = session[0];
    const visitor = visitors.get(first.visitor!) ?? { sessions: new Set<string>(), returning: false };
    visitor.sessions.add(first.session!);
    visitor.returning ||= first.returning === true;
    visitors.set(first.visitor!, visitor);
    const seen = new Set(session.map(e => e.name));
    // One session can contribute to more than one calendar day. Deduplicate each
    // step per active day while counting the session only once for the window.
    const byDay = new Map<number, Set<string>>();
    const touched = new Set<MeasurePage>();
    const deep = new Set<MeasurePage>();
    let views = 0, activeMs = 0;
    for (const e of session) {
      const index = (Date.parse(dayOf(e.at)) - firstDay) / DAY;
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
    const place = session.find(e => e.place?.country || e.place?.region || e.place?.city)?.place;
    if (place) report.placesKnown++;
    const [country, region, city] = [place?.country, place?.region, place?.city].map(part => part?.slice(0, 64) || "Unknown");
    const placeKey = JSON.stringify([country, region, city]);
    const placeRow = places.get(placeKey) ?? { country, region, city, ...empty() };
    addSession(placeRow, seen);
    places.set(placeKey, placeRow);
    const tags = first.tags;
    const source = tag(tags?.source, "Unattributed"), medium = tag(tags?.medium, "—");
    const campaign = tag(tags?.campaign, "Untagged"), ad = tag(tags?.ad, "—");
    const key = JSON.stringify([source, medium, campaign, ad]);
    const row = campaigns.get(key) ?? { source, medium, campaign, ad, ...empty() };
    addSession(row, seen);
    campaigns.set(key, row);
    const hasAd = !!metaAd(tags);
    const bucket = hasAd ? "ad" : campaign !== "Untagged" ? "campaign" : tags?.source || tags?.ref ? "other" : "unknown";
    addSession(report.analysis.attribution[bucket], seen);
    addSession(first.returning ? report.analysis.returning : report.analysis.first, seen);
    if (tags?.adset && /^[0-9]{6,25}$/.test(tags.adset)) {
      const group = sets.get(tags.adset) ?? empty();
      addSession(group, seen);
      sets.set(tags.adset, group);
    }
    if (hasAd) {
      journeys.add(ad, source, session, seen);
      const deviceKey = ad + "/" + device;
      const combined = adDevices.get(deviceKey) ?? { ad, device, ...empty() };
      addSession(combined, seen);
      adDevices.set(deviceKey, combined);
      const adRow = ads.get(ad) ?? empty();
      addSession(adRow, seen);
      ads.set(ad, adRow);
    }
    exposures.forEach(([, eligible], index) => {
      const exposure = session.findIndex(eligible);
      if (exposure < 0) return;
      const browsers = baselineVisitors[index];
      const browser = browsers.get(first.visitor!) ?? { waitlistJoined: false, verified: false };
      browser.waitlistJoined ||= session.some((e, j) => j > exposure && e.name === "waitlist_joined");
      browser.verified ||= session.some((e, j) => j > exposure && e.name === "email_verified");
      browsers.set(first.visitor!, browser);
    });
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
  report.analysis.baselines.forEach((item, i) => {
    item.browsers = baselineVisitors[i].size;
    const browsers = [...baselineVisitors[i].values()];
    item.waitlistJoined = browsers.filter(row => row.waitlistJoined).length;
    item.verified = browsers.filter(row => row.verified).length;
  });
  report.analysis.journey = journeys.result();
  report.analysis.bySet = [...sets].map(([adset, values]) => ({ adset, ...values })).slice(0, 50);
  report.analysis.adDevices = [...adDevices.values()].slice(0, 150);
  report.places = [...places.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 50);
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
