import { useState } from "react";
import { HIRE_QUESTION, OUTSIDE_QUESTION, approvalRoles, interestChoices, interested, managementChoices, prefersOwnership, nextSteps, paymentChoices, preferenceKeys, preferenceLabels, retiredPayment, withoutRetiredSuggestion, type Interest, type Preferences, type PreferenceKey } from "@/lib/deploymentPreferences";

// Answers only the person can give. None is ever suggested from a description.
const ownKeys = ["management", "hire", "hireMonthly", "outsideWork", "outsideHours", "outsideRate"] as const;
type FieldKey = PreferenceKey | typeof ownKeys[number];

export function deploymentFields(form: FormData): Preferences | undefined {
  const input = (key: FieldKey) => String(form.get(key) ?? "");
  const p: Preferences = {};
  if (input("nextStep")) p.nextStep = input("nextStep") as Preferences["nextStep"];
  if (input("payment")) p.payment = input("payment") as Preferences["payment"];
  if (input("hire")) p.hire = input("hire") as Interest;
  if (interested(p.hire) && input("hireMonthly")) p.hireMonthly = Number(input("hireMonthly"));
  if (prefersOwnership(p.payment) && !form.has("read-payment")) {
    if (input("management")) p.management = input("management") as Preferences["management"];
    if (input("outsideWork")) p.outsideWork = input("outsideWork") as Interest;
    if (interested(p.outsideWork) && input("outsideHours")) p.outsideHours = Number(input("outsideHours"));
    if (interested(p.outsideWork) && input("outsideRate")) p.outsideRate = Number(input("outsideRate"));
  }
  if (input("authority")) p.authority = input("authority") as Preferences["authority"];
  if (input("robotHours")) p.robotHours = Number(input("robotHours"));
  if (input("monthlyBudget")) p.monthlyBudget = Number(input("monthlyBudget"));
  if (!Object.keys(p).length) return;
  const picked = preferenceKeys.filter(k => p[k] !== undefined && form.has("read-" + k));
  return picked.length ? { ...p, fromDescription: picked } : p;
}

const NOT_ARRANGED = "We don’t arrange work between businesses yet. Your answers help us decide.";
const prompts = {
  nextStep: "What would help you decide?",
  payment: "How would you prefer to pay?",
  monthlyBudget: "Monthly limit for equipment and service ($)",
  robotHours: "Hours a robot could work each week",
  authority: "Who would approve a purchase?",
};
const choices = { nextStep: nextSteps, payment: paymentChoices, authority: approvalRoles };

// Results put these two answers ahead of the email form. Keep all fields in one
// edit state so corrections and suggestion provenance survive signup and edits.
const shortChoices = {
  payment: { buy: "Buy outright", finance: "Finance", service: "Service only", flexible: "Lowest cost", exploring: "Exploring" },
  nextStep: { proof: "See proof", trial: "On-site trial", proposal: "See a proposal", discuss: "Talk it over", alerts: "Just notify me" },
} satisfies { [K in "payment" | "nextStep"]: Record<keyof typeof choices[K], string> };

// A change of mind takes with it what was asked only because of the earlier answer.
const notAnOwner = { management: "", outsideWork: "", outsideHours: "", outsideRate: "" };
const withoutPrice = { hire: { hireMonthly: "" }, outsideWork: { outsideHours: "", outsideRate: "" } };
const amounts = {
  hireMonthly: { label: "Up to how much a month? ($)", min: 1, max: 1000000, step: 1 },
  outsideHours: { label: "Hours a week", min: 0.0001, max: 168, step: "any" },
  outsideRate: { label: "Hourly price ($)", min: 0.0001, max: 10000, step: "any" },
} as const;

/** One question with its answers as buttons. Pressing the chosen answer again takes it back. */
function Ask({ question, choices, value, set }: { question: string; choices: Record<string, string>; value: string; set: (value: string) => void }) {
  return <fieldset className="ge-ask">
    <legend>{question}</legend>
    <div>{Object.entries(choices).map(([key, label]) => <button key={key} type="button" className="ge-choice"
      aria-pressed={key === value} onClick={() => set(key === value ? "" : key)}>{label}</button>)}</div>
  </fieldset>;
}

