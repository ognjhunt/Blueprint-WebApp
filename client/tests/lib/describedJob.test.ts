/**
 * What this browser remembers about the job being described (owner, 2026-12-16): its kind, the numbers typed for the
 * estimate (pay an hour included, which lives only here) and which the person changed; and the company picked to meet.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DESCRIBED_JOB_KEY, PICKED_COMPANY_KEY, clearDescribedJob, clearPickedCompany, readDescribedJob, readPickedCompany, useDescribedJob,
  writeDescribedJob, writePickedCompany, type DescribedJob,
} from "@/lib/describedJob";
import { exampleNumbersFor } from "@/lib/jobEstimate";

const JOB: DescribedJob = { kind: "packing_kitting", numbers: { ...exampleNumbersFor("packing_kitting"), payAnHour: 22.5 },
  touched: { people: false, weekHours: false, payAnHour: true, perHour: false }, atIso: "2026-12-16T10:00:00.000Z" };
const SLUG = "c-0123456789abcdef0123";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { vi.restoreAllMocks(); });

describe("the described job", () => {
  it("round-trips, and clears", () => {
    expect(readDescribedJob()).toBeNull();
    writeDescribedJob(JOB);
    expect(readDescribedJob()).toEqual(JOB);
    writeDescribedJob({ ...JOB, kind: null, numbers: { people: null, weekHours: null, payAnHour: null, perHour: null } });
    expect(readDescribedJob()!.kind).toBeNull();
    clearDescribedJob();
    expect(readDescribedJob()).toBeNull();
    expect(localStorage.getItem(DESCRIBED_JOB_KEY)).toBeNull();
  });

  it("reads untouched numbers as the current example for the job's kind; touched ones as they were left", () => {
    // A job stored before 2026-12-16's "BLS pay, empty pace" (owner): the old example of 1, 40, 25 and 40, untouched.
    const old = { kind: "palletizing", numbers: { people: 1, weekHours: 40, payAnHour: 25, perHour: 40 },
      touched: { people: false, weekHours: false, payAnHour: false, perHour: false }, atIso: "2026-12-16T09:00:00.000Z" };
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify(old));
    expect(readDescribedJob()!.numbers).toEqual({ people: 1, weekHours: 40, payAnHour: 19, perHour: null });
    // The same with the pace and the pay typed by the person: kept.
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...old, numbers: { ...old.numbers, people: 2, payAnHour: 31 },
      touched: { people: true, weekHours: false, payAnHour: true, perHour: true } }));
    expect(readDescribedJob()!.numbers).toEqual({ people: 2, weekHours: 40, payAnHour: 31, perHour: 40 });
    // No kind read yet: the general pay.
    localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...old, kind: null }));
    expect(readDescribedJob()!.numbers).toEqual({ people: 1, weekHours: 40, payAnHour: 25, perHour: null });
    // The storage key and shape are as before.
    expect(Object.keys(JSON.parse(localStorage.getItem(DESCRIBED_JOB_KEY)!)).sort()).toEqual(["atIso", "kind", "numbers", "touched"]);
  });

  it("reads anything malformed as nothing", () => {
    const stored = (value: unknown) => { localStorage.setItem(DESCRIBED_JOB_KEY, typeof value === "string" ? value : JSON.stringify(value)); return readDescribedJob(); };
    expect(stored("{not json")).toBeNull();
    expect(stored([])).toBeNull();
    expect(stored({ ...JOB, kind: "juggling" })).toBeNull();
    expect(stored({ ...JOB, numbers: { ...JOB.numbers, people: "1" } })).toBeNull();
    expect(stored({ ...JOB, numbers: { ...JOB.numbers, wage: 3 } })).toBeNull();
    expect(stored({ ...JOB, numbers: { people: 1 } })).toBeNull();
    expect(stored({ ...JOB, touched: { ...JOB.touched, perHour: "yes" } })).toBeNull();
    expect(stored({ ...JOB, atIso: "yesterday" })).toBeNull();
    expect(stored({ ...JOB, extra: 1 })).toBeNull();
  });

  it("never throws when storage is unavailable, and reads nothing", () => {
    writeDescribedJob(JOB);
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
    expect(() => writeDescribedJob(JOB)).not.toThrow();
    expect(readDescribedJob()).toBeNull();
    expect(() => clearDescribedJob()).not.toThrow();
    expect(() => writePickedCompany({ slug: SLUG, name: "North" })).not.toThrow();
    expect(readPickedCompany()).toBeNull();
  });

  it("the hook re-reads on a write in this tab and on another tab's storage event", () => {
    const { result } = renderHook(() => useDescribedJob());
    expect(result.current).toBeNull();
    act(() => writeDescribedJob(JOB));
    expect(result.current).toEqual(JOB);
    act(() => {
      localStorage.setItem(DESCRIBED_JOB_KEY, JSON.stringify({ ...JOB, kind: "sorting" }));
      window.dispatchEvent(new StorageEvent("storage", { key: DESCRIBED_JOB_KEY }));
    });
    expect(result.current!.kind).toBe("sorting");
    act(() => clearDescribedJob());
    expect(result.current).toBeNull();
  });
});

describe("the picked company", () => {
  it("round-trips in session storage, with or without a request id, and clears", () => {
    writePickedCompany({ slug: SLUG, name: "North Robotics" });
    expect(readPickedCompany()).toEqual({ slug: SLUG, name: "North Robotics" });
    expect(localStorage.getItem(PICKED_COMPANY_KEY)).toBeNull();
    writePickedCompany({ slug: SLUG, name: "North Robotics", requestId: "req-1" });
    expect(readPickedCompany()).toEqual({ slug: SLUG, name: "North Robotics", requestId: "req-1" });
    clearPickedCompany();
    expect(readPickedCompany()).toBeNull();
  });

  it("refuses a bad slug, a blank or overlong name, or another key", () => {
    for (const bad of [{ slug: "north", name: "North" }, { slug: SLUG, name: "  " }, { slug: SLUG, name: "x".repeat(121) },
      { slug: SLUG, name: "North", email: "a@b.co" }, { slug: SLUG, name: "North", requestId: 7 }]) {
      sessionStorage.setItem(PICKED_COMPANY_KEY, JSON.stringify(bad));
      expect(readPickedCompany(), JSON.stringify(bad)).toBeNull();
    }
    writePickedCompany({ slug: "north", name: "North" });
    expect(readPickedCompany()).toBeNull();
    writePickedCompany({ slug: SLUG, name: "x".repeat(120) });
    expect(readPickedCompany()!.name).toHaveLength(120);
  });
});
