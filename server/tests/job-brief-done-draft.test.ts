// @vitest-environment node
/**
 * The draft of what counts as done (design 2026-12-14, 6, "The draft"): one more output of the job brief's one call
 * (`job_done_draft`), never a call of its own.
 *
 * - Plain code keeps a one-line sentence with no money, identity or robot make, and stores it with the brief
 *   (`job_brief.doneDraft`), only for a job with no success rule yet.
 * - It is read only from a brief written from the words the job holds now (`successRuleDraftOfRecord`), and only by the
 *   site's own status read; no company reads it.
 * - Asking for it changes nothing a brief is written from: a brief already stored stays current, and is not written again.
 * OFFLINE: the real modules against the fake Firestore; the model is a scripted writer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { resetFreeTextScreeningForTests } from "./helpers/freeTextScreening";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => String(value ?? "").replace(/^encrypted:/, "")) };
});
// Never a model call here: a run that reached the runtime would fail the test.
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const ID = "done-draft-1";
const SENTENCE = "Palletize the cartons from the packing line; a pallet is done when it has five full layers and is wrapped.";
const DRAFT = "A pallet is done when it has five full layers and is wrapped.";
const ROWS = [
  { id: "heaviest_item", label: "Heaviest item", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
  { id: "facing_one_way", label: "Which way they face", evidence: "ask_site", question: "Do they have to face one way?",
    choices: ["Yes", "No"], why: "Facing one way needs a robot that can find the front." },
  { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
];
const record = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const brief = () => state.docs.get(`siteTaskBriefs/${ID}`) as never;

let calls = 0;
async function scripted(doneDraft: unknown) {
  const { useJobBriefWriter } = await import("../utils/jobBrief");
  useJobBriefWriter(async () => { calls += 1; return { rows: ROWS, kind: "palletizing", object: "cartons", title: "Stack cartons on pallets",
    drawing: "palletizing", doneDraft, costUsd: 0.0004 }; });
}
function post(successDefinition: string | null = null) {
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID, account_owner_uid: "uid-site", poster_account_verified: true,
    request: { buyerType: "site_operator", siteName: "encrypted:Hollowmere Suites", capture_region: "us",
      siteLocationMetadata: { city: "encrypted:Columbus", state: "encrypted:Ohio", formattedAddress: "encrypted:12 Testfield Road, Columbus" } },
    contact: { firstName: "encrypted:Dana", lastName: "encrypted:Whitfield", email: "encrypted:dana@hollowmere.example" } });
  state.docs.set(`siteTaskBriefs/${ID}`, { summary: SENTENCE,
    ...(successDefinition ? { successCriteria: { successDefinition, successRate: null, cycleTimeSeconds: null, unknown: false } } : {}) });
}

beforeEach(async () => {
  state.docs.clear();
  calls = 0;
  vi.stubEnv("OPENAI_API_KEY", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.stubEnv("BLUEPRINT_JOB_BRIEF_AT_POSTING", "");
  (await import("../utils/jobBrief")).resetJobBriefForTests();
  (await import("../utils/jobBriefLessons")).resetJobBriefLessonsForTests();
  post();
});
afterEach(() => { vi.unstubAllEnvs(); resetFreeTextScreeningForTests(); });

describe("the job brief drafts what counts as done", () => {
  it("asks for it in the same one call, only when the job has no success rule", async () => {
    const { JOB_BRIEF_INSTRUCTION, JOB_BRIEF_RETURN_SHAPE, jobBriefOutputSchema } = await import("../agents/tasks/job-brief");
    expect(JOB_BRIEF_INSTRUCTION).toContain("When successRule is null, also return job_done_draft");
    expect(JOB_BRIEF_RETURN_SHAPE).toHaveProperty("job_done_draft");
    expect(jobBriefOutputSchema.parse({ job_brief: [], job_done_draft: DRAFT })).toMatchObject({ job_done_draft: DRAFT });
  });

  it("stores a kept draft with the brief, from one call, and none of it is in what companies read of the brief", async () => {
    await scripted(`  ${DRAFT} `);
    const { ensureJobBrief, successRuleDraftOfRecord, JOB_BRIEF_FIELD } = await import("../utils/jobBrief");
    const written = await ensureJobBrief(ID);
    expect(calls).toBe(1);
    expect(written).toMatchObject({ doneDraft: DRAFT });
    expect(record()[JOB_BRIEF_FIELD]).toEqual(written);
    expect(successRuleDraftOfRecord(record(), brief())).toBe(DRAFT);
    // What companies read of the brief carries none of it.
    const { jobBriefFitSummary, siteJobBriefPayload } = await import("../../client/src/lib/jobBrief");
    expect(JSON.stringify(siteJobBriefPayload(written!))).not.toContain("five full layers and is wrapped.");
    const rows = jobBriefFitSummary(written!, { facts: null, estimates: null, sentence: "", shown: () => true });
    expect(JSON.stringify(rows)).not.toContain(DRAFT);
  });

  it.each([["two lines", `${DRAFT}\nAnd stacked.`], ["money", "Done when it costs under 5 dollars."], ["not words", 3], ["nothing", null],
    ["too long", "x".repeat(301)]])("keeps no draft for %s, and the brief still stands", async (_case, draft) => {
    await scripted(draft);
    const { ensureJobBrief, successRuleDraftOfRecord } = await import("../utils/jobBrief");
    const written = await ensureJobBrief(ID);
    expect(written).not.toBeNull();
    expect(written).not.toHaveProperty("doneDraft");
    expect(successRuleDraftOfRecord(record(), brief())).toBeNull();
  });

  it("keeps none for a job that has a success rule", async () => {
    post("Five layers, wrapped.");
    await scripted(DRAFT);
    const { ensureJobBrief } = await import("../utils/jobBrief");
    expect(await ensureJobBrief(ID)).not.toHaveProperty("doneDraft");
  });

  it("writes no brief again to get a draft: one stored before stays current and is not rewritten", async () => {
    await scripted(undefined);
    const { ensureJobBrief, jobBriefOfRecord, successRuleDraftOfRecord } = await import("../utils/jobBrief");
    const before = await ensureJobBrief(ID);
    expect(before).not.toHaveProperty("doneDraft");
    await scripted(DRAFT);
    expect(jobBriefOfRecord(record(), brief()).current).toEqual(before);
    expect(jobBriefOfRecord(record(), brief()).wanted).toBe(false);
    expect(await ensureJobBrief(ID)).toEqual(before);
    expect(calls).toBe(1);
    expect(successRuleDraftOfRecord(record(), brief())).toBeNull();
  });

  it("is read only from a brief written from the words the job holds now", async () => {
    await scripted(DRAFT);
    const { ensureJobBrief, successRuleDraftOfRecord } = await import("../utils/jobBrief");
    await ensureJobBrief(ID);
    state.docs.set(`siteTaskBriefs/${ID}`, { summary: "Wrap each pallet in film." });
    expect(successRuleDraftOfRecord(record(), brief())).toBeNull();
  });
});
