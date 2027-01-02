import { expect, it } from "vitest";
import { JOB_EXAMPLES } from "../../client/src/lib/jobExamples";
import type { Preferences } from "../../client/src/lib/deploymentPreferences";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import type { SavedDecision } from "../../client/src/lib/opportunityReview";
import { WAITLIST_VERSION, type UpdateRequest } from "../../client/src/lib/taskUpdates";
import { preferencesSchema } from "../utils/deploymentPreferences";
import { demandCounter, visitConversions } from "../utils/ownershipDemand";

it("accepts management only with an explicit ownership choice", () => {
  for (const payment of ["buy", "finance"]) for (const management of ["fullshift", "team", "unsure"])
    expect(preferencesSchema.safeParse({ payment, management }).success).toBe(true);
  for (const patch of [{}, { payment: "service" }, { payment: "exploring" }, { payment: "buy", fromDescription: ["payment"] },
    { payment: "buy", fromDescription: ["management"] }, { payment: "buy", management: "other" }])
    expect(preferencesSchema.safeParse({ management: "fullshift", ...patch }).success).toBe(false);
});

it("takes a price only beside a yes or maybe, and outside work only from somebody who would own the robot", () => {
  const ok = (preferences: object) => preferencesSchema.safeParse(preferences).success;
  for (const answer of ["yes", "maybe"]) {
    expect(ok({ hire: answer, hireMonthly: 2000 }), answer).toBe(true);
    expect(ok({ payment: "finance", outsideWork: answer, outsideHours: 20, outsideRate: 24.5 }), answer).toBe(true);
  }
  expect(ok({ hire: "no" })).toBe(true);
  expect(ok({ hire: "yes", hireMonthly: 99.5 })).toBe(true);
  expect(ok({ payment: "buy", outsideWork: "no" })).toBe(true);
  for (const wrong of [{ hireMonthly: 2000 }, { hire: "no", hireMonthly: 2000 }, { hire: "yes", hireMonthly: 0 },
    { hire: "yes", hireMonthly: 1000001 }, { hire: "sure" }, { outsideWork: "yes" }, { payment: "exploring", outsideWork: "yes" },
    { payment: "buy", outsideWork: "yes", fromDescription: ["payment"] }, { payment: "buy", outsideHours: 20 }, { payment: "buy", outsideRate: 20 },
    { payment: "buy", outsideWork: "no", outsideHours: 20 }, { payment: "buy", outsideWork: "no", outsideRate: 20 },
    { payment: "buy", outsideWork: "yes", outsideHours: 169 }, { payment: "buy", outsideWork: "yes", outsideRate: 0 },
    { payment: "buy", outsideWork: "yes", outsideRate: 10001 }, { hire: "yes", fromDescription: ["hire"] }])
    expect(ok(wrong), JSON.stringify(wrong)).toBe(false);
});

it("adds up who would pay another business, for how much, and which owners would take outside work", () => {
  const counter = demandCounter();
  const request = (preferences?: Preferences, task = "Palletize crates."): UpdateRequest => ({ task, kind: "palletizing",
    source: "self", email: "private@example.test", consent: WAITLIST_VERSION, details: { preferences } });
  counter.add(request({ hire: "yes", hireMonthly: 2000 }));
  counter.add(request({ hire: "yes", hireMonthly: 300 }));
  counter.add(request({ hire: "maybe", hireMonthly: 500, payment: "buy", outsideWork: "yes", outsideHours: 20, outsideRate: 25 }));
  counter.add(request({ hire: "maybe", payment: "finance", outsideWork: "no" }));
  counter.add(request({ hire: "no", payment: "finance" }));
  counter.add(request());
  counter.add(request({ hire: "yes", hireMonthly: 9000 }, JOB_EXAMPLES[0].starter));
  const { jobs, examples } = counter.totals();
  expect(jobs.hire).toEqual({ yes: 2, maybe: 2, no: 1, blank: 1 });
  // A maybe is never counted as money somebody said they would pay.
  expect(jobs.hireMonthly).toEqual({ yes: { total: 2300, requests: 2 }, maybe: { total: 500, requests: 1 } });
  // Asked only of somebody who would buy or finance, so only they can have left it blank.
  expect(jobs.outsideWork).toEqual({ yes: 1, maybe: 0, no: 1, blank: 1 });
  expect(examples.hireMonthly).toEqual({ yes: { total: 9000, requests: 1 }, maybe: { total: 0, requests: 0 } });
});

