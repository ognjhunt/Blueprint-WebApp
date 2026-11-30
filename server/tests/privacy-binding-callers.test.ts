// @vitest-environment node
/**
 * The server lanes that load a run's data from one stored request bind the run to it (runAgentTask's
 * privacyRequestBinding option); without it the run stays on the strictest Privacy table.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const runAgentTask = vi.hoisted(() => vi.fn());
vi.mock("../agents/runtime", () => ({ runAgentTask }));
vi.mock("../config/env", async (importOriginal) => ({
  ...await importOriginal<typeof import("../config/env")>(), isSiteTaskBriefReadingEnabled: () => true }));
vi.mock("../utils/siteTaskBrief", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/siteTaskBrief")>(), mergeBriefProposals: vi.fn(async () => undefined) }));
// The brief reading is held against its job's one cap before it starts (finding K-08, `jobLaneSpend.ts`): the job exists.
vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});

beforeEach(async () => {
  runAgentTask.mockReset(); runAgentTask.mockResolvedValue({ status: "failed", error: "fixture" });
  // A provider that may receive the site's words, and the job the run is held against.
  vi.stubEnv("OPENAI_API_KEY", "offline-fixture"); vi.stubEnv("OPENAI_BASE_URL", "");
  const { sharedFakeFirestoreState } = await import("./helpers/fake-firestore");
  sharedFakeFirestoreState.docs.clear();
  sharedFakeFirestoreState.docs.set("inboundRequests/req-brief", { requestId: "req-brief" });
});

describe("server lanes bind a run to the request its data came from", () => {
  it("brief reading binds its run to the job it reads", async () => {
    const { readBriefFromDescription } = await import("../utils/siteTaskBriefReading");
    await readBriefFromDescription({ requestId: "req-brief", taskStatement: "Move totes" });
    expect(runAgentTask).toHaveBeenCalledTimes(1);
    expect(runAgentTask.mock.calls[0][0]).toMatchObject({ kind: "site_task_brief_reading" });
    expect(runAgentTask.mock.calls[0][1]).toEqual({ privacyRequestBinding: { request_id: "req-brief" } });
  });
});
