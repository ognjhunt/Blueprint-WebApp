import { useEffect, useState } from "react";
import type { FleetReport, FleetStation } from "@/lib/fleet";

function Shift({ report: r }: { report: FleetReport }) {
  const review = Object.entries(r.checks ?? {}).filter(([, ok]) => !ok).map(([name]) => name);
  const causes = Object.entries(r.causes).map(([name, n]) => `${name} ${n}`).join(", ");
  return <div className="fleet-shift">
    <strong>{r.day} · {r.hours}</strong>
    <p>{r.delivered} delivered · {r.failed} failed · {r.pending} pending · {(60 * r.delivered / r.minutes).toFixed(1)} delivered/hr</p>
    {causes && <p>Failures by cause · {causes}</p>}
    <p>{r.operations ? `${Math.floor(r.operations.seconds / 60)}m ${r.operations.seconds % 60}s downtime · ${r.operations.fault} faults · ${r.operations.intervention} interventions` : "No operations log for this shift"}</p>
    <p>{r.checked ? `Setup on ${new Date(r.checked).toLocaleString()} · ${review.length ? "Review " + review.join(", ") : "All four checks passed"}` : "No setup check reported"}</p>
  </div>;
}

export function SiteFleet({ token }: { token: string }) {
  const [stations, setStations] = useState<FleetStation[]>([]);
  const [name, setName] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  async function request(body: object) {
    const response = await fetch("/api/fleet/stations", { method: "POST", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(body) });
    if (response.status === 409) throw new Error("That station is connected. Choose another name.");
    if (response.status === 403) throw new Error("Request a fresh fleet link from Sign in.");
    if (!response.ok) throw new Error("Could not update your fleet. Try again.");
    return response.status === 204 ? null : response.json();
  }
  async function update(action?: object) {
    setBusy(true); setError("");
    try {
      if (action) {
        const added = await request(action);
        setSecret(added?.token ?? "");
        setName(""); setConfirm("");
      }
      setStations((await request({ action: "list" })).stations);
    } catch (e) { setError(e instanceof Error ? e.message : "Try again."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void update(); }, []);
  return <section className="site-fleet">
    <p>See the last 30 completed shifts from each station. Counts are attempts, and rates use scheduled hours.</p>
    {secret ? <div className="fleet-connect">
      <strong>Connect Fullshift Station</strong>
      <p>Save this upload key now. It appears only once. Keep it out of chat.</p>
      <label>FLEET_TOKEN<input readOnly value={secret} onFocus={e => e.target.select()} /></label>
      <label>FLEET_URL<input readOnly value={window.location.origin + "/api/fleet"} onFocus={e => e.target.select()} /></label>
      <p>Set both on the station computer. Run <code>./fullshift fleet watch JOB YYYY-MM-DD 08:00-16:00</code> with your job name, first date and local hours.</p>
      <button className="ms-button" onClick={() => setSecret("")}>Done</button>
    </div> : <form onSubmit={e => { e.preventDefault(); void update({ action: "add", name }); }}>
      <label>Station and job<input required maxLength={80} placeholder="Bench 1 · Packing" value={name} onChange={e => setName(e.target.value)} /></label>
      <button className="ms-button" disabled={busy || !name.trim()}>Add station</button>
    </form>}
    <p>Use one connection per station and job. Station sends totals and setup checks. Photos and order IDs stay out of fleet reports.</p>
    {error && <p role="alert">{error}</p>}
    <button className="bare-link" disabled={busy} onClick={() => void update()}>{busy ? "Loading…" : "Refresh shifts"}</button>
    {stations.map(s => <article key={s.id}>
      <div className="your-jobs-head"><h2>{s.name}</h2>
        {!s.connected ? <button className="bare-link" disabled={busy || !!secret} onClick={() => void update({ action: "add", name: s.name })}>Reconnect</button>
          : confirm === s.id ? <div><button className="bare-link" disabled={busy} onClick={() => void update({ action: "disconnect", id: s.id })}>Stop uploads and keep history</button>{" "}
            <button className="bare-link" onClick={() => setConfirm("")}>Cancel</button></div>
          : <button className="bare-link" disabled={busy || !!secret} onClick={() => setConfirm(s.id)}>Disconnect</button>}
      </div>
      {!s.connected && <p>Disconnected</p>}
      {s.reports.length ? <Shift report={s.reports[0]} /> : <p>No completed shifts received yet.</p>}
      {s.reports.length > 1 && <details><summary>Earlier shifts ({s.reports.length - 1})</summary>
        {s.reports.slice(1).map(r => <Shift key={r.day + r.hours} report={r} />)}</details>}
    </article>)}
  </section>;
}
