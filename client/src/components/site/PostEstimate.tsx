import type { JobAdvice, JobBasis } from "@/lib/jobAdvice";
import { useEffect, useId, useState, type ReactNode, useRef, type ChangeEvent, type KeyboardEvent } from "react";
import { useFocusAfterPress } from "@/lib/keepFocus";
import type { CompanyStartWindow } from "@/lib/companyResponses";
import { ROBOT_KIND_LABELS } from "@/lib/robotKinds";
import { POSTING_OPEN } from "@/lib/client-env";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import {
  breakEvenAnHour, breakEvenAnItem, customerNumbers, hoursAMonth, itemNoun, perHourLabel, savingInWords, showsExampleNumbers, todayAMonth,
  usd, usdCents,
  type EstimateNumbers, type MonthlyFigure, type Saving,
} from "@/lib/jobEstimate";
import { jobOffersUrl, sanitizeJobOfferRows, type JobOfferRow } from "@/lib/jobOffers";
import {
  PILOT_OFFER_JOB_TYPES, US_STATE_NAMES, fleetRatesInWords, itemsPerHourLine, setUpLine, sitePaysInWords,
  type OfferJobType, type PilotOfferTerms,
} from "@/lib/pilotOffers";
import { notJoinedForKind } from "@/data/companiesNotJoined";
import { comparison, notJoinedMonthly, notJoinedRateWords, notJoinedSays, notJoinedShownRate } from "@/lib/companyListRates";

/**
 * The post page's estimate and companies (owner, 2026-12-16: "Describe your job, estimate your savings and find companies
 * that could help"; the approved mockup `YourJob`). Section 1's "We read this as …" line, section 2 (four number boxes and
 * the ink band), section 3 (the companies whose published offer takes the kind of job, or, while none does, the companies
 * not on Fullshift yet). All figures are worked out at run time by `jobEstimate.ts` and formatted by `usd()`.
 *
 * Pay an hour is the site's own (owner, 2026-12-16): it lives in this browser only (`describedJob.ts`); the boxes have no
 * `name`, so the form never sends them, and only the numbers the person changed, never the pay, go with the job
 * (`jobNumbers.ts`). A company's rate is its own terms, not a quote; Fullshift does not check them.
 */

export const POST_PAGE_STEPS = ["Describe", "Estimate", "Companies"] as const;
export const POST_PAGE_PRIVACY_LINE_PAY = "Pay entered only in the calculator stays in this browser.";
export const ESTIMATE_EXAMPLE_NOTE = "Example numbers. Change them to yours.";
export const PACE_PLACEHOLDER = "e.g. 40";
export const ESTIMATE_PRIVATE_NOTE = "Companies don’t see the pay you enter here.";
export const ESTIMATE_ASSUMES = "Assumes a robot takes over the whole job. If someone still has to help it, you save less.";
export const COMPANIES_BEFORE_KIND = "Describe your job above to see the companies that take it.";
export const COMPANIES_FAILED = POSTING_OPEN ? "We could not load the companies. You can still post your job." : "We could not load the companies.";
export const COMPANIES_NONE = "No offer is available here for this kind of job yet.";
export const COMPANIES_TERMS_NOTE = "Rates are each company's own terms, not a quote. Fullshift does not check them.";
export const NOT_JOINED_TITLE = "Not on Fullshift yet";
export const NOT_JOINED_LINE = "They have not joined Fullshift, so you cannot ask to meet them here.";
export const COMPANIES_PATH = "/companies";
const DASH = "–";

/** A section's heading with its number, as the mock draws it. */
export function PostSectionHeading({ n, id, children }: { n: number; id: string; children: ReactNode }) {
  return <h2 id={id} className="dj-section-head"><span className="dj-section-n" aria-hidden="true">{n}</span>{children}</h2>;
}

/**
 * A "Change" button that opens a list of kinds. On a closed list every arrow key is a change (Windows, Linux), so a
 * keyboard's list stays until Enter, Escape or leaving it; a pointer's pick closes it. Focus goes back to "Change".
 */
