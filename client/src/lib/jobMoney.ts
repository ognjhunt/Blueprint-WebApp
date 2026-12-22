import { bareNumberMayBePay } from "./numbersFromWords";

// The AI review reads the original. Remove financial amounts only from
// the separate posting and matching copies.
// Keep punctuation with the preceding sentence, including on older Safari.
function sentences(text: string) {
  return text.replace(/([.!?;])\s+/g, "$1\n").split("\n");
}
const digits = String.raw`(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)[km]?`;
const unit = String.raw`(?:dollars?|bucks?|cents?|euros?|usd|gbp)`;
const words = String.raw`(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)`;
const value = String.raw`(?:${digits}|\b${words}(?:[ -]${words})*\b)`;
const values = new RegExp(String.raw`(?:between\s+${value}\s+and\s+${value}|${value}(?:\s*(?:[-–]|to|or)\s*\p{Sc}?\s*${value})?)`, "giu");
const currencyBefore = /(?:\p{Sc}|\b(?:usd|gbp))\s*$/iu;
const currency = new RegExp(String.raw`\p{Sc}|${unit}`, "iu");
const currencyAfter = new RegExp(String.raw`^\s*(?:\p{Sc}|${unit}\b)`, "iu");
const financial = /\b(?:pay(?:s|ing|roll)?|paid|earn(?:s|ing)?|wages?|salar(?:y|ies)|compensation|budget|prices?|costs?|fees?|hourly\s+rates?|labou?r\s+(?:is|runs|rates?))\b/i;
const rate = /(?:(?:an?|per|each|\/)\s*(?:hour|hr|h|shift|day|week|month|year)|hourly|daily|weekly|monthly|annually)\b/i;
const startsWithRate = new RegExp("^\\s*" + rate.source, "i");
const priceLink = /^(?:[\s:=,]|\b(?:is|of|at|about|around|up|to|most|under|below|over|max|unchanged|rate|them|each|per|[a-z]+ly)\b)*$/i;
const measurement = /^[ -]?(?:%|(?:people|employees?|workers?|hours?|minutes?|days?|shifts?|[a-z-]+ (?:per|each|every|an?) (?:hour|day|shift|week))\b)/i;

// "18 an hour", "18/hr", "18 hourly": an hour with nothing named after the number, which is as likely pay as pace.
const bareAnHour = /^\s*(?:(?:gross|net|flat|base|cash)\s+)?(?:per\s+(?:person|worker|head)\s+)?(?:\/\s*(?:hour|hr|h)\b|p\/h\b|(?:an?|per)\s+(?:hour|hr)\b(?!\s*(?:before|later|ago|early)\b)|hourly(?=\s*(?:[.!?,;)]|$|and\b|plus\b)))/i;

function barePay(value: string, before: string, after: string) {
  // A clock time, and "1 an hour" (a frequency, not a wage), stay.
  if (/\d:$/.test(before) || /^(?:1|one)$/i.test(value) || /hundred|thousand|million|\d[km]\b/i.test(value) || !bareAnHour.test(after)) return false;
  const numbers = (value.match(/\d[\d,]*(?:\.\d+)?|\.\d+/g) ?? []).map(n => Number(n.replace(/,/g, "")));
  return bareNumberMayBePay(numbers.length ? Math.max(...numbers) : 0, value);
}

// Bind a financial term to a value. Its presence elsewhere in a job doesn't
// make an order count, a schedule or a staffing constraint private.
function maskValues(sentence: string) {
  return sentence.replace(values, (value, at: number) => {
    const before = sentence.slice(Math.max(0, at - 80), at);
    const after = sentence.slice(at + value.length, at + value.length + 60);
    if (currencyBefore.test(before) || currencyAfter.test(after) || /^\s*¢/.test(after) || barePay(value, before, after)) return "…";
    if (measurement.test(after)) return value;
    if (/^\s+(?:on|in|for|of)\s+(?:(?:our|the) )?(?:payroll|wages?|salary|compensation|fees?)\b/i.test(after)) return "…";
    if (!financial.test(before)) return value;
    const prefix = before.split(financial).pop()!;
    // The recipient can be any job title. A later production clause has
    // its own rate, separate from the employee's compensation.
    const link = prefix.replace(/^\s+(?:our|the|a|an|each|every)\s+(?:[a-z-]+\s+){1,3}/i, " ");
    const laterClause = rate.test(prefix) && /(?:\b(?:and|but|while)\b|[,;])\s+[a-z]/i.test(prefix);
    const payRate = startsWithRate.test(after) && !laterClause;
    return payRate || priceLink.test(link) ? "…" : value;
  });
}

const normalize = (s: string) => s.normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/g, "");

// Omit standalone price statements. Keep the rest of a mixed sentence,
// including restrictions, measurements and later clauses.
function redactAmounts(sentence: string) {
  const masked = maskValues(sentence);
  if (masked === sentence && !/\p{Sc}/u.test(sentence)) return sentence;
  const hidden = masked.replace(/…\s*¢/gu, "…").replace(/(?:(?:\b(?:A|C|US|NZ|HK))?\p{Sc}|\b(?:usd|gbp))\s*…/giu, "…")
    .replace(new RegExp(String.raw`…\s*(?:\p{Sc}|${unit}\b)`, "giu"), "…").replace(/\p{Sc}/gu, "");
  const remainder = hidden
    .replace(/…(?:\s*(?:per|an?|\/)\s*(?:(?:completed|finished|robot|operating) )*(?:hour|hr|h|item|order|piece|unit)\b)?/gi, "")
    .trim();
  if (/^(?:we|they|people|(?:(?:a|our|both|the) )?(?:employees?|workers?|staff)) (?:currently |would |could |can )?(?:pay|earn|earns|make|makes|get|gets)(?: paid)?(?: up to| at most)?(?: +for (?:a robot|robot service)| +each, plus benefits)?[.!? ]*$/i.test(remainder)) return "";
  if (/^(?:our |the )?(?:(?:maximum|hourly|robot|service|employee|labou?r) )*(?:price|wage|cap|budget|rate|labou?r|cost)(?: (?:is|of|runs))?[\s:.!?]*$/i.test(remainder)) return "";
  if (!/[\p{L}\p{N}]/u.test(remainder)) return "";
  return hidden.replace(/\s+(?:(?:and )?(?:we )?(?:pay|earn)|at) … (?:an?|per) hour(?=[.!?;]|$)/gi, "");
}

// One function both finds pay and removes it, run until it finds nothing more, so a posted copy never holds what the
// check would still find.
function stripped(raw: string): string | null {
  let parts = sentences(normalize(raw)), changed = false;
  for (;;) {
    const next = parts.map(redactAmounts);
    if (next.every((part, i) => part === parts[i])) return changed ? parts.join(" ").trim() : null;
    changed = true;
    parts = next.filter(Boolean);
  }
}

// Recheck outgoing text independently at the server boundary.
export function hasMoney(raw: string) {
  return stripped(raw) !== null;
}

export function withoutPay(text: string) {
  return stripped(text) ?? text.trim();
}
