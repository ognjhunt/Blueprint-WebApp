import { JOB_KIND_TODAY_CHECKED, jobKindTodayOf } from "@/data/jobKindToday";
import { notJoinedForKind } from "@/data/companiesNotJoined";
import type { OfferJobType } from "@/lib/pilotOffers";

// Only keep step flags in React state. Free text and calculator inputs stay in the browser.
const stepsByName = {
  kits: /\bkit(?:s|ting)?\b/i, fragile: /\b(?:glass|fragile|breakable)\b/i,
  carton: /\b(?:cartons?|cardboard)\b/i, bottle: /\bbottles?\b/i,
  shirt: /\bt[ -]?shirts?\b/i, ready: /\b(?:pre[\s\u2010-\u2015-]*sorted|presented|pre[ -]?picked)\b/i,
  check: /\b(?:check|verify|scan)\w*/i, slip: /\bslips?\b/i, tape: /\btap(?:e|ing)\b/i,
  label: /\blabel\w*/i, seal: /\bseal\w*/i, mixed: /\b(?:mixed|assorted|various)\b/i,
  stained: /\bstain\w*/i, diet: /\b(?:vegetarian|allerg\w*)/i, bedding: /\b(?:beds?|sheets?|mattress)\b/i,
  sealFirst: /\bseal\w*\b[\s\S]*\blabel\w*\b/i,
  wrap: /\bwrap\w*/i, tangled: /\b(?:tangled|unsorted)\b/i,
};
export function workSteps(task: string, details?: Record<string, string>) {
  const words = [task, ...Object.values(details ?? {})].join(" ");
  return Object.entries(stepsByName).filter(([, pattern]) => pattern.test(words)).map(([name]) => name).join(" ");
}

function packingCheck(has: (step: keyof typeof stepsByName) => boolean, bottleneck?: string) {
  if (bottleneck === "Sealing and labeling") return "Can it close each package securely and match the right label to each order, even after a stop?";
  if (bottleneck === "Getting items ready") return "Can it pick the right items from your usual mix without someone sorting or positioning them first?";
  const checks = [
    has("check") && "check the order", has("slip") && "insert the slip",
    has("tape") && "tape the carton", has("sealFirst") && "seal the package", has("label") && "apply the right label", has("seal") && !has("sealFirst") && "seal the package",
  ].filter(Boolean);
  const extra = checks.length ? " Ask for a full run to see whether it can " + checks.join(", then ") + "." : "";
  if (has("kits")) return "Can it build mixed kits with the right count of each part and flag missing pieces?" + extra;
  if (has("carton") || has("fragile")) {
    const item = has("bottle") ? "each bottle" : "each item";
    return "We have no comparable example for this whole order. Can it place " + item +
      (has("carton") ? " in the carton" : "") + (has("fragile") ? " without breakage?" : " in the right count?") + extra;
  }
  // Plain words (site audit, 2026-12-17): "presented" is robotics jargon. The `ready` pattern above still reads it in the
  // site's own words.
  if (has("ready") || has("shirt")) return "Start with one " + (has("shirt") ? "shirt laid flat, ready" : "item set out ready") +
    " to pick up. Does it go into your mailer without catching in the opening?" + extra;
  return "Putting an item that is already set out into a mailer is one step. Can it also pick assorted items, check the order and seal the bag?" + extra;
}

const questions: Partial<Record<OfferJobType, string>> = {
  palletizing: "Can it keep up with your line and stack each case size in the right pattern?",
  machine_tending: "Can it load your fixture and handle the door and controls between cycles?",
  laundry_folding: "Can it separate a tangled load and fold your mix of sizes to the standard you need?",
  sorting: "Can it tell similar items apart and set exceptions aside?",
  transport: "Can it manage your carts, doors and shared aisles?",
  cleaning: "Which surfaces and obstacles would still need a person?",
  food_portioning: "Can it portion your ingredients accurately at line speed?",
  pick_and_place: "Can it grip your items when they overlap or arrive in different positions?",
};

// The public directory is the authority for which outside sources may be named here.
// The private job page retains its separate count-only rule.
export function relatedExample(kind: OfferJobType | null) {
  const entry = jobKindTodayOf(kind);
  const example = entry?.state === "at_sites_today" && entry.examples.find(item =>
    item.basis === "own_site" && notJoinedForKind(kind).some(company => company.name === item.company));
  const checked = example ? example.checked : JOB_KIND_TODAY_CHECKED;
  const age = Date.now() - Date.parse(checked);
  const current = age >= 0 && age <= 180 * 86400000;
  return { example, checked, current };
}