export function useKindList(pick: (kind: OfferJobType) => void) {
  const [choosing, setChoosing] = useState(false);
  const byKeyboard = useRef(false);
  const { arm, target } = useFocusAfterPress<HTMLButtonElement>(!choosing);
  const done = () => { arm(); setChoosing(false); };
  return {
    choosing,
    button: { ref: target, type: "button" as const, onClick: () => { byKeyboard.current = false; setChoosing(true); } },
    list: {
      autoFocus: true,
      onPointerDown: () => { byKeyboard.current = false; },
      onKeyDown: (event: KeyboardEvent<HTMLSelectElement>) => {
        byKeyboard.current = true;
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        done();
      },
      onChange: (event: ChangeEvent<HTMLSelectElement>) => {
        pick(event.target.value as OfferJobType);
        if (!byKeyboard.current) done();
      },
      onBlur: () => setChoosing(false),
    },
  };
}

/** "We read this as Packing and kitting. Change": the same kind the "Add more about the job" questions use. */
export function KindReadLine({ kind, onChange }: { kind: OfferJobType; onChange: (kind: OfferJobType) => void }) {
  const { choosing, button, list } = useKindList(onChange);
  const id = useId();
  return (
    <p className="bare-helper dj-kind-read" id="start-kind-read">
      {choosing ? <>
        <label htmlFor={id}>We read this as</label>{" "}
        <select id={id} className="bare-select" value={kind} {...list}>
          {PILOT_OFFER_JOB_TYPES.map(item => <option key={item} value={item}>{jobKindLabel(item)}</option>)}
        </select></>
        : <>We read this as <strong>{jobKindLabel(kind)}</strong>.{" "}
          <button {...button} className="dj-kind-change" aria-label={`Change the kind of job (${jobKindLabel(kind)})`}>Change</button></>}
    </p>
  );
}

const NUMBER_BOXES = [
  { key: "people", id: "start-people", label: () => "People on the job", step: "1" },
  { key: "weekHours", id: "start-week-hours", label: () => "Hours a week", step: "0.5" },
  { key: "payAnHour", id: "start-pay", label: () => "Pay an hour ($)", step: "any" },
  // No starting number for the pace (owner, 2026-12-16: "BLS pay, empty pace"): a grey hint until the person types one.
  { key: "perHour", id: "start-per-hour", label: (kind: OfferJobType | null) => perHourLabel(kind), step: "any", placeholder: PACE_PLACEHOLDER },
] as const satisfies ReadonlyArray<{ key: keyof EstimateNumbers; id: string; label: (kind: OfferJobType | null) => string; step: string;
  placeholder?: string }>;

const textOf = (value: number | null) => (value === null ? "" : String(value));
/** A box's text as a number: blank, not a number, or below zero is no number. */
export function numberFromBox(text: string): number | null {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The figure a company's own terms give for this job, and the saving against today. */
export interface CompanyFigure { row: JobOfferRow; figure: MonthlyFigure | null; saving: Saving | null; note: string }
export function companyFigures(rows: readonly JobOfferRow[], numbers: EstimateNumbers): CompanyFigure[] {
  return rows.map(row => ({ row, ...comparison(row, numbers) }));
}
const setUpOf = (terms: PilotOfferTerms) => ("setUp" in terms.sitePays && terms.sitePays.setUp) || 0;
/**
 * The band's third figure: what the best rate below would save in a year (its least saving a month × 12, less any one-time
 * set-up, as the mock works it out), `0` when none saves, and null when no row has a figure at all (the figure is left out).
 */
export function bestYear(figures: readonly CompanyFigure[]): number | null {
  const withSaving = figures.filter(f => f.saving !== null && f.row.offer.terms.itemsPerHour);
  if (!withSaving.length) return null;
  return Math.max(0, ...withSaving.map(f => f.saving!.low * 12 - setUpOf(f.row.offer.terms)));
}
/**
 * Best first: rows with a figure by saving, then rows without; ties by past work of the kind. Customer confirmation of
 * past work is not shown or read (owner, 2026-12-16: dropped for now).
 */
export function sortFigures(figures: readonly CompanyFigure[]): CompanyFigure[] {
  return [...figures].sort((a, b) => {
    if ((a.saving === null) !== (b.saving === null)) return a.saving === null ? 1 : -1;
    if (a.saving && b.saving && a.saving.low !== b.saving.low) return b.saving.low - a.saving.low;
    if (!!a.figure !== !!b.figure) return a.figure ? -1 : 1;
    return b.row.pastWorkOfKind - a.row.pastWorkOfKind;
  });
}

// Display the owner's limit at the precision used in the comparison.
const limitText = (value: number) => value.toLocaleString("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 8,
});

