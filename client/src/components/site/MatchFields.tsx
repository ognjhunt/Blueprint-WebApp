import { DeploymentFields, deploymentFields } from "./DeploymentFields";
import { useState, type ReactNode } from "react";
import { ChevronDown, Minus, Plus } from "lucide-react";
import type { JobAdvice } from "@/lib/jobAdvice";
import { JobCheckNotice } from "./JobCheckNotice";
import { hoursAMonth, usd } from "@/lib/jobEstimate";
import { PAY_NOTICE, PAY_PERMISSION, jobRoles, periods, priorities, timelines, type MatchDetails } from "@/lib/matchDetails";
import { MATCH_BUTTON, ROUNDUP_CONSENT, type Criterion } from "@/lib/taskUpdates";

export type Watch = {
  preferences?: JobAdvice["preferences"];
  question?: string | null;
  clarify: (answer: string) => string | void;
  baseline?: JobAdvice["baseline"];
  goal?: JobAdvice["goal"] | null;
  currentPace?: number;
  people?: number;
  teamHours?: number;
  pay?: number;
};

/**
 * A form's `onInvalid`: opens every closed section around the field, before the browser moves to it. A field inside a
 * closed section cannot take focus, so without this the press does nothing and says nothing.
 */
export function openInvalidSections(event: { target: EventTarget }) {
  for (let section = (event.target as HTMLElement).closest("details"); section; section = section.parentElement?.closest("details") ?? null)
    section.open = true;
}

export function matchingFields(fields: FormData, watch: Watch, original?: Criterion) {
  const str = (key: string) => String(fields.get(key) ?? "").trim().replace(/\s+/g, " ");
  const num = (key: string) => Number(str(key)) || undefined;
  const details: MatchDetails = {
    preferences: deploymentFields(fields),
    role: str("role") as MatchDetails["role"] || undefined,
    people: num("people"), teamHours: num("teamHours"),
    priority: str("priority") as MatchDetails["priority"] || undefined,
    timeline: str("timeline") as MatchDetails["timeline"] || undefined,
    notes: str("notes") || undefined,
  };
  const value = num("volume");
  if (value) details.volume = { value, unit: str("unit") || undefined, period: str("period") as keyof typeof periods };
  if (watch.question && str("clarification")) details.followUp = { question: watch.question, answer: str("clarification") };
  const hourly = num("pay");
  if (hourly && fields.has("sharePay")) details.wage = { hourly, permission: PAY_PERMISSION };
  const maximum = num("maximum"), setupMaximum = num("setupMaximum"), pace = num("minimum");
  const minimum = pace ? { value: pace, unit: "good_units_hour" as const } : undefined;
  const criterion: Criterion | undefined = maximum || setupMaximum
    ? { barrier: "price", setupMaximum, minimum, maximum: maximum ? { value: maximum,
        unit: str("priceUnit") === "usd_item" ? "usd_item" : "usd_robot_hour" } : undefined }
    : minimum ? { barrier: "pace", minimum }
    : original?.barrier === "step" ? str("step") ? { barrier: "step", step: str("step") } : undefined
    : original?.barrier === "price" || original?.barrier === "pace" ? undefined : original;
  if (str("step") && criterion?.barrier !== "step") details.keyRequirement = str("step");
  return { details: Object.values(details).some(Boolean) ? details : undefined, criterion, state: str("state") || undefined };
}

const numeric = { className: "bare-input", type: "number", min: 0.0001, max: 1000000, step: "any", inputMode: "decimal" } as const;
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, title]) =>
  <option key={value} value={value}>{title}</option>);

