import { describe, expect, it } from "vitest";
import { pilotOfferFit, type PilotFitJob } from "@/lib/pilotOfferFit";
import type { PilotOfferBody } from "@/lib/pilotOffers";
import type { PastWorkEntry } from "@/lib/companyProfiles";
import { ROBOT_KINDS, type RobotKind } from "@/lib/robotKinds";
import { VISIT_CHECKS_HEADING, WHY_IT_FITS_HEADING, fitLinesFor, fitPassedFacts, sanitizeFitLines, type FitReader } from "@/lib/offerFitLines";

const OFFER: PilotOfferBody = {
  kinds: ["palletizing"],
  limits: { maxKg: 25, maxSide: "30_60cm", minHours: "one_shift", states: ["TX"], minRate: "60_300" },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "per_task" },
};
const facts = (answers: Record<string, unknown>) => ({ ...answers, updatedAtIso: "2026-12-09T00:00:00.000Z" }) as PilotFitJob["facts"];
/** Every fact the rule reads, stated and fitting; the weight and the hours read from the site's own words. */
const JOB: PilotFitJob = { kind: "palletizing", taskFamily: "Palletizing", usState: "TX", robotKinds: ["humanoid"],
  facts: facts({ maxLoadedWeightKg: "20", size: "under_30cm", hours: "two_shifts", perHour: "60_300",
    fromDescription: { maxLoadedWeightKg: "cases up to 20 kg", hours: "two shifts a day" } }) };
const ROBOTS: RobotKind[] = ["arm", "humanoid"];
const SHOWN = "We stack cases up to 20 kg onto pallets, two shifts a day.";

function lines(reader: FitReader, job: PilotFitJob = JOB, offer: PilotOfferBody = OFFER, extra: { shownWords?: string;
  pastWork?: PastWorkEntry[]; pastWorkPublic?: boolean; offerRobots?: RobotKind[] } = {}) {
  const offerRobots = extra.offerRobots ?? ROBOTS;
  return fitLinesFor({ reader, offer, job, offerRobots, fit: pilotOfferFit(offer, job, offerRobots),
    ...(reader === "company" ? { shownWords: extra.shownWords ?? SHOWN } : {}),
    ...(extra.pastWork ? { pastWork: extra.pastWork } : {}), ...(extra.pastWorkPublic !== undefined ? { pastWorkPublic: extra.pastWorkPublic } : {}) });
}
/** The job with none of the four limits answered. */
const OPEN_JOB: PilotFitJob = { ...JOB, facts: facts({}) };

