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
const currencyAfter = new RegExp(String.raw`^\s*${unit}\b`, "i");
const financial = /\b(?:pay(?:s|ing|roll)?|paid|earn(?:s|ing)?|wages?|salar(?:y|ies)|compensation|budget|prices?|costs?|fees?)\b/i;
const rate = /(?:(?:an?|per|each|\/)\s*(?:hour|hr|h|shift|day|week|month|year)|hourly|daily|weekly|monthly|annually)\b/i;
const startsWithRate = new RegExp("^\\s*" + rate.source, "i");
const priceLink = /^(?:[\s:=,]|\b(?:is|of|at|about|around|up|to|most|under|below|over|max|unchanged|rate|them|each|per|[a-z]+ly)\b)*$/i;
const measurement = /^[ -]?(?:%|(?:people|employees?|workers?|hours?|minutes?|days?|shifts?|[a-z-]+ (?:per|each|every|an?) (?:hour|day|shift|week))\b)/i;

// Bind a financial term to a value. Its presence elsewhere in a job doesn't
// make an order count, a schedule or a staffing constraint private.
function maskValues(sentence: string) {
  if (!financial.test(sentence) && !currency.test(sentence)) return sentence;
  return sentence.replace(values, (value, at: number) => {
    const before = sentence.slice(Math.max(0, at - 80), at);
    const after = sentence.slice(at + value.length, at + value.length + 60);
    if (currencyBefore.test(before) || currencyAfter.test(after) || /^\s*¢/.test(after)) return "…";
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
// Recheck outgoing text independently at the server boundary.
export function hasMoney(raw: string) {
  const text = normalize(raw);
  return /\p{Sc}/u.test(text) || sentences(text).some(s => maskValues(s) !== s);
}

// Omit standalone price statements. Keep the rest of a mixed sentence,
// including restrictions, measurements and later clauses.
function redactAmounts(sentence: string) {
  const masked = maskValues(sentence);
  if (masked === sentence) return sentence;
  const hidden = masked.replace(/…\s*¢/gu, "…").replace(/(?:\p{Sc}|\b(?:usd|gbp))\s*…/giu, "…")
    .replace(new RegExp(String.raw`…\s*${unit}\b`, "gi"), "…");
  const remainder = hidden
    .replace(/…(?:\s*(?:per|an?|\/)\s*(?:(?:completed|finished|robot|operating) )*(?:hour|hr|h|item|order|piece|unit)\b)?/gi, "")
    .trim();
  if (/^(?:we|they|(?:(?:a|our|both|the) )?(?:employees?|workers?|staff)) (?:currently |would |could |can )?(?:pay|earn|earns|make)(?: up to| at most)?(?: +for (?:a robot|robot service)| +each, plus benefits)?[.!? ]*$/i.test(remainder)) return "";
  if (/^(?:our |the )?(?:maximum |hourly |robot |service |employee )*(?:price|wage|cap|budget) (?:is|of)[.!? ]*$/i.test(remainder)) return "";
  if (!/[\p{L}\p{N}]/u.test(remainder)) return "";
  return hidden.replace(/\s+(?:(?:and )?(?:we )?(?:pay|earn)|at) … (?:an?|per) hour(?=[.!?;]|$)/gi, "");
}

export function withoutPay(text: string) {
  if (!hasMoney(text)) return text.trim();
  return sentences(normalize(text)).map(redactAmounts).filter(Boolean).join(" ").trim();
}
