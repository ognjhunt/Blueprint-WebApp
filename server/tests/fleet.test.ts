// @vitest-environment node
import express from "express";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: {firestore:{FieldValue:{serverTimestamp:()=>"SERVER_TIMESTAMP",delete:()=>"__FAKE_FIRESTORE_FIELD_DELETE__"}}},
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore
}));
const sendMail=vi.hoisted(()=>vi.fn(async (_args:{to:string;subject:string})=>({sent:true,provider:"resend",messageId:"local-test"})));
vi.mock("../utils/email",()=>({sendEmail:sendMail}));
import { deliverOutbox } from "../utils/captureOutbox";
import { posterEmailKey } from "../utils/sitePoster";
import router from "../routes/fleet";
import { createPosterJobsToken } from "../utils/posterJobsToken";

const app = express();
app.use(express.json());
app.use("/api/fleet", router);
const server = createServer(app);
let url = "";
beforeAll(async () => {
  state.docs.clear();
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  url = "http://127.0.0.1:" + (server.address() as {port: number}).port + "/api/fleet";
});
afterAll(() => { server.close(); });
const post = (path: string, token: string, body: unknown) => fetch(url + "/" + path, {
  method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
  body: JSON.stringify(body),
});
const first = createPosterJobsToken("e1-" + "a".repeat(64));
const other = createPosterJobsToken("e1-" + "b".repeat(64));
const report = { day: "2026-10-11", hours: "08:00-16:00", minutes: 480, delivered: 12, failed: 1,
  pending: 1, causes: { grip: 1 }, operations: { fault: 1, intervention: 0, seconds: 90 },
  checks: { "arm check": true, "set up": true, rehearsal: false, "bad case": true }, checked: "2026-10-11T07:53:30.000+00:00" };
const list = async (key: string) => (await (await post("stations", key, { action: "list" })).json()).stations;

async function connect(owner: string, name: string) {
  const { code } = await (await post("stations", owner, { action: "add", name })).json();
  const reply = await post("pair", code, {});
  expect(reply.status).toBe(200);
  expect((await post("pair", code, {})).status).toBe(401);
  return reply.json();
}

it("isolates owners, rotates upload keys, refuses private data and replaces corrections", async () => {
  const add = { action: "add", name: "Packing" };
  expect((await post("stations", "invalid", add)).status).toBe(403);
  const { token } = await connect(first, add.name);
  expect((await post("stations", first, add)).status).toBe(409);
  expect((await post("stations", token, { action: "list" })).status).toBe(403);
  expect((await post("shifts", first, report)).status).toBe(401);
  for (const change of [{ photos: [] }, { failed: 2 }, { causes: { serial: 1 } }, { day: "2026-02-30" }, { delivered: -1 }]) {
    expect((await post("shifts", token, { ...report, ...change })).status).toBe(400);
  }
  expect((await post("shifts", token, report)).status).toBe(204);
  const corrected = { ...report, pending: 0, delivered: 13 };
  expect((await post("shifts", token, corrected)).status).toBe(204);
  const live = { current: corrected, state: "fault" };
  expect((await post("live", token, { ...live, photos: [] })).status).toBe(400);
  expect((await post("live", token, live)).status).toBe(204);
  const [station] = await list(first);
  expect(station.live).toEqual(live);
  expect(station.received).toBeGreaterThan(0);
  expect(station.pairHash).toBeUndefined();
  expect(station.reports).toEqual([corrected]);
  expect(station.secretHash).toBeUndefined();
  expect(await list(other)).toEqual([]);
  const stop = { action: "disconnect", id: station.id };
  expect((await post("stations", other, stop)).status).toBe(404);
  expect((await post("stations", first, stop)).status).toBe(204);
  expect((await post("live", token, live)).status).toBe(401);
  expect((await list(first))[0].live).toBeNull();
  const replacement = await connect(first, add.name);
  expect((await post("shifts", token, report)).status).toBe(401);
  for (let i = 31; i >= 1; i--) {
    expect((await post("shifts", replacement.token, { ...report, day: "2026-10-" + String(i).padStart(2,"0") })).status).toBe(204);
  }
  const latest = (await list(first))[0].reports;
  expect(latest.length).toBe(30);
  expect(latest[0].day).toBe("2026-10-31");
  expect(latest[29].day).toBe("2026-10-02");
});

it("expires unused codes and invalidates superseded codes", async () => {
  const owner = createPosterJobsToken("e1-" + "c".repeat(64));
  const add = { action: "add", name: "Unpaired" };
  const issue = async () => (await (await post("stations", owner, add)).json()).code;
  const old = await issue();
  const current = await issue();
  expect((await post("pair", old, {})).status).toBe(401);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 601000);
  try { expect((await post("pair", current, {})).status).toBe(401); }
  finally { clock.mockRestore(); }
});

