// @vitest-environment node
/**
 * Claims against a job's spending cap (`server/utils/jobLaneClaims.ts`) run one at a time per job in this process,
 * whatever their lane. Right after a site posts a job, the free-text pass claimed by the posting and the summary line
 * claimed by the first status read each held the job's record and ledgers in a transaction; the two held them against
 * each other until one aborted, and the site's first tap on the job page waited behind both.
 *
 * What this pins: a job's next claim starts only when its previous one has ended, in the order they were queued; a claim
 * that fails does not hold up the next one, and its error reaches its own caller only; claims of two jobs run at the
 * same time; the job's entry goes when its last claim ends. Then the same through two real lanes, the free-text pass
 * (`screenText`) and a lane with no transaction of its own (`holdJobLaneSpend`), against the fake Firestore. No model is
 * called (the free-text pass is scripted).
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { oneJobLaneClaimAtATime, jobsWithLaneClaimsForTests } = await import("../utils/jobLaneClaims");
const { screenText, FREE_TEXT_SCREENING_COLLECTION } = await import("../utils/freeTextScreening");
const { holdJobLaneSpend, JOB_LANE_RESERVATIONS_COLLECTION } = await import("../utils/jobLaneSpend");

const JOB = "job-lane-claims-1";
const OTHER = "job-lane-claims-2";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
/** Lets every queued promise callback run. */
const settle = () => new Promise(resolve => setImmediate(resolve));

describe("one claim against a job's cap at a time", () => {
  it("starts a job's next claim only when its previous one has ended, in the order they were queued", async () => {
    const started: string[] = [];
    const first = deferred<string>(), second = deferred<string>(), third = deferred<string>();
    const results = [
      oneJobLaneClaimAtATime(JOB, () => { started.push("first"); return first.promise; }),
      oneJobLaneClaimAtATime(JOB, () => { started.push("second"); return second.promise; }),
      oneJobLaneClaimAtATime(JOB, () => { started.push("third"); return third.promise; }),
    ];
    await settle();
    expect(started).toEqual(["first"]);
    first.resolve("one");
    await settle();
    expect(started).toEqual(["first", "second"]);
    second.resolve("two");
    await settle();
    expect(started).toEqual(["first", "second", "third"]);
    third.resolve("three");
    expect(await Promise.all(results)).toEqual(["one", "two", "three"]);
    await settle();
    expect(jobsWithLaneClaimsForTests()).toBe(0);
  });

  it("a claim that fails does not hold up the next one, and its error reaches its own caller only", async () => {
    const started: string[] = [];
    const rejected = oneJobLaneClaimAtATime(JOB, async () => { started.push("rejects"); throw new Error("first claim failed"); });
    const thrown = oneJobLaneClaimAtATime<string>(JOB, () => { started.push("throws"); throw new Error("second claim failed"); });
    const fine = oneJobLaneClaimAtATime(JOB, async () => { started.push("fine"); return "read"; });
    await expect(rejected).rejects.toThrow("first claim failed");
    await expect(thrown).rejects.toThrow("second claim failed");
    await expect(fine).resolves.toBe("read");
    expect(started).toEqual(["rejects", "throws", "fine"]);
    await settle();
    expect(jobsWithLaneClaimsForTests()).toBe(0);
  });

  it("claims of two jobs run at the same time", async () => {
    const started: string[] = [];
    const mine = deferred<string>(), other = deferred<string>();
    const results = [
      oneJobLaneClaimAtATime(JOB, () => { started.push(JOB); return mine.promise; }),
      oneJobLaneClaimAtATime(OTHER, () => { started.push(OTHER); return other.promise; }),
    ];
    await settle();
    expect(started).toEqual([JOB, OTHER]);
    expect(jobsWithLaneClaimsForTests()).toBe(2);
    other.resolve("other");
    mine.resolve("mine");
    expect(await Promise.all(results)).toEqual(["mine", "other"]);
    await settle();
    expect(jobsWithLaneClaimsForTests()).toBe(0);
  });
});

/* ---------------------------------------------------------------------------------- through two real lanes */

type Span = { jobId: string; lane: string | null; startedAt: number; endedAt: number };

/**
 * Watches every transaction: one that reads a job's record (`inboundRequests/{job}`) is a claim against its cap
 * (`planJobLaneReservation` reads it). Its lane is the one its hold records. Each transaction is held a while before it
 * runs, so two claims let in together would be seen to overlap. `throwHoldClaim` makes the claim that reads the job's
 * record first (the hold of a lane with no transaction of its own; a free-text claim reads its own row first) throw.
 */
