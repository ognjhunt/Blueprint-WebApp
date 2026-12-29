import { useRef, useState } from "react";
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

// A separate illustration, never copied to a private job or a real quote.
const example = {
  monthlyLaborHours: 100,
  hourlyCost: 25,
  avoidedHours: 40,
  activeHours: 40,
  management: 300,
  upkeep: 80,
  extraContribution: 0,
  months: 12,
} satisfies Economics;

function MonthlySummary({ values, estimate, remaining, total, sample }: {
  values: Economics;
  estimate: ReturnType<typeof businessCase>;
  remaining: number | null;
  total: number | null;
  sample: boolean;
}) {
  const { labor, fees, monthly } = estimate;
  const peak = Math.max(1, labor ?? 0, total ?? 0);
  const row = (label: string, value: number) => (
    <div className="ro-cost-line">
      <span>{label}</span>
      <span className="ro-track" aria-hidden>
        <i style={{ width: (value / peak) * 100 + "%" }} />
      </span>
      <strong>{money(value)}</strong>
    </div>
  );
  return (
    <div className="ro-month" aria-live="polite" aria-atomic="true">
      <div className="ro-total">
        <span>{sample ? "Example month" : "Your monthly estimate"}</span>
        {monthly !== null && (
          <strong className={monthly < 0 ? "ro-negative" : ""}>
            {monthly === 0
              ? "Break-even"
              : money(Math.abs(monthly)) +
                (monthly < 0 ? " more" : values.extraContribution ? " net benefit" : " saved")}
          </strong>
        )}
      </div>
      {labor !== null && row("Labor today", labor)}
      {total !== null && row("Labor + robot", total)}
      {monthly !== null ? (
        <p>
          {remaining !== null && `Remaining labor at ${money(values.hourlyCost)}/hour costs ${money(remaining)}. `}
          Fullshift costs {money(fees)} and upkeep costs {money(values.upkeep)}. Equipment and financing are separate.
          {!!values.extraContribution &&
            ` Net benefit also includes ${money(values.extraContribution)} from extra orders.`}
        </p>
      ) : (
        <p>
          {fees !== null ? `Fullshift costs ${money(fees)} a month at this usage. ` : ""}
          To calculate savings, enter paid hours, labor rate, hours saved, active robot time and upkeep.
        </p>
      )}
    </div>
  );
}

