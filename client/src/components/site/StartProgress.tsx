/**
 * The start form's three steps, in their own module: the form shows this line
 * before a job exists, and importing it from DescribedJob put that page's
 * whole graph (job brief, its schema library) on the start form's first load.
 */
import { Check } from "lucide-react";

export const START_STEPS = ["Describe", "A few taps", "Live"] as const;

/** The slim three-dot line: done steps ticked, the current one filled. */
export function StartProgress({ step }: { step: 0 | 1 | 2 }) {
  return <ol className="dj-progress" aria-label={`Step ${step + 1} of ${START_STEPS.length}`}>
    {START_STEPS.map((label, index) => <li key={label} className={index < step ? "dj-progress-done" : index === step ? "dj-progress-now" : ""}
      aria-current={index === step ? "step" : undefined}>
      <span className="dj-progress-dot" aria-hidden="true">{index < step ? <Check size={12} strokeWidth={3} /> : null}</span>
      <span className="dj-progress-label">{label}</span>
    </li>)}
  </ol>;
}
