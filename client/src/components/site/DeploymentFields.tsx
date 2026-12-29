import { useState } from "react";
import { approvalRoles, nextSteps, paymentChoices, preferenceKeys, preferenceLabels, type Preferences, type PreferenceKey } from "@/lib/deploymentPreferences";

export function deploymentFields(form: FormData): Preferences | undefined {
  const input = (key: PreferenceKey) => String(form.get(key) ?? "");
  const p: Preferences = {};
  if (input("nextStep")) p.nextStep = input("nextStep") as Preferences["nextStep"];
  if (input("payment")) p.payment = input("payment") as Preferences["payment"];
  if (input("authority")) p.authority = input("authority") as Preferences["authority"];
  if (input("robotHours")) p.robotHours = Number(input("robotHours"));
  if (input("monthlyBudget")) p.monthlyBudget = Number(input("monthlyBudget"));
  if (!Object.keys(p).length) return;
  const picked = preferenceKeys.filter(k => p[k] !== undefined && form.has("read-" + k));
  return picked.length ? { ...p, fromDescription: picked } : p;
}

const prompts = {
  nextStep: "What would help you decide?",
  payment: "How would you prefer to pay?",
  monthlyBudget: "Monthly limit for equipment and service ($)",
  robotHours: "Hours a robot could work each week",
  authority: "Who would approve a purchase?",
};
const choices = { nextStep: nextSteps, payment: paymentChoices, authority: approvalRoles };

export function DeploymentFields({ initial }: { initial?: Preferences }) {
  // A correction (including clearing an answer) wins over a later suggestion.
  const [edits, setEdits] = useState<Partial<Record<PreferenceKey, string>>>({});
  const suggested = preferenceKeys.filter(k => initial?.fromDescription?.includes(k));
  const pending = suggested.filter(k => edits[k] === undefined);
  function confirmSuggestions() {
    setEdits(previous => ({ ...previous, ...Object.fromEntries(pending.map(k => [k, String(initial?.[k])])) }));
  }
  const missing = preferenceKeys.filter(k => k !== "nextStep" && !suggested.includes(k));
  function field(key: PreferenceKey) {
    const value = edits[key] ?? String(initial?.[key] ?? "");
    const change = (v: string) => setEdits(prev => ({ ...prev, [key]: v }));
    const known = suggested.includes(key);
    return <div key={key}>
      {known && edits[key] === undefined && <input type="hidden" name={"read-" + key} value="1" />}
      <label>{known ? preferenceLabels[key] : prompts[key]}
        {key === "monthlyBudget" || key === "robotHours" ?
          <input className="bare-input" type="number" name={key} value={value} placeholder="Not sure yet"
            inputMode={key === "monthlyBudget" ? "numeric" : "decimal"} onChange={e => change(e.target.value)}
            step={key === "monthlyBudget" ? 1 : "any"} min={key === "monthlyBudget" ? 0 : 0.0001}
            max={key === "monthlyBudget" ? 1000000 : 168} /> :
          <select className="bare-select" name={key} value={value} onChange={e => change(e.target.value)}>
            <option value="">Not sure yet</option>
            {Object.entries(choices[key]).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>}
      </label>
      {key === "robotHours" && <small>Count time with work ready for one robot, even if several people do it today.</small>}
    </div>;
  }
  return <div className="dj-planning" data-measure-ignore="">
    {!suggested.includes("nextStep") && field("nextStep")}
    {(edits.nextStep ?? initial?.nextStep) === "trial" && <small>We’ll record that you need a test. This doesn’t book a trial or commit you to a purchase.</small>}
    {missing.length > 0 && <details>
      <summary>Equipment, budget and hours <small>Optional</small></summary>
      <div>
        {missing.includes("payment") && <p>We’re exploring a new option. <strong>Own the robot. We’ll handle the rest.</strong> You’d buy the equipment or apply for financing. Fullshift would manage setup, AI, monitoring and repair coordination.</p>}
        {missing.map(field)}
      </div>
    </details>}
    {suggested.length > 0 && <details>
      <summary>From your description · {pending.length ? "Review answers" : "Reviewed"}</summary>
      <small>We’ll save these suggestions privately with your request. Edit or clear any that look wrong.</small>
      <div>
        {suggested.map(field)}
        {pending.length > 0 && <button type="button" className="bare-inline-link" onClick={confirmSuggestions}>These answers look right</button>}
      </div>
    </details>}
    <small>This helps us check fit. You’re not applying for credit or agreeing to buy anything.</small>
  </div>;
}
