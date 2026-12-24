import { useState } from "react";
import { ArrowUpRight, ChevronRight, RefreshCw, Search, Mail, Handshake } from "lucide-react";
import { observations, stageLabels, steps, type ResearchDeskData, type Signal } from "@/lib/researchDesk";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { ResearchImport } from "./ResearchImport";
import "./researchDesk.css";

type Call = (action: string, params: object) => Promise<Response>;
type Draft = ResearchDeskData["drafts"][number];
type Preview = { draft: Draft; subject: string; html?: string; text: string; preview: string; mayHaveArrived?: boolean };
type Tab = "Evidence" | "Drafts" | "Meetings";
const tabs = [["Evidence", Search], ["Drafts", Mail], ["Meetings", Handshake]] as const;

function Source({ signal: s, busy, decide }: { signal: Signal; busy: boolean; decide: (data: object) => void }) {
  return <details className="rd-row">
    <summary><span><strong>{s.company}</strong><small>{s.kinds.map(jobKindLabel).join(" · ")} · {s.origin ?? "Weekly watch"}</small></span>
      <span className={s.decision ? "rd-ok" : "rd-review"}>{s.decision === "demo" ? "Demo" : s.decision ? "Trial" : "Needs review"}</span></summary>
    <div className="rd-body">
      <a href={s.url} target="_blank" rel="noreferrer">Read the source <ArrowUpRight size={15} /></a> · {new URL(s.url).hostname} · First seen {s.seen}
      <blockquote>{s.quote}</blockquote>
      <strong>Try to disprove it</strong>
      <ul>{s.challenges.map(c => <li key={c}>{c}</li>)}</ul>
      {s.decision ? <p>Reviewed {s.reviewed} · {s.kind && observations[s.kind][s.action!][1]}</p> :
        <form onSubmit={event => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const [kind, action] = String(f.get("observation")).split("/");
          decide({ id: s.id, decision: f.get("grade"), kind, action: Number(action), published: f.get("published"), verified: true });
        }}>
          <label>What does the source actually show?
            <select name="observation" required defaultValue="">
              <option value="" disabled>Choose a demonstrated step</option>
              {s.kinds.flatMap(k => observations[k].map((item, n) => <option key={k+n} value={k+"/"+n}>{item[1]}</option>))}
            </select>
          </label>
          <div className="rd-line">
            <label>Evidence<select name="grade"><option value="demo">Demonstration</option><option value="trial">Customer trial</option></select></label>
            <label>Source publication date<input name="published" type="date" max={s.seen} required defaultValue={s.published} readOnly={!!s.origin} /></label>
          </div>
          <label className="rd-check"><input type="checkbox" required />I verified the public link, date, action, human assistance and type of evidence against the original source.</label>
          <button type="submit" disabled={busy}>Approve for drafts</button>
        </form>}
      <button className="rd-link" disabled={busy} onClick={() => decide({ id:s.id, decision:"dismiss" })}>{s.decision ? "Withdraw evidence" : "Dismiss this change"}</button>
    </div>
  </details>;
}

