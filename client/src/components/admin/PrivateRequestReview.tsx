import { approvalRoles, managementChoices, nextSteps, paymentChoices } from "@/lib/deploymentPreferences";
import { ResearchDesk } from "./ResearchDesk";
import { OpportunityReview } from "./OpportunityReview";
import { stages, type SavedDecision } from "@/lib/opportunityReview";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES } from "@/lib/pilotOffers";
import { BARRIERS, type Criterion, type Destination, type UpdateTask } from "@/lib/taskUpdates";
import { detailLines, formatLimit, type MatchDetails } from "@/lib/matchDetails";
import { deployableSetups } from "@/data/deployableSetups";

type Row = UpdateTask & {
  id: string;
  email?: string;
  version: string;
  qualification?: SavedDecision;
  details?: MatchDetails;
  state?: string;
  city?: string;
  criterion?: Criterion;
  setup?: string;
  destination?: Destination;
  verifiedAt?: number;
  waitlistedAt?: number;
  welcomeFailed?: boolean;
  reference?: string;
  matchesOnly?: boolean;
  internalTest?: boolean;
  alerts: number;
  queued: boolean;
  failed: number;
};
type Page = { rows: Row[]; cursor: string | null };
type Preview = { subject: string; text: string; preview: string; change: object; mayHaveArrived?: boolean };

