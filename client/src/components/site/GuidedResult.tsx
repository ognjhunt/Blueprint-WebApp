import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check } from "lucide-react";
import { setupForJob, trayDailyLimit } from "@/data/deployableSetups";
import { reviewCopy, successGoal, type publishedAssessment } from "@/lib/firstRobot";
import { noContactShapes, type JobAdvice } from "@/lib/jobAdvice";
import { dailyHours, projectSchedule, scheduleFor, type Schedule } from "@/lib/jobSavings";
import { usd } from "@/lib/jobEstimate";
import { paybackMonths } from "@/lib/managedContract";
import {
  jobRoles,
  PAY_NOTICE,
  PAY_PERMISSION,
  periods,
  priorities,
  timelines,
  type EstimateAnswers,
  type MatchDetails,
} from "@/lib/matchDetails";
import { cleanCity, validCity, type Criterion, type UpdateTask } from "@/lib/taskUpdates";
import { US_STATE_NAMES } from "@/lib/pilotOffers";
import { hasMoney } from "@/lib/jobMoney";
import { useDeploymentFields } from "./DeploymentFields";
import { EquipmentDetails, installationRange, SetupVideo } from "./SetupVideo";
import { FullshiftService } from "./RobotOffer";
import { Quantity, RobotEconomics } from "./RobotEconomics";
import { TaskUpdates } from "./TaskUpdates";
import { useEstimateSave, type EstimateReceipt, type SavedAnswers } from "./useEstimateSave";
import "./guided-result.css";

type Props = {
  task: UpdateTask;
  review: JobAdvice;
  assessment: ReturnType<typeof publishedAssessment>;
  initialState?: string;
  initialCity?: string;
  suggested?: Criterion;
  children: ReactNode;
};
type Step = "start" | "sides" | "goal" | "schedule" | "pay" | "summary";
type Objective = NonNullable<EstimateAnswers["objective"]>;
const objectives: Record<Objective, string> = {
  reduce: "Reduce paid hours",
  capacity: "Add capacity without hiring",
  redeploy: "Free time for other work",
};
const count = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 1 });
const validNumber = (v: number | null | undefined, max: number, whole = false) =>
  v && v > 0 && v <= max && (!whole || Number.isInteger(v)) ? v : undefined;

function Select<K extends string>({
  label,
  value,
  options,
  set,
}: {
  label: string;
  value?: K;
  options: Record<K, string>;
  set: (v?: K) => void;
}) {
  return (
    <label>
      {label}
      <select value={value ?? ""} onChange={(e) => set(e.target.value ? (e.target.value as K) : undefined)}>
        <option value="">Not sure yet</option>
        {(Object.keys(options) as K[]).map((key) => (
          <option key={key} value={key}>
            {options[key]}
          </option>
        ))}
      </select>
    </label>
  );
}
function note(value?: string) {
  const text = value?.trim().replace(/\s+/g, " ");
  // Use the same browser-safe check as the job entry form. The server
  // applies the full identity and address checks before every write.
  return text && !hasMoney(text) && noContactShapes(text) ? text : undefined;
}

