import { itemNoun, todayAMonth, usd, usdCents, type EstimateNumbers } from "@/lib/jobEstimate";
import type { OfferJobType } from "@/lib/pilotOffers";
import type { Check, minimumGap } from "@/lib/jobCheck";
import type { Goal } from "@/lib/checkModel";
import type { Reading } from "@/lib/localJobReader";
import type { ReactNode } from "react";

const labels = { output: "More output", cost: "Lower cost", nights: "Cover nights", staffing: "Staffing", quality: "Quality" };
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

export function followUp(check: Check, goal: Goal | null, kind: OfferJobType | null, words: string) {
  if (goal === "cost") return { question: "How many paid hours could you avoid?", options: ["None", "Some of the shift", "The whole shift"] };
  if (goal === "nights" || goal === "staffing") return { question: "Who can step in if the work stops?", options: ["Someone on site", "Remote help only", "No one until morning"] };
  if (check.workflow === "bedding") return { question: "What has to come off the bed?", options: ["Fitted sheets", "Flat sheets", "All bedding"] };
  if (kind === "food_portioning" && /vegetarian/i.test(words)) return { question: "How are vegetarian trays identified before adding meat?", options: ["Label or barcode", "Separate line", "By a person"] };
  if (kind === "laundry_folding" && /stain/i.test(words)) return { question: "Who checks for stains?", options: ["Staff before folding", "The robot must check"] };
  if (goal === "quality") return { question: "Which mistakes matter most?", options: ["Wrong items", "Damage", "Missed defects"] };
  if (kind === "packing_kitting" && goal === "output") return { question: "Where do orders pile up?", options: ["Getting items ready", "Packing", "Sealing and labeling"] };
  if (goal === "output") return { question: "Where does work back up?", options: ["Before this step", "At this step", "After this step"] };
  return null;
}

export function JobDecision({ check, goal, select, answer, onAnswer, follow, kind, numbers, example, reading, gap, children }: {
  check: Check; goal: Goal | null; select: (goal: Goal) => void; answer: string; onAnswer: (s: string) => void;
  follow: ReturnType<typeof followUp>; kind: OfferJobType | null; numbers: EstimateNumbers;
  gap?: ReturnType<typeof minimumGap>; example: boolean; reading: Reading | null; children: ReactNode;
}) {
  const { hours, target, perShift, shifts, noHiring, required } = check;
  const pace = numbers.perHour;
  const output = goal === "output";
  const current = hours && pace ? hours * pace : null;
  const wages = todayAMonth(numbers);
  const shiftPay = hours && numbers.payAnHour && numbers.people ? hours * numbers.payAnHour * numbers.people : null;
  const units = itemNoun(kind) + "s";
  const extra = output && !check.conflict && target && perShift && current ? target - current : null;
  const rate = output && required;
  const headline = extra && extra > 0 && current ? `You need ${fmt(extra)} more ${units} per shift (${(extra / current * 100).toFixed(1)}%).`
    : rate ? `Your target is ${fmt(rate)} finished ${units} an hour.`
    : output ? "How much more could you finish?"
    : goal === "cost" ? shiftPay ? `${example ? "Example wages" : "Wages"} per shift come to ${usdCents(shiftPay)}.` : "Which paid hours could you save?"
    : goal === "nights" ? "Who handles a stop at night?"
    : goal === "staffing" ? "How much of the shift still needs a person?"
    : goal === "quality" ? "Count only work that passes inspection."
    : check.workflow === "bedding" ? "Can a robot remove the sheets?"
    : null;
  return <div className="dj-decision">
    <div className="dj-goals" role="group" aria-label="What matters most?">
      <span>{goal ? "Your priority" : "What matters most? (optional)"}</span>
      {(Object.keys(labels) as Goal[]).map(key => <button type="button" key={key}
        aria-pressed={goal === key} onClick={() => select(key)}>{labels[key]}</button>)}
    </div>
    <div aria-live="polite" className="dj-answer">
      {headline && <h3>{headline}</h3>}
      {gap && <p><strong>{gap.name}’s published minimum would cost about {usd(gap.gap)} more a month</strong> than {example ? "the example wages" : "your wages"}, before setup.
        You’d pay for {gap.minimum} hours at the lowest published rate and use about {Math.round(gap.hours)}. This is outside research. See the source below.</p>}
      {check.conflict && <p>Some numbers disagree. Check the hours, pace and pay below before relying on this estimate.</p>}
      {rate && <p>Allow for stops and rejects. {noHiring ? "Keep the same staffing." : "Check who needs to help."}</p>}
      {rate && current && perShift && hours && target ? <table>
        <thead><tr><th>{units[0].toUpperCase() + units.slice(1)}</th><th>Today</th><th>Goal</th></tr></thead>
        <tbody>{[[`Per shift (${hours} h)`, current, target], ["Per hour", pace!, rate],
          ...(shifts && shifts * hours === numbers.weekHours ? [["Per week", current * shifts, target * shifts]] : [])].map(([label, a, b]) =>
          <tr key={label}><th scope="row">{label}</th><td>{fmt(+a)}</td><td>{fmt(+b)}</td></tr>)}</tbody>
      </table> : output && !rate ? <p>Include a target and time period, such as finished orders per eight-hour shift.</p> : null}
      {goal === "cost" && <p>{answer === "None" ? "Unchanged payroll means no direct wage savings." :
        "Only paid hours you can remove count as wage savings. Include setup, minimums and ongoing help in the comparison."}</p>}
      {(goal === "nights" || goal === "staffing") && <p>Ask for a full shift showing who replenishes supplies, clears jams and restarts the equipment.
        {answer === "Remote help only" ? " Check which stops require someone physically present." : ""}</p>}
      {goal === "quality" && <p>Compare rejects and rework at normal line speed. Ask how exceptions are caught.</p>}
      {kind === "food_portioning" && pace && pace > 0 && <p>At {fmt(pace)} portions an hour, the line needs one every {fmt(3600 / pace)} seconds. Stations may work in parallel.</p>}
      {wages !== null && !example && <p>Direct wages average <strong>{usd(wages)} a month</strong> at {numbers.weekHours} hours a week.</p>}
      {reading && reading.steps.length > 1 && <p>Steps to check · {reading.steps.join(" → ")}</p>}
      {reading?.exception && <p>Keep in mind · {reading.exception}</p>}
    </div>
    {children}
    {follow && <label className="dj-follow">{follow.question}
      <select className="bare-select" value={answer} onChange={e => onAnswer(e.target.value)}>
        <option value="">Not sure (optional)</option>{follow.options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>}
  </div>;
}