// The result describes the published example, never a claim of site fit.
const work: Partial<Record<OfferJobType, string>> = {
  sorting: "sorting", packing_kitting: "packing", laundry_folding: "folding laundry",
  palletizing: "stacking cases", pick_and_place: "picking items", machine_tending: "tending machines",
  transport: "moving materials", cleaning: "cleaning", food_portioning: "portioning food",
};

export function ResultHeading({ kind, uncertain, related }: { kind: OfferJobType | null; uncertain?: boolean; related?: boolean }) {
  const { example, current } = relatedExample(kind);
  if (uncertain || !kind || !work[kind]) return <h1>This job needs a closer look.</h1>;
  if (!example || !current || related === false) return <h1>We need more evidence for this job.</h1>;
  return <>
    <h1>A robot could help with {work[kind]}.</h1>
    <p className="dj-result-source"><a href={example.source} target="_blank" rel="noreferrer">{example.company}</a>{" "}
      {example.company === "Ultra" && kind === "sorting" ? "says its warehouse robots sort items using two arms."
        : example.company === "Ultra" && kind === "packing_kitting" ? "reports packing items into plastic bags."
        : example.company === "Weave Robotics" && kind === "laundry_folding" ? "reports folding towels and linens at customer sites."
        : "reports doing similar work."}</p>
  </>;
}

export function TaskEvidence({ kind, steps, pace, bottleneck, compact }: { compact?: boolean; bottleneck?: string; kind: OfferJobType | null; steps: string; pace: number | null }) {
  const { example, checked, current } = relatedExample(kind);
  const has = (step: keyof typeof stepsByName) => steps.split(" ").includes(step);
  const question = kind === "packing_kitting" ? packingCheck(has, bottleneck)
    : kind === "palletizing" && has("mixed") ? "Ask to see mixed case sizes stacked in your pattern without crushing the lower layers."
    : kind === "palletizing" && has("wrap") ? "Who wraps the load and moves the finished pallet away?"
    : kind === "food_portioning" && has("diet") ? "Check how restricted trays are identified and how the line prevents the wrong ingredient being added."
    : kind === "laundry_folding" && has("stained") ? "Folding does not establish stain detection. Ask for a run that rejects stained pieces and stacks the clean ones to your count."
    : kind === "laundry_folding" && has("tangled") ? "Try a tangled load. How often does someone need to separate pieces before folding?"
    : kind && questions[kind];
  // Keep the step tied to its source if a different company becomes the first eligible example.
  let report = example && example.company + " reports the following. " + example.line;
  if (example && example.company === "Ultra" && kind === "packing_kitting") {
    report = has("kits") ? "Ultra lists kitting as a job its two-arm station does."
      : "Ultra says its two-arm station packs items in plastic bags.";
  } else if (example && example.company === "Tutor Intelligence" && kind === "palletizing") {
    report = "Tutor Intelligence says its mobile arms stack goods on pallets.";
  } else if (example && example.company === "Weave Robotics" && kind === "laundry_folding") {
    report = "Weave Robotics says its robot folds towels and linens.";
  }
  return <section className="dj-evidence" aria-live="polite" aria-labelledby="today-heading">
    <h3 id="today-heading" tabIndex={-1}>What robots can do today</h3>
    {example ? <>
      <p>{kind === "packing_kitting" && !has("kits") && (has("carton") || has("fragile")) ? "Related work only. " : ""}{report}</p>
      {!compact && question && <p><strong>Still to check</strong> · {question}
        {kind === "packing_kitting" && pace !== null && pace > 0 && ` Count only complete, undamaged orders. Can it sustain ${pace} an hour including stops?`}</p>}
      <p className="bare-helper"><a href={example.source} target="_blank" rel="noreferrer">{example.company} website</a>
        {" · Checked "}<time dateTime={checked}>{checked}</time>. {current ? "Company report. We haven’t checked performance at your site." : "This report may be out of date. Current capability is unknown."}</p>
    </> : <p>{has("bedding") && "Moving a cart doesn’t show a robot can remove fitted sheets. "}We don’t have a current company example for this work. Whether a robot could do it here is still open. Our sources were checked {checked}.</p>}
  </section>;
}
