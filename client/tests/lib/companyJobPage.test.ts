import { describe, expect, it } from "vitest";
import { VISIT_MUST_CONFIRM, answerSpeedInWords, cardKeyFacts, fitRowsHoldSiteAnswers, jobDatesRow, fitRowMarks, fitRowValue, fitRowsShown, fitSummary, jobHeadline, jobSummaryFileName,
  postedOnInWords, publicJobKind, rateInWords, sharedOnInWords, simulationDownloadLabel, summaryLineTitle, visitMustConfirm, type FitSummaryRow } from "@/lib/companyJobPage";
import { READER_JOB_KINDS } from "@/lib/jobFacts";

/**
 * What the company's page for one job leads with (owner, 2026-11-23): a title from the job's facts, the facts as fixed
 * fields with "Not stated" where the site skipped one, and what a first visit must confirm for this kind of job.
 */
const headline = (kind: Parameters<typeof jobHeadline>[0]["kind"], object: string | null, extra: Partial<Parameters<typeof jobHeadline>[0]> = {}) =>
  jobHeadline({ kind, object, actions: [], taskFamily: "Other", fallback: "Automation job", ...extra });

describe("the job's title", () => {
  it("says what is done to what, from the video reading", () => {
    expect(headline("other", "cake batter", { actions: ["scraping", "scooping"] })).toBe("Scrape and scoop cake batter");
    expect(headline("palletizing", "cartons", { taskFamily: "Palletizing" })).toBe("Stack cartons on pallets");
    expect(headline("palletizing", "cartons", { taskFamily: "Depalletizing" })).toBe("Take cartons off pallets");
    expect(headline("machine_tending", "metal blanks")).toBe("Load and unload metal blanks at a machine");
    expect(headline("transport", "linen carts")).toBe("Carry linen carts between places");
    expect(headline("transport", null)).toBe("Go between places");
    expect(headline("pick_and_place", "jars")).toBe("Pick and place jars");
    expect(headline("pick_and_place", "jars", { taskFamily: "Case packing" })).toBe("Pack jars into cases");
  });

  // Stress test, 2026-11-27: "Unload the cartons from the back of the truck." was titled "Stack carton of motor oil on
  // pallets", because the reading's kind was palletizing. Which way a pallet job goes is the site's own words, never
  // the reading's kind alone.
  it("says a pallet job's direction only from the site's words", () => {
    expect(headline("palletizing", "cartons", { taskFamily: "Palletizing" })).toBe("Stack cartons on pallets");
    expect(headline("palletizing", "cartons", { taskFamily: "Depalletizing" })).toBe("Take cartons off pallets");
    expect(headline("palletizing", "cartons")).toBe("Automation job: cartons");
    expect(headline("palletizing", "pallets", { taskFamily: "Pallet handling", fallback: "Handle pallets" }))
      .toBe("Handle pallets: pallets");
    // An unloading job is titled by its own verb, whatever kind the reading gives.
    for (const kind of ["palletizing", "pick_and_place", "transport", null] as const)
      expect(headline(kind, "carton of motor oil", { taskFamily: "Unloading", fallback: "Unload items" }), String(kind))
        .toBe("Unload carton of motor oil");
    expect(headline("palletizing", null, { taskFamily: "Unloading", fallback: "Unload items" })).toBe("Unload items");
  });

  it("keeps the category title until a reading names the job, and never makes up a task", () => {
    expect(headline(null, null)).toBe("Automation job");
    expect(headline(null, "towels", { fallback: "Move materials" })).toBe("Move materials: towels");
    expect(headline("pick_and_place", null, { fallback: "Move materials" })).toBe("Move materials");
    // An action outside the reader's closed list is not a verb.
    expect(headline("other", "towels", { actions: ["teleporting"] })).toBe("Automation job: towels");
  });

  // C-6 (owner-approved): a job is titled by its summary line's action and item; since C2-2 (owner-approved 2026-11-30) a
  // job of any kind, when its brief's title is not cleared (`server/utils/companyJobTitle.ts`, tested there).
  it("names a job by its summary's action and item", () => {
    expect(summaryLineTitle({ action: "fold", item: "bath  towels", from: null, to: "shelf" })).toBe("Fold bath towels");
  });
});

