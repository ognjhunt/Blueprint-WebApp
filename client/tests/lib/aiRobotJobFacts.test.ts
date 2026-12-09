import { describe, expect, it } from "vitest";
import {
  JOB_FACT_CHOICES, JOB_FACT_KEYS, JOB_FACT_QUESTIONS, JOB_FACT_SHORT_LABELS, JOB_FACT_WHY, KIND_JOB_FACT_KEYS, NOT_SURE_LABEL,
  DESCRIPTION_READ_KEYS, SITE_JOB_FACT_KEYS, SITE_READ_KEYS, SPACE_JOB_FACT_KEYS, isJobFactCode, isSpaceJobFactKey, jobFactKeysFor, jobFactsInWords, siteJobFactRows,
} from "@/lib/jobFacts";
import { jobPageQuestions, postingTapKeys } from "@/lib/adaptiveTaps";
import { NOT_A_PERMISSION, SITE_PERMISSION_HINT, cardKeyFacts, fitRowMarks, fitRowsHoldPermissionAnswers, fitSummary } from "@/lib/companyJobPage";
import {
  JOB_BRIEF_KINDS, JOB_BRIEF_SCHEMA_VERSION, jobBriefFitSummary, readerKindOfBriefKind, sanitizeDescriptionKind, sanitizeJobBriefRow,
  sanitizeStoredJobBrief, type JobBriefRow, type StoredJobBrief,
} from "@/lib/jobBrief";
import { pilotJobTypeOf, pilotOfferFit, type PilotFitJob } from "@/lib/pilotOfferFit";
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, sanitizePilotOfferBody, type PilotOfferBody } from "@/lib/pilotOffers";
import { JOB_DRAWING_KINDS, offerJobTypeDrawing } from "@/lib/jobDrawings";

/**
 * What an AI-robot deployment company judges a job by (owner brief, 2026-12-06; `docs/reference/ai-robot-deployment-companies.md`):
 * five optional one-tap answers about the site, read by approved companies with the job's other answers, and four kinds of
 * job these robots do for pay that an offer can name and a described job can be read as.
 */
