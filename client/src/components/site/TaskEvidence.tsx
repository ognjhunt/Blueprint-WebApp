import { JOB_KIND_TODAY_CHECKED, jobKindTodayOf } from "@/data/jobKindToday";
import { notJoinedForKind } from "@/data/companiesNotJoined";
import type { OfferJobType } from "@/lib/pilotOffers";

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
export function TaskEvidence({ kind, kits }: { kind: OfferJobType | null; kits: boolean }) {
  const entry = jobKindTodayOf(kind);
  const example = entry?.state === "at_sites_today" && entry.examples.find(item =>
    item.basis === "own_site" && notJoinedForKind(kind).some(company => company.name === item.company));
  const checked = example ? example.checked : JOB_KIND_TODAY_CHECKED;
  const age = Date.now() - Date.parse(checked);
  const current = age >= 0 && age <= 180 * 86400000;
  const question = kind === "packing_kitting" ? kits
    ? "Can it build mixed kits with the right count of each part and flag missing pieces?"
    : "Putting a presented item in a mailer is one step. Can it also pick assorted items, check the order and seal the bag?"
    : kind && questions[kind];
  // Keep the step tied to its source if a different company becomes the first eligible example.
  let report = example && example.company + " reports the following. " + example.line;
  if (example && example.company === "Ultra" && kind === "packing_kitting") {
    report = kits ? "Ultra lists kitting as a job its two-arm station does."
      : "Ultra says its two-arm station packs items in plastic bags.";
  } else if (example && example.company === "Tutor Intelligence" && kind === "palletizing") {
    report = "Tutor Intelligence says its mobile arms stack goods on pallets.";
  } else if (example && example.company === "Weave Robotics" && kind === "laundry_folding") {
    report = "Weave Robotics says its robot folds towels and linens.";
  }
  return <section className="dj-evidence" aria-live="polite" aria-labelledby="today-heading">
    <h3 id="today-heading" tabIndex={-1}>What robots can do today</h3>
    {example ? <>
      <p>{report}</p>
      {question && <p><strong>Still to check</strong> · {question}</p>}
      <p className="bare-helper"><a href={example.source} target="_blank" rel="noreferrer">{example.company} website</a>
        {" · Checked "}<time dateTime={checked}>{checked}</time>. {current ? "Company report. We haven’t checked performance at your site." : "This report may be out of date. Current capability is unknown."}</p>
    </> : <p>We don’t have a current company example for this work. Whether a robot could do it here is still open. Our sources were checked {checked}.</p>}
  </section>;
}
