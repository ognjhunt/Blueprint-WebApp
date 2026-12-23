import { useState, type FormEvent } from "react";
import { Plus, Copy, Check } from "lucide-react";
import { observations, researchOrigins, type ResearchDeskData } from "@/lib/researchDesk";
import { jobKindLabel } from "@/lib/jobDetailKinds";

const categories = (Object.keys(observations) as Array<keyof typeof observations>).filter(k => observations[k].length);
type Groups = ResearchDeskData["groups"];
function researchPrompt(groups: Groups) {
  const active = categories.filter(k => groups.some(g => g.kind === k && g.requests > 0));
  return [
    "Search the public web for recent robot demonstrations or customer trials. Look beyond familiar suppliers. Check original sources, including company announcements, technical reports and official videos. No outreach.",
    "Find evidence for these tasks. Use the exact category code at the start of each line.",
    ...(active.length ? active : categories).map(k => k + " — " + observations[k].map(o => o[1]).join(" or ")),
    "Return only a JSON array with up to 20 objects. Use exactly five string fields per object.",
    "company (company name only), kind (category code), published (YYYY-MM-DD, within the last 90 days), url (direct public HTTPS source without tracking tags), summary (12–500 characters on what was shown, human help, limitations and what remains unproven).",
    "Use one line per summary with no links or contact details. Omit undated or unverified claims. Never invent sources, dates or results. Return [] if nothing qualifies."
  ].join("\n");
}

function parseRows(raw: string): unknown[] | undefined {
  try {
    const data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
    if (Array.isArray(data)) return data;
  } catch { /* Keep the paste editable. */ }
}

type Props = {
  groups: Groups;
  busy: boolean;
  save: (body: object) => Promise<boolean>;
};
export function ResearchImport({groups, busy, save}: Props) {
  const [open, toggle] = useState(false);
  const [batch, change] = useState(false);
  const [raw, paste] = useState("");
  const [copy, status] = useState<"idle" | "copied" | "manual">("idle");
  const prompt = researchPrompt(groups);
  const rows = parseRows(raw);
  const ready = rows && rows.length > 0 && rows.length <= 20;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const {origin, ...row} = Object.fromEntries(new FormData(form));
    if (await save({origin, rows:batch ? rows : [row]})) {
      form.reset();
      paste("");
      toggle(false);
      status("idle");
    }
  }
  return <div className="rd-add">
    <div className="rd-line">
      <div><strong>Research from outside the watch</strong><small>Add a public source or paste results from Codex or Claude Code.</small></div>
      <button type="button" aria-expanded={open} disabled={busy} className="rd-light" onClick={() => toggle(!open)}>
        {!open && <Plus size={15} />}{open ? "Close" : "Add research"}
      </button>
    </div>
    {open && <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="rd-line">
          <div className="rd-switch">
            <button type="button" aria-pressed={!batch} onClick={() => change(false)}>One source</button>
            <button type="button" aria-pressed={batch} onClick={() => change(true)}>Paste JSON</button>
          </div>
          <button type="button" className="rd-link" onClick={async () => {
            try { await navigator.clipboard.writeText(prompt); status("copied"); }
            catch { status("manual"); }
          }}>{copy === "copied" ? <Check size={15}/> : <Copy size={15}/>}{copy === "copied" ? "Prompt copied" : "Copy research prompt"}</button>
        </div>
        {copy === "manual" && <label>Copy this prompt<textarea readOnly rows={6} value={prompt} onFocus={e=>e.target.select()} /></label>}
        <small>The prompt uses job categories only. Keep customer details and private links out of your research.</small>
        <label>Research by<select name="origin">{researchOrigins.map(o => <option key={o}>{o}</option>)}</select></label>
        <fieldset hidden={!batch} disabled={!batch}>
          <label>Findings in JSON<textarea value={raw} onChange={e=>paste(e.target.value)} rows={7} maxLength={60000}
            placeholder='[{"company":"…","kind":"packing_kitting","published":"YYYY-MM-DD","url":"https://…","summary":"…"}]' required={batch} spellCheck={false} /></label>
          <small aria-live="polite">{!raw ? "Paste the array from the research prompt. Up to 20 sources per batch." :
            !rows ? "Paste a valid JSON array." : !ready ? "Include 1 to 20 sources." : rows.length + (rows.length===1 ? " source to check" : " sources to check")}</small>
        </fieldset>
        <fieldset hidden={batch} disabled={batch}>
          <div className="rd-pair">
            <label>Company<input name="company" required={!batch} minLength={2} maxLength={80} /></label>
            <label>Job category<select name="kind" defaultValue="" required={!batch}><option value="" disabled>Choose a job</option>
              {categories.map(k => <option key={k} value={k}>{jobKindLabel(k)}</option>)}</select></label>
          </div>
          <label>Public source<input name="url" type="url" placeholder="https://" maxLength={800} required={!batch} /></label>
          <label>Publication date<input name="published" type="date" required={!batch} max={new Date().toISOString().slice(0,10)} /></label>
          <label>What did the robot do?<textarea name="summary" rows={3} required={!batch} minLength={12} maxLength={500}
            placeholder="Include human help and anything the demonstration didn’t prove." /></label>
        </fieldset>
        <small>Use sources from the last 90 days. Saving adds them to Needs review. No email goes out.</small>
        <button type="submit" disabled={batch && !ready}>Save for review</button>
      </fieldset>
    </form>}
  </div>;
}
