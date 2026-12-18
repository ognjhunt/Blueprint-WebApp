import { useState, type FormEvent } from "react";
import { checkEmail } from "@/lib/emailAddress";
import { safeAdviceText } from "@/lib/jobAdvice";

type Request = { label: string; recipients: string[]; destination: "home" | "post"; suggestion?: string };

export function JobEmailLinks({ create }: { create: (input: Request) => Promise<{ links: string[] }> }) {
  const [busy, setBusy] = useState(false);
  const [post, setPost] = useState(false);
  const [result, setResult] = useState<{ recipients: string[]; links: string[] }>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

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
      const { links } = await create({ label, recipients, destination: post ? "post" : "home", suggestion });
      if (links.length !== recipients.length) throw new Error();
      setResult({ recipients, links });
    } catch { setError("Couldn’t create links. Check the details and your staff access, then try again."); }
    finally { setBusy(false); }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("Copied.");
    } catch { setCopied("Select the link and copy it manually."); }
  }

  return <details className="bare-group">
    <summary>Create outreach links</summary>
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
