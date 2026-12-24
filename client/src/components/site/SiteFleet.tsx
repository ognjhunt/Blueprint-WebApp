import { useEffect, useState } from "react";
import { FleetCamera } from "./FleetCamera";
import { StationWatch } from "./StationWatch";
import { cameraHeld } from "@/lib/fleetCamera";
import { holdUnfinished, rowNeed, stationNeed } from "@/lib/stationNeed";
import { FleetBar, FleetTable, siteOf, type Row } from "./FleetTable";

type Station = Pick<Row, "name" | "role" | "live" | "received" | "pairing" | "camera" | "watch"> & {
  alerts?: boolean; id: string; connected: boolean; reports: Row["history"];
};

/** Beside a watch report, which covers the cameras too, a camera report counts only if it shows a hold. An old one has no
 * card of its own, but the hold is not over (`holdUnfinished`). */
function besideWatch(s: Station, now: number): Station & Pick<Row, "oldHold"> {
  if (!s.watch || !s.camera) return s;
  const held = cameraHeld(s.camera), old = now*1000-s.camera.at >= 180000;
  return held && !old ? s : {...s, camera:undefined, oldHold:held ? s.camera.at : undefined};
}

/** More calm cards than this fold into one line. */
const CALM_CARDS = 3;
function calmLine(tones: string[], lost: boolean) {
  const count = (tone: string) => tones.filter(t=>t===tone).length;
  const fine = count("quiet"), off = count("off"), dark = count("waiting");
  if (fine===tones.length) return fine+(lost ? " stations reported nothing wrong" : " stations report nothing wrong");
  return tones.length+" stations"+(fine ? " · "+fine+" with nothing wrong reported" : "")+(off ? " · "+off+" not in a shift" : "")
    +(dark ? " · "+dark+" with something not known" : "");
}

