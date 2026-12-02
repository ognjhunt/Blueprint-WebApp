/**
 * The thank-you page after an outcome answer is recorded (PACKAGE_E E8). It shows the answer (and the reason given with
 * "Not going ahead") and nothing else: no job, no name, no company.
 */
import { Helmet } from "@/lib/helmet";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { OUTCOME_STATE_LABELS, isOutcomeState, outcomeThanks } from "@/lib/jobOutcomeStates";

/** After a side's own final answer, a later link of that side records nothing and says so (review S3). It names only that
 * side's own answer, never the other side's. */
export const outcomeAlreadyRecorded = (label: string) => `You already told us: ${label}. Nothing more is needed.`;

export function outcomeThanksSentence(search: string): string {
  let answer: string | null = null, already: string | null = null, reason: string | null = null;
  try {
    const params = new URLSearchParams(search);
    answer = params.get("answer"); already = params.get("already"); reason = params.get("reason");
  } catch { answer = null; }
  if (isOutcomeState(already)) return outcomeAlreadyRecorded(OUTCOME_STATE_LABELS[already]);
  return isOutcomeState(answer) ? outcomeThanks(answer, reason) : "Thanks.";
}

/**
 * Inside the site's own frame (walk 2026-12-02, F2): the page drew its one sentence in the dark theme's text colour on
 * the light page (contrast 1.14:1), kept the home page's tab title, and had no way onward. The frame gives it the page's
 * text colour, the header's way home, Find jobs and sign-in, and the footer; the tab says "Thanks", and the page is
 * kept out of search like every page an emailed link opens.
 */
export default function JobOutcomeThanks() {
  const sentence = outcomeThanksSentence(typeof window === "undefined" ? "" : window.location.search);
  return <MinimalSiteLayout>
    <Helmet><title>Thanks | Blueprint</title><meta name="robots" content="noindex,nofollow" /></Helmet>
    <div className="bare-page"><div className="bare-screen">
      <h1>{sentence}</h1>
    </div></div>
  </MinimalSiteLayout>;
}