describe("the fit summary", () => {
  const reading = { kind: "pick_and_place" as const, object: "cartons", others: ["totes"] };

  it("lists each question the site was asked, saying which it skipped or was not sure of", () => {
    const rows = fitSummary({ weight: "5_15kg", hours: "unsure", updatedAtIso: "" }, "Other", reading, new Set(["perHour"]));
    expect(rows.map(row => [row.label, row.value, row.state, row.estimateBelow ?? false])).toEqual([
      ["Object", "cartons (the video suggests totes too)", "from_video", false],
      ["Weight", "5 to 15 kg (11 to 33 lb)", "stated", false],
      ["Size, longest side", null, "not_stated", false],
      ["Times an hour", null, "not_stated", true],
      ["Hours a day", null, "unsure", false],
      // The five business questions (owner, 2026-12-07 and 2026-12-08) are rows like the others: named as not stated when skipped.
      ["When", null, "not_stated", false],
      ["Approval", null, "not_stated", false],
      ["Who you're talking to", null, "not_stated", false],
      ["People on the job", null, "not_stated", false],
      // Hours a week and where else (design 2026-12-14) the same way.
      ["Hours a week", null, "not_stated", false],
      ["Site's rough budget", null, "not_stated", false],
      ["Where else", null, "not_stated", false],
    ]);
  });

  it("asks the same questions the site's page asked, and adds any other answer the site gave", () => {
    const rows = fitSummary({ route: "floors", weight: "under_5kg", updatedAtIso: "" }, "Other", { kind: "transport", object: null, others: [] });
    expect(rows.map(row => row.key)).toEqual(["route", "routeObstacles", "perHour", "hours", "timing", "funding", "deciderRole", "peopleOnJob", "hoursPerWeek", "budget", "elsewhere", "weight"]);
    const answered = fitSummary({ route: "floors", timing: "asap", funding: "unsure", updatedAtIso: "" }, "Other", { kind: "transport", object: null, others: [] });
    expect(answered.map(row => row.key)).toEqual(["route", "routeObstacles", "perHour", "hours", "timing", "funding", "deciderRole", "peopleOnJob",
      "hoursPerWeek", "budget", "elsewhere"]);
    expect(answered.map(row => row.state).slice(4)).toEqual(["stated", "unsure", "not_stated", "not_stated", "not_stated", "not_stated", "not_stated"]);
  });

  // Owner, 2026-12-02: a heaviest item read from the description (typed weight) answers the kind's "Weight", and a rate
  // read as times an hour answers a kind's items-a-minute question: neither is also named as not stated.
  it("reads a fact asked in two ways in the way the site answered it, never also as not stated", () => {
    const facts = { maxLoadedWeightKg: "30lb", perHour: "60_300", fromDescription: { maxLoadedWeightKg: "each up to 30 lb", perHour: "about 200 an hour" },
      updatedAtIso: "" };
    const general = fitSummary(facts, "", null);
    expect(general.map(row => [row.key, row.state]).slice(0, 4)).toEqual([["maxLoadedWeightKg", "stated"], ["size", "not_stated"],
      ["perHour", "stated"], ["hours", "not_stated"]]);
    const pallet = fitSummary(facts, "Palletizing", null);
    expect(pallet.map(row => row.key).slice(0, 4)).toEqual(["maxLoadedWeightKg", "perHour", "palletPattern", "hours"]);
    expect(pallet.find(row => row.key === "maxLoadedWeightKg")?.value).toBe("30 lb (about 14 kg)");
  });

  it("says the rate and the hours in the title's meta only when the site gave them", () => {
    expect(rateInWords({ perHour: "60_300", hours: "two_shifts", updatedAtIso: "" })).toEqual(["60 to 300 times an hour", "Two shifts"]);
    expect(rateInWords({ perHour: "unsure", updatedAtIso: "" })).toEqual([]);
    expect(rateInWords(null)).toEqual([]);
  });
});

