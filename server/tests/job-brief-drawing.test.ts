// @vitest-environment node
/**
 * The job brief chooses the drawing for the job's picture, and code checks it (owner, 2026-12-01: "add more drawings for
 * common kinds"; "we should be using AI/agents wherever possible / for checking as well as doing work").
 *
 * - The drawing is one more field of the brief's one call (`job_drawing`), never a call of its own; the prompt lists the
 *   closed list with a line for each kind.
 * - Plain code keeps only a kind from the list and stores it with the brief (`job_brief.drawing`); anything else, and
 *   "other", keeps nothing, so the pages draw the job by today's rules.
 * - A kind that clearly disagrees with the job's own words and its kind of job is not kept; the disagreement is recorded
 *   on the brief's run for staff (`job_brief_run.drawingDisagreement`), the brief is stored all the same, and a later run
 *   that agrees clears it.
 * - The drawing is read only from a brief written from the words the job holds now (`jobDrawingOfRecord`).
 * OFFLINE: the real modules against the fake Firestore; the model is a scripted writer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { resetFreeTextScreeningForTests } from "./helpers/freeTextScreening";
import type { JobBriefInput } from "../agents/tasks/job-brief";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
// Fixture strings stand for encrypted fields ("encrypted:…").
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => String(value ?? "").replace(/^encrypted:/, "")) };
});
// Never a model call here: a run that reached the runtime would fail the test.
vi.mock("../agents/runtime", () => ({ runAgentTask: vi.fn(() => { throw new Error("No model calls here"); }) }));

const ID = "drawing-pallet-1";
const SENTENCE = "At Hollowmere Suites, palletize the cartons from the packing line onto wooden pallets.";
const ROWS = [
  { id: "heaviest_item", label: "Heaviest item", evidence: "site_answer", answer_key: "maxLoadedWeightKg" },
  { id: "facing_one_way", label: "Which way they face", evidence: "ask_site", question: "Do they have to face one way?",
    choices: ["Yes", "No"], why: "Facing one way needs a robot that can find the front." },
  { id: "hours_a_day", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
];
const record = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const brief = () => state.docs.get(`siteTaskBriefs/${ID}`) as never;

let inputs: JobBriefInput[] = [];
async function scripted(drawing: unknown) {
  const { useJobBriefWriter } = await import("../utils/jobBrief");
  useJobBriefWriter(async input => { inputs.push(input); return { rows: ROWS, kind: "palletizing", object: "cartons", title: "Stack cartons on pallets",
    drawing, costUsd: 0.0004 }; });
}
function post(words = SENTENCE) {
  state.docs.set(`inboundRequests/${ID}`, { requestId: ID, account_owner_uid: "uid-site", poster_account_verified: true,
    request: { buyerType: "site_operator", siteName: "encrypted:Hollowmere Suites", capture_region: "us",
      siteLocationMetadata: { city: "encrypted:Columbus", state: "encrypted:Ohio", formattedAddress: "encrypted:12 Testfield Road, Columbus" } },
    contact: { firstName: "encrypted:Dana", lastName: "encrypted:Whitfield", email: "encrypted:dana@hollowmere.example" } });
  state.docs.set(`siteTaskBriefs/${ID}`, { summary: words });
}

beforeEach(async () => {
  state.docs.clear();
  inputs = [];
  vi.stubEnv("OPENAI_API_KEY", ""); vi.stubEnv("ANTHROPIC_API_KEY", ""); vi.stubEnv("CODEX_LOCAL_AVAILABLE", "0");
  vi.stubEnv("BLUEPRINT_JOB_BRIEF_AT_POSTING", "");
  (await import("../utils/jobBrief")).resetJobBriefForTests();
  (await import("../utils/jobBriefLessons")).resetJobBriefLessonsForTests();
  post();
});
afterEach(() => { vi.unstubAllEnvs(); resetFreeTextScreeningForTests(); });

describe("the job brief names the drawing for the job's picture", () => {
  it("asks for it in the same one call, from the closed list with a line for each kind", async () => {
    const { JOB_BRIEF_INSTRUCTION, JOB_BRIEF_RETURN_SHAPE, jobBriefOutputSchema } = await import("../agents/tasks/job-brief");
    const { JOB_DRAWING_KINDS, JOB_DRAWING_MEANINGS } = await import("../../client/src/lib/jobDrawings");
    for (const kind of JOB_DRAWING_KINDS) expect(JOB_BRIEF_INSTRUCTION).toContain(`- "${kind}": ${JOB_DRAWING_MEANINGS[kind]}`);
    expect(JOB_BRIEF_INSTRUCTION).toContain('Use "other" when none fits.');
    expect(JOB_BRIEF_RETURN_SHAPE).toHaveProperty("job_drawing");
    // The output keeps the field for the code to check (the schema accepts whatever the model returns).
    expect(jobBriefOutputSchema.parse({ job_brief: [], job_drawing: "welding" })).toMatchObject({ job_drawing: "welding" });
  });

  it("keeps a kind from the list and stores it with the brief, with one call and no second for the drawing", async () => {
    await scripted("palletizing");
    const { ensureJobBrief, jobDrawingOfRecord, JOB_BRIEF_FIELD, JOB_BRIEF_RUN_FIELD } = await import("../utils/jobBrief");
    const written = await ensureJobBrief(ID);
    expect(inputs).toHaveLength(1);
    expect(written).toMatchObject({ drawing: "palletizing", title: "Stack cartons on pallets" });
    expect(record()[JOB_BRIEF_FIELD]).toEqual(written);
    expect(record()[JOB_BRIEF_RUN_FIELD]).toMatchObject({ status: "done", drawingDisagreement: null });
    expect(jobDrawingOfRecord(record(), brief())).toBe("palletizing");
    // The model's input names no drawing and nothing of the site: the drawing is its answer, never its input.
    expect(JSON.stringify(inputs[0])).not.toMatch(/Hollowmere|Dana|Testfield|drawing/);
  });

  it.each([["a kind not in the list", "forklift_driving"], ["a kind in other letters", "Palletizing"], ["no kind", undefined],
    ["a number", 3], ["other", "other"]])("keeps nothing for %s, records no disagreement, and the brief still stands", async (_case, drawing) => {
    await scripted(drawing);
    const { ensureJobBrief, jobDrawingOfRecord, JOB_BRIEF_RUN_FIELD } = await import("../utils/jobBrief");
    const written = await ensureJobBrief(ID);
    expect(written?.rows).toHaveLength(3);
    expect(written).not.toHaveProperty("drawing");
    expect(record()[JOB_BRIEF_RUN_FIELD]).toMatchObject({ status: "done", drawingDisagreement: null });
    expect(jobDrawingOfRecord(record(), brief())).toBeNull();
  });

  it("does not keep a kind that clearly disagrees with the job, records it for staff, and a later run that agrees clears it", async () => {
    // The model says welding; the words, the category and the first sentence say pallets.
    await scripted("welding");
    const { ensureJobBrief, jobDrawingOfRecord, JOB_BRIEF_RUN_FIELD } = await import("../utils/jobBrief");
    const written = await ensureJobBrief(ID);
    expect(written?.rows).toHaveLength(3);
    expect(written).not.toHaveProperty("drawing");
    expect(record()[JOB_BRIEF_RUN_FIELD]).toMatchObject({ status: "done", reason: null,
      drawingDisagreement: { chosen: "welding", rules: ["palletizing"] } });
    expect(jobDrawingOfRecord(record(), brief())).toBeNull();
    // The site changes its words; the next brief's drawing agrees with them and the record is cleared.
    state.docs.set(`siteTaskBriefs/${ID}`, { summary: "Weld the steel brackets onto the frames at the second station." });
    await scripted("welding");
    expect(await ensureJobBrief(ID)).toMatchObject({ drawing: "welding" });
    expect(record()[JOB_BRIEF_RUN_FIELD]).toMatchObject({ status: "done", drawingDisagreement: null });
    expect(jobDrawingOfRecord(record(), brief())).toBe("welding");
  });

  it("is read only from a brief written from the words the job holds now", async () => {
    await scripted("palletizing");
    const { ensureJobBrief, jobDrawingOfRecord } = await import("../utils/jobBrief");
    await ensureJobBrief(ID);
    expect(jobDrawingOfRecord(record(), brief())).toBe("palletizing");
    state.docs.set(`siteTaskBriefs/${ID}`, { summary: "Fold the towels from the dryers into stacks of ten." });
    expect(jobDrawingOfRecord(record(), brief())).toBeNull();
    // A stored value from anywhere is checked again: one not in the list is never read.
    state.docs.set(`siteTaskBriefs/${ID}`, { summary: SENTENCE });
    state.docs.set(`inboundRequests/${ID}`, { ...record(), job_brief: { ...record().job_brief, drawing: "<img src=x>" } });
    expect(jobDrawingOfRecord(record(), brief())).toBeNull();
  });
});
