/**
 * What counts as done, asked after posting (design 2026-12-14, 6): the last screen of the quick questions and its own
 * block on the job page. The question changes with the job; any other job is asked "What counts as success?".
 *
 * The answer is the job's success rule, saved where it has always been (`successCriteria.successDefinition`, through
 * `POST /api/site-task-brief/:token/confirm`). Companies read it as before, screened, under "What counts as done".
 */
import { jobKindFromWords } from "./jobDetailKinds";
import type { OfferJobType } from "./pilotOffers";

export const SUCCESS_QUESTION_DEFAULT = "What counts as success?";
const SUCCESS_QUESTIONS: Partial<Record<OfferJobType, string>> = {
  packing_kitting: "What needs to be finished before an order is ready to ship?",
  laundry_folding: "How should each piece be folded and stacked?",
  palletizing: "What should a finished pallet look like?",
  food_portioning: "How much goes in each tray, and how close does it need to be?",
  sorting: "What happens if an item goes into the wrong bin?",
  machine_tending: "What does the worker do between removing one part and starting the next?",
};

/**
 * The question for a job: by the job's kind of record when it is one of the six, else by the kind its own words say
 * plainly (`jobKindFromWords`), else the general question.
 */
export function successQuestionFor(kind: OfferJobType | null | undefined, words?: string | null): string {
  const asked = (value: OfferJobType | null | undefined) => (value ? SUCCESS_QUESTIONS[value] : undefined);
  return asked(kind) ?? asked(words ? jobKindFromWords(words) : null) ?? SUCCESS_QUESTION_DEFAULT;
}

/** The block's heading on the job page, as companies read the answer. */
export const SUCCESS_RULE_HEADING = "What counts as done";
export const SUCCESS_RULE_SAVE = "Save";
export const SUCCESS_RULE_SAVED = "Saved.";
export const SUCCESS_RULE_NOT_SAVED = "Your answer could not be saved. Try again shortly.";
export const SUCCESS_RULE_EMPTY = "Type an answer, or skip it for now.";
/** Under a box that holds the brief's draft (design 2026-12-14, "The draft"): it is the job's answer only once saved. */
export const SUCCESS_RULE_DRAFTED = "We drafted this from your description. Change anything that is not right, then save.";
/** The longest answer the route takes (`successDefinition`). */
export const SUCCESS_RULE_MAX = 1000;
