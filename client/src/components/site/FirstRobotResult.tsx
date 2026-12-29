import { dailyHours, projectSchedule, scheduleFor, type ProductionRun } from "@/lib/jobSavings";
import { trayDailyLimit, type setupForJob } from "@/data/deployableSetups";
import { SETUP_INVITE, SETUP_LINE } from "@/lib/taskUpdates";
import { SetupVideo, ReviewedSetup, ReviewedEquipment } from "./SetupVideo";
import { FullshiftService, type Requirements } from "./RobotOffer";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail } from "@/lib/emailAddress";
import {
  firstReading,
  outside,
  reviewCopy,
  successGoal,
  outcomeText,
  FIRST_ROBOT_VERSION,
  REVIEW_AGREEMENT,
  WATCH_AGREEMENT,
  SHARE_NUMBERS,
  type FirstRequest,
} from "@/lib/firstRobot";
import type { JobAdvice } from "@/lib/jobAdvice";
import { missingWork, workLabels, type Answer, type Economics, type Work } from "@/lib/managedContract";
import type { UpdateTask } from "@/lib/taskUpdates";
import { useMeasuredView } from "@/lib/useMeasuredView";
import { costError, Quantity, RobotEconomics } from "./RobotEconomics";
import "./first-robot.css";

async function post(path: "check" | "clip" | "code" | "confirm", body: object, signal?: AbortSignal) {
  const headers = await withAppCheckHeader(
    await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }),
  );
  return fetch("/api/task-updates/robot/" + path, {
    method: "POST",
    headers,
    referrerPolicy: "no-referrer",
    cache: "no-store",
    body: JSON.stringify(body),
    signal,
  });
}

export function ClarifyWork({ question, clarify }: { question: string; clarify: (words: string) => string | void }) {
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState("");
  function submit() {
    if (words.trim()) setProblem(clarify(words.trim()) || "");
  }
  return (
    <details className="fr-expand">
      <summary>{question}</summary>
      <label className="fr-field">
        Add an answer to your description
        <input
          aria-label={question}
          value={words}
          placeholder="I don’t know"
          maxLength={300}
          onChange={(e) => {
            setWords(e.target.value);
            setProblem("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.stopPropagation();
              submit();
            }
          }}
        />
      </label>
      <button type="button" className="dj-chip" disabled={!words.trim()} onClick={submit}>
        Update answer
      </button>
      {problem && <p role="alert">{problem}</p>}
      <p>Updating runs the private job check again.</p>
    </details>
  );
}

function Requirements({ work: w, onChange }: { work: Work; onChange: (w: Work) => void }) {
  const choose = (key: "task" | "item" | "feed" | "unit", label: string) => (
    <label className="fr-field">
      <span>{label}</span>
      <select value={w[key] ?? ""} onChange={(e) => onChange({ ...w, [key]: e.target.value || null })}>
        <option value="">I don’t know</option>
        {Object.entries(workLabels[key]).map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
  const many = (key: "finish" | "variation", label: string) => {
    const values: string[] = w[key];
    return (
      <fieldset>
        <legend>{label}</legend>
        <div className="fr-chips">
          {Object.entries(workLabels[key]).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={values.includes(value)}
              onClick={() =>
                onChange({
                  ...w,
                  [key]: values.includes(value)
                    ? values.filter((v) => v !== value)
                    : key === "variation" && value === "fixed"
                      ? ["fixed"]
                      : [...values.filter((v) => v !== "fixed"), value],
                })
              }
            >
              {text}
            </button>
          ))}
          <button type="button" aria-pressed={!values.length} onClick={() => onChange({ ...w, [key]: [] })}>
            I don’t know
          </button>
        </div>
      </fieldset>
    );
  };
  return (
    <div className="fr-work">
      <div className="fr-grid">
        {choose("task", "Task")}
        {choose("item", "Items")}
        {choose("feed", "How they arrive")}
        {choose("unit", "What counts toward your goal?")}
      </div>
      {many("variation", "What changes from one item to the next?")}
      {many("finish", "What makes a good result? Select all that apply.")}
      <div className="fr-grid">
        <Quantity value={w.units} set={(n) => onChange({ ...w, units: n })} min={1} integer label="Good units needed" />
        <Quantity
          value={w.windowHours}
          set={(n) => onChange({ ...w, windowHours: n })}
          min={0.01}
          max={744}
          label="Hours to finish"
          help="Include breaks and stops."
        />
        <Quantity
          value={w.minimumSuccess}
          set={(n) => onChange({ ...w, minimumSuccess: n })}
          min={0.01}
          max={100}
          label="Minimum success (%)"
          help="We screen at 95% or higher."
        />
      </div>
    </div>
  );
}