it.runIf(process.env.STATION_SOURCE)("accepts the real Station transport on loopback", async () => {
  const { code } = await (await post("stations", other, { action: "add", name: "Robot" })).json();
  // Substitute only the TLS connection for this loopback test.
  const program = `
import fleet,json,sys,http.client,monitor,tempfile
from pathlib import Path
from datetime import datetime,timedelta
from unittest.mock import patch
from urllib.parse import urlsplit
url,code = sys.argv[1:]
with patch("fleet.http.client.HTTPSConnection",return_value=http.client.HTTPConnection(urlsplit(url).netloc)):
    token=fleet.pair(code)
fleet.HOSTED=url
cfg=dict(format="fullshift-setup-1",mode="operator",hours="08:00-16:00",job="packing")
pair=dict(cfg,token=token,since="2026-10-11")
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    (root/"attempts.csv").write_text("attempt,order,ended\\na,private,2026-10-11T09:00:00")
    (root/"orders.csv").write_text("day,order,status,attempt\\n2026-10-11,private,accepted,a")
    (root/"ai.csv").write_text("attempt,"+monitor.AI_FIELDS.replace(" ",",")+"\\na,Example,Arm,2,1,0,90,0.025,0,0")
    now=datetime(2026,10,11,12).astimezone()
    for at in (now,now+timedelta(hours=8),now):
        snapshot,_=monitor.snapshot(root,cfg,at)
        monitor.upload(snapshot,pair,{})
`;
  await promisify(execFile)("python3", ["-c", program, url, code], { cwd: process.env.STATION_SOURCE });
  const [row] = await list(other);
  expect(row.live.current.ai).toMatchObject({micros:25000,unassisted:1,cloud_attempts:1,elapsed_ms:90});
  expect(row.reports[0].ai).toEqual(row.live.current.ai);
  expect(JSON.stringify(row)).not.toContain("private");
});

it("tells a technician that a station is already connected apart from a refusal", async () => {
  const {posterEmailKey} = await import("../utils/sitePoster");
  const email = "second-tech@example.com", tech = createPosterJobsToken(posterEmailKey(email)!);
  const owner = createPosterJobsToken("e1-"+"f".repeat(64));
  await post("stations",owner,{action:"add",name:"Connected"});
  const [{id}] = await list(owner);
  expect((await post("stations",owner,{action:"access",id,email,role:"technician"})).status).toBe(204);
  const {code} = await (await post("stations",tech,{action:"repair",id})).json();
  expect((await post("pair",code,{})).status).toBe(200);
  expect((await post("stations",tech,{action:"repair",id})).status).toBe(409);
});

it("limits team grants to one station and revokes even pending technician codes", async () => {
  const {posterEmailKey} = await import("../utils/sitePoster");
  const email = "tech@example.com", tech = createPosterJobsToken(posterEmailKey(email)!);
  const owner = createPosterJobsToken("e1-"+"d".repeat(64));
  await post("stations",owner,{action:"add",name:"A"});
  await post("stations",owner,{action:"add",name:"B"});
  const [{id}] = await list(owner);
  const grant = (role:string) => post("stations",owner,{action:"access",id,email,role});
  expect((await grant("viewer")).status).toBe(204);
  expect(await list(tech)).toMatchObject([{id,role:"viewer"}]);
  expect((await post("stations",tech,{action:"disconnect",id})).status).toBe(404);
  expect((await post("stations",tech,{action:"repair",id})).status).toBe(403);
  expect((await grant("technician")).status).toBe(204);
  const {code} = await (await post("stations",tech,{action:"repair",id})).json();
  expect(code).toBeTruthy();
  expect((await grant("remove")).status).toBe(204);
  expect(await list(tech)).toEqual([]);
  expect((await post("pair",code,{})).status).toBe(401);
});

it("validates order totals without requiring a manifest from older clients",async()=>{
  const {token}=await connect(first,"Receiving");
  const coverage={assigned:15,accepted:12,rejected:1,missing:1,unresolved:1,unexpected:0};
  expect((await post("shifts",token,{...report,coverage})).status).toBe(204);
  expect((await post("shifts",token,{...report,coverage:{...coverage,missing:0}})).status).toBe(400);
  expect((await post("shifts",token,{...report,coverage:{...coverage,ids:[]}})).status).toBe(400);
});