export function RobotEconomics({
  value,
  onChange,
  availableWeekly,
  localOnly = false,
  matched = false,
  range,
}: {
  availableWeekly?: number;
  localOnly?: boolean;
  matched?: boolean;
  /** Listed hardware plus the published low/high allowances for the paired tray station. */
  range?: readonly [number, number];
  value: Economics;
  onChange: (value: Economics) => void;
}) {
  const [exampleHours, setExampleHours] = useState(example.avoidedHours);
  const [sample, showSample] = useState(
    () =>
      value.monthlyLaborHours === null &&
      value.hourlyCost === null &&
      value.avoidedHours === null &&
      value.activeHours === null &&
      !availableWeekly,
  );
  const previewOnly = !range && !matched && sample;
  const firstField = useRef<HTMLDivElement>(null);
  const e = sample ? { ...example, avoidedHours: exampleHours } : value;
  const [hasQuote, quoteReady] = useState(false);
  const [installed, quote] = useState<number | null>(null);
  const error =
    costError(e) ||
    (range && e.activeHours !== null && e.activeHours > 4 * 31
      ? "This setup is limited to four hours a day. Even a 31-day month allows only 124 hours."
      : undefined);
  const estimate = businessCase(e, !sample && hasQuote && installed && installed <= 1e9 ? installed : undefined);
  const amount = (
    key: keyof Economics,
    label: string,
    help?: string,
    props?: { min?: number; max?: number; integer?: boolean },
  ) => <Quantity label={label} value={e[key]} set={(n) => onChange({ ...e, [key]: n })} help={help} {...props} />;
  const remaining = estimate.labor !== null && estimate.avoided !== null ? estimate.labor - estimate.avoided : null;
  const needs = estimate.breakEvenHours;
  const totalCost = remaining !== null && estimate.recurring !== null ? remaining + estimate.recurring : null;
  return (
    <>
      <section className="fr-section ro-economics" aria-labelledby="fr-case-title">
        <h2 tabIndex={-1} id="fr-case-title">
          How much could you save?
        </h2>
        {previewOnly && (
          <p>
            We can’t estimate savings for this job yet. To see what a future setup would need to save, compare your
            labor cost with Fullshift’s fees.
          </p>
        )}
        {!sample && (
          <>
            <p>
              Use one month of work.{" "}
              {localOnly ? "These figures stay in this browser." : "Numbers stay here unless you choose to share them."}
            </p>
            {!!availableWeekly && (
              <p>
                You mentioned {availableWeekly} available hours a week. Only count the time the robot actually works.
              </p>
            )}
            <div className="fr-grid" ref={firstField}>
              {amount("monthlyLaborHours", "Paid team hours today", "Everyone doing this task, combined.")}
              {amount("hourlyCost", "Labor cost per hour ($)", "Include payroll taxes and benefits.")}
              {amount(
                "avoidedHours",
                "Paid hours you’d actually save",
                "Keep loading, resets and checks. Use zero for reassigned time.",
              )}
              {amount("activeHours", "Hours the robot would work", "Exclude setup, waiting and downtime.", {
                max: 744,
              })}
              {amount("upkeep", "Upkeep and other costs ($)", "Power, supplies, repairs and insurance.")}
              {amount("management", "Station management ($)", "Example $300. Enter $100–$500, or zero if included.")}
            </div>
            <details className="fr-expand">
              <summary>Payback target and extra orders</summary>
              <div className="fr-grid">
                {amount("months", "Target payback (months)", "12 is an example.", { min: 1, max: 600, integer: true })}
                {amount(
                  "extraContribution",
                  "Profit from extra orders ($)",
                  "Only orders you could actually ship, net of costs. Don’t count the same labor twice.",
                )}
              </div>
            </details>
          </>
        )}
        {previewOnly ? (
          <p className="ro-fee-line">
            For example, {e.activeHours} active hours at {money(activeRate)} plus {money(e.management)} for management
            costs {money(estimate.fees)} a month. At {money(e.hourlyCost)} an hour, you’d need to cut{" "}
            {Math.ceil(((example.management + example.activeHours * activeRate) / example.hourlyCost) * 10) / 10} paid
            hours just to cover the service.
          </p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : (
          <>
            {sample && (
              <label className="ro-slider">
                <span>
                  Example · Paid hours cut{" "}
                  <strong>
                    {exampleHours} of {example.monthlyLaborHours}
                  </strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={example.monthlyLaborHours}
                  step={1}
                  value={exampleHours}
                  aria-label="Paid hours eliminated in the example month"
                  aria-valuetext={`${exampleHours} of ${example.monthlyLaborHours} paid hours eliminated`}
                  onChange={(event) => setExampleHours(event.currentTarget.valueAsNumber)}
                />
              </label>
            )}
            <MonthlySummary values={e} estimate={estimate} remaining={remaining} total={totalCost} sample={sample} />
            {sample && (
              <p className="ro-fee-line">
                Fullshift in this example
                <br />
                {e.activeHours} active hours × {money(activeRate)} + {money(e.management)} management ={" "}
                <strong>{money(estimate.fees)}</strong>
              </p>
            )}
            {sample && needs !== null && (
              <p className="ro-fee-line">
                Saving <strong>{Math.ceil(needs * 10) / 10} paid hours</strong> covers the monthly fees and upkeep.
              </p>
            )}
            {!sample && needs !== null && (
              <p>
                Covering ongoing costs takes <strong>{Math.ceil(needs * 10) / 10} paid hours saved a month</strong> at
                your labor rate.
              </p>
            )}
            {estimate.monthly !== null && estimate.monthly <= 0 && (
              <p>There’s no payback for equipment at these assumptions.</p>
            )}
            {!sample && (
              <details className="fr-expand">
                <summary>Monthly cost breakdown</summary>
                <div className="fr-receipt">
                  <dl>
                    <div>
                      <dt>Current labor</dt>
                      <dd>{money(estimate.labor)}</dd>
                    </div>
                    <div>
                      <dt>Remaining labor</dt>
                      <dd>{money(remaining)}</dd>
                    </div>
                    <div>
                      <dt>AI usage · {money(activeRate)} per active station-hour</dt>
                      <dd>{money(estimate.inference)}</dd>
                    </div>
                    <div>
                      <dt>Station management</dt>
                      <dd>{money(e.management)}</dd>
                    </div>
                    <div className="fr-subtotal">
                      <dt>Monthly Fullshift estimate</dt>
                      <dd>{money(estimate.fees)}</dd>
                    </div>
                    <div>
                      <dt>Upkeep and other costs</dt>
                      <dd>{money(e.upkeep)}</dd>
                    </div>
                    {totalCost !== null && (
                      <div className="fr-subtotal">
                        <dt>Labor + Fullshift + upkeep</dt>
                        <dd>{money(totalCost)}</dd>
                      </div>
                    )}
                    {e.extraContribution !== 0 && (
                      <div>
                        <dt>Extra order contribution</dt>
                        <dd>{money(e.extraContribution)}</dd>
                      </div>
                    )}
                    <div className="fr-subtotal">
                      <dt>Monthly benefit before equipment</dt>
                      <dd>{money(estimate.monthly)}</dd>
                    </div>
                  </dl>
                </div>
              </details>
            )}
          </>
        )}
        {sample && (
          <button
            className="ro-customize"
            type="button"
            onClick={() => {
              showSample(false);
              requestAnimationFrame(() => firstField.current?.querySelector("input")?.focus());
            }}
          >
            Use my numbers <span aria-hidden>→</span>
          </button>
        )}
        {!sample && !range && !matched && (
          <p>
            Fullshift charges {money(activeRate)} per active hour for AI plus {money(100)}–{money(500)} per month for
            management if a setup qualifies.
          </p>
        )}
      </section>
      {!previewOnly && (
        <section className="fr-section ro-starter" aria-labelledby="ro-start-title">
          <h2 id="ro-start-title">What would it cost to get started?</h2>
          {range ? (
            <>
              <p className="ro-budget">
                About {roughBudget(range[0])}–{roughBudget(range[1])}
              </p>
              <p>
                Estimated equipment, safeguards, spares, delivery and installation. A computer, camera stand and any
                financing costs are extra. We’ll confirm a full price before you order.
              </p>
              {!hasQuote && !error && estimate.monthly !== null && estimate.monthly > 0 && (
                <p className="ro-payback">
                  At {sample ? "the example savings of " : ""}
                  {money(estimate.monthly)} a month, allow{" "}
                  <strong>
                    {paybackMonths(range[0] / estimate.monthly)}–{paybackMonths(range[1] / estimate.monthly)} months
                  </strong>{" "}
                  to recover this amount. The extras extend payback.
                </p>
              )}
              <p className="ro-limit">
                <strong>Starting limit</strong> &middot; Up to four hours a day with light items, about half a pound
                each. The arm maker advises against heavy daily use.
              </p>
            </>
          ) : (
            <>
              <p>
                {matched
                  ? "We’ll confirm the equipment, safeguards and installation cost for your site before you order."
                  : "We need a verified setup to price equipment and installation for this job."}
              </p>
            </>
          )}
          {!sample && !hasQuote && !error && estimate.ceiling !== null && estimate.ceiling > 0 && (
            <p>
              The {e.months}-month payback target allows up to <strong>{money(Math.floor(estimate.ceiling))}</strong> for the
              installed setup before financing.
              {range && (estimate.ceiling < range[0]
                ? ` Even the low end of the estimate (${money(range[0])}) exceeds that budget.`
                : estimate.ceiling < range[1]
                  ? " Only part of the estimated range fits, before extras."
                  : " The estimated range fits. We still need to price the extras.")}
            </p>
          )}
          {!sample && (
            <>
              <label className="fr-check">
                <input type="checkbox" checked={hasQuote} onChange={(e) => quoteReady(e.target.checked)} />I have an
                installed equipment quote
              </label>
              {hasQuote && (
                <div>
                  <Quantity
                    label="All-in quote ($)"
                    value={installed}
                    set={quote}
                    min={0.01}
                    help="Include freight, safeguards and installation. Exclude loan interest."
                  />
                  {installed !== null && (installed <= 0 || installed > 1e9) && (
                    <p role="alert">Enter a positive installed quote.</p>
                  )}
                  {!error && estimate.targetHours !== null && (
                    <div className="fr-rate" aria-live="polite">
                      <strong>{Math.ceil(estimate.targetHours * 10) / 10} paid hours to save each month</strong>
                      <p>
                        To cover the quote in {e.months} months, including ongoing costs and crediting any extra order
                        contribution.
                      </p>
                      {e.monthlyLaborHours !== null && estimate.targetHours > e.monthlyLaborHours ? (
                        <p>
                          That exceeds all the paid hours on this job. This quote misses your target even if the entire
                          labor cost goes away.
                        </p>
                      ) : e.avoidedHours !== null && e.avoidedHours < estimate.targetHours ? (
                        <p>
                          Your estimate falls short by {Math.ceil((estimate.targetHours - e.avoidedHours) * 10) / 10}{" "}
                          hours a month.
                        </p>
                      ) : null}
                    </div>
                  )}
                  {!error && estimate.payback !== null && (
                    <p role="status">
                      Estimated simple payback with this quote ·{" "}
                      <strong>{paybackMonths(estimate.payback)} months</strong>
                    </p>
                  )}
                  {!error && installed !== null && estimate.monthly !== null && estimate.monthly <= 0 && (
                    <p>No payback at these assumptions.</p>
                  )}
                </div>
              )}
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
