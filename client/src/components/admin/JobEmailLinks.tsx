import { Fragment, useEffect, useState, type FormEvent } from "react";
import { Check, RotateCw, Trash2 } from "lucide-react";
import type { useStaffRecords } from "./useStaffRecords";
import { LINK_STEPS, type LinkRow, type LinkStep } from "@/lib/linkActivityContract";
import { checkEmail } from "@/lib/emailAddress";
import { safeAdviceText } from "@/lib/jobAdvice";

type Request = { label: string; recipients: string[]; destination: "home" | "post"; suggestion?: string };
type Post = ReturnType<typeof useStaffRecords>;

export function JobEmailLinks({ post: send }: { post: Post }) {
  const [busy, setBusy] = useState(false);
  const [post, setPost] = useState(false);
  const [opened, setOpened] = useState(false);
  const [result, setResult] = useState<{ recipients: string[]; links: string[] }>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [made, setMade] = useState(0);

  function reset() {
    setResult(undefined);
    setError("");
    setCopied("");
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    reset();
    const form = new FormData(event.currentTarget);
    const label = String(form.get("label")).trim();
    const recipients = String(form.get("recipients")).trim().toLowerCase().split(/[,;\s]+/).filter(Boolean);
    const suggestion = String(form.get("suggestion") || "").trim() || undefined;
    if (!label || !recipients.length || recipients.length > 25 || new Set(recipients).size !== recipients.length ||
        recipients.some(value => !checkEmail(value).ok)) {
      return setError("Enter a message label and 1 to 25 distinct email addresses.");
    }
    if (suggestion && !safeAdviceText(suggestion)) return setError("Use a short job description without contact details.");
    setBusy(true);
    try {
      const { links } = await send("check-links", { label, recipients, destination: post ? "post" : "home", suggestion });
      if (links.length !== recipients.length) throw new Error();
      setResult({ recipients, links });
      setMade(count => count + 1);
    } catch { setError("Couldn’t create links. Check the details and your staff access, then try again."); }
    finally { setBusy(false); }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("Copied.");
    } catch { setCopied("Select the link and copy it manually."); }
  }

  return <details className="activity-request link-panel" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary><span>Outreach links</span></summary>
    {opened && <LinkList key={made} post={send} />}
    <h3>Create links</h3>
    <p>Create one link per recipient for each email. This saves the recipient and message label privately for one year. Nothing is sent.</p>
    <form className="bare-group" autoComplete="off" onSubmit={generate} onChange={reset}>
      <label>Message label<input className="bare-input" name="label" placeholder="Ohio shops · First email" required maxLength={120} disabled={busy} /></label>
      <label>Recipients (one per line, up to 25)
        <textarea className="bare-input" name="recipients" required rows={3} disabled={busy} spellCheck={false} />
      </label>
      <label>Open on
        <select className="bare-input" disabled={busy} onChange={event => setPost(event.target.value === "post")}>
          <option value="home">Homepage</option><option value="post">Job form</option>
        </select>
      </label>
      {post && <label>Suggested job (optional)
        <input className="bare-input" name="suggestion" minLength={8} maxLength={1000} disabled={busy} />
        <small>Visible in the link. Leave out private details.</small>
      </label>}
      <button type="submit" className="bare-quiet-button" disabled={busy}>{busy ? "Creating…" : "Create links"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div className="bare-group">
      <p>Use each link only in the email for its listed recipient. A forwarded link still points to the original recipient.</p>
      {result.links.length > 1 && <button type="button" className="bare-quiet-button" onClick={() => void copy(result.links.join("\n"))}>Copy links in recipient order</button>}
      {result.links.map((link, index) => <div key={link} style={{ overflowWrap: "anywhere" }}>
        <label>{result.recipients[index]}<input readOnly className="bare-input" value={link} onFocus={event => event.currentTarget.select()} /></label>
        <button type="button" className="bare-quiet-button" onClick={() => void copy(link)}>Copy link</button>
      </div>)}
      {copied && <p role="status">{copied}</p>}
    </div>}
  </details>;
}

