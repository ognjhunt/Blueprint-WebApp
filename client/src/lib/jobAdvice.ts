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