const costAdvice = {
  staffing: "Compare the cost of extra help with the cost of automation, including the time someone would still spend on the job.",
  nights: "Compare the cost of covering the shift with automation, including any help needed overnight.",
  quality: "Compare the cost of mistakes and rework you could avoid with the cost of automation.",
  output: "Compare what you earn on extra completed work with the cost of automation.",
  cost: "Only paid hours you can remove count toward wage savings. Allow for any work people would still do.",
};

/** Reviewed results use the customer's figures only. Standalone examples can
 * still illustrate the full-replacement calculation. */
export function EstimateSection({ kind, outputUnit, numbers: inputs, reviewedGoal, touched, onNumber, best, limitedHours, capacity, setupMaximum, serviceLimit, disabled = false }: {
  outputUnit?: string; reviewedGoal?: JobAdvice["goal"] | null;
  serviceLimit?: JobBasis["maximum"]; setupMaximum?: number; limitedHours?: string; capacity?: { rate: number; target?: number; unit?: string; exceeds?: boolean; output?: boolean };
  disabled?: boolean;
  kind: OfferJobType | null;
  numbers: EstimateNumbers;
  touched: Record<keyof EstimateNumbers, boolean>;
  onNumber: (key: keyof EstimateNumbers, value: number | null) => void;
  /** `bestYear` of the company rows below; null leaves the third figure out. */
  best: number | null;
}) {
  // null means a reviewed job with no stated objective.
  const personal = reviewedGoal !== undefined;
  const numbers = personal ? customerNumbers(inputs, touched) : inputs;
  const fullReplacement = !personal && !limitedHours;
  // The boxes' own text, so a box can be blank or half typed; the number read from it goes up at once.
  const [texts, setTexts] = useState<Record<keyof EstimateNumbers, string>>(() => ({
    people: textOf(numbers.people), weekHours: textOf(numbers.weekHours), payAnHour: textOf(numbers.payAnHour), perHour: textOf(numbers.perHour),
  }));
  // Numbers read again from the browser after the page wakes (another tab, or the stored job) fill a box not being typed in.
  useEffect(() => {
    setTexts(prev => {
      const next = { ...prev };
      for (const box of NUMBER_BOXES) if (numberFromBox(prev[box.key]) !== numbers[box.key]) next[box.key] = textOf(numbers[box.key]);
      return next;
    });
  }, [numbers.people, numbers.weekHours, numbers.payAnHour, numbers.perHour]); // eslint-disable-line react-hooks/exhaustive-deps
  const today = todayAMonth(numbers);
  const anHour = breakEvenAnHour(numbers);
  const anItem = breakEvenAnItem(numbers);
  const teamHours = personal && limitedHours === "None" && reviewedGoal === "staffing" &&
    numbers.people && numbers.weekHours ? numbers.people * numbers.weekHours : null;
  const paceLabel = outputUnit ? outputUnit[0].toUpperCase() + outputUnit.slice(1) + " an hour" : perHourLabel(kind);
  const noun = outputUnit && paceLabel !== perHourLabel(kind) ? "completed unit" : itemNoun(kind);
  const showsExample = !personal && showsExampleNumbers(touched);
  const extra = capacity?.target && numbers.perHour ? capacity.target - numbers.perHour : 0;
  const service = capacity && numbers.weekHours && today !== null && !showsExample
    ? capacity.rate * hoursAMonth(numbers.weekHours) : null;
  const perExtra = capacity && !capacity.exceeds && extra > 0 ? capacity.rate / extra : 0;
  const incremental = perExtra < 0.01 ? limitText(perExtra) : usdCents(perExtra);
  const total = service !== null && today !== null ? today + service : null;
  const wageShare = total && today !== null ? (today / total) * 100 + "%" : "0%";
  return (
    <section className="dj-section dj-estimate" aria-labelledby="start-estimate-heading">
      <PostSectionHeading n={2} id="start-estimate-heading">{/* Always "Compare costs" (site audit, 2026-12-17): there may be no savings. */}Compare costs</PostSectionHeading>
      <div className="dj-number-boxes">
        {NUMBER_BOXES.map(box => (
          <div className="dj-number-box" key={box.key}>
            <label className="bare-label" htmlFor={box.id}>{box.key === "perHour" ? paceLabel : box.label()}</label>
            <input id={box.id} disabled={disabled} className="bare-input" type="number" min="0" step={box.step} inputMode="decimal" value={texts[box.key]}
              placeholder={!personal && "placeholder" in box ? box.placeholder : undefined}
              aria-describedby="start-estimate-note"
              onChange={event => {
                const text = event.currentTarget.value;
                setTexts(prev => ({ ...prev, [box.key]: text }));
                onNumber(box.key, numberFromBox(text));
              }} />
          </div>
        ))}
      </div>
      <p className="bare-helper" id="start-estimate-note">{showsExample ? `${ESTIMATE_EXAMPLE_NOTE} ${ESTIMATE_PRIVATE_NOTE}` : ESTIMATE_PRIVATE_NOTE}</p>
      {personal && today === null
        ? <p className="bare-helper" role="status">Fill in people, weekly hours and hourly pay to see monthly wages.</p>
        : <div className="dj-band" aria-live="polite" data-estimate-band="">
        <div className="dj-band-figures">
          <div className="dj-band-figure">
            <strong>{today === null ? DASH : usd(today)}</strong>
            <span>{showsExample ? "a month using example inputs" : "a month in direct wages"}</span>
          </div>
          {fullReplacement && <div className="dj-band-figure">
            <strong>{anHour === null ? DASH : usdCents(anHour)}</strong>
            <span>an hour to break even at the same output</span>
          </div>}
          {fullReplacement && best !== null && <div className="dj-band-figure">
            <strong>{usd(best)}</strong>
            <span>{best > 0 ? "a year in possible savings at the stated pace" : "a year in estimated savings at the stated pace"}</span>
          </div>}
        </div>
        {fullReplacement && anItem !== null && <p className="dj-band-per">{`Per ${noun}, the break-even is ${Number.isInteger(anItem * 100) ? usdCents(anItem) : anItem.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 5 })}.`}</p>}
      </div>}
      {personal && anItem !== null && outputUnit && <p className="bare-helper">
        Current labor cost per completed unit · <strong>{anItem < 0.01 ? limitText(anItem) : usdCents(anItem)}</strong>
      </p>}
      {teamHours && <p className="dj-time-value">This work takes <strong>{teamHours.toLocaleString("en-US")} staff hours a week</strong>
        {" "}(about {Math.round(hoursAMonth(teamHours)).toLocaleString("en-US")} a month). Subtract time for setup and exceptions.
        Would the remaining time be worth more elsewhere than the cost of automation?</p>}
      {total !== null && today !== null && <div className="dj-cost-comparison">
        <span>Current wages · {usd(today)} a month</span>
        <div className="dj-cost-row"><div style={{ width: wageShare }} /></div>
        <span>With one robot at your limit · {usd(total)} a month</span>
        <div className="dj-cost-row dj-cost-total"><div style={{ width: wageShare }} /></div>
      </div>}
      {capacity && service !== null && <p>
        If one robot runs {numbers.weekHours} hours a week at your limit of {limitText(capacity.rate)} an hour,
        service would add {usd(service)} a month.{" "}
        {capacity.output === false ? null : capacity.exceeds ? <>The current equipment cannot reach the requested output, so the cost per extra unit depends on the improvement you can actually achieve.</>
          : !capacity.target || extra <= 0 ? <>We need comparable current and higher target rates to estimate the cost per extra unit.</>
          : capacity.unit ? <>At {capacity.target.toLocaleString("en-US")} {capacity.unit} an hour, that’s {incremental} for each extra unit produced.</>
          : <>At the target pace that’s {incremental} per additional {noun}.</>}
        {" "}{capacity.output === false
          ? <>With payroll unchanged, fewer errors or better coverage would need to justify the additional cost.</>
          : <>With payroll unchanged, the extra output or less rework would need to cover service, setup and other expenses.</>}
      </p>}
      {serviceLimit && service === null && <p>Your robot service limit is {limitText(serviceLimit.value)} {serviceLimit.unit === "usd_item" ? "per completed item" : "per robot hour"}.</p>}
      {setupMaximum && <p>Your separate installation limit is {Number.isInteger(setupMaximum) ? usd(setupMaximum) : limitText(setupMaximum)}.</p>}
      {limitedHours ? <p className="bare-helper">{limitedHours === "None"
        ? `Your wage savings are ${usd(0)}. Robot service and setup would be additional costs.`
        : "Only part of the shift can be removed. Compare the cost of those hours with service and setup."}</p>
        : personal ? reviewedGoal && <p className="bare-helper">{costAdvice[reviewedGoal]}</p>
        : <p className="bare-helper">{best === null && "Break-even is the most you could spend to match today’s labor cost. "}{ESTIMATE_ASSUMES} Break-even covers the whole crew’s pay before set-up. Check local availability, minimums and sustained output.</p>}
    </section>
  );
}