function Group({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  return <details>
    <summary><span>{title}{summary && <small>{summary}</small>}</span><ChevronDown aria-hidden="true" /></summary>
    <div>{children}</div>
  </details>;
}

export function MatchFields({ watch, suggested, stateField, consent, busy, editing, savedDetails, defaultExpanded, planning }: {
  planning?: ReactNode; watch: Watch; suggested?: Criterion; stateField: ReactNode; consent: ReactNode; busy: boolean; editing: boolean; savedDetails?: MatchDetails; defaultExpanded?: boolean;
}) {
  const [hours, setHours] = useState(String(watch.teamHours && watch.teamHours <= 1_000_000 &&
    (!watch.people || watch.teamHours <= watch.people * 168) ? watch.teamHours : ""));
  const [people, setPeople] = useState(String(watch.people ?? ""));
  const [pay, setPay] = useState(String(watch.pay ?? ""));
  const [outputEdited, setOutputEdited] = useState(false);
  const [unit, setUnit] = useState(watch.baseline?.unit ?? "");
  const [reply, setReply] = useState(savedDetails?.followUp?.answer ?? "");
  const [error, setError] = useState("");
  const price = suggested?.barrier === "price" ? suggested : undefined;
  const pace = suggested?.barrier === "pace" ? suggested.minimum : price?.minimum;
  const requirement = suggested?.barrier === "step" ? suggested.step : savedDetails?.keyRequirement;
  const question = watch.question ?? savedDetails?.followUp?.question;
  const buttonLabel = editing ? (busy ? "Saving…" : "Save details") : (busy ? "Joining…" : MATCH_BUTTON);
  const maxHours = Number(people) > 0 ? Math.min(1000000, Number(people) * 168) : 1000000;
  return <details className="dj-match-fields dj-preferences" open={defaultExpanded}>
    <summary><span>Add job details<small>Budget, robot hours and job details</small></span>
      <Plus aria-hidden="true" /><Minus aria-hidden="true" /></summary>
    <div className="dj-match-body">
      <p>These details help Fullshift check whether a robot can do the work at your site.</p>
      {planning ?? <DeploymentFields initial={savedDetails?.preferences ?? watch.preferences} />}
      <label>How are you involved in this job?
        <select className="bare-select" name="role" defaultValue={savedDetails?.role}>
          <option value="">Choose a role (optional)</option>{options(jobRoles)}
        </select>
      </label>
      {question && <div>
        <label>{question}
          <input className="bare-input" name="clarification" maxLength={300} value={reply}
            onChange={e => { setReply(e.target.value); setError(""); }} />
        </label>
        {reply.trim() && !editing && <div className="dj-recheck">
          <button className="bare-inline-link" type="button" onClick={() => setError(watch.clarify(reply.trim()) || "")}>Update answer</button>
          <small>This adds your answer to the description. <JobCheckNotice /> Other unsaved fields will reset.</small>
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>}
      {requirement &&
        <label>Key requirement<input className="bare-input" name="step" maxLength={100} defaultValue={requirement} /></label>}
      <label>Top priority<select className="bare-select" name="priority" defaultValue={savedDetails?.priority ?? watch.goal ?? ""}>
        <option value="">No preference</option>{options(priorities)}</select></label>
      <label>When would you start?<select className="bare-select" name="timeline" defaultValue={savedDetails?.timeline}>
        <option value="">Not sure yet</option>{options(timelines)}</select></label>
      <label>Anything else we should know?<textarea className="bare-input" rows={2} maxLength={512} name="notes" defaultValue={savedDetails?.notes} placeholder="What varies or slows your team down?" /></label>
      <small>Keep names, contact details and pay out of written answers.</small>
      <div className="dj-match-groups">
        <Group title="Location and output">
          {stateField}
          <div className="dj-match-pair">
            <label>Current output<input {...numeric} name="volume" onChange={() => setOutputEdited(true)} defaultValue={watch.baseline?.value} /></label>
            <label>Frequency<select className="bare-select" name="period" onChange={() => setOutputEdited(true)} defaultValue={watch.baseline?.period ?? "day"}>{options(periods)}</select></label>
          </div>
          <label>What do you count?<input className="bare-input" name="unit" maxLength={60} value={unit} onChange={e => { setUnit(e.target.value); setOutputEdited(true); }} placeholder="e.g. boxes, loads or orders" /></label>
          {!outputEdited && !!watch.currentPace && <small>Current pace · {watch.currentPace.toLocaleString("en-US")} {watch.baseline?.unit ?? "units"} per hour</small>}
        </Group>
        <Group title="Staffing and pay" summary={Number(hours) > 0 && Number(hours) <= maxHours ? hours + " staff hours per week" : undefined}>
          <div className="dj-match-pair">
            <label>People on the job<input {...numeric} min={1} step={1} inputMode="numeric" name="people" value={people} onChange={e => setPeople(e.target.value)} /></label>
            <label>Hours per week<input {...numeric} max={maxHours} name="teamHours" aria-describedby="hours-note" value={hours} onChange={e => setHours(e.target.value)} /></label>
          </div>
          <small id="hours-note">Count everyone’s hours on this job combined.</small>
          <label>Average hourly pay per person ($)<input {...numeric} name="pay" value={pay} onChange={e => setPay(e.target.value)} /></label>
          {Number(pay) > 0 && <>
            {Number(hours) > 0 && Number(hours) <= maxHours && <p aria-live="polite"><strong>{usd(hoursAMonth(Number(hours)) * Number(pay))}</strong> a month in current wages</p>}
            <label className="dj-roundup"><input type="checkbox" name="sharePay" defaultChecked={Boolean(savedDetails?.wage)} />{PAY_NOTICE}</label>
            <small>Leave unchecked to keep this pay estimate in your browser.</small>
          </>}
        </Group>
        <Group title="Pace and budget">
          <label>Minimum {unit.trim() || "units"} per hour<input {...numeric} name="minimum" defaultValue={pace?.value} /></label>
          <div className="dj-match-pair">
            <label>Service limit ($)<input {...numeric} name="maximum" defaultValue={price?.maximum?.value} /></label>
            <label>Limit per<select name="priceUnit" className="bare-select" defaultValue={price?.maximum?.unit}>
              <option value="usd_robot_hour">Robot-hour</option><option value="usd_item">Completed item</option>
            </select></label>
          </div>
          <label>One-time setup limit ($)<input {...numeric} name="setupMaximum" defaultValue={price?.setupMaximum} /></label>
        </Group>
      </div>
      {!editing && <label className="dj-roundup"><input type="checkbox" name="roundup" />{ROUNDUP_CONSENT}</label>}
      {consent}
      <button type="submit" className="dj-chip dj-chip-solid" disabled={busy} data-measure-target={editing ? undefined : "email_updates"}>{buttonLabel}</button>
    </div>
  </details>;
}