function useExtraAnswers({ review, initialState, initialCity, suggested }: Props) {
  const [state, setState] = useState(initialState);
  const [city, setCity] = useState(initialCity ?? "");
  const [other, setOther] = useState<Pick<MatchDetails, "role" | "timeline" | "priority" | "keyRequirement" | "notes">>(
    { priority: review.goal },
  );
  const [answer, reply] = useState("");
  const [price, change] = useState(suggested?.barrier === "price" ? suggested : undefined);
  const [perItem, setPerItem] = useState(price?.maximum?.unit === "usd_item");
  const [minimum, min] = useState(
    suggested?.barrier === "pace" || suggested?.barrier === "price" ? suggested.minimum : undefined,
  );
  const [step, setStep] = useState(suggested?.barrier === "step" ? (suggested.step ?? "") : "");
  const { interest, details, sides, dropRefused, preferences, invalidPreference } = useDeploymentFields(
    review.preferences,
  );
  const question = note(review.question ?? undefined);
  const clean = cleanCity(city);
  const invalidText = [step, other.notes, answer].some((v) => v?.trim() && !note(v));
  const limit = validNumber(price?.maximum?.value, 1e6);
  const setupMaximum = validNumber(price?.setupMaximum, 1e6);
  const criterion: Criterion | undefined =
    limit || setupMaximum
      ? {
          barrier: "price",
          minimum,
          setupMaximum,
          maximum: limit ? { value: limit, unit: perItem ? "usd_item" : "usd_robot_hour" } : undefined,
        }
      : minimum
        ? { barrier: "pace", minimum }
        : suggested?.barrier === "step"
          ? { barrier: "step", step: note(step) }
          : suggested?.barrier === "coverage" && !state
            ? undefined
            : suggested?.barrier === "price" || suggested?.barrier === "pace"
              ? undefined
              : suggested;
  const extra: MatchDetails = {
    ...other,
    notes: note(other.notes),
    preferences,
    keyRequirement: criterion?.barrier !== "step" ? note(step) : undefined,
    followUp: question && question.length <= 512 && note(answer) ? { question, answer: note(answer)! } : undefined,
  };
  const warning =
    invalidPreference ||
    (invalidText
      ? "Remove contact details, addresses and pay from written answers to save them."
      : clean && !validCity(clean)
        ? "Enter just the city name to save it."
        : "");
  const fields = (
    <>
      <details>
        <summary>Job and location</summary>
        <div className="ge-group">
          <div className="ge-pair">
            <label>
              Job site city
              <input maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
            </label>
            <Select label="State" value={state} options={US_STATE_NAMES} set={setState} />
          </div>
          <Select
            label="Your role"
            value={other.role}
            options={jobRoles}
            set={(role) => setOther({ ...other, role })}
          />
          <Select
            label="Top priority"
            value={other.priority}
            options={priorities}
            set={(priority) => setOther({ ...other, priority })}
          />
          <Select
            label="When would you start?"
            value={other.timeline}
            options={timelines}
            set={(timeline) => setOther({ ...other, timeline })}
          />
          {question && question.length <= 512 && (
            <label>
              {question}
              <input value={answer} maxLength={300} onChange={(e) => reply(e.target.value)} />
            </label>
          )}
          <label>
            Key requirement
            <input maxLength={100} value={step} onChange={(e) => setStep(e.target.value)} />
          </label>
          <label>
            What varies or slows the team down?
            <textarea
              rows={2}
              maxLength={512}
              value={other.notes ?? ""}
              onChange={(e) => setOther({ ...other, notes: e.target.value })}
            />
          </label>
          <small>Leave names, contact information, addresses and pay out of written answers.</small>
        </div>
      </details>
      <details>
        <summary>Equipment, trial and budget</summary>
        <div className="ge-group">
          {interest}
          {details}
          <Quantity
            label="Minimum good units per hour"
            value={minimum?.value ?? null}
            min={0.0001}
            max={1e6}
            set={(value) => min(value ? { value, unit: "good_units_hour" } : undefined)}
          />
          <label>
            Service limit per
            <select
              value={perItem ? "item" : "hour"}
              onChange={(e) => {
                setPerItem(e.target.value === "item");
                change({ ...price, barrier: "price", maximum: undefined });
              }}
            >
              <option value="hour">Active robot hour</option>
              <option value="item">Completed item</option>
            </select>
          </label>
          <Quantity
            label="Service limit ($)"
            min={0.0001}
            max={1e6}
            value={price?.maximum?.value ?? null}
            set={(value) =>
              change({
                ...price,
                barrier: "price",
                maximum: value ? { value, unit: perItem ? "usd_item" : "usd_robot_hour" } : undefined,
              })
            }
          />
          <Quantity
            label="One-time setup limit ($)"
            min={0.0001}
            max={1e6}
            value={price?.setupMaximum ?? null}
            set={(value) => change({ ...price, barrier: "price", setupMaximum: value ?? undefined })}
          />
        </div>
      </details>
    </>
  );
  return { state, city: clean && validCity(clean) ? clean : null, fields, sides, dropRefused, extra, criterion, warning };
}