function Request({
  intent,
  work,
  task,
  prices,
  invalid,
  shareable,
  payment,
  matched = false,
  shownSetup,
}: {
  matched?: boolean;
  shownSetup?: string;
  intent: FirstRequest["intent"];
  work: Work;
  task: UpdateTask;
  prices: Economics;
  invalid?: string;
  shareable: boolean;
  payment?: string;
}) {
  const review = intent === "review";
  const [open, expand] = useState(false);
  const [email, address] = useState("");
  const [city, location] = useState("");
  const [share, setShare] = useState(false);
  const [agree, consent] = useState(false);
  const [buy, prefer] = useState<FirstRequest["payment"]>(
    payment === "buy" || payment === "finance" ? payment : "unknown",
  );
  const [pending, challenge] = useState<FirstRequest>();
  const [code, setCode] = useState("");
  const [done, finish] = useState(false);
  const [busy, sending] = useState(false);
  const [message, say] = useState("");
  const request: FirstRequest = {
    ...reviewCopy(task),
    ...(review && shownSetup ? { shownSetup } : {}),
    work,
    email: email.trim(),
    intent,
    consent: FIRST_ROBOT_VERSION,
    firstRobot: true,
    payment: review ? buy : "unknown",
    ...(review && city.trim() ? { city: city.trim() } : {}),
    ...(review && shareable && share ? { shareNumbers: true, economics: prices } : {}),
  };
  const unchanged = pending && JSON.stringify(pending) === JSON.stringify(request);
  async function submit(confirm: boolean) {
    if (!agree || busy) return;
    if (!checkEmail(request.email).ok) return say("Check your email address.");
    if (shareable && share && (invalid || costError(prices))) return say("Check your cost inputs before sharing them.");
    if (confirm && !(unchanged && /^\d{6}$/.test(code))) return say("Enter the six digits we emailed you.");
    say("");
    sending(true);
    try {
      const res = await post(confirm ? "confirm" : "code", confirm ? { request, code } : { request });
      if (!res.ok) {
        say(
          res.status === 400
            ? confirm
              ? "Check the code or request a fresh one."
              : "Remove contact details or pay from the job text and check your answers."
            : "We couldn’t save that request. Please try again.",
        );
      } else if (confirm) finish(true);
      else {
        challenge(request);
        setCode("");
        say("Check your inbox. If your address can receive these messages, your code is valid for ten minutes.");
      }
    } catch {
      say("Connection interrupted. Please try again.");
    } finally {
      sending(false);
    }
  }
  if (done)
    return (
      <section className="fr-section" role="status">
        <h2>{review ? "Review requested" : "Job saved privately"}</h2>
        <p>
          {review
            ? "Fullshift will review the work and reply about this job. No purchase or trial has been authorized."
            : "We’ll email you once if the evidence changes. You can decide then whether to request a review."}
        </p>
        <a href="/post#stop-updates">Manage with the stop code in your email</a>
      </section>
    );
  return (
    <section className={matched ? "fr-next" : "fr-section"}>
      {matched ? (
        <><h2>{SETUP_INVITE}</h2><p>{SETUP_LINE}</p></>
      ) : (
        <>
          <h2>{review ? "Want Fullshift to review your job?" : "Want to know when this changes?"}</h2>
          <p>
            {review
              ? "We’ll compare the measured work with your actual site and check the numbers with you."
              : "Save this job to hear when a setup can meet your requirements."}
          </p>
        </>
      )}
      {!open ? (
        <button type="button" className="dj-chip dj-chip-solid fr-action" onClick={() => expand(true)}>
          {review ? "Request a deployment review" : "Tell me when it’s possible"}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(!!unchanged);
          }}
          method="post"
          className="fr-work"
        >
          <details className="fr-expand">
            <summary>What Fullshift will see</summary>
            <p>
              {task.task} {task.context}
            </p>
            <p>
              Your checked task details, work target, email{city.trim() ? " and city" : ""}
              {shareable && share ? " and the calculator inputs" : ""}. The video and equipment quote stay out of this request.
            </p>
          </details>
          <label className="fr-field">
            <span>Work email</span>
            <input required autoComplete="email" type="email" value={email} onChange={(e) => address(e.target.value)} />
          </label>
          {review && (
            <>
              <label className="fr-field">
                <span>City · optional</span>
                <input
                  autoComplete="address-level2"
                  value={city}
                  maxLength={60}
                  onChange={(e) => location(e.target.value)}
                />
              </label>
              <label className="fr-field">
                <span>Equipment preference · optional</span>
                <select value={buy} onChange={(e) => prefer(e.target.value as FirstRequest["payment"])}>
                  <option value="unknown">I don’t know yet</option>
                  <option value="buy">Buy outright</option>
                  <option value="finance">Finance the equipment</option>
                </select>
              </label>
              {shareable ? <label className="fr-check">
                <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
                {SHARE_NUMBERS}
              </label> : <small>Your comparison stays in this browser.</small>}
            </>
          )}
          <label className="fr-check">
            <input type="checkbox" required checked={agree} onChange={(e) => consent(e.target.checked)} />
            <span>
              My business wants its first managed AI robot. {review ? REVIEW_AGREEMENT : WATCH_AGREEMENT} I agree to the{" "}
              <a target="_blank" rel="noreferrer" href="/terms#first-robot">
                terms
              </a>{" "}
              and{" "}
              <a target="_blank" rel="noreferrer" href="/privacy#first-robot">
                privacy notice
              </a>
              .
            </span>
          </label>
          {unchanged && (
            <label className="fr-field">
              <span>Email code</span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          <p role="status">{message}</p>
          <button type="submit" disabled={busy || !agree} className="dj-chip dj-chip-solid fr-action">
            {busy
              ? "Working…"
              : !unchanged
                ? "Send me a code"
                : review
                  ? "Confirm review request"
                  : "Confirm setup alert"}
          </button>
          {unchanged && (
            <button type="button" disabled={busy} className="dj-skip" onClick={() => void submit(false)}>
              Send a new code
            </button>
          )}
          <small>You can stop and delete this request at any time. No public listing or supplier contact.</small>
        </form>
      )}
      {matched && !open && (
        <button
          type="button"
          className="bare-inline-link"
          onClick={() => document.getElementById("fr-case-title")?.focus()}
        >
          Check the economics
        </button>
      )}
    </section>
  );
}