/** The companies for a kind, read once the kind has stayed put a moment; never carry rows across kinds or failures. */
export type OffersState = { status: "idle" | "loading" | "ready" | "failed"; kind: OfferJobType | null; rows: JobOfferRow[] };
export const JOB_OFFERS_PAUSE_MS = 300;
export function useJobOffers(kind: OfferJobType | null, enabled = true): OffersState {
  const [state, setState] = useState<OffersState>({ status: "idle", kind: null, rows: [] });
  useEffect(() => {
    if (!kind || !enabled) { setState({ status: "idle", kind: null, rows: [] }); return; }
    let live = true;
    setState({ status: "loading", kind, rows: [] });
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(jobOffersUrl(kind), { headers: { Accept: "application/json" }, credentials: "same-origin" });
        if (!response?.ok) throw new Error("not ok");
        const rows = sanitizeJobOfferRows(await response.json()).filter(row => row.offer.kinds.includes(kind));
        if (live) setState({ status: "ready", kind, rows });
      } catch {
        if (live) setState({ status: "failed", kind, rows: [] });
      }
    }, JOB_OFFERS_PAUSE_MS);
    return () => { live = false; window.clearTimeout(timer); };
  }, [kind, enabled]);
  return enabled && state.kind === kind ? state : { status: kind ? "loading" : "idle", kind, rows: [] };
}

