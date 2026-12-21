import { useEffect, useState } from "react";
import { FleetTable, siteOf, type Row } from "./FleetTable";

type Station = Pick<Row, "name" | "live" | "received" | "pairing"> & {
  id: string; connected: boolean; reports: Row["history"];
};

export function SiteFleet({ token }: { token: string }) {
  const [data, setData] = useState<{ stations: Station[]; now: number }>();
  const [filter, select] = useState("");
  const [pair, setPair] = useState<{ name: string; code: string; until: number }>();
  const [busy, working] = useState(false);
  const [error, warn] = useState("");
  const [lost, setLost] = useState(false);
  const [expired, setExpired] = useState(false);
  const [revision, refresh] = useState(0);

  async function request(body: object) {
    return fetch("/api/fleet/stations", { method: "POST", referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  }

  useEffect(() => {
    let active = true;
    let timer: number;
    async function read() {
      try {
        const response = await request({ action: "list" });
        if (!active) return;
        if (response.status === 403) { active = false; setExpired(true); return; }
        if (!response.ok) throw Error();
        const next = await response.json();
        if (active) { setData(next); setLost(false); }
      } catch { if (active) setLost(true); }
      finally { if (active) timer = window.setTimeout(read, pair ? 3000 : 15000); }
    }
    void read();
    return () => { active = false; clearTimeout(timer); };
  }, [token, revision, pair]);

  async function change(name: string, add: boolean) {
    working(true); warn("");
    try {
      const action = add ? {action:"add",name} : {action:"disconnect",id:data?.stations.find(s => s.name === name)?.id};
      const response = await request(action);
      if (response.status === 403) { setExpired(true); return; }
      if (response.status === 409) { warn("That station is connected. Choose another name."); return; }
      if (!response.ok) throw Error();
      if (add) {
        const {code} = await response.json();
        setPair({name, code, until: Date.now()+600000});
        select(siteOf(name));
      } else setPair(undefined);
      refresh(n => n + 1);
    } catch { warn("Could not update your fleet. Try again."); }
    finally { working(false); }
  }

  const rows = (data?.stations ?? []).map(s => ({...s, active:s.connected, history:s.reports}));
  const linked = pair && rows.some(r=>r.name===pair.name && r.active);
  if (expired) return <a className="bare-link" href="/sign-in?fleet=1">Sign in again to see your fleet</a>;
  return <section className="site-fleet">
    {pair ? <div className="fleet-connect">
      {linked ? <strong role="status">{pair.name} connected</strong>
        : Date.now() >= pair.until ? <button className="ms-button" disabled={busy} onClick={()=>void change(pair.name,true)}>Get a fresh code</button>
        : <>
          <strong>Connect {pair.name}</strong>
          <p>On the station computer, open the Fullshift Station folder and run <code>./fullshift connect</code> (Windows <code>python fullshift connect</code>).</p>
          <label>Paste this code when prompted<input readOnly value={pair.code} onFocus={e=>e.target.select()}/></label>
          <p>Use once within 10 minutes. Keep this code private. Leave reporting open or restart with <code>./fullshift sync</code>.</p>
        </>}
      <button className="ms-button" onClick={()=>setPair(undefined)}>Done</button>
    </div> : <form onSubmit={e=>{
        e.preventDefault();
        const form=new FormData(e.currentTarget);
        const parts=["site","station"].map(k=>String(form.get(k)).trim());
        if(parts.some(x=>!x || x.includes("/"))) return warn("Enter both names without slashes.");
        void change(parts.join(" / "),true);
      }}>
      <label>Site<input name="site" required maxLength={60} defaultValue={filter} placeholder="Austin" /></label>
      <label>Station<input name="station" required maxLength={60} placeholder="Packing 01" /></label>
      <button className="ms-button" disabled={busy || !data || lost}>Add station</button>
    </form>}
    <p>Updates every minute. Fullshift receives totals and status. Photos and order IDs stay out of reports.</p>
    {error&&<p role="alert">{error}</p>}
    <FleetTable rows={rows} now={data?.now??0} lost={lost} busy={busy||!!pair||lost} change={change}
      filter={filter} select={select} loading={!data}/>
  </section>;
}
