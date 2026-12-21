// @vitest-environment node
import express from "express";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore
}));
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