const START_WORDS: Readonly<Record<CompanyStartWindow, string>> = {
  within_month: "Can start within a month", one_to_three_months: "Can start in 1–3 months", over_three_months: "Can start in more than 3 months",
};
function whereLine(row: JobOfferRow): string {
  const states = row.offer.limits.states;
  const where = states === "all_us" ? "All U.S. states" : Array.isArray(states)
    ? states.map(code => US_STATE_NAMES[code] ?? code).join(", ") : "States not stated";
  const start = row.offer.terms.earliestStart ? START_WORDS[row.offer.terms.earliestStart] : null;
  return start ? `${where} · ${start}` : where;
}
const article = (noun: string) => (/^[aeiou]/.test(noun) ? "an" : "a");
/** The company's own rate in words: its range a month or once, by the thing done, or its first robot's own rates. */
export function rateWords(terms: PilotOfferTerms, noun: string): string | null {
  const pays = terms.sitePays;
  if (pays.kind === "per_item") {
    const money = (n: number) => (n < 10 ? usdCents(n) : usd(n));
    return `${pays.low === pays.high ? money(pays.low) : `${money(pays.low)} to ${money(pays.high)}`} ${article(noun)} ${noun}`;
  }
  if (pays.kind === "by_robot") {
    const robots = (terms.fleet ?? []).flatMap(robot => { const words = fleetRatesInWords(robot.rates); return words ? [words] : []; });
    return robots.length ? robots.join("; ") : null;
  }
  return sitePaysInWords(pays);
}
function paceLine(terms: PilotOfferTerms, perHour: number | null): string {
  const pace = terms.itemsPerHour;
  if (!pace) return "Pace not stated";
  const said = itemsPerHourLine(terms) ?? `Up to ${pace} an hour`;
  if (!perHour || perHour <= 0) return said;
  const robots = Math.max(1, Math.ceil(perHour / pace));
  return robots === 1 ? `${said}: one robot at that pace could cover your ${perHour}` : `${said}: at least ${robots} robots for your ${perHour}`;
}
const figureWords = (figure: MonthlyFigure) =>
  `${Math.round(figure.low) === Math.round(figure.high) ? usd(figure.low) : `${usd(figure.low)} to ${usd(figure.high)}`} a month for your job`;
