// @vitest-environment node
/** Finding the job a public reference names needs ids only, so it downloads no record's fields. */
import { afterEach, describe, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => ({ projections: [] as unknown[][] }));
vi.mock("../../client/src/lib/firebaseAdmin", () => {
  const docs = ["req-1", "req-2"].map(id => ({ id }));
  const query = { where: () => query, get: async () => { throw new Error("whole records were asked for"); },
    select: (...fields: unknown[]) => { asked.projections.push(fields); return { get: async () => ({ docs }) }; } };
  return { default: { firestore: { FieldValue: {} } }, dbAdmin: { collection: () => query }, authAdmin: null, storageAdmin: null };
});

const { publicLiveJobRef, resolvePublicLiveJobRef } = await import("../utils/taskBrowse");

afterEach(() => { vi.unstubAllEnvs(); });

describe("a public reference", () => {
  it("is matched against the listed jobs' ids alone", async () => {
    vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-secret");
    expect(await resolvePublicLiveJobRef(publicLiveJobRef("req-2")!)).toBe("req-2");
    expect(asked.projections).toEqual([[]]);
  });
});