it("shares only station totals, keeps job payloads separate and replaces corrected shifts", async () => {
  const owner = createPosterJobsToken("e1-" + "e".repeat(64));
  const { token } = await connect(owner, "Cell 1");
  const [{ id }] = await list(owner);
  const email = "operator@example.com";
  const { posterEmailKey } = await import("../utils/sitePoster");
  const operator = createPosterJobsToken(posterEmailKey(email)!);
  const grant = (role: string) => post("stations", owner, { action: "access", id, email, role });
  const ai = { provider: "Example", model: "Pack", tracked: 14, calls: 90, cloud_calls: 11, errors: 1,
    cloud_attempts: 5, elapsed_ms: 2400, micros: 300000, human_s: 10, offline_s: 4, unassisted: 11 };
  const current = { ...report, ai, controller_time: { human_s: 21, offline_s: 16 },
    coverage: { assigned: 14, accepted: 12, rejected: 1, missing: 0, unresolved: 1, unexpected: 0 } };
  const live = { state: "running", current };
  expect((await post("live", token, live)).status).toBe(204);
  expect((await post("shifts", token, current)).status).toBe(204);
  const correction = { ...current, ai: { ...ai, micros: 350000 } };
  expect((await post("shifts", token, correction)).status).toBe(204);
  expect(await list(operator)).toEqual([]);
  for (const role of ["viewer", "technician"]) {
    expect((await grant(role)).status).toBe(204);
    expect(await list(operator)).toMatchObject([{ id, role, live, reports: [correction] }]);
  }
  expect((await grant("remove")).status).toBe(204);
  expect(await list(operator)).toEqual([]);
  for (const bad of [{ images: [] }, { token: "x" }, { provider: "sk-private" }, { model: "https://example.org" },
    { errors: 91 }, { micros: -1 }, { micros: 0.1 }, { cloud_attempts: 12 }, { unassisted: 13 }, { tracked: 20 }]) {
    const invalid = { ...current, ai: { ...ai, ...bad } };
    expect((await post("live", token, { ...live, current: invalid })).status).toBe(400);
    expect((await post("shifts", token, invalid)).status).toBe(400);
  }
  expect((await post("shifts", token, { ...current, controller_time: { human_s: 5, offline_s: 91 } })).status).toBe(400);
  expect((await post("shifts", token, { ...current, ai_error: true })).status).toBe(400);
  expect((await post("shifts", token, { ...current, ai: { ...ai, micros: null, unassisted: null, tracked: 7 } })).status).toBe(204);
  expect((await post("shifts", token, { ...report, ai_error: true })).status).toBe(204);
  const { shiftReport } = await import("../../client/src/lib/fleet");
  expect(shiftReport.safeParse(current).success).toBe(false);
});

