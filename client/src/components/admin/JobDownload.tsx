import { useEffect, useRef, useState } from "react";
import { BareButton, BareNotice } from "@/components/bare/Bare";
import { saveResponse, useAdminFetch } from "./adminFetch";
import type { AdminJobDetail } from "@/types/jobConsole";

// A single internal task or a stop signal. Never serialize the console response, even on a hold.
export function jobDownloadKind({ job, stops, standing }: AdminJobDetail) {
  if (job.internalTest || !Array.isArray(stops)) return null;
  if (job.emailStopped) return "contact";
  if (stops.length || standing.phase === "ended_by_site" || standing.phase === "no_test") return "hold";
  if (!standing.phase || standing.phase === "waiting_on_site" || job.drafted || !job.sentence?.trim()) return null;
  return "task";
}

export function JobDownload({ detail }: { detail: AdminJobDetail }) {
  const api = useAdminFetch();
  const [editing, edit] = useState(false);
  const [sentence, setSentence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const kind = jobDownloadKind(detail);
  if (!kind) return null;
  const { requestId } = detail;

  async function download() {
    setBusy(true);
    setError("");
    try {
      // Recheck with the signed-in staff member. A new stop, an edit, or a lost session cancels this file.
      const current = await api.get<AdminJobDetail>(`/api/admin/jobs/${encodeURIComponent(requestId)}`);
      if (!mounted.current) return;
      if (current.requestId !== requestId || kind !== jobDownloadKind(current)
        || (kind === "task" && current.job.sentence !== detail.job.sentence)) {
        setError("The job changed. Refresh it and review the latest details before saving.");
        return;
      }
      const fields = kind === "contact" ? { emailStopped: true } : kind === "hold" ? { phase: "on_hold" }
        : { sentence: sentence.trim() };
      await saveResponse(new Response(JSON.stringify({ requestId, ...fields }), {
        headers: { "Content-Type": "application/json" },
      }), `job-${requestId}.json`);
      edit(false);
      setSentence("");
    } catch {
      setError("Could not verify the current job or save a file. Check your sign-in and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (kind === "task" && !editing) return <BareButton quiet onClick={() => {
    setSentence(detail.job.sentence || "");
    edit(true);
  }}>Prepare task for internal use</BareButton>;

  return <>
    {kind === "task" ? <label className="bare-field">
      <span className="bare-label">Task to save</span>
      <textarea className="bare-textarea" rows={3} value={sentence} disabled={busy} maxLength={300}
        onChange={event => setSentence(event.currentTarget.value)} />
      <span className="bare-helper">Remove names, locations, contact details and private instructions. Use up to 300 characters.</span>
    </label> : null}
    <BareButton quiet onClick={() => void download()}
      disabled={busy || (kind === "task" && (!sentence.trim() || sentence.length > 300))}
      helper={kind === "task" ? "Saves the job ID and this wording in a private JSON file. The original job stays as written."
        : "Saves only the job ID and a stop signal. Use this to put an earlier copy on hold."}>
      {kind === "task" ? "Download task" : "Download stop notice"}
    </BareButton>
    {error ? <BareNotice role="alert">{error}</BareNotice> : null}
  </>;
}
