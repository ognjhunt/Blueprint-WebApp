import {
  dailyHours,
  requiredActiveHours,
  type Schedule,
  type ProductionRun,
  type projectSchedule,
} from "@/lib/jobSavings";
import { useState } from "react";
import { activeRate, businessCase, paybackMonths, type Economics } from "@/lib/managedContract";

const money = (n: number | null) =>
  n === null
    ? "Unknown"
    : n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      });
// Avoid quoting a rough installation allowance down to the cent. Estimates
// and the itemized disclosure still use the underlying amounts.
const roughBudget = (value: number) => money(Math.round(value / 100) * 100);

export function Quantity({
  label,
  value,
  set,
  min = 0,
  max = 1e9,
  integer = false,
  help,
}: {
  label: string;
  value: number | null;
  set: (n: number | null) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  help?: string;
}) {
  return (
    <label className="fr-field">
      <span>{label}</span>
      <input
        type="number"
        inputMode={integer ? "numeric" : "decimal"}
        min={min}
        max={max}
        step={integer ? 1 : "any"}
        placeholder="I don’t know"
        value={value ?? ""}
        onChange={(event) => {
          const n = event.currentTarget.valueAsNumber;
          set(Number.isFinite(n) ? n : null);
        }}
      />
      {help && <small>{help}</small>}
    </label>
  );
}
export function costError(e: Economics) {
  if (Object.values(e).some((n) => n !== null && (n < 0 || n > 1e9))) return "Use non-negative amounts.";
  if (e.monthlyLaborHours !== null && e.avoidedHours !== null && e.avoidedHours > e.monthlyLaborHours)
    return "Paid hours saved can’t exceed today’s paid hours.";
  if (e.hourlyCost === 0) return "Enter a positive hourly cost or leave it blank.";
  if (e.activeHours !== null && e.activeHours > 744) return "Use up to 744 active hours for one station in a month.";
  if (e.activeHours === 0 && (e.avoidedHours || e.extraContribution))
    return "With no robot activity, leave the savings at zero.";
  if (e.management !== null && e.management !== 0 && (e.management < 100 || e.management > 500))
    return "Use 100 to 500 for management, or zero to model an included service.";
  if (e.months !== null && (!Number.isInteger(e.months) || e.months < 1 || e.months > 600))
    return "Choose a whole number of months from 1 to 600.";
}

type Projection = ReturnType<typeof projectSchedule>;
const count = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
const dollars = (n: number) => money(Math.round(n));
const roundUp = (n: number) => Math.ceil(n * 10 - 1e-9) / 10;
const periodName = { hour: "hour", shift: "shift", day: "day", week: "week" };

