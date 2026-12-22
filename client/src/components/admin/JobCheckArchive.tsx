import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, LockKeyhole, RotateCw } from "lucide-react";
import { useStaffRecords } from "./useStaffRecords";
import { creativeNames } from "@/lib/campaignCosts";
import { AdName } from "./AdName";
import type { JobAdvice } from "@/lib/jobAdvice";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { JobEmailLinks } from "./JobEmailLinks";

type Cursor = { startedAt: number; id: string };
type Row = Pick<JobAdvice, "kind" | "goal"> & {
  id: string; ad?: string; internalTest?: boolean; source: string; startedAt: number; durationMs?: number; characters: number;
  status: string; state?: string; reason?: string; flags?: string[]; viaEmail?: boolean;
  /** Set when the check used a video the person added on the home page (owner, 2026-12-20). */
  video?: string;
};
type Page = { attributionUnavailable?: boolean; rows: Row[]; next: Cursor | null };
type Check = {
  id: string; task: string; advice: JobAdvice | null; metadata: Record<string, unknown>;
  /** What the check was told the video shows, while the video is still kept. Never the video itself. */
  video?: string | null;
  outreach?: { recipient: string; label: string; createdAt: number; reference: string } | null;
};

export function JobCheckArchive({ onRefresh }: { onRefresh: () => void }) {
  const post = useStaffRecords();
  const [tests, showTests] = useState(false);
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<Page>();
  const [selected, select] = useState<Check>();
  useEffect(() => { void load({}); }, []);
  async function load(request: { id: string } | { cursor?: Cursor }) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    select(undefined);
    try {
      const detail = "id" in request;
      const data = await post(detail ? "check" : "checks", request);
      if (detail) select(data);
      else setPage(data);
    } catch {
      setError("Couldn’t load the check archive. Check your access and try again.");
    } finally { setBusy(false); }
  }
  async function toggleTest(row: Row) {
    setBusy(true);
    setError("");
    try {
      const internalTest = !row.internalTest;
      await post("check-test", { id: row.id, internalTest });
      setPage(current => current && ({ ...current, rows: current.rows.map(item =>
        item.id === row.id ? { ...item, internalTest } : item) }));
      select(undefined);
      setMessage(internalTest ? "Marked as an internal test. Use Show internal tests to find it again." : "Check restored to totals.");
      onRefresh();
    } catch {
      setError("Couldn’t update this check. Try again.");
    } finally { setBusy(false); }
  }
  const rows = page?.rows.filter(row => {
    if (!tests && row.internalTest) return false;
    if (source === "all") return true;
    if (source === "ads") return !!row.ad;
    if (source === "email") return row.viaEmail;
    if (source === "unknown") return !page.attributionUnavailable && !row.ad && !row.viaEmail && !row.internalTest;
    return row.ad === source;
  });
  const adIds = new Set([...Object.keys(creativeNames), ...(page?.rows.flatMap(row => row.ad ? [row.ad] : []) ?? [])]);
  return <section className="ph-no-capture" data-sentry-block="">
    <div className="activity-tools">
      <h2>Latest checks</h2>
      <label className="activity-tests"><input type="checkbox" checked={tests} onChange={e => { showTests(e.target.checked); select(undefined); }} />Show internal tests</label>
      <select aria-label="Filter sources on this page" value={source} onChange={e => { setSource(e.target.value); select(undefined); }}>
        <option value="all">All sources</option><option value="ads">Meta ads</option>
        <option value="email">Email links</option><option value="unknown">Unattributed</option>
        <optgroup label="Meta ad">{[...adIds].map(ad => <option key={ad} value={ad}>{creativeNames[ad] ?? ad}</option>)}</optgroup>
      </select>
      <button type="button" title="Show latest checks" aria-label="Show latest checks" disabled={busy} onClick={() => { onRefresh(); void load({}); }}>
        <RotateCw size={16} />
      </button>
    </div>
    {source !== "all" && <p className="activity-hint">Filtering this page of checks.</p>}
    {busy && <p role="status">Loading…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {page?.attributionUnavailable && <p role="alert">Ad sources are temporarily unavailable.</p>}
    {rows && !rows.length && <p>{page?.rows.length ? "No matching checks on this page." : "No checks found."}</p>}
    {!!rows?.length && <div className="activity-table">
      <div className="activity-grid activity-head" aria-hidden="true"><span>Job check</span><span>Received</span><span>Source</span><span>Status</span></div>
      <ul aria-label="Job checks">
      {rows.map(row => {
        const open = row.id === selected?.id;
        const time = new Date(row.startedAt);
        return <li key={row.id}>
          <button className="activity-grid activity-row" type="button" disabled={busy} aria-expanded={open}
            onClick={() => open ? select(undefined) : void load({ id: row.id })}>
            <span><strong>{row.kind ? jobKindLabel(row.kind) : "Job check"}{row.state && " · " + row.state}</strong>
              <small>{row.internalTest && "Internal test · "}{row.video && "Video · "}{row.source === "video" ? "Follow-up" : row.source === "post" ? "Job form" : row.source === "home" ? "Homepage" : row.source}
                {row.goal && " · " + row.goal}</small>
              {!!row.flags?.length && <small className="activity-flag">Check flagged fields · {row.flags.join(", ")}</small>}
            </span>
            <span className="activity-date">{time.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
              <small>{time.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}</small></span>
            <span className="activity-source">{row.ad ? <AdName ad={row.ad} /> : row.viaEmail ? "Email link" :
              row.internalTest ? "Internal test" : page?.attributionUnavailable ? "Unavailable" : "Unattributed"}</span>
            <span className="activity-status" data-state={row.status}>{row.status}</span>
            {open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </button>
          {open && <div className="activity-detail">
            <p className="activity-hint">{row.characters.toLocaleString()} characters
              {row.durationMs != null && " · " + (row.durationMs / 1000).toFixed(1) + " s"}{row.reason && " · " + row.reason}
              {row.ad && " · First paid link recorded for this visit with analytics consent"}</p>
            {selected.outreach ? <div style={{ overflowWrap: "anywhere" }}>
              <strong>Original email recipient</strong>
              <p>{selected.outreach.recipient}</p>
              <p>{selected.outreach.label} · Link {selected.outreach.reference} · Created {new Date(selected.outreach.createdAt).toLocaleString()}</p>
              <p>The link may have been forwarded. The submitter’s identity is unverified.</p>
            </div> : row.viaEmail && <p>Original email details unavailable.</p>}
            <strong>Submitted description</strong>
            <p style={{ whiteSpace: "pre-wrap" }}>{selected.task}</p>
            {selected.video && <>
              <strong>What the video showed</strong>
              <p style={{ whiteSpace: "pre-wrap" }}>{selected.video}</p>
            </>}
            {selected.advice && <>
              <strong>Assessment</strong>
              <p>{[selected.advice.approach ?? selected.advice.capability, selected.advice.limitation, selected.advice.outlook].filter(Boolean).join(" ")}</p>
              {selected.advice.question && <p>{selected.advice.question}</p>}
            </>}
            <details><summary>Full record and diagnostics</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify({
                id: row.id, advice: selected.advice, metadata: selected.metadata,
              }, null, 2)}</pre>
            </details>
            <button className="bare-quiet-button" type="button" disabled={busy} onClick={() => void toggleTest(row)}>
              {row.internalTest ? "Remove internal test label" : "Mark as internal test"}
            </button>
          </div>}
        </li>;
      })}
      </ul>
    </div>}
    <p className="activity-hint"><LockKeyhole size={14} /> Includes checks without an email. A check gives no permission to contact anyone.</p>
    <p className="activity-hint">Ad IDs appear for up to 30 days with analytics consent. Unattributed means no usable source was recorded or the link expired.</p>
    {page?.next && <button type="button" className="bare-quiet-button" disabled={busy}
      onClick={() => void load({ cursor: page.next! })}>Show older checks</button>}
    <JobEmailLinks create={input => post("check-links", input)} />
  </section>;
}