describe("why an offer fits, and what to check on the visit", () => {
  it("names its two headings", () => {
    expect(WHY_IT_FITS_HEADING).toBe("Why it fits");
    expect(VISIT_CHECKS_HEADING).toBe("What to check on the visit");
  });

  it("gives the site every line of the table, byte for byte, with its own words where the job holds them", () => {
    expect(lines("site")).toEqual({ why: [
      "They take jobs like yours: palletizing.",
      "They take up to 25 kg. You said: “cases up to 20 kg”",
      "They take items up to 60 cm (2 ft) on the longest side. You answered: under 30 cm (1 ft).",
      "They take jobs that run at least one shift a day. You said: “two shifts a day”",
      "They work in Texas, where your job is.",
      "They take jobs done at least 60 times an hour. You answered: 60 to 300 times an hour.",
      "They use a humanoid, a kind of robot you asked for.",
    ], checks: [] });
  });

  it("names only the job's own kind, not the offer's other kinds", () => {
    const offer: PilotOfferBody = { ...OFFER, kinds: ["transport", "palletizing", "other"] };
    const job: PilotFitJob = { ...JOB, kind: "transport", taskFamily: "Transport" };
    expect(lines("site", job, offer).why[0]).toBe("They take jobs like yours: moving things between places.");
    expect(lines("company", job, offer).why[0]).toBe("Your offer takes jobs like this one: moving things between places.");
  });

  it("gives the company every line of the table, byte for byte, quoting the site only where its screened text holds the words", () => {
    expect(lines("company")).toEqual({ why: [
      "Your offer takes jobs like this one: palletizing.",
      "Your offer takes up to 25 kg. The site said: “cases up to 20 kg”",
      "Your offer takes items up to 60 cm (2 ft) on the longest side. The site answered: under 30 cm (1 ft).",
      "Your offer takes jobs that run at least one shift a day. The site said: “two shifts a day”",
      "Your offer covers Texas, where this job is.",
      "Your offer takes jobs done at least 60 times an hour. The site answered: 60 to 300 times an hour.",
      "Your offer uses a humanoid, a kind of robot the site asked for.",
    ], checks: [] });
  });

  it("gives the company the answer's label, never the words, when the screened text it reads does not hold them", () => {
    const read = lines("company", JOB, OFFER, { shownWords: "We stack cartons onto pallets." })!;
    expect(read.why).toContain("Your offer takes up to 25 kg. The site answered: 20 kg.");
    expect(read.why).toContain("Your offer takes jobs that run at least one shift a day. The site answered: two shifts.");
    expect(JSON.stringify(read)).not.toContain("“");
    // Screening not done yet: an empty text, so no quote at all.
    expect(JSON.stringify(lines("company", JOB, OFFER, { shownWords: "" }))).not.toContain("“");
  });

  it("gives no line for a limit the offer does not have", () => {
    const offer: PilotOfferBody = { ...OFFER, limits: { ...OFFER.limits, maxSide: null } };
    const site = lines("site", JOB, offer)!;
    expect(site.why.some(line => /items|cm/.test(line))).toBe(false);
    expect(site.checks).toEqual([]);
    expect(fitPassedFacts(offer, JOB, ROBOTS, pilotOfferFit(offer, JOB, ROBOTS))).not.toContain("size");
  });

  it("gives a check, and no line in why, for a limit the job does not say", () => {
    const job: PilotFitJob = { ...JOB, facts: facts({ size: "under_30cm", hours: "two_shifts", perHour: "60_300", weight: "unsure" }) };
    const site = lines("site", job)!;
    expect(site.why.some(line => /kg/.test(line))).toBe(false);
    // A stored "Not sure" is said as not sure (fix wave 2, F5).
    expect(site.checks).toEqual(["The weight of the heaviest item: they take up to 25 kg, and you said you are not sure."]);
    expect(lines("company", job)!.checks).toEqual(["The weight of the heaviest item: your offer takes up to 25 kg, and the site said it is not sure."]);
    const { weight: _unsure, ...unanswered } = job.facts as Record<string, unknown>;
    expect(lines("site", { ...job, facts: facts(unanswered) })!.checks)
      .toEqual(["The weight of the heaviest item: they take up to 25 kg, and your job does not say."]);
  });

  it("gives each check of the table, byte for byte, for both readers", () => {
    const offer: PilotOfferBody = { ...OFFER, terms: { ...OFFER.terms, siteProvides: ["floor_space", "power", "wifi", "a_person"] } };
    const job: PilotFitJob = { ...OPEN_JOB, facts: facts({ floorSpace: "under_parking_space", power: "wall_outlet", network: "unsure" }) };
    expect(lines("site", job, offer)!.checks).toEqual([
      "The weight of the heaviest item: they take up to 25 kg, and your job does not say.",
      "The size of the largest item: they take items up to 60 cm (2 ft) on the longest side, and your job does not say.",
      "How many hours a day the job runs: they take jobs that run at least one shift a day, and your job does not say.",
      "How often the job is done: they take jobs done at least 60 times an hour, and your job does not say.",
      "Floor space: they ask you to provide it, and you said: less than a parking space.",
      "Wi-Fi: they ask you to provide it.",
    ]);
    expect(lines("company", job, offer)!.checks).toEqual([
      "The weight of the heaviest item: your offer takes up to 25 kg, and the site has not said.",
      "The size of the largest item: your offer takes items up to 60 cm (2 ft) on the longest side, and the site has not said.",
      "How many hours a day the job runs: your offer takes jobs that run at least one shift a day, and the site has not said.",
      "How often the job is done: your offer takes jobs done at least 60 times an hour, and the site has not said.",
      "Floor space: your offer asks the site for it, and the site said: less than a parking space.",
      "Wi-Fi: your offer asks the site for it, and the site has not said it has it.",
    ]);
  });

  it("says what the site said of a weight range only partly under the limit, never that the job does not say", () => {
    const job: PilotFitJob = { ...JOB, facts: facts({ weight: "15_30kg", size: "under_30cm", hours: "two_shifts", perHour: "60_300" }) };
    expect(pilotOfferFit(OFFER, job, ROBOTS)).toMatchObject({ fits: true, weightPartly: true });
    const site = lines("site", job)!, company = lines("company", job)!;
    expect(site.checks).toEqual(["The weight of the heaviest item: they take up to 25 kg, and you said 15 to 30 kg (33 to 66 lb)."]);
    expect(company.checks).toEqual(["The weight of the heaviest item: your offer takes up to 25 kg, and the site said 15 to 30 kg (33 to 66 lb)."]);
    expect(JSON.stringify([site, company])).not.toMatch(/does not say|has not said/);
  });

  it("says a rate given per minute in its own unit, beside the offer's hourly limit", () => {
    const job: PilotFitJob = { ...JOB, facts: facts({ maxLoadedWeightKg: "20", size: "under_30cm", hours: "two_shifts", peakPerMinute: "3" }) };
    expect(lines("site", job)!.why).toContain("They take jobs done at least 60 times an hour. You answered: at the busiest, 3 items a minute.");
    const one: PilotFitJob = { ...JOB, facts: facts({ maxLoadedWeightKg: "20", size: "under_30cm", hours: "two_shifts", peakPerMinute: "1" }) };
    expect(lines("company", one)!.why).toContain("Your offer takes jobs done at least 60 times an hour. The site answered: at the busiest, 1 item a minute.");
  });

  it("names every kind of robot in lower case with its article", () => {
    const said = ROBOT_KINDS.map(kind => lines("site", { ...JOB, robotKinds: [kind] }, OFFER, { offerRobots: [kind] })!.why.at(-1));
    expect(said).toEqual([
      "They use a fixed robot arm, a kind of robot you asked for.",
      "They use a collaborative arm (cobot), a kind of robot you asked for.",
      "They use an arm on a mobile base, a kind of robot you asked for.",
      "They use a mobile robot (AMR), a kind of robot you asked for.",
      "They use an autonomous forklift, a kind of robot you asked for.",
      "They use a humanoid, a kind of robot you asked for.",
      "They use a humanoid on wheels, a kind of robot you asked for.",
      "They use a four-legged robot, a kind of robot you asked for.",
      "They use a cleaning robot, a kind of robot you asked for.",
      "They use a gantry robot, a kind of robot you asked for.",
      "They use a robot of another kind, a kind of robot you asked for.",
    ]);
  });

  it("asks to check the power when the site is not sure of it, and not when it has an outlet", () => {
    const offer: PilotOfferBody = { ...OFFER, terms: { ...OFFER.terms, siteProvides: ["power"] } };
    const withPower = (power: string): PilotFitJob => ({ ...JOB, facts: facts({ ...JOB.facts, power }) });
    expect(lines("site", withPower("unsure"), offer)!.checks).toEqual(["Power: they ask you to provide it."]);
    expect(lines("company", withPower("unsure"), offer)!.checks)
      .toEqual(["Power: your offer asks the site for it, and the site has not said it has it."]);
    expect(lines("site", withPower("wall_outlet"), offer)!.checks).toEqual([]);
    expect(lines("site", withPower("none_near"), offer)!.checks).toEqual(["Power: they ask you to provide it, and you said you do not have it."]);
    expect(lines("company", withPower("none_near"), offer)!.checks)
      .toEqual(["Power: your offer asks the site for it, and the site said it does not have it."]);
  });

  it("says \"does not have it\" only for an answer of none, and the site's own answer for every other answer short of it", () => {
    const offer: PilotOfferBody = { ...OFFER, terms: { ...OFFER.terms, siteProvides: ["floor_space", "power", "wifi"] } };
    const withSpace = (answers: Record<string, string>): PilotFitJob =>
      ({ ...JOB, facts: facts({ ...JOB.facts, floorSpace: "more", power: "wall_outlet", network: "wifi_open", ...answers }) });
    const cases: [Record<string, string>, string, string][] = [
      [{ floorSpace: "under_parking_space" }, "Floor space: they ask you to provide it, and you said: less than a parking space.",
        "Floor space: your offer asks the site for it, and the site said: less than a parking space."],
      [{ power: "none_near" }, "Power: they ask you to provide it, and you said you do not have it.",
        "Power: your offer asks the site for it, and the site said it does not have it."],
      [{ network: "none" }, "Wi-Fi: they ask you to provide it, and you said you do not have it.",
        "Wi-Fi: your offer asks the site for it, and the site said it does not have it."],
      [{ network: "wired_only" }, "Wi-Fi: they ask you to provide it, and you said: wired only.",
        "Wi-Fi: your offer asks the site for it, and the site said: wired only."],
    ];
    for (const [answers, site, company] of cases) {
      expect(lines("site", withSpace(answers), offer)!.checks).toEqual([site]);
      expect(lines("company", withSpace(answers), offer)!.checks).toEqual([company]);
    }
  });

  it("says a stored \"Not sure\" as not sure, never as not said (final2-review, Minor 1)", () => {
    const unsure: PilotFitJob = { ...JOB, facts: facts({ maxLoadedWeightKg: "20", size: "under_30cm", hours: "unsure", perHour: "60_300" }) };
    expect(lines("company", unsure)!.checks)
      .toEqual(["How many hours a day the job runs: your offer takes jobs that run at least one shift a day, and the site said it is not sure."]);
    expect(lines("site", unsure)!.checks)
      .toEqual(["How many hours a day the job runs: they take jobs that run at least one shift a day, and you said you are not sure."]);
    // A weight range of "Not sure" and a rate of "Not sure" read the same way; no answer at all still reads as not said.
    const more: PilotFitJob = { ...JOB, facts: facts({ weight: "unsure", size: "under_30cm", hours: "two_shifts", perHour: "unsure" }) };
    expect(lines("company", more)!.checks).toEqual([
      "The weight of the heaviest item: your offer takes up to 25 kg, and the site said it is not sure.",
      "How often the job is done: your offer takes jobs done at least 60 times an hour, and the site said it is not sure."]);
    expect(lines("company", OPEN_JOB)!.checks[0]).toBe("The weight of the heaviest item: your offer takes up to 25 kg, and the site has not said.");
    expect(lines("site", OPEN_JOB)!.checks[0]).toBe("The weight of the heaviest item: they take up to 25 kg, and your job does not say.");
    // The lines about things the offer asks the site for are unchanged.
    const offer: PilotOfferBody = { ...OFFER, terms: { ...OFFER.terms, siteProvides: ["power"] } };
    expect(lines("company", { ...JOB, facts: facts({ ...JOB.facts, power: "unsure" }) }, offer)!.checks)
      .toEqual(["Power: your offer asks the site for it, and the site has not said it has it."]);
  });

  describe("an older job listed as its card only (final2-review, Important 3)", () => {
    // As `pilotFitJobOf` reads a card: its kind alone, no answers, no state.
    const CARD: PilotFitJob = { kind: null, taskFamily: "Palletizing", facts: null, usState: null, card: true };
    const offer: PilotOfferBody = { ...OFFER, terms: { ...OFFER.terms, siteProvides: ["floor_space", "power", "wifi"] } };
    it("has no visit checks, and only the kind of job as why it fits", () => {
      expect(lines("company", CARD, offer)).toEqual({ why: ["Your offer takes jobs like this one: palletizing."], checks: [] });
      expect(lines("site", CARD, offer)).toEqual({ why: ["They take jobs like yours: palletizing."], checks: [] });
      for (const reader of ["company", "site"] as const)
        expect(JSON.stringify(lines(reader, CARD, offer))).not.toMatch(/has not said|does not say|not sure/);
    });
    it("is null with no line left", () => {
      expect(lines("company", { ...CARD, taskFamily: "" }, offer)).toBeNull();
      expect(lines("site", { ...CARD, taskFamily: "" }, offer)).toBeNull();
    });
  });

  it("is null when the offer does not fit, or when there is nothing to show", () => {
    const job: PilotFitJob = { ...JOB, usState: "CA" };
    expect(lines("site", job)).toBeNull();
    expect(lines("company", job)).toBeNull();
    const fit = { fits: false, unknown: [], why: "region" as const };
    expect(fitPassedFacts(OFFER, job, ROBOTS, fit)).toEqual([]);
    // Nothing said, no state, any robot, no limit: nothing to show.
    const bare: PilotOfferBody = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
      terms: OFFER.terms };
    expect(lines("site", { kind: null, taskFamily: "", facts: null, usState: null }, bare)).toBeNull();
  });

  it("reads the robot only when the site asked for a kind and the offer has one, and the place only when the job has a state", () => {
    const anyKind = lines("site", { ...JOB, robotKinds: [] })!;
    expect(anyKind.why.some(line => line.startsWith("They use"))).toBe(false);
    const noRobots = lines("site", JOB, OFFER, { offerRobots: [] })!;
    expect(noRobots.why.some(line => line.startsWith("They use"))).toBe(false);
    const noState = lines("site", { ...JOB, usState: null })!;
    expect(noState.why.some(line => line.startsWith("They work in"))).toBe(false);
  });

  describe("the company's own past work", () => {
    const WORK: PastWorkEntry[] = [
      { kind: "palletizing", robot: "arm", year: 2023, line: "Stacked cases at a bakery", url: null },
      { kind: "palletizing", robot: "humanoid", year: 2025, line: "Palletized drinks at a bottler", url: null },
      { kind: "laundry_folding", robot: "humanoid", year: 2026, line: "Folded towels for a hotel", url: null },
    ];
    it("is the newest entry of the job's kind, for the site, only where its past work is public", () => {
      expect(lines("site", JOB, OFFER, { pastWork: WORK, pastWorkPublic: true })!.pastWork)
        .toBe("They say they have done this before: “Palletized drinks at a bottler” (2025). Their own claim; Blueprint has not checked it.");
      expect(lines("site", JOB, OFFER, { pastWork: WORK, pastWorkPublic: false })).not.toHaveProperty("pastWork");
      expect(lines("site", JOB, OFFER, { pastWork: WORK })).not.toHaveProperty("pastWork");
    });
    it("is none for an entry of another kind, and never for the company", () => {
      expect(lines("site", JOB, OFFER, { pastWork: WORK.slice(2), pastWorkPublic: true })).not.toHaveProperty("pastWork");
      expect(lines("company", JOB, OFFER, { pastWork: WORK, pastWorkPublic: true })).not.toHaveProperty("pastWork");
    });
  });

  it("never ranks, scores or counts", () => {
    const offer: PilotOfferBody = { ...OFFER, limits: { ...OFFER.limits, states: ["TX", "OK", "NM", "LA", "AR"] },
      terms: { ...OFFER.terms, siteProvides: ["power", "wifi"] } };
    const all = [lines("site", JOB, offer), lines("company", JOB, offer), lines("site", OPEN_JOB, offer), lines("company", OPEN_JOB, offer),
      lines("site", JOB, offer, { pastWork: [{ kind: "palletizing", robot: "arm", year: 2024, line: "Stacked cases", url: null }],
        pastWorkPublic: true })];
    const strings = all.flatMap(read => [...read!.why, ...read!.checks, ...(read!.pastWork ? [read!.pastWork] : [])]);
    expect(strings.length).toBeGreaterThan(10);
    for (const text of strings) expect(text).not.toMatch(/\b(best|score|rank)\b|%|\d+ of \d+/i);
  });
});

describe("what a page accepts of the lines", () => {
  it("keeps strings only, at most 8 of each, and nothing for an empty object", () => {
    expect(sanitizeFitLines({ why: ["One.", 2, null, "Two."], checks: ["Three."] })).toEqual({ why: ["One.", "Two."], checks: ["Three."] });
    const many = Array.from({ length: 12 }, (_, at) => `Line ${at}.`);
    expect(sanitizeFitLines({ why: many, checks: many })).toEqual({ why: many.slice(0, 8), checks: many.slice(0, 8) });
    expect(sanitizeFitLines({ why: ["x".repeat(401), "Kept."], checks: [] })).toEqual({ why: ["Kept."], checks: [] });
    expect(sanitizeFitLines({ why: [], checks: [], pastWork: "Their claim." })).toEqual({ why: [], checks: [], pastWork: "Their claim." });
    expect(sanitizeFitLines({})).toBeUndefined();
    expect(sanitizeFitLines({ why: [], checks: [] })).toBeUndefined();
    for (const raw of [null, undefined, "why", 3, []]) expect(sanitizeFitLines(raw)).toBeUndefined();
  });
});