it("separates untouched examples, staff exclusions, missing answers and per-field suggestions", () => {
  const counter = demandCounter();
  const request = (preferences?: Preferences): UpdateRequest => ({ task: "Palletize crates.", kind: "palletizing",
    source: "self", email: "private@example.test", consent: WAITLIST_VERSION, details: { preferences } });
  const qualified: SavedDecision = { stage: "qualified", reason: "confirmed", reviewedAt: 8,
    evidence: ["item", "recurring", "workflow", "volume"], responsibility: "confirmed", facility: "FS-0123456789abcdef",
    mechanism: "arm", gain: "plan", constraintsChecked: true, horizon: "now" };
  const managed = request({ payment: "finance", management: "fullshift", nextStep: "trial" });
  counter.add(managed, qualified);
  counter.add({ ...managed, task: "Stack buckets." }, qualified);
  counter.add(request({ payment: "finance", nextStep: "trial", fromDescription: ["payment"] }));
  counter.add(request({ payment: "buy", management: "team", nextStep: "trial", fromDescription: ["nextStep"] }));
  counter.add(request({ payment: "service", nextStep: "trial" }));
  counter.add(request());
  counter.add({ ...managed, task: JOB_EXAMPLES[0].starter });
  for (const reason of ["test", "duplicate", "outside", "example"] as const)
    counter.add(managed, { ...qualified, stage: "excluded", reason });
  expect(counter.totals()).toMatchObject({
    jobs: { requests: 6, payment: { buy: 1, finance: 2, service: 1, suggested: 1, blank: 1 },
      management: { fullshift: 2, team: 1, blank: 0 }, nextStep: { trial: 4, suggested: 1, blank: 1 },
      ownerTrials: 2, managedTrials: 2 },
    examples: { requests: 2, managedTrials: 2 }, excluded: 2,
    qualified: { facilities: 1, managed: 1, managedTrials: 1 },
  });
  expect(JSON.stringify(counter.totals())).not.toMatch(/FS-|private|crate|@/);
});

it("credits a later signup once per eligible measured visit and withholds incomplete rates", () => {
  let id = 0;
  const event = (name: MeasurementEvent["name"], extra: Partial<MeasurementEvent> = {}): MeasurementEvent =>
    ({ id: String(++id), at: id, analytics: true, marketing: false, replay: false, visitor: "v", session: "s", name, page: "home", ...extra });
  const home = event("page_view");
  const events = [home, home, event("check_completed"), event("check_completed"), event("waitlist_shown"), event("waitlist_joined"),
    event("waitlist_joined"), event("waitlist_joined", { session: "backwards" }), event("check_completed", { session: "backwards" }),
    event("check_completed", { visitor: "different" }), event("waitlist_joined", { session: "other" }),
    event("page_view", { session: "qa" }), event("check_completed", { session: "qa", internalTest: true }),
    event("check_completed", { session: "bot", origin: "automation" }), event("check_completed", { analytics: false }),
    event("check_completed", { session: "late", at: 100 })].reverse();
  expect(visitConversions({ events, truncated: false }, 1, 100)).toEqual({
    homeJoin: { eligible: 1, reached: 1 }, homeCheck: { eligible: 1, reached: 1 },
    checkJoin: { eligible: 3, reached: 1 }, formJoin: { eligible: 1, reached: 1 },
  });
  expect(visitConversions({ events, truncated: true }, 1, 100)).toBeNull();
});