const pastLine = (row: JobOfferRow) => row.pastWorkOfKind > 0
  ? `${row.pastWorkOfKind} past ${row.pastWorkOfKind === 1 ? "deployment" : "deployments"} of this kind`
  : null;

export interface PickedRow { slug: string; name: string }

function CompanyRow({ item, numbers, kind, picked, onPick, target, noHiring }: {
  target?: number; noHiring?: boolean; item: CompanyFigure; numbers: EstimateNumbers; kind: OfferJobType | null;
  picked: boolean; onPick?: () => void }) {
  const { row, figure, saving } = item;
  const terms = row.offer.terms;
  const rate = rateWords(terms, itemNoun(kind));
  const setUp = setUpOf(terms);
  const past = pastLine(row);
  const said = saving ? savingInWords(saving) : null;
  const robots = row.robots.map(robot => ROBOT_KIND_LABELS[robot]).join(", ");
  return (
    <li className={picked ? "dj-company dj-company-picked" : "dj-company"} data-company={row.slug}>
      <div className="dj-company-who">
        {row.markUrl ? <img className="dj-company-mark" src={row.markUrl} alt="" width={44} height={44} />
          : <span className="dj-company-mark" aria-hidden="true">{row.name.trim()[0]?.toUpperCase()}</span>}
        <div>
          <h3><a href={`${COMPANIES_PATH}/${row.slug}`} target="_blank" rel="noreferrer">{row.name}</a></h3>
          {robots && <p>{robots}</p>}
          <p>{whereLine(row)}</p>
          {past && <p>{past}</p>}
        </div>
      </div>
      <div className="dj-company-terms">
        <p className="dj-company-rate">{rate ?? "Rate not stated"}</p>
        {setUp > 0 && <p>{setUpLine(setUp)}</p>}
        <p>{paceLine(terms, numbers.perHour)}</p>
        {target && <p>{!terms.itemsPerHour ? "No published pace to compare with your target."
          : terms.itemsPerHour < target ? "One robot’s stated pace is below your target."
          : "Ask for a full run at your target, including stops and rejected items. Peak speed can overstate sustained output."}</p>}
        {noHiring && terms.siteProvides.includes("a_person") && <p>Check whether your current staff can provide the required help.</p>}
        {item.note && <p>{item.note}</p>}
      </div>
      <div className="dj-company-result">
        {figure && <p>At that output, before set-up</p>}
        {figure && <p>{figureWords(figure)}</p>}
        <p className={said?.tone === "costs" ? "dj-company-saving dj-costs" : "dj-company-saving"}>
          {said ? said.words : !figure && !rate ? "No rate yet" : !figure ? "No monthly figure for your job" : terms.siteProvides.includes("a_person") ? "Allow for help" : !terms.itemsPerHour ? "Check output first" : "Add your numbers"}
        </p>
        {onPick && <button type="button" className={picked ? "dj-pick dj-picked" : "dj-pick"} aria-pressed={picked} onClick={onPick}
          aria-label={picked ? `Picked: ${row.name}` : `Ask to meet ${row.name}`}>{picked ? "Picked" : "Ask to meet"}</button>}
      </div>
    </li>
  );
}

