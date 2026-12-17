import type { JobAdvice } from "./jobAdvice";
import { assessJob, updateFor, type Selection } from "./jobAssessment";
import type { DescribedJob } from "./describedJob";
import { cleanJobDetails } from "./jobDetails";
import { parseJobNumbers, type JobNumbers } from "./jobNumbers";
import { readSiteCaptureRecovery, siteCaptureDraftKey } from "./siteCaptureDraft";
import { TASK_SOURCE, type UpdateTask } from "./taskUpdates";

// The directory needs a pointer to this tab's checked draft, not another
// copy of its text, contact fields, or estimate. Never put it in a URL.
const KEY = "fs-checked-draft:v1";
// The screened review lives only in this tab's memory, never in browser storage.
let active: { storageKey: string; draftId: string; task: string; review: JobAdvice } | undefined;
export function rememberCheck(storageKey: string, draftId: string, selection: Selection, source: UpdateTask["source"],
  reviewed?: { task: string; review: JobAdvice }) {
  active = reviewed && { storageKey, draftId, ...reviewed };
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ storageKey, draftId, ...selection, source }));
  } catch { /* Storage is optional. */ }
}

export function directoryCheck(job: DescribedJob, uid: string | null) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    const base = siteCaptureDraftKey(uid, "default");
    if (!saved || !job.kind || !job.draftId || saved.draftId !== job.draftId ||
        typeof saved.storageKey !== "string" || !(saved.storageKey === base ||
          (saved.storageKey.startsWith(base + ":") && /^[a-f0-9-]{36}$/.test(saved.storageKey.slice(base.length + 1)))) ||
        !Object.prototype.hasOwnProperty.call(TASK_SOURCE, saved.source) ||
        ![null, "output", "quality", "cost", "nights", "staffing"].includes(saved.priority)) return;
    const recovery = readSiteCaptureRecovery(saved.storageKey);
    if (!recovery || recovery.pending || recovery.requestId !== job.draftId) return;
    const { draft } = recovery;
    if (!draft.task.trim() || draft.kind !== job.kind) return;
    const words = [draft.task.trim(), ...Object.values(cleanJobDetails(draft.details) ?? {})].join("\n");
    const overrides: JobNumbers = {};
    for (const key of ["people", "perHour", "weekHours"] as const) {
      const value = job.numbers[key];
      if (job.touched[key] && value !== null && parseJobNumbers({ [key]: value }).ok) overrides[key] = value;
    }
    // Compare like for like. A pace read from the review is not a manual correction.
    const checked = active && active.draftId === job.draftId && active.storageKey === saved.storageKey &&
      active.review.kind === job.kind ? assessJob(words, job.kind, saved, overrides, undefined, undefined, active.review) : null;
    const assessment = checked && checked.task === active?.task ? checked : assessJob(words, job.kind, saved, overrides);
    const task = updateFor(assessment, job.kind, saved.source);
    return { task, state: assessment.state, suggested: assessment.suggested, limitedSavings: assessment.limitedSavings };
  } catch { return; }
}
