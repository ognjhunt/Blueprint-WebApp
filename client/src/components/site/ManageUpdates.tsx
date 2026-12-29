import { useState, type FormEvent } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import { US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import { BARRIERS, type Criterion } from "@/lib/taskUpdates";
import { detailLines, formatLimit, type MatchDetails } from "@/lib/matchDetails";

type Waitlisted = { waitlisted: true; managed?: boolean; verified: false; until: number; progress?: string; roundup?: string };
type Saved = Waitlisted | { waitlisted?: false; details?: MatchDetails; progress?: string; roundup?: string; kind: OfferJobType; task: string; state?: string; city?: string; criterion?: Criterion; verified: boolean; until?: number; unreadable?: boolean };

// The stop code is typed or pasted and kept in memory only: never read from or written to the address.
async function api(action: "saved" | "stop-progress" | "stop" | "stop-roundup" | "manage-link", token: string) {
  return fetch(`/api/task-updates/${action}`, {
    method: "POST", referrerPolicy: "no-referrer", cache: "no-store",
    headers: await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true })),
    body: JSON.stringify({ token }),
  });
}

/** What the customer asked to hear about, in their words. */
export function savedCondition(c: Criterion): string {
  if (c.barrier === "price") {
    return [
      c.maximum && `${BARRIERS.price} · up to ${formatLimit(c.maximum.value)} ${c.maximum.unit === "usd_item" ? "a completed item" : "a robot-hour"}`,
      c.minimum && `At least ${c.minimum.value} good units an hour`,
      c.setupMaximum && `Setup up to ${formatLimit(c.setupMaximum)}`,
    ].filter(Boolean).join(" · ") || BARRIERS.price;
  }
  if (c.barrier === "pace" && c.minimum) return `At least ${c.minimum.value} good units an hour`;
  if (c.barrier === "step" && c.step) return `Proof it handles this step · ${c.step}`;
  return BARRIERS[c.barrier];
}

const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

export function ManageUpdates() {
  const [token, setToken] = useState("");
  const [saved, setSaved] = useState<Saved>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function show(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const code = String(new FormData(event.currentTarget).get("token") ?? "").trim();
    setBusy(true);
    setMessage("");
    try {
      const response = await api("saved", code);
      if (response.status === 404 || response.status === 400) return setMessage("Check the stop code in your email.");
      if (!response.ok) throw new Error();
      setSaved(await response.json());
      setToken(code);
    } catch { setMessage("Please try again."); }
    finally { setBusy(false); }
  }

  async function sendEditLink() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await api("manage-link", token);
      if (response.status === 503 && (await response.json()).mailPaused) {
        setMessage("Email is paused. You can still stop updates or delete this request here.");
        return;
      }
      if (response.status !== 202 || (await response.json())?.ok !== true) throw new Error();
      setMessage("Check the inbox you used to sign up. If a new edit link is available, we’ll email it there. It expires in 24 hours.");
    } catch { setMessage("We couldn’t request a new link. Please try again."); }
    finally { setBusy(false); }
  }

  async function remove(onlyRoundup = false, progress = false) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await api(progress ? "stop-progress" : onlyRoundup ? "stop-roundup" : "stop", token);
      if (response.status === 400) return setMessage("Check the stop code in your email.");
      if (!response.ok) throw new Error();
      if (progress && saved) {
        setSaved({ ...saved, progress: undefined });
        setMessage("Progress updates stopped for this job. Match alerts are still on.");
        return;
      }
      if (onlyRoundup && saved) {
        setSaved({ ...saved, roundup: undefined });
        setMessage("Monthly roundup stopped for this email. Job alerts are still on.");
        return;
      }
      setDone(true);
      setSaved(undefined);
      setToken("");
    } catch { setMessage("Please try again."); }
    finally { setBusy(false); }
  }

  if (done) return <section className="dj-updates" aria-labelledby="manage-updates-title">
    <h1 id="manage-updates-title">Your saved request</h1>
    <p role="status">Updates stopped and request deleted.</p>
    <a className="bare-inline-link" href="/post">Check a job</a>
  </section>;

  if (!saved) return <form className="dj-updates" method="post" autoComplete="off" onSubmit={show} aria-labelledby="manage-updates-title">
    <h1 id="manage-updates-title">Your saved request</h1>
    <label>Stop code from your email<input required name="token" className="bare-input" autoComplete="off" disabled={busy} /></label>
    <button className="dj-chip dj-chip-solid" type="submit" disabled={busy}>Show my saved request</button>
    <p role="status">{message}</p>
  </form>;

  return <section className="dj-updates" aria-labelledby="manage-updates-title">
    <h1 id="manage-updates-title">Your saved request</h1>
    {saved.waitlisted ? <p>Saved until {day(saved.until)}</p> : <>
      {saved.unreadable ? <p>We can’t open what you saved right now. You can still stop updates and delete it.</p> : <>
        <p><strong>{jobKindLabel(saved.kind)}</strong></p>
        <p style={{ whiteSpace: "pre-wrap" }}>{saved.task}</p>
      </>}
      {(saved.city || saved.state) && <p>Where · {[saved.city, saved.state && (US_STATE_NAMES[saved.state] ?? saved.state)].filter(Boolean).join(", ")}</p>}
      {saved.criterion && <p>{savedCondition(saved.criterion)}</p>}
      {saved.details && <details>
        <summary>Matching details</summary>
        {detailLines(saved.details).map(([label, answer]) => <p key={label}>{label} · {answer}</p>)}
      </details>}
      {!saved.unreadable && <p>{saved.verified && saved.until ? `Saved until ${day(saved.until)}` : "Not verified yet"}</p>}
    </>}
    {(saved.waitlisted && !saved.managed || (saved.verified && saved.until && !saved.unreadable)) &&
      <button type="button" className="dj-skip" disabled={busy} onClick={() => void sendEditLink()}>Email me a new edit link</button>}
    {saved.progress && <button type="button" className="dj-skip" disabled={busy} onClick={() => void remove(false, true)}>Stop progress updates for this job</button>}
    {saved.roundup && <button type="button" className="dj-skip" disabled={busy} onClick={() => void remove(true)}>Stop the monthly roundup</button>}
    {!saved.waitlisted && <p>A review link in one of our emails works for seven days. After that, check your job again. Your saved request stays until you delete it.</p>}
    <button className="dj-chip dj-chip-solid" type="button" disabled={busy} onClick={() => void remove()}>Stop updates and delete my request</button>
    <a className="dj-skip" href="/post">Keep my request</a>
    <p role="status">{message}</p>
  </section>;
}