describe("the five about the site", () => {
  it("are fixed choices with Not sure, in plain words, each with a short line", () => {
    expect(SITE_JOB_FACT_KEYS).toEqual(["recording", "training", "peopleNear", "mistakeCost", "siteKind", ...SPACE_JOB_FACT_KEYS]);
    expect(SITE_JOB_FACT_KEYS.filter(key => !isSpaceJobFactKey(key)).map(key => JOB_FACT_QUESTIONS[key])).toEqual([
      "Could a deployment company record video at the work area while its robot works?",
      "Could the company use those recordings to improve its robot?",
      "Who is near the work area while the job runs?",
      "What happens when the job is done wrong once?",
      "What kind of place is it?",
    ]);
    expect(SITE_JOB_FACT_KEYS.filter(key => !isSpaceJobFactKey(key)).map(key => JOB_FACT_CHOICES[key].map(choice => choice.label))).toEqual([
      ["Yes", "Yes, with faces and screens kept out", "No", NOT_SURE_LABEL],
      ["Yes", "Only for the robot working here", "No", NOT_SURE_LABEL],
      ["No one", "Staff pass by", "Staff work alongside", "Customers or the public", NOT_SURE_LABEL],
      ["It is redone, no harm", "Product is wasted", "The line or a customer waits", "Someone could get hurt", NOT_SURE_LABEL],
      ["Warehouse or distribution center", "Factory", "Laundry", "Kitchen or food plant", "Store", "Hotel", "Hospital or care home",
        "Lab", "Other", NOT_SURE_LABEL],
    ]);
    expect(JOB_FACT_WHY.siteKind).toBe("Companies see this with the city and state.");
    expect(JOB_FACT_WHY.recording).toMatch(/not a permission/);
    expect(JOB_FACT_WHY.training).toMatch(/not a permission/);
    // Never typed text.
    expect(isJobFactCode("siteKind", "laundry")).toBe(true);
    expect(isJobFactCode("siteKind", "Hollowmere Laundry")).toBe(false);
    expect(isJobFactCode("recording", "maybe")).toBe(false);
  });

  it("are never asked in the taps after posting, in the job's own questions, or in what the brief is written from", () => {
    for (const family of [undefined, "Palletizing", "Cleaning", "Transport", "Other"]) {
      for (const key of SITE_JOB_FACT_KEYS) {
        expect(postingTapKeys({ taskFamily: family, answers: {} })).not.toContain(key);
        expect(jobFactKeysFor(family, null)).not.toContain(key);
        expect(jobPageQuestions({ taskFamily: family, answers: {}, applied: true }).map(question => question.slot)).not.toContain(key);
      }
    }
    for (const key of SITE_JOB_FACT_KEYS) expect(KIND_JOB_FACT_KEYS).not.toContain(key);
    // The three decision questions and the site's rough budget (2026-12-08) are not in the kinds' catalog.
    expect(KIND_JOB_FACT_KEYS.length + SITE_JOB_FACT_KEYS.length + 4).toBe(JOB_FACT_KEYS.length);
  });

  it("are read by a company with the job's other answers, each only once given", () => {
    const facts = { perHour: "60_300", recording: "no_faces_screens", training: "this_site_only", siteKind: "laundry", peopleNear: "unsure" };
    expect(jobFactsInWords(facts, "Other")).toEqual(["Times an hour: 60 to 300",
      "Recording at the work area: Yes, with faces and screens kept out", "Using recordings to improve its robot: Only for the robot working here",
      `People near the work: ${NOT_SURE_LABEL}`, "Kind of place: Laundry"]);
    expect(siteJobFactRows({ siteKind: "hotel" })).toEqual([{ key: "siteKind", label: JOB_FACT_SHORT_LABELS.siteKind, value: "Hotel", state: "stated" }]);
    expect(siteJobFactRows(null)).toEqual([]);
    // The catalog's rows: none named as not stated, the given ones last.
    const rows = fitSummary(facts, "Other", null);
    expect(rows.filter(row => (SITE_JOB_FACT_KEYS as readonly string[]).includes(row.key)).map(row => [row.key, row.state])).toEqual([
      ["recording", "stated"], ["training", "stated"], ["peopleNear", "unsure"], ["siteKind", "stated"]]);
    expect(fitSummary({}, "Other", null).some(row => (SITE_JOB_FACT_KEYS as readonly string[]).includes(row.key))).toBe(false);
  });

  it("say beside the recording answers that they are an answer, not a permission", () => {
    const rows = fitSummary({ recording: "yes" }, "Other", null);
    const recording = rows.find(row => row.key === "recording")!;
    expect(fitRowMarks(recording)).toEqual([` · ${NOT_A_PERMISSION}`]);
    expect(fitRowsHoldPermissionAnswers(rows)).toBe(true);
    expect(fitRowsHoldPermissionAnswers(fitSummary({ siteKind: "lab" }, "Other", null))).toBe(false);
    expect(SITE_PERMISSION_HINT).toBe("The recording answers are the site's answer to a question, not a permission. Any recording is agreed between your company and the site.");
  });

  it("never put a recording answer on a job's card, where its line would not be beside it; the kind of place may be", () => {
    const facts = cardKeyFacts(fitSummary({ recording: "yes", training: "yes", peopleNear: "no_one", mistakeCost: "redone", siteKind: "factory" }, "Other", null));
    expect(facts).toEqual([{ label: "Kind of place", value: "Factory" }]);
  });

  it("come after a brief's rows, and a brief can never ask one as its own row", () => {
    const rows: JobBriefRow[] = [
      { id: "heaviest", label: "Heaviest towel stack", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
      { id: "how_often", label: "How often", evidence: "site_answer", answer_key: "perHour" },
      { id: "hours", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
    ];
    const brief: StoredJobBrief = { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, rows, generatedAtIso: "2026-12-06T10:00:00.000Z", inputDigest: "a".repeat(64) };
    const shown = jobBriefFitSummary(brief, { facts: { siteKind: "laundry", recording: "no" }, estimates: null, sentence: "", shown: () => true })!;
    expect(shown.slice(-2)).toEqual([
      { key: "recording", label: "Recording at the work area", value: "No", state: "stated", source: "site" },
      { key: "siteKind", label: "Kind of place", value: "Laundry", state: "stated", source: "site" },
    ]);
    expect(sanitizeJobBriefRow({ id: "rec", label: "Recording", evidence: "site_answer", answer_key: "recording" })).toBeNull();
  });
});

// Spec 2026-12-09, "Site facts": four more about the space where the work is, their own short group on the site's page.
describe("the four about the space", () => {
  it("are fixed choices with Not sure, in the spec's words", () => {
    expect(SPACE_JOB_FACT_KEYS).toEqual(["floorSpace", "power", "network", "conditions"]);
    expect(SPACE_JOB_FACT_KEYS.map(key => JOB_FACT_QUESTIONS[key])).toEqual([
      "How much clear floor is there by the work?",
      "What power is near the work?",
      "Can a robot get on a network there?",
      "What is it like where the work is?",
    ]);
    expect(SPACE_JOB_FACT_KEYS.map(key => JOB_FACT_CHOICES[key].map(choice => [choice.code, choice.label]))).toEqual([
      [["under_parking_space", "Less than a parking space"], ["parking_space", "About a parking space"],
        ["two_parking_spaces", "About two parking spaces"], ["more", "More than that"], ["unsure", NOT_SURE_LABEL]],
      [["wall_outlet", "Ordinary wall outlets"], ["higher_voltage", "Higher-voltage power too (240-volt or three-phase)"],
        ["none_near", "None nearby"], ["unsure", NOT_SURE_LABEL]],
      [["wifi_open", "Wi-Fi a visitor's device can join"], ["wifi_it", "Wi-Fi, but IT must approve each device"],
        ["wired_only", "Wired only"], ["none", "No network there"], ["unsure", NOT_SURE_LABEL]],
      [["ordinary", "An ordinary indoor room, dry"], ["cold", "Chilled or frozen"], ["wet", "Wet or washed down"],
        ["hot_dusty_outdoor", "Hot, dusty or outdoors"], ["unsure", NOT_SURE_LABEL]],
    ]);
    expect(isJobFactCode("power", "wall_outlet")).toBe(true);
    expect(isJobFactCode("power", "wifi_open")).toBe(false);
  });

  it("are site facts only: never in the kinds' catalog or the job's own questions; floor space is never read from the description", () => {
    for (const key of SPACE_JOB_FACT_KEYS) {
      expect(SITE_JOB_FACT_KEYS).toContain(key);
      expect(KIND_JOB_FACT_KEYS).not.toContain(key);
      // Spec 2026-12-09, "AI speed-ups" A: power, network and conditions are read from the description; floor space never.
      expect((DESCRIPTION_READ_KEYS as readonly string[]).includes(key)).toBe((SITE_READ_KEYS as readonly string[]).includes(key));
      for (const family of [undefined, "Palletizing", "Cleaning", "Transport", "Other"]) {
        expect(postingTapKeys({ taskFamily: family, answers: {} })).not.toContain(key);
        expect(jobFactKeysFor(family, null)).not.toContain(key);
        expect(jobPageQuestions({ taskFamily: family, answers: {}, applied: true }).map(question => question.slot)).not.toContain(key);
      }
    }
    expect(SITE_READ_KEYS).toEqual(["power", "network", "conditions"]);
    expect(DESCRIPTION_READ_KEYS as readonly string[]).not.toContain("floorSpace");
  });

  it("read from the description stay out of the brief's input: its catalog and the site's answers it is shown", () => {
    // The brief's catalog and the answers it is shown are built from the kinds' catalog (`server/utils/jobBrief.ts`).
    for (const key of SITE_READ_KEYS) expect(KIND_JOB_FACT_KEYS).not.toContain(key);
    expect(KIND_JOB_FACT_KEYS.length + SITE_JOB_FACT_KEYS.length + 4).toBe(JOB_FACT_KEYS.length);
    expect(JOB_FACT_KEYS.length).toBe(32);
  });

  it("are read by a company in words, and in the site block rather than the job's rows, so never twice", () => {
    const facts = { floorSpace: "parking_space", power: "unsure", conditions: "cold" };
    expect(jobFactsInWords(facts, "Other")).toEqual([`${JOB_FACT_SHORT_LABELS.floorSpace}: About a parking space`,
      `${JOB_FACT_SHORT_LABELS.power}: ${NOT_SURE_LABEL}`, `${JOB_FACT_SHORT_LABELS.conditions}: Chilled or frozen`]);
    expect(siteJobFactRows(facts)).toEqual([]);
    expect(fitSummary(facts, "Other", null).some(row => (SPACE_JOB_FACT_KEYS as readonly string[]).includes(row.key))).toBe(false);
  });
});

describe("the kinds of job AI robots do for pay", () => {
  const OFFER = (kinds: PilotOfferBody["kinds"]): PilotOfferBody =>
    ({ kinds, limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: {} as PilotOfferBody["terms"] });
  const job = (extra: Partial<PilotFitJob>): PilotFitJob => ({ kind: null, taskFamily: "Other", facts: null, usState: null, ...extra });

  it("can be named by an offer, each with its label and a drawing; stored offers with the old kinds still read", () => {
    expect(PILOT_OFFER_JOB_TYPES).toEqual(["pick_and_place", "palletizing", "machine_tending", "transport", "unloading", "cleaning",
      "laundry_folding", "sorting", "packing_kitting", "food_portioning", "other"]);
    expect(["laundry_folding", "sorting", "packing_kitting", "food_portioning"].map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind as never]))
      .toEqual(["Folding laundry and linens", "Sorting", "Packing and kitting", "Food portioning"]);
    for (const kind of PILOT_OFFER_JOB_TYPES) expect(JOB_DRAWING_KINDS).toContain(offerJobTypeDrawing(kind));
    expect(offerJobTypeDrawing("packing_kitting")).toBe("case_packing");
    expect(offerJobTypeDrawing("food_portioning")).toBe("food_handling");
    const body = { limits: { maxKg: 25, maxSide: "30_60cm", minHours: "two_shifts", states: ["TX", "OK"] },
      terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space", "power"], earliestStart: "within_month", afterPilot: "per_task" } };
    expect(sanitizePilotOfferBody({ ...body, kinds: ["palletizing", "other"] })?.kinds).toEqual(["palletizing", "other"]);
    expect(sanitizePilotOfferBody({ ...body, kinds: ["laundry_folding"] })?.kinds).toEqual(["laundry_folding"]);
  });

  it("are read from a description as the reading's kind they are a case of, and kept on their own for the fit", () => {
    expect(JOB_BRIEF_KINDS).toEqual(["pick_and_place", "palletizing", "machine_tending", "transport", "other",
      "laundry_folding", "sorting", "packing_kitting", "food_portioning"]);
    expect(["laundry_folding", "sorting", "packing_kitting", "food_portioning", "palletizing", "stacking"].map(readerKindOfBriefKind))
      .toEqual(["other", "pick_and_place", "pick_and_place", "other", "palletizing", null]);
    expect(sanitizeDescriptionKind("sorting")).toBe("sorting");
    expect(sanitizeDescriptionKind("pick_and_place")).toBeNull();
    // A stored brief keeps it; one stored before it, or with anything else, has none.
    const stored = { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, rows: [], generatedAtIso: "2026-12-06T10:00:00.000Z", inputDigest: "b".repeat(64) };
    expect(sanitizeStoredJobBrief({ ...stored, descriptionKind: "food_portioning" })?.descriptionKind).toBe("food_portioning");
    expect(sanitizeStoredJobBrief({ ...stored, descriptionKind: "juggling" })).not.toHaveProperty("descriptionKind");
    expect(sanitizeStoredJobBrief(stored)).not.toHaveProperty("descriptionKind");
  });

  it("fit a described folding job to a folding offer; a video reading that names its own kind still wins", () => {
    const folding = job({ descriptionKind: "laundry_folding" });
    expect(pilotJobTypeOf(null, "Other", "laundry_folding")).toBe("laundry_folding");
    expect(pilotOfferFit(OFFER(["laundry_folding"]), folding, []).fits).toBe(true);
    expect(pilotOfferFit(OFFER(["pick_and_place"]), folding, [])).toMatchObject({ fits: false, why: "job_type" });
    // A reading that says only "other": the description's more exact kind.
    expect(pilotJobTypeOf("other", "Other", "laundry_folding")).toBe("laundry_folding");
    expect(pilotJobTypeOf("other", "Cleaning", "laundry_folding")).toBe("laundry_folding");
    // A reading that names its own kind wins, as before.
    expect(pilotJobTypeOf("pick_and_place", "Other", "sorting")).toBe("pick_and_place");
    // Jobs with no more exact kind are read as before.
    expect(pilotJobTypeOf(null, "Palletizing")).toBe("palletizing");
    expect(pilotJobTypeOf("other", "Other")).toBe("other");
    expect(pilotJobTypeOf(null, "Cleaning")).toBe("cleaning");
  });
});
