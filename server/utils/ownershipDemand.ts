import type { DemandCounts, DemandReport, WaitlistDemand } from "../../client/src/types/ownershipDemand";
import { prefersOwnership } from "../../client/src/lib/deploymentPreferences";
import { isUntouchedExample } from "../../client/src/lib/jobExamples";
import { jobKindLabel } from "../../client/src/lib/jobDetailKinds";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { opportunityDecision, type SavedDecision } from "../../client/src/lib/opportunityReview";
import type { UpdateRequest } from "../../client/src/lib/taskUpdates";
import { measuredSessions } from "./measurementReport";

const empty = (): DemandCounts => ({
  requests: 0,
  payment: { buy: 0, finance: 0, service: 0, flexible: 0, exploring: 0, suggested: 0, blank: 0 },
  nextStep: { trial: 0, proof: 0, proposal: 0, discuss: 0, alerts: 0, suggested: 0, blank: 0 },
  management: { fullshift: 0, team: 0, unsure: 0, blank: 0 },
  hire: { yes: 0, maybe: 0, no: 0, blank: 0 }, hireMonthly: { yes: { total: 0, requests: 0 }, maybe: { total: 0, requests: 0 } },
  outsideWork: { yes: 0, maybe: 0, no: 0, blank: 0 },
  ownerTrials: 0, managedTrials: 0,
});

// One current saved request per job. Never retain a list of answers or join them to visits.
// Only staff-reviewed facility IDs can support a distinct count across several jobs.
export function demandCounter() {
  const jobs = empty(), examples = empty();
  const facilities = new Set<string>(), managed = new Set<string>(), managedTrials = new Set<string>();
  let excluded = 0;
  function add(request: UpdateRequest, review?: SavedDecision | null) {
    if (review?.reason === "test") return;
    if (review?.stage === "excluded" && review.reason !== "example") { excluded++; return; }
    const example = review?.reason === "example" || isUntouchedExample(request.task) || request.task === jobKindLabel(request.kind);
    const row = example ? examples : jobs;
    const p = request.details?.preferences;
    const payment = p?.fromDescription?.includes("payment") ? "suggested" : p?.payment ?? "blank";
    const next = p?.fromDescription?.includes("nextStep") ? "suggested" : p?.nextStep ?? "blank";
    row.requests++;
    row.payment[payment]++;
    row.nextStep[next]++;
    const owner = prefersOwnership(payment);
    const wantsManagement = owner && p?.management === "fullshift";
    if (owner) row.management[p?.management ?? "blank"]++;
    if (owner) row.outsideWork[p?.outsideWork ?? "blank"]++;
    row.hire[p?.hire ?? "blank"]++;
    if (p?.hireMonthly && (p.hire === "yes" || p.hire === "maybe")) {
      row.hireMonthly[p.hire].total += p.hireMonthly;
      row.hireMonthly[p.hire].requests++;
    }
    if (owner && next === "trial") row.ownerTrials++;
    if (wantsManagement && next === "trial") row.managedTrials++;

    if (example || !review) return;
    const { reviewedAt, ...decision } = review;
    const result = opportunityDecision.safeParse(decision);
    if (!result.success || !result.data.facility || !["qualified", "ready"].includes(result.data.stage)) return;
    const id = result.data.facility;
    facilities.add(id);
    if (wantsManagement) managed.add(id);
    if (wantsManagement && next === "trial") managedTrials.add(id);
  }
  function totals(): WaitlistDemand {
    return { jobs, examples, excluded, qualified: {
      facilities: facilities.size, managed: managed.size, managedTrials: managedTrials.size,
    } };
  }
  return { add, totals };
}

// Require a later event within the same visit. Raw job attempts and saved
// requests count different things, so dividing the site-wide totals is unsafe.
export function visitConversions(sample: { events: readonly MeasurementEvent[]; truncated: boolean },
  start: number, end: number): DemandReport["visits"] {
  if (sample.truncated) return null;
  const { human } = measuredSessions(sample.events, start, end);
  function step(first: (event: MeasurementEvent) => boolean, outcome: "check_completed" | "waitlist_joined") {
    let eligible = 0, reached = 0;
    for (const session of human) {
      const entry = session.find(first);
      if (!entry) continue;
      eligible++;
      if (session.some(e => e.at > entry.at && e.name === outcome)) reached++;
    }
    return { eligible, reached };
  }
  const home = (e: MeasurementEvent) => e.page === "home" && e.name === "page_view";
  return {
    homeCheck: step(home, "check_completed"),
    homeJoin: step(home, "waitlist_joined"),
    checkJoin: step(e => e.name === "check_completed", "waitlist_joined"),
    formJoin: step(e => e.name === "waitlist_shown", "waitlist_joined"),
  };
}