// The columns the owner chose (2026-12-28). "Left" is never claimed: only what was seen, and when.
const NAMES: Record<LinkStep, string> = { opened: "Opened", typed: "Typed", pressed: "Pressed", result: "Saw a result", joined: "Signed up" };
// An open from a hosting network with nothing after it is as likely a mail scanner as a person.
const scanner = (row: LinkRow) => !!row.cloudOpen && !row.typed && !row.pressed && !row.result && !row.joined;
const seen = (row: LinkRow, step: LinkStep) => !!row[step] && !(step === "opened" && scanner(row));
const when = (at: number) => new Date(at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

type Links = { rows: LinkRow[]; next: { id: string; createdAt: number } | null; on: boolean };

/** One row a link, under its message, whose own row holds the totals. On a phone each link is a block (`jobDashboard.css`), so the roles are written out. */
function LinkList({ post }: { post: Post }) {
  const [list, setList] = useState<Links>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { void load(); }, []);

  async function load(cursor?: Links["next"]) {
    setBusy(true);
    setError("");
    try {
      const page: Links = await post("links", cursor ? { cursor } : {});
      setList(current => cursor && current ? { ...page, rows: [...current.rows, ...page.rows] } : page);
    } catch { setError("Couldn’t load the links. Check your staff access and try again."); }
    finally { setBusy(false); }
  }

  async function remove(row: LinkRow) {
    if (!window.confirm(`Delete the link for ${row.recipient ?? "this recipient"}? A finished check will no longer show who it came from.`)) return;
    setBusy(true);
    setError("");
    try {
      await post("link-delete", { id: row.id });
      setList(current => current && { ...current, rows: current.rows.filter(item => item.id !== row.id) });
    } catch { setError("Couldn’t delete the link. Try again."); }
    finally { setBusy(false); }
  }

  const messages = [...new Set(list?.rows.map(row => row.label ?? "Unreadable"))];
  return <div className="link-list">
    <div className="activity-tools">
      <h3>Who used them</h3>
      <button type="button" title="Refresh list" aria-label="Refresh list" disabled={busy} onClick={() => void load()}><RotateCw size={16} /></button>
    </div>
    {list && !list.on && <p>Recording is off: website analytics is switched off.</p>}
    {busy && !list && <p role="status">Loading…</p>}
    {error && <p role="alert">{error}</p>}
    {list && !list.rows.length && <p>No links yet.</p>}
    {!!list?.rows.length && <>
      <div className="activity-table"><table className="link-table" role="table">
        <caption className="sr-only">Outreach links by message, newest first</caption>
        <thead role="rowgroup"><tr role="row">
          {["Recipient", ...LINK_STEPS.map(step => NAMES[step]), "Last used"].map(name => <th key={name} scope="col" role="columnheader">{name}</th>)}
          <th scope="col" role="columnheader"><span className="sr-only">Delete</span></th>
        </tr></thead>
        <tbody role="rowgroup">{messages.map(label => {
          const rows = list.rows.filter(row => (row.label ?? "Unreadable") === label);
          return <Fragment key={label}>
            <tr role="row" className="link-message">
              <th scope="row" role="rowheader">{label}<small>{rows.length} {rows.length === 1 ? "link" : "links"}</small></th>
              {LINK_STEPS.map(step => <td key={step} role="cell" data-label={NAMES[step]}>{rows.filter(row => seen(row, step)).length}</td>)}
              <td role="cell" /><td role="cell" />
            </tr>
            {rows.map(row => {
              // Our own test shows only while the recipient has done nothing, and is never in the totals.
              const ours = row.opened ? undefined : row.ours;
              const times = ours ?? row;
              return <tr key={row.id} role="row" className={ours ? "link-ours" : undefined}>
                <th scope="row" role="rowheader">{row.recipient ?? "Unreadable"}
                  {ours ? <small>Our own test</small> : scanner(row) ? <small>Opened, maybe by an email scanner</small>
                    : !row.opened && <small>Nothing seen yet</small>}</th>
                {LINK_STEPS.map(step => {
                  const done = ours ? !!ours[step] : seen(row, step);
                  return <td key={step} role="cell" data-label={NAMES[step]} className={done ? "link-done" : undefined}>
                    {done ? <Check size={18} role="img" aria-label="Yes" /> : <span aria-hidden="true">–</span>}</td>;
                })}
                <td role="cell" className="link-when">{times.lastAt ? when(times.lastAt) : ""}</td>
                <td role="cell"><button type="button" className="link-delete" disabled={busy} title="Delete link"
                  aria-label={`Delete the link for ${row.recipient ?? "this recipient"}`} onClick={() => void remove(row)}><Trash2 size={16} /></button></td>
              </tr>;
            })}
          </Fragment>;
        })}</tbody>
      </table></div>
      {list.next && <button type="button" className="bare-quiet-button" disabled={busy} onClick={() => void load(list.next)}>Show older links</button>}
      {list.next && <p className="activity-hint">Totals count the links listed here.</p>}
      <p className="activity-hint">“Nothing seen yet” doesn’t mean the link wasn’t opened. The person may have turned tracking off. A forwarded link shows its first recipient. Your own visits show as “Our own test” and are never counted.</p>
    </>}
  </div>;
}
