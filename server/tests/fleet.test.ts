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
import fleet,json,sys,http.client
from unittest.mock import patch
from urllib.parse import urlsplit
url,code,report = sys.argv[1:]
with patch("fleet.http.client.HTTPSConnection",return_value=http.client.HTTPConnection(urlsplit(url).netloc)):
    token=fleet.pair(code)
fleet.send(url,token,json.loads(report))
fleet.send(url,token,{"current":json.loads(report),"state":"running"},"/live")
`;
  await promisify(execFile)("python3", ["-c", program, url, code, JSON.stringify(report)], { cwd: process.env.STATION_SOURCE });
  const [row] = await list(other);
  expect(row.reports).toEqual([report]);
  expect(row.live.state).toBe("running");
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
