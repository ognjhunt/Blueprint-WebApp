// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { readSiteQuestionProgress } from "../utils/siteQuestionProgress";
import { jobBriefDigest } from "../utils/jobBrief";
import { JOB_BRIEF_SCHEMA_VERSION } from "../../client/src/lib/jobBrief";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const at = "2025-02-01T10:02:03.000Z";
const job = { requestId: "job-1", request: { buyerType: "site_operator", capture_region: "us",
  description_authority: { granted: true, statement_version: "2026-12-15.v11", recorded_at_iso: at } } };
const criteria = { unknown: false, successDefinition: "Pack every carton intact.", successRate: 99, cycleTimeSeconds: 8 };
const brief = { requestId: job.requestId, confirmedAtIso: at, successCriteria: criteria };

describe("site question coverage from current saved answers", () => {
  it("returns only bounded keys and separates estimates, description reads, real answers and uncertainty", () => {
    const record = { ...job, job_numbers: { people: 2, weekHours: 60, perHour: 100 },
      job_facts: { peopleOnJob: "2_3", hoursPerWeek: "40_to_80", perHour: "over_300", hours: "unsure",
        maxLoadedWeightKg: "4", fromDescription: { maxLoadedWeightKg: "Each package weighs 4 kg" }, custom: { private_id: 0 },
        updatedAtIso: at, unexpected: "private" }, open_to: ["conversation"] };
    expect(readSiteQuestionProgress(record)).toEqual({ version: 1, confirmed: ["perHour", "custom", "openTo"],
      unsure: ["hours"], inferred: ["maxLoadedWeightKg"], estimate: ["peopleOnJob", "hoursPerWeek"], draft: [],
      saved: ["perHour", "custom", "openTo", "hours"], lastSavedAtIso: null });
    expect(readSiteQuestionProgress({ ...job, job_facts: { custom: { abc: "unsure" } } })?.unsure).toEqual(["custom"]);
  });

  it("never counts an old workspace copy or a mismatched, unknown or unconfirmed brief as a confirmed target", () => {
    const record = { ...job, workspace_task: { terms: criteria } };
    expect(readSiteQuestionProgress(record)).toMatchObject({ saved: [], draft: [], lastSavedAtIso: null });
    expect(readSiteQuestionProgress(record, { ...brief, requestId: "different" })?.saved).toEqual([]);
    expect(readSiteQuestionProgress(record, { ...brief, confirmedAtIso: null })).toMatchObject({
      draft: ["successDefinition", "successRate", "cycleTimeSeconds"], saved: [], lastSavedAtIso: null });
    expect(readSiteQuestionProgress(record, { ...brief, successCriteria: { ...criteria, unknown: true } }))
      .toMatchObject({ confirmed: [], unsure: ["successDefinition"], saved: ["successDefinition"], lastSavedAtIso: at });
    expect(readSiteQuestionProgress(record, brief)).toMatchObject({
      confirmed: ["successDefinition", "successRate", "cycleTimeSeconds"], draft: [], lastSavedAtIso: at });
    expect(readSiteQuestionProgress(record, { ...brief, successCriteria: { ...criteria, successRate: 101, cycleTimeSeconds: -1 } })
      ?.confirmed).toEqual(["successDefinition"]);
  });

  it("recognizes a current generated success draft only until the site's description changes", () => {
    const summary = "Stack and wrap the cartons on a pallet.";
    const inputDigest = jobBriefDigest({ sentence: summary, successRule: "", reading: { kind: null, object: null, others: [] },
      estimates: null, summary: null, notEvidenced: [], descriptionOnly: true });
    const record = { ...job, job_brief: { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, inputDigest, rows: [],
      doneDraft: "A full pallet is wrapped.", generatedAtIso: at } };
    expect(readSiteQuestionProgress(record, { summary })).toMatchObject({ draft: ["successDefinition"], saved: [] });
    expect(readSiteQuestionProgress(record, { summary: "Move bags." })?.draft).toEqual([]);
  });

  it("ignores removed answers, stale save times, malformed metadata, withdrawals and non-posted jobs", () => {
    const record = { ...job, job_facts: { hours: "one_shift" },
      site_question_saves: { version: 1, at: { elsewhere: at, hours: "text", extra: at } } };
    expect(readSiteQuestionProgress(record)).toMatchObject({ saved: ["hours"], lastSavedAtIso: null });
    expect(readSiteQuestionProgress({ ...record, capture_withdrawal: {} }, brief)).toBeNull();
    expect(readSiteQuestionProgress({ ...record, request: { ...job.request, capture_region: "ca" } }, brief)).toBeNull();
    expect(readSiteQuestionProgress({ ...record, request: { ...job.request, description_authority:
      { ...job.request.description_authority, withdrawn_at_iso: at } } }, brief)).toBeNull();
  });
});
