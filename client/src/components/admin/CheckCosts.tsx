import { useState, type FormEvent } from "react";
import { BILLS, billKeys, billTotal, estimateCost, type BillReport, type CheckUsage, type ModelUsage, type MonthBill } from "@/lib/campaignCosts";
import { MODEL_PRICES, PRICES_CHECKED, type Rates } from "@/lib/modelPrices";

/** Dollars, with tenths of a cent under a dollar: a check costs about two cents. */
const dollars = (amount: number | null) => amount === null ? "—"
  : amount.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: amount > 0 && amount < 1 ? 3 : 2 });
const monthName = (month: string) => new Date(month + "-01T00:00:00Z").toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const RATES: Record<keyof Rates, string> = { input: "Input", cached: "Cached input", written: "Cache write", output: "Output" };
const rateKeys = Object.keys(RATES) as (keyof Rates)[];
type Typed = Record<string, Partial<Record<keyof Rates, string>>>;

/**
 * What the window's checks cost. AI is every attempt at the prices shown, so retries, failures, our own tests and video
 * readings are in it. All-in adds the bills' share and divides by visitors' checks, so our tests add cost and not count.
 */
export function checkCosts(usage: CheckUsage, bills: BillReport | null, ratesFor: (model: string) => Rates | undefined) {
  // Past the row limit the checks are a part of the window, while the videos and the bills are all of it.
  const costs = usage.truncated || !usage.videos ? [null] : [...usage.models, ...usage.videos].filter(row => row.metered > 0).map(row => {
    const rates = ratesFor(row.model);
    return rates ? estimateCost(row, rates) : null;
  });
  const known = costs.every((cost): cost is number => cost !== null) && (costs.length > 0 || usage.attempts === 0);
  const ai = known ? costs.reduce((sum, cost) => sum + cost, 0) : null;
  const share = bills?.share == null ? null : bills.share / 100;
  return {
    ai, share,
    perCheck: ai !== null && usage.checks ? ai / usage.checks : null,
    allIn: ai !== null && share !== null && usage.visitorChecks ? (ai + share) / usage.visitorChecks : null,
  };
}

export function CheckCosts({ usage, bills, save }: { usage: CheckUsage | null; bills: BillReport | null; save?: (bill: MonthBill) => Promise<boolean> }) {
  const [typed, type] = useState<Typed>({});
  const text = (model: string, key: keyof Rates) => typed[model]?.[key] ?? String(MODEL_PRICES[model]?.[key] ?? "");
  const ratesFor = (model: string) => Object.fromEntries(rateKeys.map(key => {
    const value = text(model, key).trim();
    return [key, value ? Number(value) : NaN];
  })) as Rates;
  if (!usage) return <><h3>Cost per check</h3><p role="alert">Check costs are unavailable.</p></>;
  const { ai, share, perCheck, allIn } = checkCosts(usage, bills, ratesFor);
  const groups: [string, ModelUsage[]][] = [["Checks", usage.models], ["Video readings", usage.videos ?? []]];
  const all = groups.flatMap(([, rows]) => rows);
  const uncounted = all.reduce((sum, row) => sum + row.attempts - row.metered, 0);
  const unpriced = all.filter(row => row.metered && estimateCost(row, ratesFor(row.model)) === null).map(row => row.model);
  // A video's second pass needs a reading; more passes than readings means some were made before readings were counted.
  const unrecorded = usage.videos ? usage.videoPasses - usage.videos.reduce((sum, row) => sum + row.attempts, 0) : 0;
  const borrowed = bills?.used.filter(row => row.from !== row.month) ?? [];
  return <>
    <h3>Cost per check</h3>
    <dl className="visit-metrics">
      <div><dt>AI cost per check</dt><dd>{dollars(perCheck)}</dd></div>
      <div><dt>All-in cost per visitor check</dt><dd>{dollars(allIn)}</dd></div>
      <div><dt>Completed checks</dt><dd>{usage.checks}</dd></div>
      <div><dt>From visitors</dt><dd>{usage.visitorChecks}</dd></div>
      <div><dt>AI cost in this window</dt><dd>{dollars(ai)}</dd></div>
      <div><dt>Bills in this window</dt><dd>{dollars(share)}</dd></div>
    </dl>
    <p>AI cost is an estimate that covers every attempt, including retries, failures, staff tests and video. All-in adds your monthly bills and divides by checks not marked as staff tests. Ad spend is not included.</p>
    {usage.truncated && <p role="alert">This window has more than 10,000 attempts, and only the first 10,000 are counted. Choose a shorter window to see costs.</p>}
    {!usage.videos && <p role="alert">Video costs could not be read, so the AI cost is not shown.</p>}
    {unpriced.length > 0 && <p role="alert">No price for {unpriced.join(", ")}. Enter it under How the AI cost is worked out.</p>}
    {uncounted > 0 && <p>{uncounted} {uncounted === 1 ? "attempt has" : "attempts have"} no token count, usually after a timeout, so the real cost can be a little higher.</p>}
    {unrecorded > 0 && <p>{unrecorded} {unrecorded === 1 ? "video reading was" : "video readings were"} not recorded, so the real cost is a little higher.</p>}
    {!bills ? <p role="alert">Monthly bills are unavailable.</p> : bills.share === null ? <p>Enter your monthly bills to see the all-in cost.</p>
      : borrowed.map(row => <p key={row.month}>{monthName(row.month)} has no bills yet, so {monthName(row.from)}’s are used.</p>)}
    <details className="visit-panel"><summary>How the AI cost is worked out</summary>
      <p>{usage.attempts} attempts · {usage.completed} completed · {usage.failed} failed · {usage.slow} over 10 seconds · {usage.retries} retries · {usage.videoPasses} video rechecks · {usage.staff ?? 0} staff attempts
        {usage.p50Ms !== undefined && usage.p95Ms !== undefined && <> · median {(usage.p50Ms / 1000).toFixed(1)} s · 95th percentile {(usage.p95Ms / 1000).toFixed(1)} s</>}</p>
      <p>Prices are USD per million tokens, checked {PRICES_CHECKED}. A price you change here stays on this screen.</p>
      {groups.map(([label, rows]) => rows.map(row => <div key={label + row.model} role="group" aria-label={`${label}: ${row.model}`}>
        <h3>{label} · {row.model}</h3>
        <p>{row.metered} of {row.attempts} with token counts · {row.input.toLocaleString("en-US")} input tokens, {row.cached.toLocaleString("en-US")} of them cached · {row.output.toLocaleString("en-US")} output tokens</p>
        <div className="visit-cost-inputs">{rateKeys.map(key => <label key={key}>{RATES[key]}
          <input type="number" min={0} step="any" value={text(row.model, key)}
            onChange={e => type(prev => ({ ...prev, [row.model]: { ...prev[row.model], [key]: e.target.value } }))} /></label>)}</div>
        <p>Estimated cost: <output>{dollars(estimateCost(row, ratesFor(row.model)))}</output></p>
      </div>))}
    </details>
    {bills && save && <BillForm bills={bills} save={save} />}
  </>;
}

