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

export function RobotEconomics({
  value: e,
  onChange,
  availableWeekly,
  localOnly = false,
  range,
}: {
  availableWeekly?: number;
  localOnly?: boolean;
  /** Listed hardware plus the published low/high allowances for the paired tray station. */
  range?: readonly [number, number];
  value: Economics;
  onChange: (value: Economics) => void;
}) {
  const [hasQuote, quoteReady] = useState(false);
  const [installed, quote] = useState<number | null>(null);
  const error = costError(e) || (range && e.activeHours !== null && e.activeHours > 4 * 31
    ? "This setup is limited to four hours a day. Even a 31-day month allows only 124 hours."
    : undefined);
  const estimate = businessCase(e, hasQuote && installed && installed <= 1e9 ? installed : undefined);
  const amount = (
    key: keyof Economics,
    label: string,
    help?: string,
    props?: { min?: number; max?: number; integer?: boolean },
  ) => <Quantity label={label} value={e[key]} set={(n) => onChange({ ...e, [key]: n })} help={help} {...props} />;
  const remaining = estimate.labor !== null && estimate.avoided !== null ? estimate.labor - estimate.avoided : null;
  const needs = estimate.breakEvenHours;
  const available = availableWeekly ? Math.round(((availableWeekly * 52) / 12) * 100) / 100 : null;
  const useAvailability = available !== null && (!range || available <= 80);
  const exampleHours = useAvailability ? available : range ? 80 : 160;
  const exampleMonthly = e.management === null ? null : exampleHours * activeRate + e.management;
  const totalCost = remaining !== null && estimate.recurring !== null ? remaining + estimate.recurring : null;
  return (
    <section className="fr-section" aria-labelledby="fr-case-title">
      <h2 tabIndex={-1} id="fr-case-title">
        Would it pay for itself?
      </h2>
      <p>
        Compare one month of labor with a managed robot. Leave unknowns blank.{" "}
        {localOnly ? "These figures stay in this browser." : "Numbers stay here unless you choose to share them."}
      </p>
      <div className="fr-rate">
        <strong>{money(activeRate)} per active hour</strong>
        <p>
          One meter covers both arms. Station management adds {money(100)}–{money(500)} a month unless included in your
          agreement.
        </p>
        {e.activeHours === null && exampleMonthly !== null && !error && (
          <p>
            {useAvailability ? "If the robot worked every available hour" : range ? "For example, over 20 four-hour days" : "For example"}, {exampleHours} active hours would
            cost {money(exampleHours * activeRate)} for AI. With {money(e.management)} management, that’s{" "}
            <b>{money(exampleMonthly)} a month</b> before equipment and upkeep.
          </p>
        )}
      </div>
      <div className="fr-grid">
        {amount("monthlyLaborHours", "Paid team hours today", "Everyone doing this task, combined.")}
        {amount("hourlyCost", "Labor cost per hour ($)", "Include payroll taxes and benefits.")}
        {amount(
          "avoidedHours",
          "Paid hours you’d actually save",
          "After loading, checks and help. Use zero for reassigned time.",
        )}
        {amount("activeHours", "Hours the robot would work", "Exclude setup, waiting and downtime.", { max: 744 })}
        {amount("upkeep", "Upkeep and other costs ($)", "Power, supplies, repairs and insurance.")}
        {amount("months", "Target payback (months)", "12 is an example.", { min: 1, max: 600, integer: true })}
      </div>
      <details className="fr-expand">
        <summary>Management and extra orders</summary>
        <div className="fr-grid">
          {amount(
            "management",
            "Station management ($)",
            "300 is an example. Try 100–500, or zero if included. Fullshift still manages the work.",
          )}
          {amount(
            "extraContribution",
            "Profit from extra orders ($)",
            "Only orders you could actually ship, net of costs. Don’t count the same labor twice.",
          )}
        </div>
      </details>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <div className="fr-receipt" aria-live="polite">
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
              <dt>Station management · example</dt>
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
          {estimate.ceiling !== null && estimate.ceiling > 0 ? (
            <div className="fr-ceiling">
              <strong>{money(Math.floor(estimate.ceiling))}</strong>
              <span>
                Most you could spend on the installed equipment to break even in {e.months} months, before financing.
              </span>
            </div>
          ) : estimate.monthly !== null && estimate.monthly <= 0 ? (
            <p>Your estimate leaves no room for equipment. Check the hours you can actually save before buying.</p>
          ) : (
            <p>
              {needs !== null
                ? "Add your current and avoidable paid hours and target months to see the equipment limit."
                : "Your equipment limit depends on paid hours saved, actual robot time and upkeep."}
            </p>
          )}
          {range && !hasQuote && (
            <div className="fr-rate">
              <strong>Equipment and setup estimate · {money(range[0])}–{money(range[1])}</strong>
              <p>Includes the items below and estimated delivery and installation costs. Add a computer, camera stand and any financing costs.</p>
              {estimate.monthly !== null && estimate.monthly > 0 && (
                <p>
                  If you save {money(estimate.monthly)} a month, recovering just this amount takes{" "}
                  <strong>{paybackMonths(range[0] / estimate.monthly)}–{paybackMonths(range[1] / estimate.monthly)} months</strong>.
                  Your full cost will take longer to recover.
                </p>
              )}
            </div>
          )}
          {needs !== null && (
            <p>
              Covering ongoing costs alone takes {Math.ceil(needs * 10) / 10} paid hours saved a month at your labor
              rate.
            </p>
          )}
          {estimate.inference !== null && (
            <p>Each extra 10 active hours adds {money(10 * activeRate)} to the estimate.</p>
          )}
        </div>
      )}
      <label className="fr-check">
        <input type="checkbox" checked={hasQuote} onChange={(e) => quoteReady(e.target.checked)} />I have an installed
        equipment quote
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
                  That exceeds all the paid hours on this job. This quote misses your target even if the entire labor
                  cost goes away.
                </p>
              ) : e.avoidedHours !== null && e.avoidedHours < estimate.targetHours ? (
                <p>
                  Your estimate falls short by {Math.ceil((estimate.targetHours - e.avoidedHours) * 10) / 10} hours a
                  month.
                </p>
              ) : null}
            </div>
          )}
          {!error && estimate.payback !== null && (
            <p role="status">
              Estimated simple payback with this quote · <strong>{paybackMonths(estimate.payback)} months</strong>
            </p>
          )}
          {!error && installed !== null && estimate.monthly !== null && estimate.monthly <= 0 && (
            <p>No payback at these assumptions.</p>
          )}
        </div>
      )}
      <small>
        Planning estimate only. Your equipment and financing are separate. Recurring service starts after agreed shifts
        pass and both sides accept.{" "}
        <a href="/terms#first-robot" target="_blank" rel="noreferrer">
          Service terms
        </a>
      </small>
    </section>
  );
}
