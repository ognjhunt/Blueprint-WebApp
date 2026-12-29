// @vitest-environment node
import { it, expect, vi, afterEach } from "vitest";
import { postedTarget, demandTotals } from "../utils/robotDemand";
import { checkSetups } from "../utils/managedOffice";
import { contractVersion, type Work } from "../../client/src/lib/managedContract";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const example = "Put one bag into each shipping tray, separated, in varying positions, label up. ";
const read = (suffix: string) => postedTarget({ summary: example + suffix }) as Work;
it("projects screened descriptions without presuming an output, shift length or quality", () => {
  expect(read("600 trays per 8-hour shift. 99.5% accuracy.")).toMatchObject({
    unit: "tray",
    units: 600,
    windowHours: 8,
    minimumSuccess: 99.5,
  });
  expect(read("600 trays per eight-hour shift, five days a week.")).toMatchObject({
    unit: "tray",
    units: 600,
    windowHours: 8,
  });
  expect(read("600 trays in 8 hrs.")).toMatchObject({ unit: "tray", units: 600, windowHours: 8 });
  expect(read("600 trays per 6 to 8 hour shift.").units).toBeNull();
  expect(read("75 trays/hour.")).toMatchObject({ unit: "tray", units: 75, windowHours: 1 });
  for (const s of [
    "about 75 trays hourly",
    "60-80 trays per hour",
    "60 to 80 trays per hour",
    "100 trays per shift",
    "70 trays per hour and 90 trays per hour",
    "1,000 trays per hour",
  ])
    expect(read(s).units).toBeNull();
  expect(postedTarget({ summary: "Repair our robot." })).toBeUndefined();
  const bucket = demandTotals();
  const w = read("75 trays/hour.");
  bucket.add("review", w);
  bucket.add("review", { ...w, finish: [...w.finish].reverse() });
  expect(bucket.report(false, false).groups).toEqual([
    { source: "review", count: 2, work: { ...w, finish: [...w.finish].sort() } },
  ]);
  expect(() => bucket.add("review", { ...w, email: "private" } as Work)).toThrow();
});
it("identifies research targets from screened posts without inventing a cycle size or unit", () => {
  const work = (summary: string) => postedTarget({ summary });
  expect(work("Stack bowls on the table into a stable stack. Nothing changes. 30 cycles per hour.")).toMatchObject({
    task: "stack", item: "bowl", feed: "table", variation: ["fixed"], finish: ["stable"],
    units: 30, windowHours: 1, unit: "cycle",
  });
  expect(work("Fold towels on the work surface. 300 towels per shift.")).toMatchObject({
    task: "fold", item: "fabric", feed: "table", finish: [], units: null, unit: null, windowHours: null,
  });
  expect(work("Unstack bowls on the table.")).toMatchObject({ task: "unstack", finish: [] });
});
it("refuses bad success counts, rounded misses and jobs slower than the actual target", async () => {
  vi.stubEnv("FULLSHIFT_OFFICE_ORIGIN", "https://safe.example");
  vi.stubEnv("FULLSHIFT_MANAGED_KEY", "k".repeat(43));
  const run = {
    source: "source",
    href: "https://safe.example/",
    arms: ["Arm"],
    cameras: "Camera",
    gripper: "Tool",
    successes: 19,
    attempts: 20,
    elapsedSeconds: 912,
    clips: [],
  };
  const w = read("75 trays per hour.");
  const get = async (work: Work, patch: object) => {
    vi.stubGlobal("fetch", () =>
      Response.json({ version: contractVersion, answers: [{ reason: "matched", run: { ...run, ...patch } }] }),
    );
    return (await checkSetups([work]))[0].reason;
  };
  expect(await get(w, {})).toBe("matched");
  expect(await get(w, { successes: 21 })).toBe("offline");
  expect(await get(w, { elapsedSeconds: 912.001 })).toBe("offline");
  expect(await get(w, { attempts: 100000, successes: 94999 })).toBe("offline");
  expect(await get({ ...w, minimumSuccess: 98 }, {})).toBe("offline");
});