export function ResearchDesk({call}: {call: Call}) {
  const [board, show] = useState<ResearchDeskData>();
  const [busy, lock] = useState(false);
  const [message, say] = useState("");
  const [tab, select] = useState<Tab>("Evidence");
  const [letter, preview] = useState<Preview>();
  async function save(body: object) {
    if (busy) return false;
    lock(true);
    say("");
    let saved = false;
    try {
      const response = await call("research-import", body);
      const result = await response.json();
      if (!response.ok) {
        const issue = result.error === "date" ? "Use publication dates within the last 90 days." :
          result.error === "full" ? "The research inbox is full." :
          result.error === "invalid" ? (result.row ? "Row " + result.row + ". " : "") + (result.field === "url"
            ? "Use a direct public HTTPS link without private parameters."
            : "Check " + (result.field ?? "the required fields") + ". Use plain text without contact details.") :
          "Check your staff access and try again.";
        say(issue);
        return false;
      }
      saved = true;
      const refresh = await call("research", {});
      if (!refresh.ok) throw new Error();
      show(await refresh.json());
      say(result.added + " added for review · " + result.duplicates + " duplicates skipped.");
      return true;
    } catch {
      say(saved ? "Saved. Refresh to see the new evidence." : "Couldn’t confirm the import. Refresh and check before retrying.");
      return saved;
    } finally { lock(false); }
  }
  async function run(action = "research", args: object = {}, draft?: Draft) {
    if (busy) return;
    lock(true);
    preview(undefined);
    say("");
    try {
      const result = await call(action, args);
      if (result.status === 503 && (await result.json().catch(() => null))?.error === "mail_off") {
        say("Private email is off, so nothing was sent. The test inbox is on or email isn’t set up.");
        return;
      }
      if (!result.ok) throw new Error();
      if (draft) { preview({ ...await result.json(), draft }); return; }
      const refresh = action === "research" ? result : await call("research", {});
      if (!refresh.ok) throw new Error();
      show(await refresh.json());
      if (action !== "research") say(action === "research-approve" ? "One approval recorded. Check delivery before retrying." : "Review saved.");
    } catch {
      show(undefined);
      say("Couldn’t confirm the result. Refresh to check the evidence, permissions and delivery status.");
    } finally { lock(false); }
  }
  return <section className="rd" data-measure-ignore="" aria-label="Weekly research">
    <div className="rd-line">
      <div><h3>Weekly research</h3><small>{board?.week ? "Week of " + board.week + " · " + board.checked + " sources read · " + board.first + " first readings" :
        board ? "Waiting for the first source reading" : "Review new evidence, draft updates and track meetings."}</small></div>
      <button type="button" className={board ? "rd-light" : ""} disabled={busy} onClick={() => void run()}>
        {board && <RefreshCw size={14} />}{busy ? "Checking…" : board ? "Refresh" : "Open research"}
      </button>
    </div>
    <div role="status">{message}</div>
    {board && <>
      {board.failures.length > 0 && <details><summary>Couldn’t read {board.failures.length} sources. Their drafts are on hold.</summary>
        {board.failures.map(url => <p key={url}>{url}</p>)}</details>}
      <div className="rd-stats">
        {([["facilities","Qualified facilities"],["returns","Reopened requests"],["progress","Progress updates"],["requested","Meeting requests"]] as const)
          .map(([key,label]) => <div key={key}><strong>{board.metrics[key]}</strong>{label}</div>)}
      </div>
      <div className="rd-grid">
        <div>
          <div className="rd-tabs">{tabs.map(([name, Icon]) => <button key={name} aria-pressed={tab===name}
            disabled={busy} onClick={() => { select(name); preview(undefined); say(""); }}>
            <Icon size={16}/>{name}</button>)}</div>
          {tab === "Evidence" && <>
            <ResearchImport busy={busy} groups={board.groups} save={save} />
            {board.signals.length === 0 && <p>No new evidence to review. First readings set the baseline.</p>}
            {board.signals.map(s => <Source key={s.id} signal={s} busy={busy} decide={body => void run("ruling",body)} />)}
          </>}
          {tab === "Drafts" && <>
            <p className="rd-hint">{board.delivery === "live" ? "Approve each email individually." : board.delivery === "sandbox" ? "Local test inbox only. External delivery is off." : "Preview only. Delivery is off."}</p>
            {letter ? <div className="rd-letter">
              <button type="button" className="rd-link" onClick={() => preview(undefined)}>← All drafts</button>
              {letter.draft.context && <div className="rd-context"><strong>Private request · staff only</strong><p>{letter.draft.context}</p></div>}
              {letter.html ? <>
                <iframe title="Customer email preview" sandbox="allow-same-origin" referrerPolicy="no-referrer" srcDoc={letter.html} />
                <details><summary>Plain text and source links</summary><div style={{whiteSpace:"pre-line"}}>{letter.text}</div></details>
              </> : <><h3>{letter.subject}</h3><div style={{whiteSpace:"pre-line"}}>{letter.text}</div></>}
              {letter.mayHaveArrived && <p><strong>An earlier try to send this may have reached them.</strong></p>}
              <small>Private links and unsubscribe instructions are added at delivery.</small>
              {board.delivery !== "off" && <form onSubmit={e => {
                e.preventDefault();
                void run("research-approve", { id: letter.draft.id, choice: letter.draft.choice, preview: letter.preview, reviewed:true });
              }}>
                <label className="rd-check"><input type="checkbox" required />I checked the evidence, relevance and limitations in this email.</label>
                <button disabled={busy}>{board.delivery === "sandbox" ? "Save to test inbox" : "Approve and send one email"}</button>
              </form>}
            </div> : board.drafts.length === 0 ? <p>No eligible drafts right now. Check consent, dates and the last update.</p> :
              board.drafts.map((d,i) => <button className="rd-item" key={i} disabled={busy}
                onClick={() => void run("research-preview",{id:d.id,choice:d.choice},d)}>
                <span><strong>{d.label}</strong><small>{d.reason}</small></span><ChevronRight size={18} /></button>)}
          </>}
          {tab === "Meetings" && <>
            <p>Record confirmed milestones only. Nothing here contacts a provider or shares a customer’s details.</p>
            {board.cases.length === 0 && <p>No meeting requests yet.</p>}
            {board.cases.map(c => {
              const next = steps[steps.indexOf(c.stage)+1];
              return <div key={c.version} className="rd-body"><strong>{c.company} · {stageLabels[c.stage]}</strong><small>Reply reference {c.reference}</small><p>{c.task}</p>
                {next && <form onSubmit={e => {
                  e.preventDefault();
                  void run("milestone",{id:c.id,version:c.version,stage:next,confirmed:true});
                }}><label className="rd-check"><input type="checkbox" required />I have independent confirmation of this step.</label>
                  <button disabled={busy}>Record “{stageLabels[next]}”</button></form>}
              </div>;
            })}
          </>}
        </div>
        <aside>
          <h4>Jobs to research</h4>
          {board.groups.length === 0 && <p>No active requests.</p>}
          {board.groups.map(g => <div className="rd-group" key={g.kind}><strong>{jobKindLabel(g.kind)}</strong>
            <small>{g.requests} {g.requests === 1 ? "request" : "requests"} · {g.opted} opted into progress updates</small>
            <small>{g.barriers.join(" · ") || "No condition specified"}</small>
            {!g.sources && <small>Needs a source</small>}
          </div>)}
          <h4>Monthly roundup</h4>
          <small>{board.issue.join(" · ") || "No reviewed stories for this issue yet."}</small>
          <h4>Active request history</h4>
          <small>{board.metrics.roundup} roundups · {board.metrics.matches} match alerts</small>
          {steps.slice(1).map(step => <small key={step}>{stageLabels[step]} · {board.metrics[step]}</small>)}
        </aside>
      </div>
    </>}
  </section>;
}