function MonthlySummary({
  schedule: s,
  estimate,
  run,
}: {
  schedule: Schedule;
  estimate: Projection;
  run: ProductionRun;
}) {
  const { coverage, time, scenario, values } = estimate;
  if (!coverage) return null;
  const { demand, covered, split, active } = coverage;
  const { labor, recurring, monthly, avoided } = scenario;
  const paired = !s.growth && s.staffing === "oneForOne";
  const breakEvenHours = paired ? requiredActiveHours(values) : scenario.breakEvenHours;
  const conditional = values.avoidedHours === null || s.staffing === "oneForOne";
  const total =
    labor !== null && recurring !== null && scenario.avoided !== null ? labor - scenario.avoided + recurring : null;
  const peak = Math.max(1, labor ?? 0, total ?? 0);
  const row = (label: string, value: number) => (
    <div className="ro-cost-line">
      <span>{label}</span>
      <span className="ro-track" aria-hidden>
        <i style={{ width: (value / peak) * 100 + "%" }} />
      </span>
      <strong>{dollars(value)}</strong>
    </div>
  );
  const payroll = !s.growth && s.staffing === "unchanged";
  return (
    <div aria-live="polite" aria-atomic="true" className="ro-projection">
      <p className={covered < demand ? "ro-warning" : undefined}>
        One station could handle about{" "}
        <strong>
          {count(covered)} of {count(demand)} {run.unit} a day
        </strong>
        .
        {covered < demand &&
          (s.growth
            ? " We only compare the volume this station can handle."
            : " Your team would still handle the rest.")}
        {!time && <> That’s about {count(active)} active robot hours per day.</>}
      </p>
      {time && (
        <div className="ro-month">
          <div className="ro-total">
            <span>{s.growth ? "Extra labor equivalent each month" : "Monthly team time freed"}</span>
            <strong>{count(time.freed)} hours</strong>
          </div>
          {s.growth ? (
            <>
              <p>
                One active robot hour stands in for one hour of additional labor. Your current payroll stays the same.
              </p>
              {time.help > 0 && (
                <p>
                  Allow {count(time.help)} hours a month for {s.attended ? "supervision" : "resets"}.
                  {s.payForHelp
                    ? " We’ve included this extra labor at your hourly rate."
                    : " We assume your team can cover this within existing shifts."}
                </p>
              )}
            </>
          ) : (
            <>
              <p>
                Of {count(time.team)} team hours today, about {count(time.remaining)} would remain for{" "}
                {time.uncovered > 0 ? "uncovered work, " : ""}supervision and handling.
              </p>
              {s.staffing === "oneForOne" && (
                <p>We assume one active robot hour replaces one paid hour, up to the work your team can hand off.</p>
              )}
              {payroll && <p>Moving people to other work keeps payroll the same. We’ve counted zero labor savings.</p>}
              {values.avoidedHours === null && <p>The figures below assume every freed hour cuts paid time.</p>}
              {s.staffing === "overtime" && values.avoidedHours !== null && (
                <p>Only {count(values.avoidedHours)} hours of overtime count toward savings at the rate you entered.</p>
              )}
            </>
          )}
          {monthly !== null && (
            <div className="ro-total ro-net">
              <span>
                {s.growth
                  ? "Monthly difference vs. hiring"
                  : conditional && monthly > 0
                    ? "Estimated monthly savings"
                    : "Monthly impact"}
              </span>
              <strong className={monthly < 0 ? "ro-negative" : ""}>
                {Math.abs(monthly) < 0.5
                  ? "Break-even"
                  : dollars(Math.abs(monthly)) +
                    (monthly < 0 ? " more" : s.growth ? " less" : s.extra ? " net benefit" : " saved")}
              </strong>
            </div>
          )}
          {labor !== null && row(s.growth ? "Extra labor" : "Labor today", labor)}
          {total !== null && row(s.growth ? "With robot" : "Labor + robot", total)}
          {recurring !== null && (
            <p>
              {!s.growth && avoided !== null && avoided > 0 && <>{dollars(avoided)} in avoided labor less </>}
              {dollars(recurring)} a month to run the station, before equipment and financing.
              {!s.growth && breakEvenHours !== null && (
                <>
                  {" "}
                  Break-even takes{" "}
                  <strong>
                    {roundUp(breakEvenHours)} {paired ? "active hours" : "paid hours saved"}
                  </strong>{" "}
                  a month{values.extraContribution ? " after extra orders" : ""}.
                </>
              )}
              {!!values.extraContribution && (
                <> Net benefit includes {money(values.extraContribution)} in additional profit.</>
              )}
            </p>
          )}
          {s.wage === null && !payroll && <p>Add your labor cost to see the dollar impact.</p>}
        </div>
      )}
      {!s.growth && split && !s.attended && (
        <small>
          We allow {count(split.cycleSeconds - split.activeSeconds)} seconds of staff time between attempts, like the
          test. Short gaps may be hard to turn into payroll savings.
        </small>
      )}
      {!s.growth && s.attended && <small>We allow one person to stay with the station during production.</small>}
    </div>
  );
}

