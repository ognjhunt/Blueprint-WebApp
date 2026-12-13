// @vitest-environment node
/**
 * Claims of a model pass over free text (`server/utils/freeTextScreening.ts`) for one job never overlap in this process:
 * two texts of one job screened at once each claim a pass on the job's budget docs, and two such transactions at once
 * held those docs against each other. No model is called (the pass is scripted); the fake Firestore stands in.
 *
 * What this pins: two claims for one job started together run one after the other; claims for two jobs still overlap; a
 * claim that throws does not hold up the next one for its job. The queue is shared by every lane that holds against the
 * job's cap (`jobLaneClaims.ts`); `job-lane-claims.test.ts` pins it across lanes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { modelPassFindsNothing } from "./helpers/freeTextScreening";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { screenText, FREE_TEXT_SCREENING_COLLECTION } = await import("../utils/freeTextScreening");

const JOB = "job-claims-1";
const OTHER = "job-claims-2";

type Span = { jobId: string; startedAt: number; endedAt: number };

/**
 * Watches every transaction: one that reads a job's `freeTextScreenings/budget` doc is a claim. Each is held a while
 * before it runs, so two claims let in together would be seen to overlap. `throwFirstClaim` makes the first claim throw.
 */
function watchClaims(options: { throwFirstClaim?: boolean } = {}) {
  const original = sharedFakeFirestore.runTransaction.bind(sharedFakeFirestore);
  const claims: Span[] = [];
  let clock = 0;
  let thrown = false;
  const spy = vi.spyOn(sharedFakeFirestore, "runTransaction").mockImplementation((async (work: (tx: any) => Promise<unknown>) => {
    const startedAt = clock += 1;
    await new Promise(resolve => setTimeout(resolve, 30));
    let claimOf: string | null = null;
    try {
      return await original(async (tx: any) => {
        const get = tx.get;
        const watched = { ...tx, get: async (ref: any) => {
          const match = String(ref?.__collection ?? "").match(new RegExp(`^inboundRequests/([^/]+)/${FREE_TEXT_SCREENING_COLLECTION}$`));
          if (match && ref.id === "budget" && !claimOf) {
            claimOf = match[1];
            if (options.throwFirstClaim && !thrown) { thrown = true; throw new Error("claim failed in this test"); }
          }
          return get(ref);
        } };
        return work(watched);
      });
    } finally {
      if (claimOf) claims.push({ jobId: claimOf, startedAt, endedAt: clock += 1 });
    }
  }) as never);
  return { claims, restore: () => spy.mockRestore() };
}
const overlap = (a: Span, b: Span) => a.startedAt < b.endedAt && b.startedAt < a.endedAt;

beforeEach(() => {
  state.docs.clear();
  // The jobs the words belong to: each pass is held against its spending cap (`jobLaneSpend.ts`).
  for (const id of [JOB, OTHER]) state.docs.set(`inboundRequests/${id}`, { requestId: id });
  modelPassFindsNothing();
});

describe("claims of a pass for one job run one at a time", () => {
  it("two texts of one job screened together claim one after the other", async () => {
    const watch = watchClaims();
    try {
      expect(await Promise.all([screenText(JOB, "site", "Stack the totes on cart 2."), screenText(JOB, "company", "We do this daily.")]))
        .toEqual(["Stack the totes on cart 2.", "We do this daily."]);
      const [first, second] = watch.claims;
      expect(watch.claims).toHaveLength(2);
      expect(overlap(first, second)).toBe(false);
      expect(second.startedAt).toBeGreaterThan(first.endedAt);
    } finally { watch.restore(); }
  });

  it("claims for two jobs still overlap", async () => {
    const watch = watchClaims();
    try {
      await Promise.all([screenText(JOB, "site", "Stack the totes on cart 2."), screenText(OTHER, "site", "Stack the totes on cart 2.")]);
      expect(watch.claims.map(claim => claim.jobId).sort()).toEqual([JOB, OTHER]);
      expect(overlap(watch.claims[0], watch.claims[1])).toBe(true);
    } finally { watch.restore(); }
  });

  it("a claim that throws does not stop the next one for its job", async () => {
    const watch = watchClaims({ throwFirstClaim: true });
    try {
      const [failed, read] = await Promise.all([screenText(JOB, "site", "Stack the totes on cart 2."), screenText(JOB, "company", "We do this daily.")]);
      expect(failed).toBeNull();
      expect(read).toBe("We do this daily.");
      expect(watch.claims).toHaveLength(2);
      expect(watch.claims[1].startedAt).toBeGreaterThan(watch.claims[0].endedAt);
      // The thrown claim counted nothing; the one after it counted its one pass.
      expect(state.docs.get(`inboundRequests/${JOB}/${FREE_TEXT_SCREENING_COLLECTION}/budget`)).toMatchObject({ passes: 1 });
    } finally { watch.restore(); }
  });
});