export function useDeploymentFields(given?: Preferences) {
  const initial = withoutRetiredSuggestion(given);
  // A correction (including clearing an answer) wins over a later suggestion.
  const [edits, setEdits] = useState<Partial<Record<FieldKey, string>>>({});
  const suggested = preferenceKeys.filter(k => initial?.fromDescription?.includes(k));
  const pending = suggested.filter(k => edits[k] === undefined);
  const quickPending = pending.filter(k => k === "payment" || k === "nextStep");
  function confirmSuggestions(keys: PreferenceKey[]) {
    setEdits(previous => ({ ...previous, ...Object.fromEntries(keys.map(k => [k, String(initial?.[k])])) }));
  }
  const other = preferenceKeys.filter(k => k !== "nextStep" && k !== "payment");
  const missing = other.filter(k => !suggested.includes(k));
  const inferred = other.filter(k => suggested.includes(k));
  function field(key: PreferenceKey) {
    const value = edits[key] ?? String(initial?.[key] ?? "");
    const change = (v: string) => setEdits(prev => ({
      ...prev, [key]: v, ...(key === "payment" && !prefersOwnership(v) ? notAnOwner : {}),
    }));
    const known = suggested.includes(key);
    const quick = key === "payment" || key === "nextStep";
    const prompt = key === "payment" ? "Buy or finance?" : key === "nextStep" ? "Try it first?" : "Not sure yet";
    return <div key={key}>
      {known && edits[key] === undefined && <input type="hidden" name={"read-" + key} value="1" />}
      <label>
        <span className={quick ? "sr-only" : undefined}>{known ? preferenceLabels[key] : prompts[key]}</span>
        {key === "monthlyBudget" || key === "robotHours" ?
          <input className="bare-input" type="number" name={key} value={value} placeholder="Not sure yet"
            inputMode={key === "monthlyBudget" ? "numeric" : "decimal"} onChange={e => change(e.target.value)}
            step={key === "monthlyBudget" ? 1 : "any"} min={key === "monthlyBudget" ? 0 : 0.0001}
            max={key === "monthlyBudget" ? 1000000 : 168} /> :
          <select className="bare-select" name={key} value={value} onChange={e => change(e.target.value)}>
            <option value="">{quick && value ? "Clear choice" : prompt}</option>
            {Object.entries(quick ? shortChoices[key] : choices[key])
              // A retired choice shows only to someone who saved it, so that saving other changes keeps their answer.
              .filter(([v]) => key !== "payment" || !retiredPayment(v) || v === initial?.payment).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>}
      </label>
      {key === "robotHours" && <small>Count time with work ready for one robot, even if several people do it today.</small>}
    </div>;
  }
  const payment = edits.payment ?? initial?.payment;
  const nextStep = edits.nextStep ?? initial?.nextStep;
  const owner = prefersOwnership(payment) && !pending.includes("payment");
  const said = (key: FieldKey) => edits[key] ?? String(initial?.[key] ?? "");
  const decide = (key: "hire" | "outsideWork", v: string) =>
    setEdits(prev => ({ ...prev, [key]: v, ...(interested(v) ? {} : withoutPrice[key]) }));
  const amount = (key: keyof typeof amounts) => {
    const { label, ...limits } = amounts[key];
    return <label>{label}
      <input className="bare-input" type="number" name={key} {...limits} inputMode={key === "hireMonthly" ? "numeric" : "decimal"}
        placeholder="Not sure yet" value={said(key)} onChange={e => setEdits(prev => ({ ...prev, [key]: e.target.value }))} />
    </label>;
  };
  const select = (key: "hire" | "outsideWork", question: string) => <label>{question}
    <select className="bare-select" name={key} value={said(key)} onChange={e => decide(key, e.target.value)}>
      <option value="">No answer</option>
      {Object.entries(interestChoices).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  </label>;
  const hirePrice = interested(said("hire")) && amount("hireMonthly");
  const outsidePrice = interested(said("outsideWork")) && <div className="dj-match-pair">{amount("outsideHours")}{amount("outsideRate")}</div>;
  // Asked once right after a signup, with the choice that tells the two sides apart. Every other form holds the same
  // answers under "Work between businesses" below.
  const sides = <>
    <Ask question={HIRE_QUESTION} choices={interestChoices} value={said("hire")} set={v => decide("hire", v)} />
    {hirePrice}
    <Ask question="Would you buy or finance your own robot?" value={pending.includes("payment") ? "" : said("payment")}
      choices={{ buy: "Buy", finance: shortChoices.payment.finance, exploring: shortChoices.payment.exploring }}
      set={v => setEdits(prev => ({ ...prev, payment: v, ...(prefersOwnership(v) ? {} : notAnOwner) }))} />
    {owner && <><Ask question={OUTSIDE_QUESTION} choices={interestChoices} value={said("outsideWork")} set={v => decide("outsideWork", v)} />
      {outsidePrice}</>}
    <small>{NOT_ARRANGED}</small>
  </>;
  const interest = <div className="dj-interest" data-measure-ignore="" role="group" aria-label="Your preferences">
    <div className="dj-interest-title">Your preferences <small>Optional</small></div>
    <div className="dj-interest-pair">{field("payment")}{field("nextStep")}</div>
    {quickPending.length > 0 && <small>Suggested from your description. Change or clear as needed.{" "}
      <button type="button" className="bare-inline-link" onClick={() => confirmSuggestions(quickPending)}>
        {quickPending.length === 1 ? "Confirm this choice" : "Confirm both choices"}
      </button>
    </small>}
    {owner && <div className="dj-manager">
      <label>Who should manage the robot?
        <select name="management" className="bare-select" value={edits.management ?? initial?.management ?? ""}
          onChange={e => setEdits({ ...edits, management: e.target.value })}>
          <option value="">No preference given</option>
          {Object.entries(managementChoices).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <small>You’d own the robot. Fullshift could handle setup, monitor the work and coordinate repairs.</small>
    </div>}
    {retiredPayment(payment) && <small>You chose this earlier. We don’t offer it.</small>}
    {nextStep === "trial" && <small>This doesn’t book a trial or commit you to buy.</small>}
    {nextStep === "proposal" && <small>You’d like a deployment plan with estimated costs.</small>}
  </div>;
  const details = <div className="dj-planning" data-measure-ignore="">
    {missing.length > 0 && <details>
      <summary>Budget, robot hours and purchase approval <small>Optional</small></summary>
      <div>
        {missing.map(field)}
      </div>
    </details>}
    <details>
      <summary>Work between businesses <small>Optional</small></summary>
      <div>
        {select("hire", HIRE_QUESTION)}
        {hirePrice}
        {owner && select("outsideWork", OUTSIDE_QUESTION)}
        {owner && outsidePrice}
        <small>{NOT_ARRANGED}</small>
      </div>
    </details>
    {suggested.length > 0 && <details>
      <summary>From your description · {pending.length ? "Review answers" : "Reviewed"}</summary>
      <small>Check the suggested answers, including any shown above. Edit or clear any that look wrong.</small>
      <div>
        {inferred.map(field)}
        {pending.length > 0 && <button type="button" className="bare-inline-link" onClick={() => confirmSuggestions(pending)}>These answers look right</button>}
      </div>
    </details>}
    <small>This helps us check fit. You’re not applying for credit or agreeing to buy anything.</small>
  </div>;
  // Serialize the same fields from state for the guided estimate. This keeps
  // answers intact while a later step has the controls unmounted.
  const values = new FormData();
  let invalidPreference = "";
  for (const key of [...preferenceKeys, ...ownKeys]) {
    const value = edits[key] ?? initial?.[key];
    if (value === undefined || value === "") continue;
    if (key === "monthlyBudget" && (!Number.isInteger(+value) || +value < 0 || +value > 1e6)) {
      invalidPreference = "Use a whole monthly budget from 0 to 1,000,000.";
      continue;
    }
    if (key === "robotHours" && !(+value > 0 && +value <= 168)) {
      invalidPreference = "Enter up to 168 robot hours a week.";
      continue;
    }
    if (key === "hireMonthly" && !(Number.isInteger(+value) && +value > 0 && +value <= 1e6)) {
      invalidPreference = "Enter a whole monthly amount from $1 to $1,000,000.";
      continue;
    }
    if (key === "outsideHours" && !(+value > 0 && +value <= 168)) {
      invalidPreference = "Enter up to 168 hours a week.";
      continue;
    }
    if (key === "outsideRate" && !(+value > 0 && +value <= 10000)) {
      invalidPreference = "Enter an hourly price up to $10,000.";
      continue;
    }
    values.set(key, String(value));
  }
  for (const key of pending) values.set("read-" + key, "1");
  return { interest, details, sides, pending, invalidPreference, preferences: deploymentFields(values) };
}

export function DeploymentFields({ initial }: { initial?: Preferences }) {
  const { interest, details } = useDeploymentFields(initial);
  return <>{interest}{details}</>;
}
