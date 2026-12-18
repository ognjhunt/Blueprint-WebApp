// Fast offline evaluation of a fresh job, with the production React cost and
// goal components and the real private-request validator. No browser storage,
// email or submission. Keep separate from replay-job-advice (full Chromium).
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { assessJob, updateFor } from "../../client/src/lib/jobAssessment";
import { exampleNumbersFor } from "../../client/src/lib/jobEstimate";
import { US_STATE_NAMES } from "../../client/src/lib/pilotOffers";
import { UPDATE_BUTTON, UPDATE_PRIVACY, UPDATE_VERSION, ROUNDUP_CONSENT, updateDetail, updateReason } from "../../client/src/lib/taskUpdates";
import { EstimateSection } from "../../client/src/components/site/PostEstimate";
import { relatedExample } from "../../client/src/data/companiesNotJoined";
import { JobGoals, RelatedDemo } from "../../client/src/components/site/JobVisual";
import { ResultHeading } from "../../client/src/components/site/TaskEvidence";
import { requestSchema } from "../../server/utils/taskUpdateInput";
import { digest, type Attempt } from "./job-advice-scorecard";
import { casesFor, type Scenario } from "./job-advice-cases";
import { prepare, reviewMisses } from "./job-advice-benchmark";
import { calculatorMisses } from "./job-advice-quality";

