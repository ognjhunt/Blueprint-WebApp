import { expect, it } from "vitest";
import { jobOfferSummary } from "@/lib/jobOfferSummary";
import { sanitizeJobOfferRows } from "@/lib/jobOffers";
import { assessJob, statedState } from "@/lib/jobAssessment";
import type { PilotOfferStates } from "@/lib/pilotOffers";

function listing(states: PilotOfferStates, hour = 18) {
  const [row] = sanitizeJobOfferRows([{
    slug: "c-12345678901234567890", name: "Example", robots: ["arm"], pastWorkOfKind: 0,
    offer: { kinds: ["sorting"], limits: { maxKg: null, maxSide: null, minHours: null, states },
      terms: { sitePays: { kind: "by_robot", setUp: 200 }, fleet: [{ kind: "arm", rates: { hour } }],
        itemsPerHour: 60, siteProvides: [], afterPilot: "subscription" } },
  }]);
  return row;
}

it("uses the stated job location and leaves absent or ambiguous states blank", () => {
  const ohio = listing(["OH"]);
  const texas = listing(["TX"]);
  const state = statedState("Fold clean towels in Austin, Texas. Keep torn ones separate.");
  expect(jobOfferSummary([ohio, texas], state)).toMatchObject({ title: "1 provider lists service in Texas", rows: [texas] });
  expect(jobOfferSummary([ohio], state).title).toBe("No offers covering Texas yet");
  expect(jobOfferSummary([listing("all_us")], state).title).toContain("in Texas");
  for (const words of ["Fold clean towels.", "Fold towels in Texas or Ohio."]) {
    const area = statedState(words);
    expect(area).toBe("");
    expect(jobOfferSummary([], area).detail).not.toContain("Texas");
    expect(jobOfferSummary([ohio, texas], area).rows).toHaveLength(2);
  }
});

it("distinguishes unknown coverage and incomparable rates from verified limits", () => {
  const cap = { unit: "usd_robot_hour" as const, value: 18 };
  const unknown = listing("not_stated");
  const over = listing(["OH"], 19);
  expect(jobOfferSummary([over], "OH", cap).rows).toEqual([]);
  expect(jobOfferSummary([over, unknown], "OH", cap)).toMatchObject({ rows: [unknown], detail: expect.stringContaining("Coverage in Ohio is unknown") });
  expect(jobOfferSummary([listing(["OH"])], "OH", cap).detail).toContain("within your limit before setup");
  expect(jobOfferSummary([over], "OH", { unit: "usd_item", value: 1 }).detail).toContain("can’t be compared");
});

it("treats the listed speed as a peak and keeps secondary throughput goals", () => {
  const job = assessJob("Sort returns. We need 60 per hour.", "sorting", { priority: null, answer: "" }, {}, undefined, undefined, {
    kind: "sorting", goal: "quality", capability: null, question: null, target: { quote: "60 per hour", value: 60, period: "hour" },
    facts: { steps: ["Sort returns"], constraints: [], quantities: [], exceptions: [], bottlenecks: [], secondary: ["output"], future: [], retained: null },
  });
  expect(job.suggested).toEqual({ barrier: "pace", minimum: { unit: "good_units_hour", value: 60 } });
  expect(jobOfferSummary([listing("all_us")], "", undefined, job.targetPace).detail).toContain("Sustained output is unknown");
  expect(jobOfferSummary([listing("all_us")], "", undefined, 61).detail).toContain("fall short");
});

it("keeps the setup limit separate from operating rates", () => {
  const row = listing(["KY"]);
  const maximum = { value: 32, unit: "usd_robot_hour" as const };
  expect(jobOfferSummary([row], "KY", maximum, undefined, 199).rows).toEqual([]);
  expect(jobOfferSummary([row], "KY", maximum, undefined, 200).rows).toEqual([row]);
});