function BillForm({ bills, save }: { bills: BillReport; save: (bill: MonthBill) => Promise<boolean> }) {
  const thisMonth = new Date().toISOString().slice(0, 7);
  const [month, pick] = useState(bills.months[0]?.month ?? thisMonth);
  const [busy, setBusy] = useState(false);
  const [message, say] = useState("");
  const current = bills.months.find(bill => bill.month === month);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const amounts = billKeys.map(key => [key, String(values.get(key) ?? "").trim() || "0"] as const);
    if (!/^20\d\d-\d\d$/.test(month) || month > thisMonth || amounts.some(([, amount]) => !/^\d+(\.\d{1,2})?$/.test(amount))) return say("Check the month and amounts.");
    const bill = { month, revision: current?.revision ?? 0,
      ...Object.fromEntries(amounts.map(([key, amount]) => [key, Math.round(Number(amount) * 100)])) } as MonthBill;
    setBusy(true);
    try { say(await save(bill) ? "Bills saved." : "Couldn’t save. Check access and reload the latest bills."); }
    catch { say("Couldn’t confirm the save. Reload before trying again."); }
    finally { setBusy(false); }
  }
  return <details className="visit-panel"><summary>Monthly bills</summary>
    <p>Enter what each bill came to for the month. They are spread evenly over its days. Leave out OpenAI and Gemini charges, which are already counted above.</p>
    <form onSubmit={submit} onChange={() => say("")}>
      <fieldset disabled={busy} className="visit-cost-inputs">
        <label>Month<input type="month" required max={thisMonth} value={month} onChange={e => { pick(e.target.value); say(""); }} /></label>
        {billKeys.map(key => <label key={month + key + current?.revision}>{BILLS[key]} (USD)<input name={key} type="number" min="0" max="1000000" step=".01"
          defaultValue={current ? (current[key] / 100).toFixed(2) : ""} /></label>)}
        <button type="submit" className="staff-button-second">Save bills</button>
      </fieldset>
      {message && <p role="status">{message}</p>}
    </form>
    {bills.months.length > 0 && <p>Entered: {bills.months.slice(0, 6).map(bill => `${monthName(bill.month)} ${dollars(billTotal(bill) / 100)}`).join(" · ")}</p>}
  </details>;
}