export function GuidedResult(props: Props) {
  const { assessment, review, task } = props;
  const match = assessment?.match;
  // Only show a near miss when the same reviewed task passed the identity
  // and freshness checks. It cannot seed a proposal or a savings projection.
  const near = assessment?.gap ? setupForJob(review, null) : null;
  const evidence = match ?? near;
  const unit =
    assessment?.unit ??
    (evidence?.setup.id === "setup-clear-table-to-tray"
      ? "trays"
      : review.baseline?.unit || review.target?.unit || "units");
  const dailyLimit = evidence?.setup.id === "setup-clear-table-to-tray" ? trayDailyLimit : undefined;
  const run = match ? { ...match.tests[0], unit, dailyLimit } : undefined;
  const range = match && installationRange(match.setup);
  const [schedule, setSchedule] = useState(() => scheduleFor(review, unit));
  const [givenVolume] = useState(schedule.volume !== null);
  const [objective, choose] = useState<Objective>();
  const [share, setShare] = useState(false);
  const [receipt, joined] = useState<EstimateReceipt | null>(null);
  const [deleted, withdraw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [paused, pause] = useState(false);
  const [step, go] = useState<Step>("start");
  const [resume, resumeAt] = useState<Step>("goal");
  const [ask, askAgain] = useState(false);
  const extra = useExtraAnswers(props);
  const s = { ...schedule, availableWeekly: extra.extra.preferences?.robotHours };
  const patch = (delta: Partial<Schedule>) => setSchedule((previous) => ({ ...previous, ...delta }));
  const hours = dailyHours(s);
  const estimate = projectSchedule(s, run);
  const { time, scenario, error } = estimate;
  const active = !!receipt && !deleted;
  const days = validNumber(s.days, 7, true);
  const people = validNumber(s.people, 1000, true);
  const daily = validNumber(s.hours, 24);
  const weekly = validNumber(s.weekly, 168);
  const each = weekly ?? (daily && days ? daily * days : undefined);
  const numericOutput = (value: number | null, period: Schedule["period"]) =>
    validNumber(value, 1e6) ? { value: value!, period, unit: note(unit)?.slice(0, 60) } : undefined;
  const answers: SavedAnswers = {
    state: extra.state || undefined,
    city: extra.city,
    criterion: extra.criterion,
    details: {
      ...extra.extra,
      people,
      teamHours: people && each ? people * each : undefined,
      volume: s.fromTarget ? undefined : numericOutput(s.volume, s.period),
      estimate: {
        objective,
        dailyHours: daily,
        daysPerWeek: days,
        weeklyHours: weekly,
        additional: s.growth ? numericOutput(s.additional, s.additionalPeriod) : undefined,
        attended: s.attended || undefined,
        paidSupport: (s.growth && s.payForHelp) || undefined,
      },
      wage: share && validNumber(s.wage, 10000) ? { hourly: s.wage!, permission: PAY_PERMISSION } : undefined,
    },
  };
  const save = useEstimateSave(active ? receipt : null, answers);
  const card = useRef<HTMLElement>(null);
  const focus = useRef(false);
  function move(to: Step) {
    focus.current = true;
    askAgain(false);
    go(to);
    save.flush();
  }
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView?.({ block: "nearest" });
  }, [step, active, ask]);
  const hoursField = (
    <Quantity
      label="Hours on this task per day"
      min={0.01}
      max={24}
      value={hours}
      set={(hours) => patch({ hours, weekly: null, fromShift: false })}
    />
  );
  const weekHours = validNumber(hours, 24) && days ? hours! * days : weekly;
  const projected = projectSchedule(
    {
      ...s,
      people: s.people ?? 1,
      days: s.days ?? (s.period !== "week" && !s.weekly && !s.availableWeekly ? 1 : null),
    },
    run,
  );
  const perDay =
    projected.time && projected.coverage && !projected.error && projected.time.freed > 0
      ? (projected.time.freed * 12) / (52 * (s.days ?? 1))
      : 0;
  const fallbackDaily =
    hours && s.period === "hour" && s.volume
      ? hours * s.volume
      : s.period === "day" || s.period === "shift"
        ? s.volume
        : null;
  const dailyOutput = projected.coverage?.demand ?? fallbackDaily;
  const message = match
    ? "Get a plan with equipment and installation costs for your site."
    : "We’ll email you when a tested robot setup meets your job requirements.";
  const form = (
    <TaskUpdates
      compact
      route="result_signup"
      initialState={extra.state}
      initialCity={extra.city ?? undefined}
      task={reviewCopy(task)}
      setup={match?.setup.id}
      suggested={extra.criterion}
      guided={{
        answers,
        message,
        showDestination: step === "summary",
        onBusy: setBusy,
        paused: () => pause(true),
        withdrawn: () => {
          withdraw(true);
          joined(null);
        },
        joined: (r) => {
          joined(r);
          // Both sides' questions come first (owner, 2027-01-02), then the estimate, or whatever this signup interrupted.
          resumeAt(step === "start" ? "goal" : step);
          move("sides");
        },
      }}
    />
  );
  const next = (to: Step, label: string, first?: () => void) => (
    <button
      type="button"
      className="ge-primary"
      onClick={() => {
        first?.();
        move(to);
      }}
    >
      {label}
      <ArrowRight size={18} />
    </button>
  );
  const link = (to: Step, label: string) => (
    <button type="button" className="ge-link" onClick={() => move(to)}>
      {label}
    </button>
  );
  const status = active && (
    <div className="ge-status" role="status">
      {save.status === "expired"
        ? "We can’t save more answers in this tab. Check your email for a private edit link or continue privately."
        : extra.warning ||
          (save.status === "failed" ? (
            <>
              Latest changes unsaved.{" "}
              <button type="button" className="ge-link" onClick={save.flush}>
                Retry save
              </button>
            </>
          ) : save.status === "invalid" ? (
            "Latest changes unsaved. Check your entries and remove personal details from written answers."
          ) : save.status === "saving" ? (
            "Saving answers…"
          ) : save.status === "saved" ? (
            "Answers saved · Stop anytime"
          ) : (
            "Optional · Answers save as you go"
          ))}
    </div>
  );
  const first = (
    <>
      <div className="ge-kicker">Your {match ? "savings" : "workload"} estimate</div>
      <h2>How many hours a day?</h2>
      <label className="ge-hours">
        <span className="sr-only">Hours on this task per day</span>
        <input
          type="number"
          inputMode="decimal"
          value={hours ?? ""}
          step="any"
          min="0.01"
          max="24"
          disabled={busy}
          onChange={(e) =>
            patch({ hours: e.target.value === "" ? null : +e.target.value, weekly: null, fromShift: false })
          }
          placeholder="Optional"
        />
        <span aria-hidden>hours/day</span>
      </label>
      <div className="ge-preview" aria-live="polite">
        {error ? (
          <small role="alert">{error}</small>
        ) : dailyOutput ? (
          <strong>
            {count(dailyOutput)} {unit}/day
            {perDay ? " · up to " + count(perDay) + " h/day freed" : s.fromTarget ? " at your target pace" : ""}
          </strong>
        ) : s.volume && s.period === "hour" ? (
          <strong>
            Using {count(s.volume)} {unit} an hour
          </strong>
        ) : null}
        <small>{match ? "Estimate monthly savings and payback." : "Estimate your monthly labor cost."}</small>
      </div>
    </>
  );
  const sidesPage = (
    <>
      <h2>Two quick questions</h2>
      {extra.sides}
      {next(resume, "Continue", extra.dropRefused)}
    </>
  );
  const progress = step !== "start" && step !== "sides" && step !== "summary" && (
    <>
      <div className="ge-track" aria-hidden>
        {["goal", "schedule", "pay"].map((v, i, steps) => (
          <i key={v} className={i <= steps.indexOf(step) ? "is-on" : ""} />
        ))}
      </div>
      <div className="ge-between">
        <span className="ge-kicker">
          {match ? "Your estimate" : "Your labor estimate"} · {step === "goal" ? 1 : step === "schedule" ? 2 : 3} of 3
        </span>
        {active && link("summary", "Skip to summary")}
      </div>
    </>
  );
  function selectObjective(goal: Objective) {
    choose(goal);
    patch({
      growth: goal === "capacity",
      staffing: goal === "redeploy" ? "unchanged" : goal === "reduce" ? "oneForOne" : s.staffing,
    });
    move("schedule");
  }
  const output = s.growth ? s.additional : s.volume;
  const period = s.growth ? s.additionalPeriod : s.period;
  const outputFields = (
    <div className="ge-pair">
      <Quantity
        label={(s.growth ? "Extra " + unit : unit[0].toUpperCase() + unit.slice(1)) + " per " + period}
        value={output}
        min={0.01}
        max={1e6}
        set={(v) => patch(s.growth ? { additional: v } : { volume: v, fromTarget: false })}
      />
      <label>
        Frequency
        <select
          value={period}
          onChange={(e) => {
            const value = e.target.value as Schedule["period"];
            patch(
              s.growth
                ? { additional: null, additionalPeriod: value }
                : { volume: null, period: value, fromTarget: false },
            );
          }}
        >
          {Object.entries(periods).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
  const schedulePage = (
    <>
      <h2>{s.growth ? "How much extra work?" : "What’s a typical week?"}</h2>
      {s.growth ? (
        <p>Count only the additional work you need.</p>
      ) : (
        <p>Count just the time your team spends on this task.</p>
      )}
      <div className="ge-pair">
        {hoursField}
        <Quantity label="Days per week" min={1} max={7} integer value={s.days} set={(days) => patch({ days })} />
      </div>
      {s.weekly && <small>Using {count(s.weekly)} hours a week, split across your workdays.</small>}
      {!s.growth && (
        <Quantity
          label="People doing it together"
          value={s.people}
          min={1}
          max={1000}
          integer
          set={(people) => patch({ people })}
        />
      )}
      {s.growth || !givenVolume ? (
        outputFields
      ) : (
        <details>
          <summary>
            {s.fromTarget ? "Using your target" : "Current output"} ·{" "}
            {s.volume === null ? "Add output" : count(s.volume) + " " + unit + "/" + s.period}
          </summary>
          {outputFields}
        </details>
      )}
      {s.fromTarget && !s.growth && <small>Change the volume above if your current workload differs.</small>}
      {weekHours && people && !s.growth && !error && (
        <p className="ge-kicker">
          {count(weekHours * people)} team hours/week · {count((weekHours * people * 52) / 12)} hours/month
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {next("pay", "Continue to labor costs")}
      <div className="ge-between">
        {link("goal", "Back")}
        {link("pay", "I’m not sure")}
      </div>
    </>
  );
  const payPermission =
    active && s.wage !== null ? (
      <label className="ge-check">
        <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
        {PAY_NOTICE}
      </label>
    ) : (
      <small>Your labor rate stays in this browser.</small>
    );
  const payPage = (
    <>
      <h2>{s.growth ? "What would extra help cost?" : "What does an hour of labor cost?"}</h2>
      <p>Include benefits if you know them. Leave this blank for a time estimate.</p>
      <Quantity
        label={s.growth ? "Cost of extra labor per hour ($)" : "Labor cost per hour ($)"}
        value={s.wage}
        min={0.01}
        max={10000}
        set={(wage) => {
          patch({ wage });
          if (wage === null) setShare(false);
        }}
      />
      {payPermission}
      {run && (
        <label className="ge-check">
          <input
            type="checkbox"
            checked={s.growth ? s.payForHelp : s.attended}
            onChange={(e) => patch(s.growth ? { payForHelp: e.target.checked } : { attended: e.target.checked })}
          />
          {s.growth ? "We’d pay extra for help with the station." : "Someone must stay with the robot the whole time."}
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      {next("summary", "Show my estimate")}
      <div className="ge-between">
        {link("schedule", "Back")}
        {link("summary", "Skip this step")}
      </div>
    </>
  );
  const monthly = scenario.monthly;
  const net = monthly !== null && time && !error;
  const payback = net && monthly > 0 && range ? range.map((n) => paybackMonths(n / monthly)).join("–") : null;
  const baseline = weekHours && people && !s.growth ? (weekHours * people * 52) / 12 : null;
  const extraMonthly =
    output &&
    (period === "week"
      ? (output * 52) / 12
      : days && ((period === "hour" ? output * (hours ?? 0) : output) * days * 52) / 12);
  const summary = (
    <>
      {error ? (
        <p role="alert">{error}</p>
      ) : !run ? (
        <>
          <h2>{s.growth ? "Extra work needed" : "Your current labor cost"}</h2>
          {s.growth
            ? extraMonthly && (
                <strong className="ge-value">
                  {count(extraMonthly)} {unit}/month
                </strong>
              )
            : baseline && (
                <>
                  {s.wage && <strong className="ge-value">{usd(baseline * s.wage)}/month</strong>}
                  <p>
                    {count((baseline * 12) / 52)} team hours/week · {count(baseline)} hours/month
                    {s.wage ? " at " + usd(s.wage) + "/hour" : ""}
                  </p>
                </>
              )}
          {!(s.growth ? extraMonthly : baseline) && <p>Add your schedule to estimate the monthly workload.</p>}
          <p>We need a matching robot test before we can estimate savings or payback.</p>
        </>
      ) : time ? (
        <>
          <h2>{s.growth ? "Compared with hiring" : net ? "Estimated monthly impact" : "Time you could free up"}</h2>
          {net && (
            <div className="ge-net">
              <strong className="ge-value">{usd(Math.abs(monthly))}</strong>
              <b>{monthly < 0 ? "more" : s.growth ? "less" : "saved"} each month</b>
            </div>
          )}
          <p>
            {count((time.freed * 12) / 52)} hours/week · <strong>{count(time.freed)} hours/month</strong>{" "}
            {s.growth
              ? "of extra labor equivalent."
              : s.staffing === "unchanged"
                ? "freed. Payroll stays the same."
                : "freed if the team can hand off the work."}
          </p>
          {!s.growth && s.staffing !== "unchanged" && (
            <small>
              We count one paid hour per active robot hour, limited by the work left for your team. Savings require a
              reduction in paid hours.
            </small>
          )}
          {s.growth && (
            <small>
              Current payroll stays the same.{" "}
              {s.payForHelp ? "We include extra paid help." : "We assume current staff can cover resets."}
            </small>
          )}
          <dl className="ge-numbers">
            {scenario.avoided !== null && (
              <div>
                <dt>{s.growth ? "Extra labor avoided" : "Avoided wages"}</dt>
                <dd>{usd(scenario.avoided)}/month</dd>
              </div>
            )}
            {scenario.recurring !== null && (
              <div>
                <dt>Running costs</dt>
                <dd>{usd(scenario.recurring)}/month</dd>
              </div>
            )}
            {range && (
              <div>
                <dt>Getting started</dt>
                <dd>{range.map((n) => usd(Math.round(n / 100) * 100)).join("–")}</dd>
              </div>
            )}
            {range && net && (
              <div>
                <dt>Payback before extras</dt>
                <dd>{payback ? payback + " months" : "No payback"}</dd>
              </div>
            )}
          </dl>
          {range && <small>Computer, camera stand and financing are extra.</small>}
        </>
      ) : (
        <>
          <h2>Complete your estimate</h2>
          <p>
            Add {s.growth ? "extra output and available hours" : "your schedule, team size and output"} to estimate
            time. Hourly cost is optional.
          </p>
        </>
      )}
      {active && s.wage !== null && payPermission}
      {link("goal", "Edit estimate")}
      {active && (
        <>
          <h3>{match ? "Personalize your plan" : "Refine your alert"}</h3>
          <small>These details are optional. We save your answers as you go.</small>
          {extra.fields}
        </>
      )}
    </>
  );
  const signup = !active && (step === "start" || ask);
  return (
    <div className="ge-result">
      <div className="ge-layout">
        <div className="ge-intro">{props.children}</div>
        <section
          ref={card}
          tabIndex={-1}
          aria-label="Your estimate"
          data-measure-ignore=""
          className="ge-card"
          onBlur={() => save.flush()}
        >
          {active && (
            <div className="ge-confirm" role="status">
              <Check size={17} aria-hidden />
              {match ? "Deployment review requested" : "Alert requested"}
            </div>
          )}
          {deleted ? (
            <p role="status">Your new request was deleted.</p>
          ) : (
            <>
              {step === "start"
                ? first
                : !ask && (
                    <>
                      {progress}
                      {step === "sides" ? (
                        sidesPage
                      ) : step === "goal" ? (
                        <>
                          <h2>Finish your optional estimate</h2>
                          <p>
                            {match
                              ? "See how much time and money this setup could save."
                              : active
                                ? "Estimate your monthly labor cost while we look for a match."
                                : "Estimate your monthly labor cost without sharing your answers."}
                          </p>
                          <h3>What would help you most?</h3>
                          {(Object.keys(objectives) as Objective[]).map((key) => (
                            <button
                              type="button"
                              className="ge-choice"
                              key={key}
                              aria-pressed={objective === key}
                              onClick={() => selectObjective(key)}
                            >
                              {objectives[key]}
                              <ArrowRight size={17} />
                            </button>
                          ))}
                          {link("schedule", "I’m not sure yet")}
                        </>
                      ) : step === "schedule" ? (
                        schedulePage
                      ) : step === "pay" ? (
                        payPage
                      ) : (
                        summary
                      )}
                    </>
                  )}
              {status}
              {ask && <h2>{match ? "Get your personalized plan" : "Keep me updated"}</h2>}
              <div hidden={!signup && !active} className="ge-request">
                {form}
              </div>
              {!active &&
                (signup ? (
                  <button
                    type="button"
                    className="ge-link"
                    disabled={busy}
                    onClick={() => move(step === "start" ? "goal" : step)}
                  >
                    {ask ? "Back to estimate" : "Continue estimate without email"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={step === "summary" ? "ge-primary" : "ge-link"}
                    onClick={() => {
                      focus.current = true;
                      askAgain(true);
                    }}
                  >
                    {match ? "Request a deployment review" : "Notify me when it’s ready"}
                  </button>
                ))}
              {active && !paused && step === "summary" && (
                <small>You can update a new request in this tab for 30 minutes. Past unsubscribes still apply.</small>
              )}
            </>
          )}
        </section>
        {evidence && (
          <div className="ge-proof">
            {near && <h2>Closest measured test</h2>}
            <SetupVideo
              evidenceOnly
              match={evidence}
              requirements={{
                pace: assessment?.required ?? (review.target?.period === "hour" ? review.target.value : null),
                goal: assessment?.goal ?? successGoal(review),
                current: assessment?.current,
                unit,
                hours: error ? null : hours,
                dailyLimit,
              }}
            />
          </div>
        )}
      </div>
      {match && (
        <details className="ge-disclosure">
          <summary>Costs and payback details</summary>
          <div className="fr-result fr-published">
            <RobotEconomics
              key={active ? "saved" : "private"}
              localOnly
              range={range ?? undefined}
              schedule={s}
              set={(next) => {
                if (next.growth !== s.growth || next.staffing !== s.staffing)
                  choose(next.growth ? "capacity" : next.staffing === "unchanged" ? "redeploy" : "reduce");
                // Scenario edits to the private wage never silently change a shared rate.
                if (next.wage !== s.wage) setShare(false);
                setSchedule(next);
              }}
              run={run}
              estimate={estimate}
              guided={active}
            />
          </div>
        </details>
      )}
      <details className="ge-disclosure">
        <summary>What Fullshift handles</summary>
        <FullshiftService />
      </details>
      {match && <EquipmentDetails setup={match.setup} />}
    </div>
  );
}