export function RobotEconomics({
  schedule: s,
  set,
  estimate,
  run,
  range,
  localOnly = false,
  guided = false,
}: {
  schedule: Schedule;
  set: (s: Schedule) => void;
  estimate: Projection;
  run?: ProductionRun;
  range?: readonly [number, number];
  localOnly?: boolean;
  guided?: boolean;
}) {
  const [hasQuote, quoteReady] = useState(false);
  const [installed, quote] = useState<number | null>(null);
  const { coverage, time, values, scenario, error } = estimate;
  const { monthly, labor, fees, inference } = scenario;
  const valid = hasQuote && installed && installed > 0 && installed <= 1e9 ? installed : null;
  const budget = hasQuote ? (valid ? [valid, valid] : null) : range;
  const payback = !error && time && monthly !== null ? budget : null;
  const paired = !s.growth && s.staffing === "oneForOne";
  const target = (price: number) =>
    paired ? requiredActiveHours(values, price) : businessCase(values, price).targetHours;
  const lowHours = payback ? target(payback[0]) : null;
  const highHours = payback ? target(payback[1]) : null;
  const output = s.growth ? s.additional : s.volume;
  const frequency = s.growth ? s.additionalPeriod : s.period;
  const [givenOutput] = useState(s.volume !== null);
  const [givenSchedule] = useState(!!(s.days && s.people && dailyHours(s) && s.wage));
  const conditional = values.avoidedHours === null || s.staffing === "oneForOne";
  const update = (patch: Partial<Schedule>) => set({ ...s, ...patch });
  const hours = dailyHours(s);
  const unit = run?.unit ?? "units";
  const outputLabel = unit[0].toUpperCase() + unit.slice(1);
  const volume = run && (
    <div className="fr-grid">
      <Quantity
        label={(s.growth ? "Extra " + unit : outputLabel) + " per " + periodName[frequency]}
        min={0.01}
        value={output}
        set={(n) => update(s.growth ? { additional: n } : { volume: n, fromTarget: false })}
      />
      <label className="fr-field">
        <span>How work arrives</span>
        <select
          value={frequency}
          onChange={(event) => {
            const period = event.target.value as Schedule["period"];
            update(
              s.growth ? { additionalPeriod: period, additional: null } : { period, volume: null, fromTarget: false },
            );
          }}
        >
          <option value="hour">Steady hourly pace</option>
          <option value="day">Daily batch</option>
          <option value="shift">One shift a day</option>
          <option value="week">Weekly total</option>
        </select>
      </label>
      <small className="ro-wide">
        {frequency === "week"
          ? "We spread the total evenly over your workdays."
          : frequency === "hour"
            ? "We assume work arrives throughout the day."
            : "We assume the full batch is ready at the start of the day."}{" "}
        The test reached about {count(run.unitsPerHour)} good {unit} per hour.
      </small>
    </div>
  );
  const scheduleFields = (
    <div className="fr-grid">
      <Quantity
        label={s.growth ? "Hours available per day" : "Hours on this task per day"}
        value={hours}
        min={0.01}
        max={24}
        set={(n) => update({ hours: n, weekly: null, fromShift: false })}
      />
      <Quantity label="Days per week" integer min={1} max={7} value={s.days} set={(n) => update({ days: n })} />
      {s.weekly && (
        <small className="ro-wide">Using your {s.weekly} hours per week, divided evenly across workdays.</small>
      )}
      {s.fromShift && (
        <small className="ro-wide">We started with one shift a day. Adjust the hours to count just this task.</small>
      )}
      {!s.growth && (
        <Quantity
          label="People doing it together"
          value={s.people}
          min={1}
          max={1000}
          integer
          set={(n) => update({ people: n })}
        />
      )}
      <Quantity
        label={s.growth ? "Cost of extra labor per hour ($)" : "Labor cost per hour ($)"}
        value={s.wage}
        min={0.01}
        max={10000}
        set={(n) => update({ wage: n })}
      />
    </div>
  );
  return (
    <>
      <section className="fr-section ro-economics" aria-labelledby="fr-case-title">
        <h2 tabIndex={-1} id="fr-case-title">
          {run
            ? s.growth
              ? "What would extra help cost?"
              : "How much could you save?"
            : "What does this work cost today?"}
        </h2>
        {run && (
          <div className="ro-toggle" role="group" aria-label="Compare your options">
            <button type="button" aria-pressed={!s.growth} onClick={() => update({ growth: false })}>
              Cut labor costs
            </button>
            <button type="button" aria-pressed={s.growth} onClick={() => update({ growth: true })}>
              Add capacity
            </button>
          </div>
        )}
        {run && s.growth ? (
          <p>Compare one station with hiring extra help. Enter only the additional work you need.</p>
        ) : run ? (
          !givenSchedule && (
            <p>Tell us about a typical day. We’ll use the robot test to estimate how much time you could free up.</p>
          )
        ) : (
          <p>We need a matching robot test to estimate time saved. You can still check your current labor cost.</p>
        )}
        {run &&
          (givenOutput && !s.growth ? (
            <details className="fr-expand ro-basis">
              <summary>
                {s.fromTarget ? "Using your target" : "Team output"} · {s.volume ? count(s.volume) : "?"} {unit} per{" "}
                {s.period} · Edit
              </summary>
              {volume}
            </details>
          ) : (
            volume
          ))}
        {run && !s.growth && s.fromTarget && (
          <small>We assume your team handles this volume today. Adjust it if your current workload differs.</small>
        )}
        {!!s.availableWeekly && (
          <small>
            You mentioned {s.availableWeekly} available hours a week. Only count the time available for this task.
          </small>
        )}
        {givenSchedule && !s.growth ? (
          <details className="fr-expand">
            <summary>
              {s.people ?? "?"} on the task · {hours ? count(hours) : "?"} h/day · {s.days ?? "?"} days/week ·{" "}
              {money(s.wage)}/h · Edit
            </summary>
            {scheduleFields}
          </details>
        ) : (
          scheduleFields
        )}
        <small>
          Use the hourly cost per person, including benefits if known.{" "}
          {guided ? "Schedule and workload changes save with your job. Cost scenarios stay private. Your hourly rate is shared only if you chose to include it." : localOnly
            ? "Your answers stay in this browser."
            : "These figures stay here unless you choose to share them."}
        </small>
        {run && (time || error) && !s.growth && (
          <>
            <label className="fr-field">
              <span>What would change for your team?</span>
              <select
                value={s.staffing}
                onChange={(event) => update({ staffing: event.target.value as Schedule["staffing"] })}
              >
                <option value="oneForOne">One paid hour per active robot hour</option>
                <option value="unknown">I’m not sure yet</option>
                <option value="unchanged">Reassign people at the same pay</option>
                <option value="overtime">Reduce overtime</option>
                <option value="flexible">Cut paid shifts or temporary labor</option>
              </select>
            </label>
            {s.staffing === "overtime" && (
              <Quantity
                label="Monthly overtime on this task (hours)"
                value={s.overtime}
                set={(n) => update({ overtime: n })}
                help="Use your overtime rate above. Leave this blank for an upper estimate."
              />
            )}
          </>
        )}
        {error ? (
          <p role="alert">{error}</p>
        ) : run ? (
          <>
            <MonthlySummary schedule={s} estimate={estimate} run={run} />
            {!time && (
              <p className="ro-fee-line">
                Add{" "}
                {[
                  !output && "output",
                  !hours && !s.weekly && "daily hours",
                  !s.days && "workdays",
                  !s.growth && !s.people && "team size",
                ]
                  .filter(Boolean)
                  .join(", ")}{" "}
                to see monthly hours. You can leave the labor cost blank.
              </p>
            )}
          </>
        ) : (
          <>
            <div className="ro-month" role="status">
              <div className="ro-total">
                <span>Current monthly labor</span>
                <strong>{labor === null ? "—" : dollars(labor)}</strong>
              </div>
              {values.monthlyLaborHours ? (
                <p>{count(values.monthlyLaborHours)} team hours a month.</p>
              ) : (
                <p>Add your schedule, team size and hourly cost to total your labor.</p>
              )}
            </div>
            <p>
              Fullshift charges {money(activeRate)} per active hour for AI plus {money(100)}–{money(500)} per month for
              management if a setup qualifies.
            </p>
          </>
        )}
        {run && (time || error) && (
          <>
            <label className="fr-check">
              <input
                type="checkbox"
                checked={s.attended}
                onChange={(event) => update({ attended: event.target.checked })}
              />
              Someone must stay with the station throughout production.
            </label>
            {s.growth ? (
              <label className="fr-check">
                <input
                  type="checkbox"
                  checked={s.payForHelp}
                  onChange={(event) => update({ payForHelp: event.target.checked })}
                />
                We’d pay extra for help with the station.
              </label>
            ) : (
              <details className="fr-expand">
                <summary>How we counted remaining work</summary>
                <Quantity
                  label="People who must stay on this task all day"
                  value={s.retained}
                  integer
                  min={0}
                  max={s.people ?? 1000}
                  set={(n) => update({ retained: n })}
                  help="Optional. Includes anyone handling resets and exceptions."
                />
                {time && (
                  <p>
                    We keep {count(time.uncovered)} hours for work outside the station’s capacity and {count(time.help)}{" "}
                    hours for help with the station. We also keep at least the staff you specified.
                  </p>
                )}
              </details>
            )}
          </>
        )}
      </section>
      {run && (
        <section className="fr-section ro-starter" aria-labelledby="ro-start-title">
          <h2 id="ro-start-title">What would it cost to get started?</h2>
          {range ? (
            <>
              <p className="ro-budget">
                About {roughBudget(range[0])}–{roughBudget(range[1])}
              </p>
              <p>
                Estimated equipment, safeguards, spares, delivery and installation. A computer, camera stand and
                financing are extra. We’ll confirm a full price before you order.
              </p>
            </>
          ) : (
            <p>We’ll confirm the equipment, safeguards and installation cost for your site before you order.</p>
          )}
          {payback && time && monthly !== null && (
            <div className="ro-payback" role="status">
              {monthly > 0 ? (
                <p>
                  {conditional ? "Possible payback" : "Estimated payback"}
                  {hasQuote ? " on your quote" : " before extras"} ·{" "}
                  <strong>
                    {paybackMonths(payback[0] / monthly)}
                    {payback[0] !== payback[1] && "–" + paybackMonths(payback[1] / monthly)} months
                  </strong>
                  .
                  {s.growth
                    ? " Compared with paying for the same extra work."
                    : conditional && " This assumes all freed time replaces paid work."}
                  {!hasQuote && " Extras extend payback."}
                </p>
              ) : (
                <p>There’s no payback for equipment at these assumptions.</p>
              )}
              {!s.growth && lowHours !== null && highHours !== null && (
                <>
                  <p>
                    For {s.months}-month payback, you’d need{" "}
                    <strong>
                      {roundUp(lowHours)}
                      {payback[0] !== payback[1] && "–" + roundUp(highHours)}{" "}
                      {paired ? "active hours a month" : "paid hours saved a month"}
                    </strong>{" "}
                    {paired ? "at one paid hour saved per active hour" : "at this level of robot use"}
                    {values.extraContribution ? ", including additional profit" : ""}.
                    {time.freed < lowHours && " That exceeds the time this station could free up on this job."}
                  </p>
                  {scenario.ceiling !== null && scenario.ceiling > 0 && (
                    <p>
                      At this return your {s.months}-month budget is {money(Math.floor(scenario.ceiling))}.
                      {scenario.ceiling < payback[0]
                        ? " Even the low end exceeds that budget."
                        : scenario.ceiling < payback[1]
                          ? " Only part of the range fits."
                          : " The amount fits before financing."}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
          {!payback && range && !error && !hasQuote && monthly === null && (
            <p className="ro-payback">Add your workload and hourly cost to compare payback with your target.</p>
          )}
          <h3>Estimated monthly running costs</h3>
          <div className="ro-scenarios">
            <span>Monthly management estimate</span>
            <div className="ro-toggle" role="group" aria-label="Monthly management scenarios">
              {[0, 100, 300, 500].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={s.management === n}
                  onClick={() => update({ management: n })}
                >
                  {money(n)}
                </button>
              ))}
            </div>
            <small>
              {s.management === 0
                ? "Hypothetical only. Our proposed management plan starts at " + money(100) + " a month."
                : "The zero option models a waiver for comparison only."}
            </small>
          </div>
          <div className="fr-receipt">
            <dl>
              <div>
                <dt>
                  AI · {money(activeRate)} × {values.activeHours !== null ? count(values.activeHours) : "your"} active
                  hours
                </dt>
                <dd>{inference !== null ? dollars(inference) : "Depends on use"}</dd>
              </div>
              <div>
                <dt>Station management{values.management === 0 && " (what if)"}</dt>
                <dd>{money(values.management)}</dd>
              </div>
              <div className="fr-subtotal">
                <dt>Fullshift</dt>
                <dd>{fees === null ? "—" : dollars(fees)}</dd>
              </div>
              <div>
                <dt>Upkeep allowance</dt>
                <dd>{money(values.upkeep)}</dd>
              </div>
              {s.growth && s.payForHelp && time && (
                <div>
                  <dt>Extra staff support</dt>
                  <dd>{s.wage ? dollars(time.help * s.wage) : "—"}</dd>
                </div>
              )}
              <div className="fr-subtotal">
                <dt>Total before equipment</dt>
                <dd>{scenario.recurring === null ? "—" : dollars(scenario.recurring)}</dd>
              </div>
            </dl>
            {values.activeHours !== null && values.activeHours > 0 && scenario.recurring !== null && (
              <small>
                At this workload, monthly costs average {money(scenario.recurring / values.activeHours)} per active
                hour.
              </small>
            )}
            <small>
              Management and upkeep are estimates you can change. We average 52 weeks over 12 months and round the
              totals for display.
            </small>
            {coverage && (
              <small>
                {coverage.split
                  ? "Each attempt took about " +
                    count(coverage.split.activeSeconds) +
                    " seconds of robot work in a " +
                    count(coverage.split.cycleSeconds) +
                    "-second cycle. The test rate includes misses and resets. We exclude resets from AI usage."
                  : "The test doesn’t separate moving and waiting. We budget the full run time as an upper estimate. Only active hours are billed."}
              </small>
            )}
          </div>
          <details className="fr-expand">
            <summary>Adjust costs and payback target</summary>
            <div className="fr-grid">
              <Quantity
                label="Station management ($)"
                min={0}
                max={500}
                value={s.management}
                set={(n) => update({ management: n })}
                help="Use $100–$500 a month."
              />
              <Quantity
                label="Upkeep and other costs ($)"
                value={s.upkeep}
                set={(n) => update({ upkeep: n })}
                help="Monthly power, supplies and repairs."
              />
              <Quantity
                label="Target payback (months)"
                min={1}
                max={600}
                integer
                value={s.months}
                set={(n) => update({ months: n })}
              />
              {!s.growth && (
                <Quantity
                  label="Profit from extra orders ($)"
                  value={s.extra}
                  set={(n) => update({ extra: n })}
                  help="Monthly profit after costs. Exclude labor already counted."
                />
              )}
            </div>
          </details>
          <label className="fr-check">
            <input type="checkbox" checked={hasQuote} onChange={(event) => quoteReady(event.target.checked)} />I have an
            installed equipment quote
          </label>
          {hasQuote && (
            <>
              <Quantity
                label="All-in quote ($)"
                value={installed}
                set={quote}
                min={0.01}
                help="Include freight, safeguards and installation. Exclude loan interest."
              />
              {installed !== null && !valid && <p role="alert">Enter a positive installed quote.</p>}
            </>
          )}
          <small>
            Recurring service starts once the agreed shifts pass and both sides accept.{" "}
            <a href="/terms#first-robot" target="_blank" rel="noreferrer">
              Service terms
            </a>
          </small>
        </section>
      )}
    </>
  );
}
