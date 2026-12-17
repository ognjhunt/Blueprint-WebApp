// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { directoryCheck, rememberCheck } from "@/lib/checkedDraft";
import { newSiteCaptureRecovery, siteCaptureDraftKey } from "@/lib/siteCaptureDraft";
import type { DescribedJob } from "@/lib/describedJob";

afterEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

it("the directory can only recover the active account's matching draft and allowed fields", () => {
  const recovery = newSiteCaptureRecovery();
  const storageKey = siteCaptureDraftKey("manager", "default");
  Object.assign(recovery.draft, {
    kind: "packing_kitting", task: "Pack glass bottles in Austin, Texas. We pay $25 an hour. We need 80 orders an hour.",
    email: "private@example.test", location: "123 Secret Street", details: { unusual: "Reject chips." },
  });
  const job: DescribedJob = {
    draftId: recovery.requestId, kind: "packing_kitting", atIso: new Date().toISOString(),
    numbers: { people: 1, payAnHour: 25, weekHours: 40, perHour: 62 },
    touched: { people: false, payAnHour: true, weekHours: false, perHour: true },
  };
  localStorage.setItem(storageKey, JSON.stringify(recovery));
  expect(directoryCheck(job, "manager")).toBeUndefined();
  rememberCheck(storageKey, job.draftId!, { priority: "output", answer: "Sealing and labeling" }, "self");
  expect(JSON.stringify(sessionStorage)).not.toMatch(/bottles|private@|Street|\$25|Reject/);
  const checked = directoryCheck(job, "manager")!;
  expect(checked.state).toBe("TX");
  expect(checked.task.task).toContain("Reject chips.");
  expect(checked.task.task).toContain("Sealing and labeling");
  expect(checked.task.task).toContain("62 completed per hour");
  expect(JSON.stringify(checked)).not.toMatch(/private@|Street|25|40 hours|payAnHour/);
  expect(directoryCheck(job, null)).toBeUndefined();
  expect(directoryCheck(job, "different")).toBeUndefined();
  expect(directoryCheck({ ...job, kind: "sorting" }, "manager")).toBeUndefined();
  expect(directoryCheck({ ...job, draftId: "stale" }, "manager")).toBeUndefined();
  localStorage.removeItem(storageKey);
  expect(directoryCheck(job, "manager")).toBeUndefined();
});

it("reuses reviewed goals and constraints only for an unchanged tab draft", () => {
  const recovery = newSiteCaptureRecovery();
  const storageKey = siteCaptureDraftKey("manager", "default");
  const task = "Pack skincare samples. Keep the team. Later we might run at night.";
  Object.assign(recovery.draft, { kind: "packing_kitting", task });
  const job: DescribedJob = {
    draftId: recovery.requestId, kind: "packing_kitting", atIso: new Date().toISOString(),
    numbers: { people: 1, payAnHour: 25, weekHours: 40, perHour: null },
    touched: { people: false, payAnHour: false, weekHours: false, perHour: false },
  };
  localStorage.setItem(storageKey, JSON.stringify(recovery));
  rememberCheck(storageKey, recovery.requestId, { priority: null, answer: "" }, "self", { task, review: {
    kind: "packing_kitting", goal: "quality", capability: "check each item", question: null,
    facts: { steps: ["Pack skincare samples"], constraints: [], bottlenecks: [], quantities: [], exceptions: [],
      secondary: [], retained: "Keep the team", future: ["Later we might run at night"] },
  } });
  expect(JSON.stringify(sessionStorage)).not.toMatch(/skincare|Keep the team/);
  expect(directoryCheck(job, "manager")).toMatchObject({ limitedSavings: true,
    task: { task, requirements: { primary: "quality", retained: "Keep the team" } } });
  recovery.draft.task = "Pack spare parts.";
  localStorage.setItem(storageKey, JSON.stringify(recovery));
  expect(directoryCheck(job, "manager")?.task.requirements).toBeUndefined();
});