// The local comparison is also useful before private Office intake opens.
// No input from this calculator is ever attached to a published setup inquiry.
export function PublishedEconomics({ advice, match, requirements }: {
  advice: JobAdvice;
  match?: ReturnType<typeof setupForJob>;
  requirements?: Requirements;
}) {
  const unit = requirements?.unit ?? "units";
  const [schedule, set] = useState(() => scheduleFor(advice, unit));
  const dailyLimit = match?.setup.id === "setup-clear-table-to-tray" ? trayDailyLimit : undefined;
  const run = match && { ...match.tests[0], unit, dailyLimit };
  const estimate = projectSchedule(schedule, run ?? undefined);
  const compare = (range?: readonly [number, number]) => (
    <div className="fr-result fr-published">
      <RobotEconomics localOnly range={range} schedule={schedule} set={set} estimate={estimate} run={run ?? undefined} />
    </div>
  );
  return match ? <SetupVideo match={match} requirements={{
    ...requirements, hours: estimate.error ? null : dailyHours(schedule), dailyLimit,
  }} compare={compare} /> : compare();
}

// The agent suggests facts. A current, server-checked configuration is the only
// way onto the positive path. Keep a previous answer off screen as soon as any
// condition changes, even before an in-flight lookup finishes.
export function FirstRobotResult({
  task,
  advice,
  extra,
  capacityBlocked = false,
}: {
  task: UpdateTask;
  advice?: JobAdvice;
  extra?: ReactNode;
  capacityBlocked?: boolean;
}) {
  const [work, edit] = useState(() => firstReading(task.task, advice));
  const unit = work.unit ? workLabels.unit[work.unit].toLowerCase() : "units";
  const [schedule, setSchedule] = useState(() => scheduleFor(advice, unit));
  const [attempt, retry] = useState(0);
  const [received, set] = useState<{ forWork: Work; answer: Answer }>();
  const goal = successGoal(advice);
  // Office takes an inclusive minimum. Never round an explicit “over”
  // down to equality or invent the margin the buyer would accept.
  const strictGoal = goal?.strict && goal.target >= 95 && (work.minimumSuccess ?? 0) <= goal.target;
  const [expanded, toggle] = useState(() => !!missingWork(work).length || !!strictGoal);
  const declined = outside(task.task, advice);
  const [clarified, clarify] = useState(false);
  const uncertain = advice?.firstRobot?.scope === "unclear" && !clarified;
  const error = strictGoal ||
    (work.units !== null && (!Number.isInteger(work.units) || work.units < 1 || work.units > 1e9)) ||
    (work.windowHours !== null && (work.windowHours <= 0 || work.windowHours > 744)) ||
    (work.minimumSuccess !== null && (work.minimumSuccess <= 0 || work.minimumSuccess > 100));
  const missing = missingWork(work);
  const lookup = !declined && !uncertain && !error && !missing.length && !capacityBlocked;
  const result = useRef<HTMLHeadingElement>(null);
  useMeasuredView(result, "result_visible", true);
  useEffect(() => {
    if (!lookup) return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      void post("check", { work }, c.signal)
        .then(async (response) => {
          if (!response.ok) throw new Error();
          const answer: Answer = await response.json();
          if (!Object.hasOwn(outcomeText, answer.reason) || (answer.reason === "matched" && !answer.run))
            throw new Error();
          if (!c.signal.aborted) set({ forWork: work, answer });
        })
        .catch(() => {
          if (!c.signal.aborted) set({ forWork: work, answer: { reason: "offline" } });
        });
    }, 320);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [work, lookup, attempt]);
  const answer = lookup && received?.forWork === work ? received.answer : undefined;
  const measured = answer?.run;
  const run: ProductionRun | undefined = measured && {
    unit, right: measured.successes, tries: measured.attempts,
    unitsPerHour: measured.successes * 3600 / measured.elapsedSeconds,
    dailyLimit: measured.setup === "setup-clear-table-to-tray" ? trayDailyLimit : undefined,
  };
  const mode = run ? schedule : { ...schedule, growth: false };
  const estimate = projectSchedule(mode, run);
  // The existing private intake represents payroll changes only. Keep hiring
  // comparisons and hypothetical waivers local until a real plan is agreed.
  const shareable = !schedule.growth && schedule.management !== 0;
  const calculator = <RobotEconomics schedule={mode} set={setSchedule} estimate={estimate} run={run} />;
  const checking = lookup && !answer;
  const reason = answer?.reason ?? "missing";
  const heading = declined
    ? "Not something we do"
    : checking
      ? "Checking measured runs…"
      : reason === "offline"
        ? "Benchmark check unavailable"
        : reason === "matched"
          ? "Yes, a robot has done this."
          : reason === "missing" && !capacityBlocked
            ? "A few more details"
            : "Not yet";
  const pace = work.units && work.windowHours && !error ? work.units / work.windowHours : null;
  return (
    <div className="fr-result">
      <div aria-live="polite">
        <span className="fr-kicker">First robot assessment</span>
        <h1 ref={result}>{heading}</h1>
        <p className="fr-lede">
          {declined
            ? "Fullshift sets up and manages a business’s first AI robot for repetitive physical work. We don’t offer software-only upgrades, conventional automation or general consulting."
            : checking
              ? "Comparing your requirements with complete setups tested on real robots."
              : strictGoal
                ? `Your job calls for over ${goal.target}% success. Enter a higher minimum below or revise the job description.`
              : error
                ? "Check the quantities, hours and success rate below."
                : capacityBlocked
                  ? "The process itself limits your output. Confirm the cycle time and deadline before planning a robot."
                  : outcomeText[reason]}
        </p>
        {reason === "offline" && (
          <button
            type="button"
            className="dj-chip"
            onClick={() => {
              set(undefined);
              retry((a) => a + 1);
            }}
          >
            Check again
          </button>
        )}
      </div>
      {!declined && (
        <>
          {answer?.run && (
            <ReviewedSetup
              run={answer.run}
              work={work}
              fetchClip={(id, poster, signal) => post("clip", { id, work, poster }, signal)}
            />
          )}
          {answer?.run && <>
            {calculator}
            <FullshiftService />
            <Request
              intent="review"
              work={work}
              task={task}
              prices={estimate.values} invalid={estimate.error} shareable={shareable}
              payment={advice?.preferences?.payment}
              matched
              shownSetup={answer.run.setup}
            />
            <ReviewedEquipment run={answer.run} />
          </>}
          {!answer?.run &&
            !checking &&
            (advice?.approach || advice?.limitation ? (
              <p>{[advice.approach, advice.limitation].filter(Boolean).join(" ")}</p>
            ) : (
              advice?.capability && <p>We haven’t confirmed whether a robot can {advice.capability}.</p>
            ))}
          {advice?.facts?.retained && <p>Work your team keeps · {advice.facts.retained}</p>}
          <section className="fr-section">
            <h2>What the robot needs to do</h2>
            <p className="fr-quote">
              {task.task} {task.context}
            </p>
            {pace !== null && (
              <p>
                <strong>
                  {(Math.ceil(pace * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} good{" "}
                  {work.unit ? workLabels.unit[work.unit].toLowerCase() : "units"} per hour
                </strong>{" "}
                on average to finish {work.units} in {work.windowHours} hours.
              </p>
            )}
            {!expanded && (
              <>
                <p>What varies · {work.variation.map((v) => workLabels.variation[v]).join(", ")}</p>
                <p>Finish · {work.finish.map((v) => workLabels.finish[v]).join(", ")}</p>
              </>
            )}
            {extra}
            {advice?.firstRobot?.scope === "unclear" && (
              <label className="fr-check">
                <input type="checkbox" checked={clarified} onChange={(event) => clarify(event.target.checked)} />
                We want our first AI robot, including installation and ongoing management.
              </label>
            )}
            <button
              type="button"
              className="bare-inline-link"
              aria-expanded={expanded}
              aria-controls="fr-facts"
              onClick={() => toggle(!expanded)}
            >
              {expanded ? "Hide job details" : "Check or change job details"}
            </button>
            <div id="fr-facts" hidden={!expanded}>
              <Requirements work={work} onChange={next => {
                // A change of output unit invalidates the old volume. A revised
                // deadline alone is not evidence of a new labor schedule.
                if (next.unit !== work.unit) {
                  setSchedule(s => ({ ...s, volume: null, additional: null, fromTarget: false }));
                } else if (next.units !== work.units || next.windowHours !== work.windowHours) {
                  setSchedule(s => ({ ...s, volume: s.fromTarget ? null : s.volume, additional: null, fromTarget: false }));
                }
                edit(next);
              }} />
            </div>
            {!error && !!missing.length && (
              <small>
                Still needed · {missing.join(", ")}. Leave unknowns blank if you’d like help measuring them.
              </small>
            )}
          </section>
          {!checking && !error && !answer?.run && (
            <Request
              key={reason}
              intent={capacityBlocked || ["no_evidence", "pace", "quality"].includes(reason) ? "watch" : "review"}
              work={work}
              task={task}
              prices={estimate.values} invalid={estimate.error} shareable={shareable}
              payment={advice?.preferences?.payment}
            />
          )}
          {!answer?.run && calculator}
        </>
      )}
    </div>
  );
}