describe("At a glance as the page and the job summary show it", () => {
  const rows: FitSummaryRow[] = [
    { key: "object", label: "Object", value: "cartons", state: "from_video" },
    { key: "brief:weight", label: "Weight", value: "about 9 kg", state: "from_video", source: "video_estimate" },
    { key: "brief:what", label: "What", value: "“blue cartons”", state: "stated", source: "site_sentence" },
    { key: "perHour", label: "Times an hour", value: null, state: "not_stated", estimateBelow: true },
    { key: "hours", label: "Hours a day", value: null, state: "unsure" },
    { key: "size", label: "Size", value: null, state: "not_stated" },
  ];

  it("says each row's value and its marks, and names the skipped questions apart", () => {
    expect(rows.map(row => `${fitRowValue(row)}${fitRowMarks(row).join("")}`)).toEqual([
      "cartons (from the video)", "about 9 kg (estimated from the video)", "“blue cartons” (the site's words)",
      "Not stated · Blueprint's estimate is below", "Not sure", "Not stated"]);
    const { shown, skipped } = fitRowsShown(rows);
    expect(shown.map(row => row.label)).toEqual(["Object", "Weight", "What", "Times an hour", "Hours a day"]);
    expect(skipped.map(row => row.label)).toEqual(["Size"]);
  });

  // Owner, 2026-11-28: the three a company's first call asks sit with the site's other answers; owner, 2026-12-07: with when,
  // each is shown when answered and named on the "Not stated yet" line when skipped, like the other questions.
  it("shows the business answers with the other answers once given, and names the skipped ones as not stated", () => {
    const facts = { weight: "under_5kg", funding: "approved", deciderRole: "unsure", updatedAtIso: "" };
    const { shown, skipped } = fitRowsShown(fitSummary(facts, "", null));
    expect(shown.map(row => `${row.label}: ${fitRowValue(row)}`)).toEqual(["Weight: Under 5 kg (11 lb)", "Approval: Yes, approved",
      "Who you're talking to: Not sure"]);
    expect(skipped.map(row => row.label)).toEqual(["Size, longest side", "Times an hour", "Hours a day", "When", "People on the job",
      "Hours a week", "Site's rough budget", "Where else"]);
    // A-10 (owner-approved): a job the reading cannot place ("Other") was asked how the work varies, not a weight; a weight
    // the site gave anyway is still shown, after the job's own rows.
    const other = fitRowsShown(fitSummary(facts, "Other", null));
    expect(other.shown.map(row => `${row.label}: ${fitRowValue(row)}`)).toEqual(["Approval: Yes, approved",
      "Who you're talking to: Not sure", "Weight: Under 5 kg (11 lb)"]);
    expect(other.skipped.map(row => row.label)).toEqual(["How much it varies", "Work area can change", "Times an hour", "Hours a day", "When",
      "People on the job", "Hours a week", "Site's rough budget", "Where else"]);
  });

  it("shows every business answer, as the site gave or read it, and none as not stated once all are answered", () => {
    const facts = { timing: "3_months", funding: "planned", deciderRole: "recommend", peopleOnJob: "2_3", hoursPerWeek: "over_80",
      budget: "10k_50k", elsewhere: "both", elsewhereCount: "5", updatedAtIso: "",
      fromDescription: { timing: "within three months", peopleOnJob: "two people" } };
    const { shown, skipped } = fitRowsShown(fitSummary(facts, "", null));
    expect(shown.map(row => `${row.label}: ${fitRowValue(row)}`)).toEqual(["When: Within three months", "Approval: Planned, not approved yet",
      "Who you're talking to: I recommend", "People on the job: 2 to 3", "Hours a week: More than 80", "Site's rough budget: $10,000 to $50,000",
      "Where else: Both", "How many others: 5"]);
    expect(skipped.map(row => row.label)).toEqual(["Weight", "Size, longest side", "Times an hour", "Hours a day"]);
  });

  // Owner, 2026-12-08: the budget is the site's own rough figure, said so in its label; "Not sure yet" reads as not sure.
  it("names the budget as the site's own rough figure, once given or on the not stated line, and Not sure yet as not sure", () => {
    const asked = (facts: object) => fitRowsShown(fitSummary({ ...facts, updatedAtIso: "" }, "", null));
    expect(asked({ budget: "over_250k" }).shown.map(row => `${row.label}: ${fitRowValue(row)}`)).toEqual(["Site's rough budget: Over $250,000"]);
    expect(asked({ budget: "unsure" }).shown.map(row => `${row.label}: ${fitRowValue(row)}`)).toEqual(["Site's rough budget: Not sure"]);
    expect(asked({ weight: "under_5kg" }).skipped.map(row => row.label)).toContain("Site's rough budget");
  });
});

