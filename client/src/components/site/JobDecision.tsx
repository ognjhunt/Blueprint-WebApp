import type { JobFacts } from "@/lib/jobAdvice";
import type { followUp } from "@/lib/jobAssessment";
import { itemNoun, todayAMonth, usd, usdCents, type EstimateNumbers } from "@/lib/jobEstimate";
import type { OfferJobType } from "@/lib/pilotOffers";
import type { Check, minimumGap } from "@/lib/jobCheck";
import type { Goal } from "@/lib/checkModel";
import type { Reading } from "@/lib/localJobReader";
import type { ReactNode } from "react";

const labels = { output: "More output", cost: "Lower cost", nights: "Cover nights", staffing: "Staffing", quality: "Quality" };
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

export function JobDecision({ check, compact, facts, goal, select, answer, onAnswer, follow, kind, numbers, example, reading, gap, children }: {
  check: Check; compact?: boolean; facts?: JobFacts; goal: Goal | null; select: (goal: Goal) => void; answer: string; onAnswer: (s: string) => void;
  follow: ReturnType<typeof followUp>; kind: OfferJobType | null; numbers: EstimateNumbers;
  gap?: ReturnType<typeof minimumGap>; example: boolean; reading: Reading | null; children: ReactNode;
}) {
  const { hours, target, perShift, shifts, noHiring, required } = check;
  const pace = numbers.perHour;
  const output = goal === "output";
  const current = hours && pace ? hours * pace : null;
  const wages = todayAMonth(numbers);
  const shiftPay = hours && numbers.payAnHour && numbers.people ? hours * numbers.payAnHour * numbers.people : null;
  const units = check.targetNoun ?? (itemNoun(kind) === "time" ? "items" : itemNoun(kind) + "s");
  const period = check.targetPeriod;
  const extra = output && !check.conflict && target && perShift && current ? target - current : null;
  const rate = output && required;
  const bottleneck = facts?.bottlenecks.join(" · ") || check.bottleneck;
  const headline = extra && extra > 0 && current ? `You need ${fmt(extra)} more ${units} per shift (${(extra / current * 100).toFixed(1)}%).`
    : rate && (period === "day" || period === "week") && target ? `Your target is ${fmt(target)} ${units} per ${period} (${fmt(rate)} an hour).`
    : rate ? `Your target is ${fmt(rate)} finished ${units} an hour.`
    : output && target && period ? `Your target is ${fmt(target)} ${units} per ${period}.`
    : output ? facts ? "Measure correctly finished work through stops." : "How much more could you finish?"
    : goal === "cost" ? shiftPay ? `${example ? "Example wages" : "Wages"} per shift come to ${usdCents(shiftPay)}.` : "Which paid hours could you save?"
    : goal === "nights" ? answer === "No one until morning" ? "The night shift needs to run unattended." : facts ? "Check night coverage through stops." : "Who handles a stop at night?"
    : goal === "staffing" ? facts ? "Check what still needs a person." : "How much of the shift still needs a person?"
    : goal === "quality" ? "Count only work that passes inspection."
    : check.workflow === "bedding" ? "Can a robot remove the sheets?"
    : null;
  return <div className="dj-decision">
    <div aria-live="polite" className="dj-answer">
      {headline && (!compact || output && !!target || goal === "cost" && !!shiftPay && !example) && <h3>{headline}</h3>}
      {!compact && gap && <p><strong>{gap.name}’s published minimum would cost about {usd(gap.gap)} more a month</strong> than {example ? "the example wages" : "your wages"}, before setup.
        You’d pay for {gap.minimum} hours at the lowest published rate and use about {Math.round(gap.hours)}. This is outside research. See the source below.</p>}
      {!compact && bottleneck && <p>Where work slows down · {bottleneck}</p>}
      {check.conflict && <p>Some numbers disagree. Check the hours, pace and pay below before relying on this estimate.</p>}
      {!compact && rate && answer === "Sealing and labeling" && target && <p>Count only correctly sealed and labeled {units}. Test {fmt(target)} per {perShift ? "shift" : period === "hr" ? "hour" : period} with real stoppages.</p>}
      {!compact && rate && <p>{answer !== "Sealing and labeling" && "Allow for stops and rejects. "} {noHiring ? "Keep the same staffing." : "Check who needs to help."}</p>}
      {rate && current && perShift && hours && target ? <table>
        <thead><tr><th>{units[0].toUpperCase() + units.slice(1)}</th><th>Today</th><th>Goal</th></tr></thead>
        <tbody>{[[`Per shift (${hours} h)`, current, target], ["Per hour", pace!, rate],
          ...(shifts && shifts * hours === numbers.weekHours ? [["Per week", current * shifts, target * shifts]] : [])].map(([label, a, b]) =>
          <tr key={label}><th scope="row">{label}</th><td>{fmt(+a)}</td><td>{fmt(+b)}</td></tr>)}</tbody>
      </table> : !compact && output && !rate && target && period && !check.conflict ? <p>How many operating hours are in that {period}? Add the hours to your description to see the hourly target. {noHiring && "Keep the same staffing."}</p>
        : output && !target && !facts ? <p>Include a target and time period, such as finished orders per eight-hour shift.</p> : null}
      {!compact && goal === "cost" && <p>{answer === "None" ? "Unchanged payroll means no direct wage savings." :
        "Only paid hours you can remove count as wage savings. Include setup, minimums and ongoing help in the comparison."}</p>}
      {!compact && (goal === "nights" || goal === "staffing") && <p>Ask for a full shift showing who replenishes supplies, clears jams and restarts the equipment.
        {answer === "No one until morning" && " Test whether the work can continue or stop safely without help until morning."}
        {answer === "Remote help only" ? " Check which stops require someone physically present." : ""}</p>}
      {!compact && goal === "quality" && <p>Compare rejects and rework at normal line speed. Ask how exceptions are caught.</p>}
      {!compact && kind === "food_portioning" && pace && pace > 0 && <p>At {fmt(pace)} portions an hour, the line needs one every {fmt(3600 / pace)} seconds. Stations may work in parallel.</p>}
      {!compact && wages !== null && !example && <p>Direct wages average <strong>{usd(wages)} a month</strong> at {numbers.weekHours} hours a week.</p>}
      {reading && reading.steps.length > 1 && <p>Steps to check · {reading.steps.join(" → ")}</p>}
      {reading?.exception && <p>Keep in mind · {reading.exception}</p>}
    </div>
    {children}
    {!compact && <div className="dj-goals" role="group" aria-label="What matters most?">
      <span>{goal ? "Your priority" : "What matters most? (optional)"}</span>
      {(Object.keys(labels) as Goal[]).map(key => <button type="button" key={key}
        aria-pressed={goal === key} onClick={() => select(key)}>{labels[key]}</button>)}
    </div>}
    {!compact && follow && <label className="dj-follow">{follow.question}
      <select className="bare-select" value={answer} onChange={e => onAnswer(e.target.value)}>
        <option value="">Not sure (optional)</option>{follow.options.map(o => <option key={o}>{o}</option>)}
      </select>
    </label>}
  </div>;
}