/** Section 3. */
export function CompaniesSection({ kind, offers, numbers, picked, onPick, updates, needsProof, target, noHiring }: {
  target?: number; noHiring?: boolean;
  needsProof?: boolean;
  updates?: ReactNode;
  kind: OfferJobType | null;
  offers: OffersState;
  numbers: EstimateNumbers;
  picked: PickedRow | null;
  /** Absent while posting is off: a company is shown, and asking to meet it waits. */
  onPick?: (row: PickedRow | null) => void;
}) {
  const shownKind = offers.kind ?? kind;
  const figures = sortFigures(companyFigures(offers.rows, numbers));
  const notJoined = kind ? notJoinedForKind(kind).slice(0, 3) : [];
  let body: ReactNode;
  if (!kind) body = <p className="bare-helper">{COMPANIES_BEFORE_KIND}</p>;
  else if (offers.status === "failed") body = <p className="bare-helper" role="status">{COMPANIES_FAILED}</p>;
  else if (!figures.length && offers.status !== "ready") body = <p className="bare-helper" role="status">Loading the companies…</p>;
  else if (!figures.length) body = <>
    <p className="dj-companies-none">{COMPANIES_NONE}</p>
    {updates}
    {notJoined.length > 0 && <div className="dj-not-joined" aria-labelledby="start-not-joined-heading">
      <h3 id="start-not-joined-heading">{NOT_JOINED_TITLE}</h3>
      <ul>
        {notJoined.map(company => {
          // The same line and rate words as the company list (`companyListRates.ts`). The rate shows only for a described
          // job of a kind the company takes (owner, 2026-12-16); here every listed company takes the kind by construction.
          const rate = notJoinedShownRate(company, kind);
          const monthly = rate ? notJoinedMonthly(rate, numbers) : null;
          const hours = numbers.weekHours && hoursAMonth(numbers.weekHours);
          const minimum = rate?.unit === "hour" && rate.minHoursAMonth;
          const labor = todayAMonth(numbers);
          return <li key={company.name}>
            <p className="dj-not-joined-name">{company.name}</p>
            <p>{notJoinedSays(company, kind)}</p>
            {rate && <p>{notJoinedRateWords(rate)}</p>}
            {monthly && <><p>If one robot can keep up, before set-up. Pace and local availability unknown.</p><p>{monthly}</p></>}
            {rate && minimum && hours && hours < minimum ? <p>
              At about {Math.round(hours)} hours a month, you’d pay for at least {minimum}.
              {labor !== null && rate.low * minimum > labor && <strong className="dj-minimum">
                At the lowest published hourly rate, this minimum costs about {usd(rate.low * minimum - labor)} more a month than your current wages, before set-up.
              </strong>}
              {" "}A lower minimum could help.
            </p> : null}
            <p>{company.terms}</p>
            <p className="dj-not-joined-source"><a href={company.website} target="_blank" rel="noreferrer">From its own website</a>, read <span className="dj-not-joined-date">{company.checked}</span>.</p>
          </li>;
        })}
      </ul>
      <p className="bare-helper">{NOT_JOINED_LINE}</p>
    </div>}
  </>;
  else body = <>
    <ul className="dj-companies">
      {figures.map(item => (
        <CompanyRow target={target} noHiring={noHiring} key={item.row.slug} item={item} numbers={numbers} kind={kind} picked={picked?.slug === item.row.slug}
          onPick={onPick && (() => onPick(picked?.slug === item.row.slug ? null : { slug: item.row.slug, name: item.row.name }))} />
      ))}
    </ul>
    <p className="bare-helper">{COMPANIES_TERMS_NOTE}</p>
  </>;
  return (
    <section className="dj-section dj-companies-section" aria-labelledby="start-companies-heading" aria-busy={offers.status === "loading" || undefined}>
      <PostSectionHeading n={3} id="start-companies-heading">Companies that take this kind of job</PostSectionHeading>
      {needsProof && <p>These companies list packing or kitting. Check that they handle your items and every step before comparing costs.</p>}
      {kind && shownKind && figures.length > 0 && <div className="dj-companies-head">
        <p>{`${figures.length} ${figures.length === 1 ? "company" : "companies"} · ${jobKindLabel(shownKind)}`}</p>
      </div>}
      {body}
      {(!kind || offers.status !== "ready" || figures.length > 0) && updates}
    </section>
  );
}
