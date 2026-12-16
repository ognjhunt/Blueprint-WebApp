import { LineIcon } from "@/components/site/BenchArt";

/** The three steps of posting a job: Describe, A few taps, Live. */
export const START_STEPS = ["Describe", "A few taps", "Live"] as const;

/**
 * Bench's stepper (2026-12-11): a numbered circle per step on one line, the current one filled with a ring, a done one
 * filled with a tick, the line between them green once passed. The numeral is drawn by the stylesheet from `data-n`, so
 * each step's text is its name alone; the list's name says where the site is. `steps` names other steps: the post page's
 * own three, Describe, Estimate, Companies (owner, 2026-12-16); the job page keeps Describe, A few taps, Live.
 */
export function StartProgress({ step, steps = START_STEPS }: { step: 0 | 1 | 2; steps?: readonly string[] }) {
  return (
    <ol className="dj-progress" aria-label={`Step ${step + 1} of ${steps.length}`}>
      {steps.map((label, index) => (
        <li key={label} className={index < step ? "dj-progress-done" : index === step ? "dj-progress-now" : ""}
          aria-current={index === step ? "step" : undefined}>
          <span className="dj-progress-dot" aria-hidden="true" data-n={index + 1}>{index < step ? <LineIcon name="tick" /> : null}</span>
          <span className="dj-progress-label">{label}</span>
        </li>
      ))}
    </ol>
  );
}