// Owner, 2026-12-08: the job's actual dates, the site's own words, read on the job's page and its Find jobs card.
describe("the job's dates as a company reads them", () => {
  it("says both dates, a start alone, or an end alone, in plain words", () => {
    expect(jobDatesRow({ start: "2027-01-05", end: "2027-02-02" })).toMatchObject({ key: "dates", label: "Dates", value: "5 Jan 2027 to 2 Feb 2027", state: "stated" });
    expect(jobDatesRow({ start: "2027-01-05", end: null })).toMatchObject({ label: "Start", value: "5 Jan 2027" });
    expect(jobDatesRow({ start: null, end: "2027-02-02" })).toMatchObject({ label: "End", value: "2 Feb 2027" });
    expect(jobDatesRow(null)).toBeNull();
    expect(jobDatesRow({ start: null, end: null })).toBeNull();
  });

  it("is a row of the page, and a fact of the card after the business answers and before the robots, never one of its first three", () => {
    const rows: FitSummaryRow[] = [
      { key: "weight", label: "Weight", value: "Under 5 kg (11 lb)", state: "stated" },
      { key: "budget", label: "Site's rough budget", value: "Under $10,000", state: "stated", source: "site" },
      jobDatesRow({ start: "2027-01-05", end: "2027-02-02" })!,
      { key: "robots", label: "Robot wanted", value: "Humanoid", state: "stated" },
    ];
    expect(cardKeyFacts(rows)).toEqual([
      { label: "Weight", value: "Under 5 kg (11 lb)" },
      { label: "Site's rough budget", value: "Under $10,000", kind: "business", key: "budget" },
      { label: "Dates", value: "5 Jan 2027 to 2 Feb 2027", kind: "dates" },
      { label: "Robot wanted", value: "Humanoid", kind: "robots" },
    ]);
    expect(fitRowsHoldSiteAnswers([rows[2]])).toBe(true);
    expect(fitRowsShown(rows).shown).toContain(rows[2]);
  });
});

describe("the job page's downloads", () => {
  it("says the simulation's size in whole megabytes, under one megabyte as that, and nothing it does not know", () => {
    expect(simulationDownloadLabel(170_400_000)).toBe("Download the simulation (170 MB)");
    expect(simulationDownloadLabel(170_600_000)).toBe("Download the simulation (171 MB)");
    expect(simulationDownloadLabel(536_870_912)).toBe("Download the simulation (537 MB)");
    expect(simulationDownloadLabel(400_000)).toBe("Download the simulation (under 1 MB)");
    for (const unknown of [undefined, null, 0, Number.NaN]) expect(simulationDownloadLabel(unknown)).toBe("Download the simulation");
  });

  it("names the job summary by a short job reference, and says the day the job was shared", () => {
    expect(jobSummaryFileName("capture-6f0c2a1e-3b7d-4c55-9e21-8a4d0b6c1f99")).toBe("job-summary-6f0c2a1e.pdf");
    expect(sharedOnInWords("2026-11-12T10:00:00.000Z")).toBe("Shared November 12, 2026");
    expect(sharedOnInWords("")).toBe("");
    expect(sharedOnInWords("not a date")).toBe("");
  });
});