const makeMember=(email:string)=>createPosterJobsToken(posterEmailKey(email)!);
const cameraSample=()=> {
  const at=Date.now()-3000;
  return {at,observed:at,opened:at-10000,state:"paused",step:"visit",attempt:0,
    confirmed:513,causes:["alignment"],views:["overhead"]};
};
const notices=()=>[...state.docs.entries()].filter(([k,v])=>k.startsWith("captureOutbox/fleet:") && v.kind==="fleet_camera").map(([,v])=>v);
it("shows private operator and site projections, binds opt-ins to sign-in and deduplicates mail",async()=>{
  const operator=makeMember("alex@example.com"), site=makeMember("casey@example.com");
  const {token}=await connect(operator,"Private / Pack");
  const [{id}]=await list(operator);
  const grant=(role:string)=>post("stations",operator,{action:"access",id,email:"casey@example.com",role});
  expect((await grant("viewer")).status).toBe(204);
  const p=cameraSample();
  const ok={...p,at:p.at-12000,observed:p.at-12000,opened:null,state:"running",step:"clear",confirmed:null,causes:[],views:[]};
  expect((await post("camera",token,ok)).status).toBe(204);
  const enable=(auth:string,email:string)=>post("stations",auth,{action:"alerts",id,enabled:true,email});
  expect((await enable(operator,"stranger@example.com")).status).toBe(403);
  expect((await enable(makeMember("outsider@example.com"),"outsider@example.com")).status).toBe(403);
  expect((await enable(operator,"alex@example.com")).status).toBe(204);
  expect((await enable(site,"casey@example.com")).status).toBe(204);
  for(const extra of [{photo:"x"},{command:"reset"},{views:["private"]},{state:"enabled"},{at:Date.now()+999999},
    {step:"clear"},{at:Date.now()-999999,observed:null,opened:1,state:"unknown"},{confirmed:-5}])
    expect((await post("camera",token,{...p,...extra})).status).toBe(400);
  expect((await post("camera",operator,p)).status).toBe(401);
  await Promise.all([1,2,3].map(async()=>expect((await post("camera",token,p)).status).toBe(204)));
  expect((await post("camera",token,ok)).status).toBe(204);
  expect((await list(operator))[0]).toMatchObject({alerts:true,camera:{detail:{views:["overhead"],step:"visit"}}});
  const seen=(await list(site))[0];
  expect(seen.camera).toMatchObject({stage:"response",confirmed:513});
  expect(JSON.stringify(seen)).not.toMatch(/alignment|overhead|operator|@example|secretHash|subscribers|access/);
  expect(notices()).toHaveLength(2);
  expect(notices().find(n=>n.to==="casey@example.com")?.body).not.toMatch(/alignment|overhead|Private|your-jobs/);
  await deliverOutbox();
  expect(sendMail).toHaveBeenCalledTimes(2);
  expect(sendMail.mock.calls.map(c=>c[0].to).sort()).toEqual(["alex@example.com","casey@example.com"]);
  await post("camera",token,{...p,at:p.at+1});
  await post("camera",token,{...p,at:p.at+2,step:"access"});
  expect(notices()).toHaveLength(4);
  expect((await grant("remove")).status).toBe(204);
  await deliverOutbox();
  expect(sendMail).toHaveBeenCalledTimes(3);
  expect(sendMail.mock.calls[2][0].to).toBe("alex@example.com");
  expect(await list(site)).toEqual([]);
  await post("camera",token,{...p,at:p.at+3,attempt:1});
  expect(notices()).toHaveLength(5);
  expect((await post("stations",operator,{action:"alerts",id,enabled:false})).status).toBe(204);
  await deliverOutbox();
  expect(sendMail).toHaveBeenCalledTimes(3);
  expect((await post("stations",operator,{action:"disconnect",id})).status).toBe(204);
  expect((await post("camera",token,p)).status).toBe(401);
  expect((await list(operator))[0].camera).toBeUndefined();
});
it("invalidates queued messages after reconnection, recovery and role changes",async()=>{
  const owner=makeMember("owner@example.com"), tech=makeMember("tech@example.com");
  const {token}=await connect(owner,"Remote / 1");
  const [{id}]=await list(owner);
  const p=cameraSample();
  await post("camera",token,p);
  const grant=(role:string)=>post("stations",owner,{action:"access",id,email:"tech@example.com",role});
  await grant("technician");
  for (const [key,email] of [[tech,"tech@example.com"],[owner,"owner@example.com"]])
    expect((await post("stations",key,{action:"alerts",id,enabled:true,email})).status).toBe(204);
  const before=sendMail.mock.calls.length;
  await post("camera",token,{...p,step:"access",at:p.at+1});
  await grant("viewer");
  expect((await list(tech))[0].camera.detail).toBeUndefined();
  const resume={...p,state:"running",causes:[],views:[],confirmed:null,step:"reconcile",at:p.at+2};
  expect((await post("camera",token,resume)).status).toBe(204);
  await deliverOutbox();
  expect(sendMail.mock.calls.length).toBe(before+1);
  expect(sendMail.mock.calls.at(-1)![0].subject).toMatch(/orders/);
  expect((await post("camera",token,{...resume,step:"clear",at:p.at+3})).status).toBe(204);
  expect((await post("camera",token,{...p,at:p.at+4})).status).toBe(409);
  await post("stations",owner,{action:"disconnect",id});
  await connect(owner,"Remote / 1");
  await deliverOutbox();
  expect(sendMail.mock.calls.length).toBe(before+1);
});

it.runIf(process.env.STATION_SOURCE)("transports a measured camera shift and recovery from Station to Fleet", async()=>{
  const owner=makeMember("replay@example.com");
  const {token}=await connect(owner,"Replay");
  await promisify(execFile)("python3", ["-c", `
from datetime import datetime,timezone,timedelta
from pathlib import Path
import sys,tempfile,camera_demo,monitor,fleet
fleet.HOSTED,token=sys.argv[1:]
now=datetime.now(timezone.utc)-timedelta(seconds=25)
cfg=dict(job="packing",hours="00:00-00:00",mode="operator",token=token,since=str(now.astimezone().date()),cameraAlerts=True)
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)/"replay"
    watch=camera_demo.replay(root,now)
    monitor.upload_camera(cfg,cfg,watch)
    def record(action,sec):
        t=now+timedelta(seconds=sec)
        state=monitor.camera_watch.scan(root,"packing",t,(action,"local-only",1))
        monitor.upload_camera(cfg,cfg,state)
    record("access",0)
    record("fixed",5)
    for sec,pose in [(10,"pick"),(11,"place"),(16,"pick")]:
        camera_demo.feed(root,camera_demo.sample(watch["baseline"],now+timedelta(seconds=sec),pose,"running" if sec==16 else "paused"))
        if sec==11:
            for i,action in enumerate(["safety","test","quality","authorize"],12):record(action,i)
    record("reconcile",17)
`, url,token],{cwd:process.env.STATION_SOURCE});
  expect((await list(owner))[0].camera).toMatchObject({stage:"clear",state:"running"});
});