// tsx runs this repository's JSX in classic mode outside Vite.
Object.assign(globalThis, { React });
const dom = new JSDOM("<body></body>");
const root: HTMLElement = dom.window.document.body;
const render = (element: React.ReactElement) => {
  root.innerHTML = renderToStaticMarkup(element);
  return root.textContent ?? "";
};
function evaluate(s: Scenario, row: Attempt) {
  const { advice: a, id, suite } = row;
  const missed = reviewMisses(s, a);
  const base = { id, suite, attempt: digest(row), missed, path: "components" };
  if (!a?.facts || !a.kind || (a.uncertain && !a.facts.steps.length))
    return { ...base, mode: "failed" };
  const assessment = assessJob(s.words, a.kind, { answer: "", priority: null }, {}, undefined, undefined, a);
  const { check, state, limit, limitedSavings, partialSavings, goal, targetPace, comparison } = assessment;
  const { people, weekHours, perHour } = check.figures;
  const defaults = exampleNumbersFor(a.kind);
  const numbers = { people: people ?? defaults.people, weekHours: weekHours ?? defaults.weekHours,
    payAnHour: check.pay ?? defaults.payAnHour, perHour: perHour ?? null };
  const touched = { people: people != null, weekHours: weekHours != null, payAnHour: check.pay != null, perHour: perHour != null };
  const text = render(React.createElement(EstimateSection, { kind: a.kind, reviewedGoal: goal, outputUnit: assessment.outputUnit, numbers, touched, best: null,
    serviceLimit: check.maximum, setupMaximum: check.setupMaximum, capacity: comparison, onNumber() {},
    limitedHours: limitedSavings ? partialSavings ? "Some of the shift" : "None" : undefined }));
  const read = (id: string) => {
    const value = root.querySelector("input#start-" + id)?.getAttribute("value");
    return value ? Number(value) : null;
  };
  const calculator = { people: read("people"), hours: read("week-hours"), wage: read("pay"), pace: read("per-hour"),
    examples: text.includes("Example numbers"), payroll: root.querySelector(".dj-band-figure strong")?.textContent ?? "", text };
  missed.push(...calculatorMisses(s, calculator));
  if (a.baseline?.unit && !check.conflict && !root.querySelector('label[for="start-per-hour"]')?.textContent
    ?.toLowerCase().startsWith(a.baseline.unit.toLowerCase() + " ")) missed.push("calculator output unit");
  const related = a.related === true && !a.uncertain && !a.illustration;
  render(React.createElement(ResultHeading, { kind: a.kind, focus: a.focus, uncertain: a.uncertain, related,
    targetPace: !limit && a.target ? targetPace : undefined }));
  const heading = Array.from(root.children, n => n.textContent).join("\n");
  render(React.createElement(JobGoals, { review: a, limit, check, pace: numbers.perHour, target: targetPace, goal }));
  const goals = Array.from(root.querySelectorAll("h2, dt, dd, p"), n => n.textContent).join("\n");
  const e = s.expected, l = s.ledger;
  const fmt = (value: number) => value.toLocaleString("en-US");
  const hours = e?.ceiling != null && e.errors ? e.periodHours ?? 1 : 1;
  if (e?.targetPace && e.perHour && !goals.includes(fmt(e.perHour * hours) + " → " + fmt(e.targetPace * hours))) missed.push("displayed output");
  if (e?.errors && !goals.includes(e.errors[0] + "% → <" + e.errors[1] + "%")) missed.push("displayed quality");
  if (e?.ceiling != null && !root.querySelector(".dj-capacity strong")?.textContent?.startsWith(fmt(e.ceiling) + " ")) missed.push("displayed capacity");
  if (e?.ceiling != null && e.targetPace) {
    const gap = e.targetPace * (e.periodHours ?? 1) - e.ceiling;
    if (gap > 0 && !goals.includes(fmt(gap) + " short of your goal")) missed.push("displayed capacity gap");
  }
  const parsed = requestSchema.safeParse({ ...updateFor(assessment, a.kind, "self"), criterion: assessment.suggested,
    state: state || undefined, consent: UPDATE_VERSION, email: "eval@example.test" });
  if (!parsed.success) missed.push("invalid private request");
  else {
    const saved = parsed.data;
    const c = saved.criterion;
    if (saved.task !== prepare(s).matchingTask || saved.kind !== a.kind ||
        (s.goal && saved.requirements?.primary !== s.goal)) missed.push("saved task");
    for (const q of s.preserve ?? []) if (!saved.task.includes(q)) missed.push("lost requirement: " + q);
    const price = c?.barrier === "price" ? c : undefined;
    if (l && (price?.maximum?.value !== (l.rate ?? l.item) ||
        (price?.maximum && price.maximum.unit !== (l.item ? "usd_item" : "usd_robot_hour")))) missed.push("saved service limit");
    if (l && price?.setupMaximum !== l.setup) missed.push("saved setup limit");
    if (l?.unchanged && !saved.requirements?.retained) missed.push("saved retention");
    const impossible = e?.ceiling != null && e.targetPace && e.ceiling < e.targetPace * (e.periodHours ?? 1);
    if ((c && "minimum" in c ? c.minimum?.value : undefined) !== (impossible ? undefined : e?.targetPace)) missed.push("saved minimum");
    for (const q of [...(a.capacity?.quotes ?? []), a.target?.quote]) if (q && !saved.requirements?.quantities.includes(q)) missed.push("saved quantities");
  }
  const diagram = !a.workflow?.length ? null : a.split ? { check: a.workflow[0].label,
    alternatives: [a.split.normal, a.split.exception].map((when, i) => ({ when, action: a.workflow?.[i+1]?.label })) }
    : { sequence: a.workflow.map(step => step.label) };
  const report = relatedExample(related ? a.kind : null);
  let demo = "";
  if (!(report.current && report.example && report.example.video) && a.demoId) {
    render(React.createElement(RelatedDemo, { review: a }));
    demo = Array.from(root.querySelectorAll("strong, small"), n => n.textContent).join("\n");
  }
  const answer = [heading, [a.approach, a.limitation].filter(Boolean).join(" "), a.question, demo, goals,
    related && a.kind !== "other" ? "No offers for this work yet" : "No confirmed match yet",
    updateReason(!a.uncertain && a.match), "[Your email] [" + UPDATE_BUTTON + "]", updateDetail(!a.uncertain && a.match, assessment.suggested),
    "[ ] " + ROUNDUP_CONSENT + " (optional box, unticked)", UPDATE_PRIVACY].filter(Boolean).join("\n");
  return { ...base, mode: "reviewed", calculator, visible: { answer, diagram } };
}

const rows: Attempt[] = readFileSync(process.argv[2],"utf8").trim().split("\n").map(x => JSON.parse(x));
const suite = rows[0].suite;
const cases = new Map(casesFor(suite).map(s => [s.id, s]));
if (new Set(rows.map(x => x.id)).size !== rows.length) throw Error("Duplicate attempt");
if (rows.length !== cases.size) {
  if (process.argv[3] !== "--partial") throw Error("Incomplete run");
  // Permit offline diagnostics of interrupted runs. Never qualify for a score.
  console.error("Incomplete run. Replaying", rows.length, "of", cases.size, "attempts for diagnostics only.");
  process.exitCode = 1;
}
for (const row of rows) {
  const s = cases.get(row.id);
  if (!s || row.suite !== suite || row.scenario !== digest(s) || s.answer || s.overrides || s.selectedPriority)
    throw Error("Expected unchanged, fresh synthetic cases");
  const result = evaluate(s, row);
  console.log(JSON.stringify(result));
  if (result.missed.length) process.exitCode = 1;
}
dom.window.close();
