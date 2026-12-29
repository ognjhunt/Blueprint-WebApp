import { firstReading, outside } from "../../client/src/lib/firstRobot";
import { contractVersion, type Demand, type DemandGroup, type Work } from "../../client/src/lib/managedContract";
import type { PublicJob } from "./publicJobPages";
import { robotWork } from "./managedOffice";

// Only words already screened for the open public job page enter this projection.
// No paid model call or access to the original inbound request. A public description
// is a lead for research and can never create a deployment, contact or public yes.
export function postedTarget(job: Pick<PublicJob, "summary">): Work | undefined {
  const text = job.summary.toLowerCase();
  if (outside(text)) return;
  const w = firstReading(text);
  // Older public summaries have no agent-supplied work fields. Keep this
  // extra context in research only. A stack or a towel is not a unit of
  // output unless the posting also states what one cycle produces.
  if (w.task === "fold" && !w.item && /\btowels?\b/.test(text)) w.item = "fabric";
  if (!w.feed && /\b(?:from|on) (?:the |a )?(?:table|work surface)\b/.test(text)) w.feed = "table";
  if (w.task === "stack" && /\b(?:stable|steady) stack(?:s)?\b/.test(text)) w.finish.push("stable");
  if (w.task === "fold" && /\b(?:correctly folded|correct fold)\b/.test(text)) w.finish.push("folded");
  // Accept one explicit deadline with an output unit. "Per shift" and a range
  // cannot establish an hourly target without more information.
  const hoursInWords = [
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
  ];
  const normalized = text.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?=[- ](?:hours?|hrs?)\b)/g,
    (word) => String(hoursInWords.indexOf(word) + 1),
  );
  const rates = [
    ...normalized.matchAll(
      /(?<![\d,.\-–])\b([1-9]\d{0,8})\s+(trays?|kits?|orders?|items?|parts?|box(?:es)?|packs?|cycles?|tables?)\s*(?:(?:per|each|an?|\/)\s*(?:hour|hr)|(?:in|per|every|each)\s+(?:an?\s+)?([1-9]\d{0,2})[- ](?:hours?|hrs?)(?: shift)?)\b/g,
    ),
  ];
  if (
    rates.length === 1 &&
    !/(?:\d\s*(?:[-–]|to)|up to|between|about|roughly|approximately|usually|around|currently|at most)\s*\d/i.test(
      normalized,
    )
  ) {
    const [, n, unit, h] = rates[0];
    const hours = Number(h ?? 1);
    if (hours <= 744) {
      w.units = Number(n);
      w.windowHours = hours;
      w.unit = unit.replace(/boxes$/, "box").replace(/s$/, "") as Work["unit"];
    }
  }
  const targets = [
    ...text.matchAll(/\b(100|[1-9]\d?(?:\.\d+)?)\s*%\s+(?:independent )?(?:accuracy|successful|success)\b/g),
  ];
  if (targets.length === 1) w.minimumSuccess = Number(targets[0][1]);
  else if (/%|quality target|error rate/.test(text)) w.finish.push("other");
  return robotWork.parse(w);
}

export function demandTotals() {
  const byTarget = new Map<string, DemandGroup>();
  function add(source: DemandGroup["source"], input: Work) {
    const w = robotWork.parse(input);
    w.finish.sort();
    w.variation.sort();
    const key = JSON.stringify([source, w]);
    const prior = byTarget.get(key);
    if (prior) prior.count++;
    else byTarget.set(key, { source, work: w, count: 1 });
  }
  function report(partial: boolean, postsUnavailable: boolean): Demand {
    return { version: contractVersion, groups: [...byTarget.values()], partial, postsUnavailable };
  }
  return { add, report };
}