describe("what a visit must confirm", () => {
  it("gives every kind of job five to seven items, and a keyword job type the list of its kind", () => {
    for (const kind of READER_JOB_KINDS) expect(VISIT_MUST_CONFIRM[kind].length).toBeGreaterThanOrEqual(5);
    for (const kind of READER_JOB_KINDS) expect(VISIT_MUST_CONFIRM[kind].length).toBeLessThanOrEqual(7);
    expect(visitMustConfirm(null, "Depalletizing")).toBe(VISIT_MUST_CONFIRM.palletizing);
    expect(visitMustConfirm(null, "Machine tending")).toBe(VISIT_MUST_CONFIRM.machine_tending);
    expect(visitMustConfirm(null, "Other")).toBe(VISIT_MUST_CONFIRM.other);
    // A cleaning job is asked about its work area and environment, never where items are picked from (2026-11-27).
    expect(visitMustConfirm(null, "Cleaning")).toBe(VISIT_MUST_CONFIRM.other);
    expect(visitMustConfirm(null, "Unloading")).toBe(VISIT_MUST_CONFIRM.pick_and_place);
    // An unloading job's own list, whatever the reading calls it (2026-11-27: a palletizing reading of a truck unload).
    expect(visitMustConfirm("palletizing", "Unloading")).toBe(VISIT_MUST_CONFIRM.pick_and_place);
    // The reading's kind wins over the keyword match.
    expect(visitMustConfirm("transport", "Palletizing")).toBe(VISIT_MUST_CONFIRM.transport);
    // C-5 (owner-approved): a described job read as moving things between places gets the route list.
    expect(visitMustConfirm(null, "Transport")).toBe(VISIT_MUST_CONFIRM.transport);
  });
});

describe("a public live job's kind", () => {
  it("keeps a specific category the reading agrees with, and otherwise says the reading's kind in fixed words", () => {
    expect(publicJobKind({ taskFamily: "Palletizing", categoryTitle: "Palletize items", readerKind: "palletizing",
      categoryKinds: ["palletizing"] })).toEqual({ kind: "Palletize items", kindKey: "palletizing" });
    expect(publicJobKind({ taskFamily: "Other", categoryTitle: "Automation job", readerKind: "pick_and_place" }))
      .toEqual({ kind: "Pick and place job", kindKey: "pick_and_place" });
    expect(publicJobKind({ taskFamily: "Palletizing", categoryTitle: "Palletize items", readerKind: "transport",
      categoryKinds: ["palletizing"] })).toEqual({ kind: "Moving things between places", kindKey: "transport" });
    expect(publicJobKind({ taskFamily: "Machine tending", categoryTitle: "Load or unload a machine", readerKind: null }))
      .toEqual({ kind: "Load or unload a machine", kindKey: "machine_tending" });
    expect(publicJobKind({ taskFamily: "Other", categoryTitle: "Automation job", readerKind: null }))
      .toEqual({ kind: "Automation job", kindKey: "other" });
    expect(publicJobKind({ taskFamily: "Transport", categoryTitle: "Move things between places", readerKind: null }))
      .toEqual({ kind: "Move things between places", kindKey: "transport" });
  });
});

describe("how quickly the site answers", () => {
  it("rounds up to the hour or the day, and says nothing without an answer", () => {
    expect(answerSpeedInWords(0.4)).toBe("Answers questions from companies here, usually within an hour.");
    expect(answerSpeedInWords(2.2)).toBe("Answers questions from companies here, usually within 3 hours.");
    expect(answerSpeedInWords(30)).toBe("Answers questions from companies here, usually within 2 days.");
    expect(answerSpeedInWords(24)).toBe("Answers questions from companies here, usually within a day.");
    expect(answerSpeedInWords(null)).toBeNull();
    expect(answerSpeedInWords(-1)).toBeNull();
  });
});

// Owner, 2026-12-01: the company's job page says one date, one way, when it has no "Validated" line to say "Posted today".
describe("postedOnInWords", () => {
  it("says the day a job was posted one way, or nothing without a date", () => {
    expect(postedOnInWords("2026-12-01T10:00:00.000Z")).toBe("Posted Dec 1, 2026");
    expect(postedOnInWords("")).toBeNull();
    expect(postedOnInWords("not a date")).toBeNull();
  });
});
