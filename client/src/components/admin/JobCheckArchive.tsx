import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import type { JobAdvice } from "@/lib/jobAdvice";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { JobEmailLinks } from "./JobEmailLinks";

type Cursor = { startedAt: number; id: string };
type Row = Pick<JobAdvice, "kind" | "goal"> & {
  id: string; source: string; startedAt: number; durationMs?: number; characters: number;
  status: string; state?: string; reason?: string; flags?: string[]; viaEmail?: boolean;
  /** Set when the check used a video the person added on the home page (owner, 2026-12-20). */
  video?: string;
};
type Page = { rows: Row[]; next: Cursor | null };
type Check = {
  id: string; task: string; advice: JobAdvice | null; metadata: Record<string, unknown>;
  /** What the check was told the video shows, while the video is still kept. Never the video itself. */
  video?: string | null;
  outreach?: { recipient: string; label: string; createdAt: number; reference: string } | null;
};

export function JobCheckArchive() {
  const { currentUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState<Page>();
  const [selected, select] = useState<Check>();
  // No decrypted records in navigation state, persistent caches or URLs.
  async function post(action: "check" | "checks" | "check-links", body: object) {
    if (!currentUser) throw new Error("Sign in required");
    const response = await fetch("/api/task-updates/staff/" + action, {
      method: "POST", cache: "no-store", referrerPolicy: "no-referrer",
      headers: await withAppCheckHeader(await withFirebaseAuthHeaders(currentUser,
        await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }))),
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("Staff request failed");
    return response.json();
  }
  async function load(request: { id: string } | { cursor?: Cursor }) {
    if (busy || !currentUser) return;
    setBusy(true);
    setError("");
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
  return <section className="ph-no-capture" data-sentry-block="">
    <p>Includes checks without an email or posted job. Use these private records to understand demand and improve assessments. Checking a job gives no permission to contact anyone.</p>
    <JobEmailLinks create={input => post("check-links", input)} />
    <button type="button" className="bare-quiet-button" disabled={busy} onClick={() => void load({})}>
      {page ? "Show latest checks" : "Load checks"}
    </button>
    {busy && <p role="status">Loading…</p>}
    {error && <p role="alert">{error}</p>}
    {page && !page.rows.length && <p>No checks found.</p>}
    <ul className="bare-menu admin-job-rows">
      {page?.rows.map(row => {
        const open = row.id === selected?.id;
        return <li key={row.id}>
          <button className="bare-menu-item" type="button" disabled={busy} aria-expanded={open}
            onClick={() => open ? select(undefined) : void load({ id: row.id })}>
            <span className="admin-job-row">
              <strong>{[row.kind && jobKindLabel(row.kind), row.state, row.goal, row.status, row.reason].filter(Boolean).join(" · ")}</strong>
              <span className="staff-row-meta">{new Date(row.startedAt).toLocaleString()} · {row.viaEmail && "Email link · "}{row.video && "Video · "}{row.source} · {row.characters.toLocaleString()} characters
                {row.durationMs != null && " · " + (row.durationMs / 1000).toFixed(1) + " s"}</span>
              {!!row.flags?.length && <span>Check flagged fields · {row.flags.join(", ")}</span>}
            </span>
          </button>
          {open && <div className="admin-job-row admin-job-row-job">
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
          </div>}
        </li>;
      })}
    </ul>
    {page?.next && <button type="button" className="bare-quiet-button" disabled={busy}
      onClick={() => void load({ cursor: page.next! })}>Show older checks</button>}
  </section>;
}
