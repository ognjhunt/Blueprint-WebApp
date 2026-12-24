// @vitest-environment node
/**
 * What reading a job's screened words costs. `loadScreenings` is read for every listed job on the companies' list, so it
 * asks one query, not one per status (an empty query still bills a read). Offline, against the fake Firestore.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: {} } }, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { loadScreenings, screeningKey, SCREENING_PASSES_PER_JOB } = await import("../utils/freeTextScreening");

const ID = "req-screenings";
const row = (text: string, data: Record<string, unknown>) =>
  state.docs.set(`inboundRequests/${ID}/freeTextScreenings/${screeningKey("site", text)}`, data);
async function read() {
  state.reads = 0;
  const screenings = await loadScreenings(ID);
  return { screenings, reads: state.reads };
}

beforeEach(() => { state.docs.clear(); state.reads = 0; });

describe("a job's screened words", () => {
  it("costs one read with nothing screened", async () => {
    expect((await read()).reads).toBe(1);
  });

  it("costs one read for each row, and reads each status as before", async () => {
    row("done words", { status: "done", text: "done words" });
    row("held words", { status: "limit", limit: "text_passes" });
    row("tried words", { status: "failed", attempts: 2 });
    row("running words", { status: "running", attempts: 1 });
    const { screenings, reads } = await read();
    expect(reads).toBe(4);
    expect(screenings.shown("site", "done words")).toBe("done words");
    expect(screenings.stateOf("site", "held words").state).not.toBe("shown");
    expect(screenings.shown("site", "tried words")).toBeNull();
    expect(screenings.shown("site", "running words")).toBeNull();
  });

  it("still reads every result when a writer at its limit has sent more texts than the query holds", async () => {
    for (let index = 0; index < SCREENING_PASSES_PER_JOB + 1_100; index += 1) row(`held ${index}`, { status: "limit", limit: "writer_passes" });
    for (let index = 0; index < 20; index += 1) row(`done ${index}`, { status: "done", text: `done ${index}` });
    const { screenings } = await read();
    for (let index = 0; index < 20; index += 1) expect(screenings.shown("site", `done ${index}`)).toBe(`done ${index}`);
  });
});
