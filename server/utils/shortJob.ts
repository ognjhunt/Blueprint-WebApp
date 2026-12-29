// A short, plain description can ask for one hourly output and one success rate.
// Recognize only a whole, unambiguous final sentence. Never interpret a current
// rate, budget, cap, per-person rate, correction or a "more than" as a minimum.
// Everything else uses the full extraction in the SAME single model request.
const finalTarget = /(?:^|[.!?]\s+|\n+)(?:we (?:need|require|want)|our (?:goal|target) is|target:)\s+((\d{1,6}) ([a-z]{2,30}) (?:per|an) hour)(?: (?:with|at|and) ((?:at least )?(\d{1,3}(?:\.\d{1,2})?)%\s+(?:success(?: rate)?|accuracy)))?[.!]?\s*$/i;

// Preserve the full fact, staffing, priority and purchasing fields whenever
// the description might need them. False positives just use the longer schema.
const fullReading = [
  /[$€£%<>≤≥\d]/,
  /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|dozen|hundred|thousand|half|quarter|double|twice)\b/i,
  /\b(?:per|hourly|daily|weekly|monthly|tonight|today|currently|now|already|future|later|shifts?|days?|weekdays?|weekends?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|weeks?|months?|nights?|minutes?|seconds?|hours?|hrs?|percent|rate|limit|capacity|batches)\b/i,
  /\b(?:except|instead|actually|cannot|never|without|only|must|no|not|priority|main|first|[a-z]+n't)\b/i,
  /\b(?:hire|hiring|team|person|people|employees?|workers?|operators?|crew|staff\w*|someone|assist\w*|labo[u]?r|pay|wages?|payroll)\b/i,
  /\b(?:budget|costs?|price|money|buy|own|rent|pilot|trial|demo|quote|offer|approval|purchase|lease|financ\w*|manag\w*|decid\w*|install\w*|visit|delivery|supplier)\b/i,
];
const outputUnits = /^(?:trays?|tables?|items?|units?|parts?|boxes|box|pieces?|cartons?|parcels?|kits?|orders?|cycles?|bags?|packs?|packages?|bowls?|cups?|bottles?|bins?|totes?|pallets?|shirts?|towels?)$/i;

export function shortJob(task: string) {
  if (task.length > 320) return;
  const tail = finalTarget.exec(task);
  const description = tail ? task.slice(0, tail.index) : task;
  const words = description.trim().replaceAll("’", "'");
  if (!words || fullReading.some(guard => guard.test(words))) return;
  if (!tail) return { target: null, metrics: [] };
  const [, quote, count, unit, quality, percentage] = tail;
  if (!outputUnits.test(unit) || Number(count) < 1 || (quality && !(Number(percentage) > 0 && Number(percentage) <= 100)))
    return;
  return {
    target: { quote, unit, value: Number(count), period: "hour" as const },
    metrics: quality ? [{ label: "success rate", unit: "percent", goal: "quality", targetQuote: quality, currentQuote: null }] : [],
  };
}
