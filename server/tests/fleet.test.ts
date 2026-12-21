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

it("isolates owners, rotates upload keys, refuses private data and replaces corrections", async () => {
  const add = { action: "add", name: "Packing" };
  expect((await post("stations", "invalid", add)).status).toBe(403);
  const { token } = await (await post("stations", first, add)).json();
  expect((await post("stations", first, add)).status).toBe(409);
  expect((await post("stations", token, { action: "list" })).status).toBe(403);
  expect((await post("shifts", first, report)).status).toBe(401);
  for (const change of [{ photos: [] }, { failed: 2 }, { causes: { serial: 1 } }, { day: "2026-02-30" }, { delivered: -1 }]) {
    expect((await post("shifts", token, { ...report, ...change })).status).toBe(400);
  }
  expect((await post("shifts", token, report)).status).toBe(204);
  const corrected = { ...report, pending: 0, delivered: 13 };
  expect((await post("shifts", token, corrected)).status).toBe(204);
  const [station] = await list(first);
  expect(station.reports).toEqual([corrected]);
  expect(station.secretHash).toBeUndefined();
  expect(await list(other)).toEqual([]);
  const stop = { action: "disconnect", id: station.id };
  expect((await post("stations", other, stop)).status).toBe(404);
  expect((await post("stations", first, stop)).status).toBe(204);
  const replacement = await (await post("stations", first, add)).json();
  expect((await post("shifts", token, report)).status).toBe(401);
  for (let i = 31; i >= 1; i--) {
    expect((await post("shifts", replacement.token, { ...report, day: "2026-10-" + String(i).padStart(2,"0") })).status).toBe(204);
  }
  const latest = (await list(first))[0].reports;
  expect(latest.length).toBe(30);
  expect(latest[0].day).toBe("2026-10-31");
  expect(latest[29].day).toBe("2026-10-02");
});

it.runIf(process.env.STATION_SOURCE)("accepts the real Station transport on loopback", async () => {
  const { token } = await (await post("stations", other, { action: "add", name: "Robot" })).json();
  await promisify(execFile)("python3", ["-c", "import fleet,json,sys; fleet.send(sys.argv[1],sys.argv[2],json.loads(sys.argv[3]))",
    url, token, JSON.stringify(report)], { cwd: process.env.STATION_SOURCE });
  expect((await list(other))[0].reports).toEqual([report]);
});