function watchClaims(options: { throwHoldClaim?: boolean } = {}) {
  const original = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  const claims: Span[] = [];
  let clock = 0;
  const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation((async (work: (tx: any) => Promise<unknown>) => {
    const startedAt = clock += 1;
    await new Promise(resolve => setTimeout(resolve, 50));
    let claimOf: string | null = null, lane: string | null = null, reads = 0;
    try {
      return await original(async (tx: any) => {
        const watched = { ...tx,
          get: async (ref: any) => {
            reads += 1;
            if (ref?.__collection === "inboundRequests" && !claimOf) {
              claimOf = String(ref.id);
              if (options.throwHoldClaim && reads === 1) throw new Error("hold failed in this test");
            }
            return tx.get(ref);
          },
          set: (ref: any, payload: any, setOptions?: any) => {
            if (String(ref?.__collection ?? "").endsWith(`/${JOB_LANE_RESERVATIONS_COLLECTION}`)) lane = String(payload?.lane);
            return tx.set(ref, payload, setOptions);
          } };
        return work(watched);
      });
    } finally {
      if (claimOf) claims.push({ jobId: claimOf, lane, startedAt, endedAt: clock += 1 });
    }
  }) as never);
  return { claims, restore: () => spy.mockRestore() };
}
const overlap = (a: Span, b: Span) => a.startedAt < b.endedAt && b.startedAt < a.endedAt;
const laneRows = (jobId: string) => [...state.docs.entries()]
  .filter(([key]) => key.startsWith(`inboundRequests/${jobId}/${JOB_LANE_RESERVATIONS_COLLECTION}/`)).map(([, row]) => row as Record<string, any>);

describe("through two real lanes: a free-text pass and a lane's hold", () => {
  beforeAll(async () => {
    // Loads every module both lanes import on first use, so each claim starts as soon as it is asked for.
    state.docs.set("inboundRequests/job-lane-claims-warm", { requestId: "job-lane-claims-warm" });
    modelPassFindsNothing();
    await screenText("job-lane-claims-warm", "site", "Warm up the lanes.");
    await holdJobLaneSpend("job-lane-claims-warm", "site_task_follow_up", 0.01);
  });

  beforeEach(() => {
    state.docs.clear();
    // The jobs the claims are held against (`jobLaneSpend.ts`).
    for (const id of [JOB, OTHER]) state.docs.set(`inboundRequests/${id}`, { requestId: id });
    modelPassFindsNothing();
  });

  it("a free-text claim and another lane's hold for one job run one after the other", async () => {
    const watch = watchClaims();
    try {
      const [hold, read] = await Promise.all([holdJobLaneSpend(JOB, "site_task_follow_up", 0.01),
        screenText(JOB, "site", "Stack the totes on cart 2.")]);
      expect(hold).toMatchObject({ state: "held" });
      expect(read).toBe("Stack the totes on cart 2.");
      expect(watch.claims).toHaveLength(2);
      expect(watch.claims.map(claim => claim.lane).sort()).toEqual(["free_text_redaction", "site_task_follow_up"]);
      const [first, second] = watch.claims;
      expect(overlap(first, second)).toBe(false);
      expect(second.startedAt).toBeGreaterThan(first.endedAt);
      // Both holds stand on the job's one cap.
      expect(laneRows(JOB).map(row => row.lane).sort()).toEqual(["free_text_redaction", "site_task_follow_up"]);
    } finally { watch.restore(); }
  });

  it("a hold that throws does not stop the free-text claim after it, and only the hold's caller sees the error", async () => {
    const watch = watchClaims({ throwHoldClaim: true });
    try {
      const [hold, read] = await Promise.allSettled([holdJobLaneSpend(JOB, "site_task_follow_up", 0.01),
        screenText(JOB, "site", "Stack the totes on cart 2.")]);
      expect(hold).toMatchObject({ status: "rejected", reason: expect.objectContaining({ message: "hold failed in this test" }) });
      expect(read).toEqual({ status: "fulfilled", value: "Stack the totes on cart 2." });
      expect(watch.claims).toHaveLength(2);
      expect(watch.claims[1].startedAt).toBeGreaterThan(watch.claims[0].endedAt);
      // The thrown hold wrote nothing; the free-text claim after it held and counted its one pass.
      expect(laneRows(JOB).map(row => row.lane)).toEqual(["free_text_redaction"]);
      expect(state.docs.get(`inboundRequests/${JOB}/${FREE_TEXT_SCREENING_COLLECTION}/budget`)).toMatchObject({ passes: 1 });
    } finally { watch.restore(); }
  });

  it("claims of two jobs still overlap", async () => {
    const watch = watchClaims();
    try {
      await Promise.all([holdJobLaneSpend(JOB, "site_task_follow_up", 0.01), screenText(OTHER, "site", "Stack the totes on cart 2.")]);
      expect(watch.claims.map(claim => claim.jobId).sort()).toEqual([JOB, OTHER]);
      expect(overlap(watch.claims[0], watch.claims[1])).toBe(true);
    } finally { watch.restore(); }
  });
});