export function SiteFleet({ token }: { token: string }) {
  const [data, setData] = useState<{ stations: Station[]; members?: {id:string;email:string;role:string}[]; now: number }>();
  const [filter, select] = useState("");
  const [only, setOnly] = useState(false);
  const [unfolded, unfold] = useState(false);
  const [pair, setPair] = useState<{ name: string; id?:string; code: string; until: number }>();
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

  const linkedIn = (stations: Station[]) => !!pair && stations.some(s => (pair.id ? s.id === pair.id : !s.role && s.name === pair.name) && s.connected);

  useEffect(() => {
    let active = true;
    let timer: number;
    let linked = false, loaded = false;
    // Every 3 seconds only while a connect code is waiting to be used.
    const again = () => { if (active) timer = window.setTimeout(read, pair && !linked && Date.now() < pair.until ? 3000 : 15000); };
    async function read() {
      // A hidden page asks nothing; it catches up on the next turn after it is shown.
      if (loaded && document.hidden) return again();
      try {
        const response = await request({ action: "list" });
        if (!active) return;
        if (response.status === 403) { active = false; setExpired(true); return; }
        if (!response.ok) throw Error();
        const next = await response.json();
        if (active) { loaded = true; linked = linkedIn(next.stations); setData(next); setLost(false); }
      } catch { if (active) setLost(true); }
      finally { again(); }
    }
    void read();
    return () => { active = false; clearTimeout(timer); };
  }, [token, revision, pair]);

  async function change(name: string, add: boolean, id?:string) {
    working(true); warn("");
    try {
      const row = data?.stations.find(s=>s.id===id);
      const action = add ? (row?.role === "technician" ? {action:"repair",id} : {action:"add",name}) : {action:"disconnect",id};
      const response = await request(action);
      // A refused reconnect may only mean the access changed: the fresh list says whether the sign-in itself is over.
      const repair = action.action === "repair";
      if (response.status === 403 && !repair) { setExpired(true); return; }
      if (response.status === 403 || response.status === 409) {
        warn(response.status === 403 ? "Your access to that station has changed."
          : repair ? "That station is connected already." : "That station is connected. Choose another name.");
        setPair(undefined); refresh(n => n + 1); return;
      }
      if (!response.ok) throw Error();
      if (add) {
        const {code} = await response.json();
        setPair({name, id, code, until: Date.now()+600000});
        select(siteOf(name));
      } else setPair(undefined);
      refresh(n => n + 1);
    } catch { warn("Could not update your fleet. Try again."); }
    finally { working(false); }
  }

  async function access(id:string,email:string,role:string) {
    working(true); warn("");
    try {
      const res=await request({action:"access",id,email,role});
      if(!res.ok) throw Error();
      refresh(n=>n+1);
    } catch { warn("Could not change access. Check the address and station."); }
    finally { working(false); }
  }
  async function alerts(id:string,email?:string) {
    working(true); warn("");
    try {
      const res=await request({action:"alerts",id,enabled:email!==undefined,email});
      if (!res.ok) warn(res.status===403 ? "Use your own Fleet sign-in email and check station access." :
        "Could not change email alerts. Check your settings and try again.");
      refresh(n=>n+1);
    } catch {warn("Could not change email alerts. Check your connection.");}
    finally { working(false); }
  }
  const owned=data?.stations.filter(s=>!s.role)??[];
  const now = data?.now ?? 0;
  const rows = (data?.stations ?? []).map(s => besideWatch(s,now)).map(s => ({...s, active:s.connected, history:s.reports,
    live:s.live && (holdUnfinished(s,now) || s.camera && (s.camera.stage!=="clear" || now*1000-s.camera.at>=180000 || (s.received??0)*1000 < (s.camera.opened??0)))
      ? {...s.live,current:null} : s.live})).sort((a,b)=>rowNeed(b,now).rank-rowNeed(a,now).rank);
  const here = rows.filter(s => !filter || siteOf(s.name)===filter);
  // The switch lets go by itself once nothing needs anybody.
  const needing = here.filter(s => rowNeed(s,now).todo), shown = only && !lost && needing.length ? needing : here;
  const cards = shown.filter(s => s.watch || s.camera).map(s => ({...s, need:stationNeed(s,now)}));
  const calm = cards.filter(s => !s.need.todo), fold = calm.length > CALM_CARDS;
  // All cards stand in one list, folded or not: a form somebody is typing in stays when a station moves between the two.
  const card = (s: typeof cards[number]) => {
    const shared = {enabled:!!s.alerts,now,lost,busy:busy||lost};
    const email = (address?:string) => void alerts(s.id,address);
    return <div key={s.id} className="fleet-cards" hidden={fold && !unfolded && !s.need.todo}>
      {s.watch && <StationWatch {...shared} station={s} watch={s.watch} need={s.need} change={email}/>}
      {s.camera && <FleetCamera {...shared} name={s.name} camera={s.camera} change={s.watch ? undefined : email}/>}
    </div>;
  };
  const linked = linkedIn(data?.stations ?? []);
  // Whatever the filter shows, and in words that change only when somebody has something else to do.
  const news = rows.filter(s => s.watch || s.camera).flatMap(s => {
    const {status,todo} = stationNeed(s,now), worst = s.watch?.incidents[0];
    const said = [status, !!worst && worst.level!=="today" && worst.title, todo].filter(Boolean).join(". ");
    return todo ? s.name+": "+said+(todo.endsWith("?") ? "" : ".") : [];
  });
  if (pair && linked) news.push(pair.name+" connected");
  if (expired) return <a className="bare-link" href="/sign-in?fleet=1">Sign in again to see your fleet</a>;
  return <section className="site-fleet">
    {error&&<p role="alert">{error}</p>}
    <FleetBar rows={rows} now={now} lost={lost} filter={filter} select={select} only={shown!==here} setOnly={setOnly}/>
    {/* The one place that is read out by itself. A line that changes is a new line, so it is read whole, with its station. */}
    <div role="status" aria-atomic="false" className="sr-only">{[...new Set(news)].map(line=><p key={line}>{line}</p>)}</div>
    {!!cards.length && <div className="fleet-cards">{[
      ...cards.filter(s=>s.need.todo).map(card),
      fold && <details key="calm" open={unfolded} onToggle={e=>unfold(e.currentTarget.open)}><summary>{calmLine(calm.map(s=>s.need.tone),lost)}</summary></details>,
      ...calm.map(card),
    ]}</div>}
    {!pair && !rows.length && <p>First time? <a className="bare-link" href="https://github.com/ognjhunt/fullshift-station/blob/main/MONITOR.md" target="_blank" rel="noreferrer">Set up Station</a> on the robot computer before getting a code.</p>}
    <p>Updates every minute. Open a station for shift totals, AI costs and reliability when reported. Photos and order IDs stay private.</p>
    <FleetTable rows={shown} now={now} lost={lost} busy={busy||!!pair||lost} change={change} loading={!data}/>
    <details open={!rows.length || !!pair || undefined}>
      <summary>Connect a station</summary>
    {pair ? <div className="fleet-connect">
      {linked ? <strong>{pair.name} connected</strong>
        : Date.now() >= pair.until ? <button className="ms-button" disabled={busy} onClick={()=>void change(pair.name,true,pair.id)}>Get a fresh code</button>
        : <>
          <strong>Connect {pair.name}</strong>
          <p>In Fullshift Station, select <strong>Connect Fleet</strong> and paste this code. Keep Station running.</p>
          <details><summary>Using the command line?</summary><p>On the station computer, open the Fullshift Station folder and run <code>./fullshift connect</code> (Windows <code>python fullshift connect</code>). Leave it running or restart with <code>./fullshift sync</code>.</p></details>
          <label>Paste this code when prompted<input readOnly value={pair.code} onFocus={e=>e.target.select()}/></label>
          <p>Use once within 10 minutes. Keep this code private.</p>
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
      <p>For alerts, let Station share trouble when you pair it: the robot, the cameras, supplies, power and the computer itself. <a className="bare-link" href="https://github.com/ognjhunt/fullshift-station/blob/main/FLEET.md" target="_blank" rel="noreferrer">What Station shares</a> · <a className="bare-link" href="https://github.com/ognjhunt/fullshift-station/blob/main/CAMERAS.md" target="_blank" rel="noreferrer">Setting up cameras</a>. Each person can turn on email in Alerts.</p>
    </details>
    {!!owned.length && <details><summary>Team access</summary>
      <p>Give a site or operator access to one station. Viewers see current and past reports, including AI costs and model names. Viewers see any danger and anything the site can help with by name, such as supplies, spills or tampering. The rest shows as Equipment issue under review. Technicians see all of it by name, each camera and the last check, and can reconnect the station. Site entry and restart require local permission. Each person signs in with their own email.</p>
      <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void access(String(f.get("id")),String(f.get("email")).trim(),String(f.get("role")))}}>
        <label>Station<select name="id">{owned.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label>Team email<input required name="email" type="email"/></label>
        <label>Access<select name="role"><option value="viewer">Viewer</option><option value="technician">Technician</option></select></label>
        <button disabled={busy||lost}>Grant access</button>
      </form>
      {data?.members?.map(m=><p key={m.id+m.email}>{owned.find(s=>s.id===m.id)?.name} · {m.email} · {m.role} <button disabled={busy||lost} onClick={()=>void access(m.id,m.email,"remove")}>Remove access</button></p>)}
    </details>}
  </section>;
}