function condition(c?: Criterion) {
  if (!c) return "No condition given";
  if (c.barrier === "price" && c.maximum) return `Up to ${formatLimit(c.maximum.value)} per ${c.maximum.unit === "usd_item" ? "completed item" : "robot-hour"}`;
  if (c.barrier === "pace" && c.minimum) return `At least ${c.minimum.value} good units an hour`;
  if (c.barrier === "step" && c.step) return `Show this step · ${c.step}`;
  return BARRIERS[c.barrier];
}
function requestDate({ waitlistedAt, verifiedAt }: Row) {
  const at = waitlistedAt ?? verifiedAt;
  const label = waitlistedAt !== undefined ? "Joined waitlist" : "Email verified";
  if (at === undefined) return label;
  return label + " " + new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

const yesNo = (answer?: boolean) => answer === undefined ? undefined : answer ? "Yes" : "No";

const filterChoices = (labels: Record<string, string>) => Object.entries(labels).map(([key, name]) =>
  <option key={key} value={key}>{name}</option>);

const offerOf = (link: FormDataEntryValue | null) => String(link).trim().replace(/\/$/, "").split("/").pop();

// Mounted only on explicit staff request. No URL parameters, query cache or browser persistence.
export function PrivateRequestReview({ onReview }: { onReview: () => void }) {
  const [tests, showTests] = useState(false);
  useEffect(() => { void run("review", {}); }, []);
  const { currentUser } = useAuth();
  const [page, setPage] = useState<Page>();
  const [selected, select] = useState<Row>();
  const [evidence, setEvidence] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, say] = useState("");
  const [filters, setFilters] = useState<object>({});
  // The change staff last searched with, kept only in memory to prefill "Check a company".
  const [search, setSearch] = useState<{ evidence: boolean; value: string; change: object }>();
  const [searchEvidence, setSearchEvidence] = useState(false);

  async function call(action: string, body: object) {
    return fetch("/api/task-updates/staff/" + action, {
      method: "POST", referrerPolicy: "no-referrer", cache: "no-store",
      headers: await withAppCheckHeader(await withFirebaseAuthHeaders(currentUser,
        await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }))),
      body: JSON.stringify(body),
    });
  }

  async function run(action: "roundup-count" | "review" | "candidates" | "preview" | "send", body: object) {
    if (busy || !currentUser) return;
    setBusy(true);
    say("");
    setPreview(undefined);
    try {
      const response = await call(action, body);
      if (!response.ok) {
        const off = response.status === 503 && (await response.json().catch(() => null))?.error === "mail_off";
        say(off ? "Private email is off, so nothing was sent. The test inbox is on or email isn’t set up."
          : response.status === 409 ? "No eligible new match. Check the request and current terms."
          : response.status === 400 ? "Check the company link and any evidence." : "Couldn’t complete that request. Check your access and try again.");
        return;
      }
      if (action === "roundup-count") {
        const { count } = await response.json();
        say(`Monthly roundup · ${count} eligible ${count === 1 ? "subscriber" : "subscribers"} across all requests.`);
      } else if (action === "review" || action === "candidates") {
        setPage(await response.json());
        select(undefined);
      } else if (action === "preview") {
        setPreview({ ...await response.json(), change: (body as { change: object }).change });
      } else {
        say("One email queued. Refresh the list to check delivery.");
        setPage(undefined);
        select(undefined);
      }
    } catch { say("Couldn’t confirm the result. Refresh the list before trying again."); }
    finally { setBusy(false); }
  }

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (evidence) {
      void run("preview", { id: selected?.id, change: { evidence: values.get("evidence") } });
      return;
    }
    const offer = offerOf(values.get("offer"));
    const proof = values.has("source") ? { goodUnitsPerHour: Number(values.get("pace")), source: values.get("source") } : undefined;
    const barrier = selected?.criterion?.barrier;
    const finding = barrier === "minimum" || barrier === "reliability"
      ? { barrier, before: Number(values.get("before")), now: Number(values.get("now")) }
      : barrier === "step" ? { barrier, step: values.get("step") } : { barrier };
    const support = values.has("published") ? { source: values.get("url"), published: values.get("published"), finding } : undefined;
    void run("preview", { id: selected?.id, change: { offer, proof, support, ...(values.has("plain") ? { plain: true } : {}) } });
  }
  const rows = page?.rows.filter(row => tests || (!row.internalTest && row.qualification?.reason !== "test")) ?? [];
  return <div>
    <div className="activity-tools"><h2>Waitlist and requests</h2>
      <label className="activity-tests"><input type="checkbox" checked={tests} onChange={e => { showTests(e.target.checked); select(undefined); setPreview(undefined); }} />Show internal tests</label>
    </div>
    <ResearchDesk call={call} />
    <details className="activity-filter">
    <summary>Filter requests and find matches</summary>
    <button type="button" disabled={busy} className="bare-inline-link" onClick={() => void run("roundup-count", {})}>
      Count monthly roundup subscribers
    </button>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const next = Object.fromEntries(Array.from(data).filter(([, value]) => String(value).trim())
        .map(([key, value]) => [key, key === "answeredOnly" ? true :
          ["minimumBudget", "minimumHours", "availablePace"].includes(key) ? Number(value) : String(value).trim()]));
      setFilters(next);
      setSearch(undefined);
      setPage(undefined);
      void run("review", next);
    }}>
      <fieldset className="bare-group" disabled={busy} onChange={() => { setPage(undefined); select(undefined); setPreview(undefined); }}>
        <label>Work<select name="kind" className="bare-select"><option value="">All tasks</option>
          {PILOT_OFFER_JOB_TYPES.map(kind => <option key={kind} value={kind}>{jobKindLabel(kind)}</option>)}</select></label>
        <label>Area<select name="state" className="bare-select"><option value="">All states</option>
          {US_STATE_CODES.map(state => <option key={state}>{state}</option>)}</select></label>
        <label>Condition<select name="barrier" className="bare-select"><option value="">All answers</option>
          {Object.entries(BARRIERS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          <option value="unspecified">No answer</option></select></label>
        <label>Handling or item keywords<input className="bare-input" name="handling" maxLength={100} placeholder="glass bottles" autoComplete="off" /></label>
        <label>Proven output per hour<input className="bare-input" type="number" step="any" min="0.0001" max="1000000" name="availablePace" /></label>
        <label>Minimum monthly budget ($)<input className="bare-input" type="number" min="0" max="1000000" name="minimumBudget" /></label>
        <label>Minimum robot hours per week<input className="bare-input" type="number" min="0.0001" step="any" max="168" name="minimumHours" /></label>
        <label>Equipment preference<select className="bare-select" name="payment"><option value="">Any</option>{filterChoices(paymentChoices)}</select></label>
        <label>Robot management<select className="bare-select" name="management"><option value="">Any</option>{filterChoices(managementChoices)}</select></label>
        <label>Preferred next step<select className="bare-select" name="nextStep"><option value="">Any</option>{filterChoices(nextSteps)}</select></label>
        <label>Purchase approval<select className="bare-select" name="authority"><option value="">Any</option>{filterChoices(approvalRoles)}</select></label>
        <label><input type="checkbox" name="answeredOnly" /> Skip suggestions from descriptions for the selected preference, budget and hours filters</label>
        <p>Filled filters skip unknown values. Output keeps requests whose minimum pace you can meet. Check units, exceptions and full costs before proposing a match.</p>
        <button className="bare-quiet-button" type="submit">Review requests</button>
      </fieldset>
    </form>
    <form className="bare-group" aria-labelledby="private-change-search" autoComplete="off" onSubmit={event => {
      event.preventDefault();
      const value = String(new FormData(event.currentTarget).get(searchEvidence ? "evidence" : "offer")).trim();
      const change = searchEvidence ? { evidence: value } : { offer: offerOf(value) };
      setSearch({ evidence: searchEvidence, value, change });
      setPage(undefined);
      void run("candidates", { change });
    }}>
      <h3 id="private-change-search">Start from a change</h3>
      <fieldset className="bare-group" disabled={busy}>
        <label><input type="checkbox" checked={searchEvidence} onChange={event => setSearchEvidence(event.target.checked)} /> Use a reviewed source instead</label>
        {searchEvidence ? <label>Reviewed evidence key<input required name="evidence" className="bare-input" /></label>
          : <label>Fullshift company link<input required name="offer" className="bare-input" /></label>}
        <button className="bare-quiet-button" type="submit">Find matching requests</button>
      </fieldset>
    </form>
    </details>
    {page && <>{search ? <>
        <p>{rows.length} requests this change fits on this page.</p>
        <p>A company link alone fits requests waiting on price, area or no stated condition. Requests waiting on pace, a step, minimum hours, reliability or timing need evidence: use the Condition filter above.</p>
      </> : null}
      {!rows.length && <p>No matching signups on this page.</p>}
      {rows.map(row => <details key={row.id} className="activity-request">
        <summary><span><strong>{jobKindLabel(row.kind)} · {[row.city, row.state ?? "State unspecified"].filter(Boolean).join(", ")}</strong>
          <small>{requestDate(row)}</small></span>
          <span className="activity-status" data-state={row.qualification?.stage ?? "unreviewed"}>
            {row.internalTest || row.qualification?.reason === "test" ? "Internal test" : stages[row.qualification?.stage ?? "unreviewed"]}
          </span></summary>
        <div className="bare-group">
        {row.reference && <p>Reply reference <code>{row.reference}</code></p>}
        {row.email && <p>Email · {row.email}{row.waitlistedAt !== undefined && " · Not confirmed"}</p>}
        {row.matchesOnly && <p>Agreed to match emails only. Don’t send questions or progress updates.</p>}
        {row.qualification?.facility && <p>Facility code · <code>{row.qualification.facility}</code></p>}
        {row.setup && <p>Asked about a setup · {deployableSetups.find(s => s.id === row.setup)?.title ?? row.setup}</p>}
        {row.destination && <div><strong>Where it would go</strong>
          {([["Receives it", row.destination.name], ["Phone or email", row.destination.contact], ["Delivery address", row.destination.address],
            ["Deliveries accepted", row.destination.hours], ["Exact spot", row.destination.spot],
            ["Narrowest door", row.destination.doorInches && `${row.destination.doorInches} inches`],
            ["Power outlet there", yesNo(row.destination.power)], ["Internet there", yesNo(row.destination.internet)]] as const)
            .map(([label, answer]) => <p key={label}>{label} · {answer || "Not answered"}</p>)}
          <p>Only to check that the setup fits and can be delivered. Not an order, and not for a maker or another company.</p>
        </div>}
        <p>{row.task}</p>{row.context && <p>{row.context}</p>}<p>{condition(row.criterion)}</p>
        {row.criterion?.barrier === "price" && row.criterion.minimum && <p>Also requires {row.criterion.minimum.value} good units an hour.</p>}
        {row.criterion?.barrier === "price" && row.criterion.setupMaximum &&
          <p>Setup up to {formatLimit(row.criterion.setupMaximum)}.</p>}
        {row.details && <div><strong>Manager’s matching preferences</strong>
          {detailLines(row.details).map(([label, answer]) => <p key={label}>{label} · {answer}</p>)}
          <p>Keep these answers private. A preference doesn’t authorize outreach, financing or a purchase.</p>
        </div>}
        {row.requirements && <details><summary>Review against the original task</summary>
          {Object.entries(row.requirements).map(([name, value]) => value?.length ?
            <p key={name}>{name} · {Array.isArray(value) ? value.join(" · ") : value}</p> : null)}
        </details>}
        <OpportunityReview key={row.version} initial={row.qualification} busy={busy} save={async decision => {
          if (!currentUser || busy) return false;
          setBusy(true);
          try {
            const response = await call("qualify", { id: row.id, version: row.version, decision });
            if (!response.ok) return false;
            const { qualification, version } = await response.json();
            setPage(current => current && ({ ...current, rows: current.rows.map(item =>
              item.id === row.id ? { ...item, qualification, version } : item) }));
            select(undefined);
            setPreview(undefined);
            onReview();
            say("Review saved.");
            return true;
          } catch { return false; }
          finally { setBusy(false); }
        }} />
        {row.welcomeFailed && <p>Welcome email failed.</p>}
        <p>Alerts sent {row.alerts} · Failed {row.failed}{row.queued && " · Queued"}</p>
        {selected !== row ? <button type="button" disabled={busy || row.queued} className="bare-quiet-button"
          onClick={() => { select(row); setPreview(undefined); say("");
            setEvidence(search?.evidence ?? false); }}>Check a company</button>
        : <>
          <form className="bare-group" autoComplete="off" onSubmit={prepare} onChange={() => setPreview(undefined)}>
            <label><input type="checkbox" checked={evidence} disabled={busy} onChange={event => setEvidence(event.target.checked)} /> Use a reviewed source instead</label>
            {evidence ? <label>Reviewed evidence key<input required name="evidence" className="bare-input" disabled={busy}
                defaultValue={search?.evidence ? search.value : undefined} /></label>
              : <label>Fullshift company link<input required name="offer" className="bare-input" disabled={busy}
                defaultValue={search && !search.evidence ? search.value : undefined} /></label>}
            {!evidence && <label><input type="checkbox" name="plain" disabled={busy} /> Send just the public company link without a saved task</label>}
            {!evidence && (row.criterion?.barrier === "pace" || (row.criterion?.barrier === "price" && row.criterion.minimum)) && <>
              <label>Measured good units per hour<input name="pace" className="bare-input" required disabled={busy} type="number" min="0.01" step="any" /></label>
              <label>Public source for that run<input name="source" className="bare-input" type="url" required disabled={busy} /></label>
            </>}
            {!evidence && row.criterion && ["minimum", "reliability", "step", "timing", "other"].includes(row.criterion.barrier) && <>
              <label>New evidence on the company’s website<input name="url" className="bare-input" type="url" required disabled={busy} /></label>
              <label>Date published<input name="published" className="bare-input" type="date" required disabled={busy} /></label>
              {row.criterion.barrier === "step" && <label>Step demonstrated<input name="step" required maxLength={100} className="bare-input" disabled={busy} /></label>}
              {(row.criterion.barrier === "minimum" || row.criterion.barrier === "reliability") && <>
                <p>{row.criterion.barrier === "minimum" ? "Minimum billed hours per month" : "Measured uptime (%) under comparable conditions"}</p>
                <label>Previous value<input name="before" type="number" min="0" step="any" className="bare-input" required disabled={busy} /></label>
                <label>New value<input name="now" type="number" min="0" step="any" className="bare-input" required disabled={busy} /></label>
              </>}
              <p>Check the date, source and work. Only continue if the change addresses this request.</p>
            </>}
            <button className="bare-quiet-button" disabled={busy} type="submit">Preview email</button>
          </form>
          {preview && <div className="bare-group">
            <strong>{preview.subject}</strong><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{preview.text}</p>
            {preview.mayHaveArrived && <p><strong>An earlier try to send this may have reached them.</strong></p>}
            <p>Stop and unsubscribe instructions will be added. Check the actual work, location and conditions before sending.</p>
            <button className="bare-quiet-button" type="button" disabled={busy} onClick={() =>
              void run("send", { id: row.id, change: preview.change, preview: preview.preview, comparableWork: true })}>
              Confirm comparable work and email this person</button>
          </div>}
        </>}
      </div></details>)}
      <p className="activity-hint">Keep these details inside Fullshift. Multiple requests can refer to the same facility.</p>
      {page.cursor && <button className="bare-quiet-button" disabled={busy} type="button"
        onClick={() => void (search ? run("candidates", { change: search.change, cursor: page.cursor })
          : run("review", { ...filters, cursor: page.cursor }))}>Next page</button>}
    </>}
    <p role="status">{busy ? "Checking…" : message}</p>
  </div>;
}
