import type { OfferJobType } from "./pilotOffers";
import type { Goal } from "./checkModel";

// Independent of posting and email consent. A new purpose or provider needs a
// new notice and version. Only the reviewed task is sent, never the form.
export const ADVICE_VERSION = "job-advice-2026-12-16.1";
export const ADVICE_NOTICE = "Fullshift sends only the text shown here to OpenAI for this check. Nothing is posted or emailed. Leave out names, contact details, pay and confidential information.";
export type JobAdvice = { test: string; question: string; kind?: OfferJobType; goal?: Goal };

export function safeAdviceText(raw: string) {
  const text = raw.normalize("NFKC");
  return text.length >= 8 && text.length <= 1200 && /[a-z]/i.test(text)
    && !/[\x00-\x1f$£€¥@<>]|\b(?:pay(?:ing|roll)?|paid|earn(?:s|ing)?|wages?|salar(?:y|ies)|dollars?|cents?|usd|compensation|budget|mailto|https?)\b/i.test(text)
    && !/(?:\d[\s().+-]*){7}|\b\d+\s+(?:[a-z]+\s+){1,4}(?:st|street|ave|avenue|rd|road|lane|ln|blvd|drive|dr)\b|\b\w+\.(?:com|org|net|io)\b/i.test(text);
}

// Only these fixed question/answer pairs can become routing hints. The cost
// question is phrased without payroll terms so the same privacy screen applies.
export const followUps = {
  cost: { question: "How many paid hours could you avoid?", options: ["None", "Some of the shift", "The whole shift"] },
  coverage: { question: "Who can step in if the work stops?", options: ["Someone on site", "Remote help only", "No one until morning"] },
  bedding: { question: "What has to come off the bed?", options: ["Fitted sheets", "Flat sheets", "All bedding"] },
  vegetarian: { question: "How are vegetarian trays identified before adding meat?", options: ["Label or barcode", "Separate line", "By a person"] },
  stains: { question: "Who checks for stains?", options: ["Staff before folding", "The robot must check"] },
  quality: { question: "Which mistakes matter most?", options: ["Wrong items", "Damage", "Missed defects"] },
  packing: { question: "Where do orders pile up?", options: ["Getting items ready", "Packing", "Sealing and labeling"] },
  output: { question: "Where does work back up?", options: ["Before this step", "At this step", "After this step"] },
};

export function reviewedAnswer(follow: { question: string }, choice: string) {
  const question = follow === followUps.cost ? "How much labor time can be removed?" : follow.question;
  return `${question} ${choice}.`;
}

export function answeredFollowUp(task: string) {
  for (const follow of Object.values(followUps)) {
    for (const choice of follow.options) {
      if (task.endsWith(reviewedAnswer(follow, choice))) return { follow, choice };
    }
  }
}
