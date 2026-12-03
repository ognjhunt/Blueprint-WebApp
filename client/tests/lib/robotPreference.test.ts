/**
 * The kind of robot a site wants (owner, 2026-12-01, "lets go with your recs"; `client/src/lib/robotPreference.ts`): the
 * closed list a form or route may send, the fit rule against an offer's robots, and the words companies read.
 */
import { describe, expect, it } from "vitest";
import { ROBOT_KINDS } from "@/lib/robotKinds";
import { ROBOT_KINDS as PROFILE_ROBOT_KINDS, ROBOT_KIND_LABELS as PROFILE_LABELS } from "@/lib/companyProfiles";
import { ROBOT_KIND_LABELS } from "@/lib/robotKinds";
import { offerMeetsRobotPreference, parseRobotPreference, robotPreferenceOf, robotsWantedFact } from "@/lib/robotPreference";
import { pilotOfferFit, type PilotFitJob } from "@/lib/pilotOfferFit";
import { cardKeyFacts, fitSummary, robotsWantedRow, type FitSummaryRow } from "@/lib/companyJobPage";
import { pilotUnknownLine, type PilotOfferBody } from "@/lib/pilotOffers";

const OFFER: PilotOfferBody = {
  kinds: ["palletizing"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
};
const JOB: PilotFitJob = { kind: "palletizing", taskFamily: "Palletizing", facts: null, usState: "TX" };

describe("the preference a site may send", () => {
  it("is the companies' own list of robot kinds, unchanged where companies read it", () => {
    expect(PROFILE_ROBOT_KINDS).toBe(ROBOT_KINDS);
    expect(PROFILE_LABELS).toBe(ROBOT_KIND_LABELS);
  });

  it("takes known kinds, each once, in the form's order; an empty list is any kind", () => {
    expect(parseRobotPreference(["humanoid_wheeled"])).toEqual(["humanoid_wheeled"]);
    expect(parseRobotPreference(["other", "cobot", "arm"])).toEqual(["arm", "cobot", "other"]);
    expect(parseRobotPreference([])).toEqual([]);
    expect(parseRobotPreference([...ROBOT_KINDS])).toEqual([...ROBOT_KINDS]);
  });

  it.each([
    ["a kind not in the list", ["bipedal"]],
    ["a kind twice", ["arm", "arm"]],
    ["a label", ["Humanoid on wheels"]],
    ["a word", "arm"],
    ["nothing", undefined],
    ["null", null],
    ["an object", { arm: true }],
    ["a number", [3]],
  ])("refuses %s", (_case, value) => {
    expect(parseRobotPreference(value)).toBeNull();
  });

  it("reads a job's stored choice, keeping only known kinds; none is any kind", () => {
    expect(robotPreferenceOf({ robot_kinds_wanted: ["humanoid", "bogus", "arm"] })).toEqual(["arm", "humanoid"]);
    expect(robotPreferenceOf({})).toEqual([]);
    expect(robotPreferenceOf(null)).toEqual([]);
  });
});

describe("an offer fits a job with a preference unless it lists only other kinds", () => {
  const fit = (robotKinds: PilotFitJob["robotKinds"], offerRobots: Parameters<typeof pilotOfferFit>[2]) =>
    pilotOfferFit(OFFER, { ...JOB, ...(robotKinds ? { robotKinds } : {}) }, offerRobots);

  it("leaves a job without a preference exactly as before, whatever robots the offer uses", () => {
    for (const robots of [[], ["arm"], ["humanoid_wheeled", "mobile"]] as const)
      for (const wanted of [undefined, []] as const) expect(fit(wanted, robots)).toEqual({ fits: true, unknown: [], why: null });
  });

  it("fits when the offer uses one of the kinds the site wants", () => {
    expect(fit(["humanoid_wheeled"], ["humanoid_wheeled"])).toEqual({ fits: true, unknown: [], why: null });
    expect(fit(["arm", "cobot"], ["mobile", "cobot"])).toEqual({ fits: true, unknown: [], why: null });
  });

  it("does not fit when the offer uses none of them, and says why", () => {
    expect(fit(["humanoid_wheeled"], ["humanoid"])).toEqual({ fits: false, unknown: [], why: "robot" });
    expect(fit(["arm"], ["mobile_arm", "cobot"])).toMatchObject({ fits: false, why: "robot" });
  });

  it("an offer that names no robot is unknown on robots: it still fits, flagged (owner, 2026-12-02)", () => {
    expect(fit(["humanoid_wheeled"], [])).toEqual({ fits: true, unknown: ["robot"], why: null });
    expect(offerMeetsRobotPreference(undefined, ["arm"])).toBe("unknown");
    expect(offerMeetsRobotPreference([], ["arm"])).toBe("unknown");
    expect(offerMeetsRobotPreference(undefined, [])).toBe("yes");
    expect(offerMeetsRobotPreference(["arm"], ["arm"])).toBe("yes");
    expect(offerMeetsRobotPreference(["cobot"], ["arm"])).toBe("no");
    expect(pilotUnknownLine("robot", OFFER)).toBe("Robots not listed.");
  });
  it("an offer that names no robot is still ruled out by a stated fact that cannot fit", () => {
    expect(pilotOfferFit(OFFER, { ...JOB, usState: "TX", robotKinds: ["arm"], kind: "transport", taskFamily: "Transport" }, []))
      .toMatchObject({ fits: false, why: "job_type", unknown: ["robot"] });
  });

  it("is never left open: a preference adds nothing to what the fit could not check", () => {
    expect(pilotOfferFit(OFFER, { ...JOB, usState: null, robotKinds: ["arm"] }, ["arm"])).toEqual({ fits: true, unknown: ["region"], why: null });
  });
});

describe("companies read it with the site's answers, only when it is set", () => {
  it("says one kind as \"Robot wanted\" and several as \"Robots wanted\", in the form's order", () => {
    expect(robotsWantedFact(["humanoid_wheeled"])).toEqual({ label: "Robot wanted", value: "Humanoid on wheels" });
    expect(robotsWantedFact(["cobot", "arm"])).toEqual({ label: "Robots wanted", value: "Fixed robot arm, Collaborative arm (cobot)" });
    expect(robotsWantedFact(["other"])).toEqual({ label: "Robot wanted", value: "Other kind of robot" });
    for (const none of [[], undefined, null, ["bogus"]]) expect(robotsWantedFact(none)).toBeNull();
  });

  it("is an At a glance row only when the site chose", () => {
    expect(robotsWantedRow(["humanoid_wheeled"])).toEqual({ key: "robots", label: "Robot wanted", value: "Humanoid on wheels", state: "stated" });
    expect(robotsWantedRow([])).toBeNull();
  });

  it("is on the card after its three facts whenever the site chose, and not counted among them", () => {
    const facts = { weight: "5_15kg", perHour: "60_300", hours: "two_shifts", size: "under_30cm", updatedAtIso: "2026-12-01T00:00:00.000Z" };
    const rows: FitSummaryRow[] = fitSummary(facts, "Palletizing", null);
    const without = cardKeyFacts(rows);
    expect(without).toHaveLength(3);
    expect(without.some(fact => fact.kind === "robots")).toBe(false);
    const withRobots = cardKeyFacts([...rows, robotsWantedRow(["humanoid_wheeled"])!]);
    expect(withRobots.slice(0, 3)).toEqual(without);
    expect(withRobots[3]).toEqual({ label: "Robot wanted", value: "Humanoid on wheels", kind: "robots" });
    // With no other answer, the robots alone.
    expect(cardKeyFacts([robotsWantedRow(["arm", "cobot"])!])).toEqual([{ label: "Robots wanted",
      value: "Fixed robot arm, Collaborative arm (cobot)", kind: "robots" }]);
  });
});
