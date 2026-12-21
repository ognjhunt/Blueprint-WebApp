// @vitest-environment node
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { SHIFT_SHARING_STATEMENT_VERSION, shiftFactsError } from "../../client/src/lib/deploymentShifts";
import { FINAL_TERMS_COMPANY_STATEMENT_VERSION } from "../../client/src/lib/finalTerms";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  if (req.headers.authorization === "Bearer company") res.locals.firebaseUser = { uid: "uid-co", email: "company@robo.example", email_verified: true };
  next();
} }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/companyStation", () => ({ stationRevisionForReport: async (_tx: unknown, input: { uid?: string }) => input.uid === "uid-co" ? 7 : undefined }));

const { pressShift, shiftsOf, shiftSharingOf, deploymentShiftExpiryMs } = await import("../utils/deploymentShifts");
const { siteFinalTermsOf } = await import("../utils/finalTermsRecord");
const { companyFinalTermsFor } = await import("../utils/finalTerms");
const email = "company@robo.example", companyId = createHash("sha256").update(email).digest("hex");
const target = { requestId: "req-shift", companyId };
const site = { ...target, side: "site", alias: "A" } as const;
const company = { ...target, side: "company", uid: "uid-co" } as const;
const jobKey = "inboundRequests/" + target.requestId, introKey = jobKey + "/introductions/" + companyId;
const { docs } = sharedFakeFirestoreState;
const intro = () => docs.get(introKey) as Record<string, any>;
const job = () => docs.get(jobKey) as Record<string, any>;
const terms = { startDate: "2026-12-01", endDate: "2027-01-10", robots: { count: 2, which: "Arm One" }, work: "Fold laundry",
  successRule: "Ten items a minute", siteProvides: ["power"], sitePays: { kind: "monthly", low: 1000, high: 1500, setUp: 200 }, afterPilot: "undecided" };
const version = { n: 1, terms, status: "agreed", companyStatementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION,
  sentAtIso: "2026-11-30T01:00:00.000Z", agreedAtIso: "2026-11-30T02:00:00.000Z" };
const allow = { action: "allow", termsVersion: 1, statementVersion: SHIFT_SHARING_STATEMENT_VERSION };
const row = { termsVersion: 1, date: "2026-12-10", shift: 1 };
const facts = { minutes: 360, accepted: 900, rejects: 6, manual: 4, unit: "item", downtimeMinutes: 14, interventions: 3,
  setupMinutes: 30, assistanceMinutes: 10, prepMinutes: 50, crewMinutes: 60, crew: 2, proof: "operator_log", service: "remote", testUnits: 5, testPassed: 4 };
const report = { ...row, revision: 0, action: "report", facts };
const review = { ...row, revision: 1, action: "confirm" };
const approve = async () => {
  expect(await pressShift(site, allow)).toMatchObject({ ok: true, shiftSharing: { site: true, company: false } });
  expect(await pressShift(company, allow)).toMatchObject({ ok: true, shiftSharing: { site: true, company: true } });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T05:00:00.000Z"));
  vi.stubEnv("APP_URL", "https://app.example");
  docs.clear();
  docs.set(jobKey, { requestId: target.requestId, company_aliases: { [companyId]: "A" } });
  docs.set(introKey, { schemaVersion: 1, alias: "Company A", finalTerms: { versions: [version] } });
  docs.set("robotTeamAccess/" + companyId, { company: "Robo Co", email, status: "approved", partnerRole: "deployment",
    termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-co" });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("private deployment summaries", () => {
  it("requires both parties on the same agreed terms, separately from reporting", async () => {
    expect(shiftSharingOf(intro())).toEqual({ site: false, company: false });
    expect(await pressShift(company, report)).toMatchObject({ reason: "permissions" });
    expect(await pressShift(site, { ...allow, statementVersion: "old" })).toMatchObject({ reason: "stale" });
    expect(await pressShift(site, allow)).toMatchObject({ ok: true });
    expect(job().deployment_shift_due_at_ms).toBe(Date.parse("2027-01-10T23:59:59.999Z") + 365 * 86_400_000);
    expect(await pressShift(site, report)).toMatchObject({ reason: "permissions" });
    expect(siteFinalTermsOf(intro())).not.toHaveProperty("shifts");
    expect(await pressShift(company, allow)).toMatchObject({ ok: true });
    expect(await pressShift(site, report)).toMatchObject({ ok: true });
    intro().finalTerms.versions.push({ ...version, n: 2, status: "open" });
    expect(shiftsOf(intro())).toHaveLength(1);
    intro().finalTerms.versions[1].status = "agreed";
    expect(shiftsOf(intro())).toEqual([]);
    expect(await pressShift(company, review)).toMatchObject({ reason: "stale" });
    expect(await pressShift(company, { ...report, termsVersion: 2 })).toMatchObject({ reason: "permissions" });
    expect(await pressShift(company, { ...allow, termsVersion: 2 })).toMatchObject({ shiftSharing: { site: false, company: true } });
  });

  it("caps long agreements at 730 days since activity and ignores duplicate permission presses", async () => {
    intro().finalTerms.versions = [{ ...version, terms: { ...terms, endDate: "2031-01-10" } }];
    await approve();
    const expiry = Date.now() + 730 * 86_400_000;
    expect(Date.parse(intro().deploymentShiftsExpireAtIso)).toBe(expiry);
    vi.setSystemTime(Date.now() + 60_000);
    expect(await pressShift(site, allow)).toMatchObject({ shiftSharing: { site: true, company: true } });
    expect(Date.parse(intro().deploymentShiftsExpireAtIso)).toBe(expiry);
    expect(await pressShift(company, report)).toMatchObject({ ok: true });
    expect(Date.parse(intro().deploymentShiftsExpireAtIso)).toBe(expiry + 60_000);
    intro().deploymentShiftPermissions.site = "not a valid grant";
    expect(shiftsOf(intro())).toEqual([]);
    expect(await pressShift(site, review)).toMatchObject({ reason: "permissions" });
  });

  it("keeps one current row, excludes private references, and clears review on correction", async () => {
    await approve();
    const saved = await pressShift(company, report);
    expect(saved).toMatchObject({ ok: true, shift: { by: "company", facts, status: "reported", revision: 1 } });
    expect(saved).not.toHaveProperty("shift.stationRevision");
    expect(intro().deploymentShifts[0].stationRevision).toBe(7);
    expect(await pressShift(company, review)).toMatchObject({ reason: "own_report" });
    const result = await pressShift(site, review);
    expect(result).toMatchObject({ ok: true, shift: { status: "confirmed", revision: 2 } });
    expect(intro().deploymentShifts[1].stationRevision).toBe(7);
    const siteRows = siteFinalTermsOf(intro())!.shifts;
    expect(siteRows).toEqual((await companyFinalTermsFor(target.requestId, companyId)).finalTerms!.shifts);
    expect(siteRows).toHaveLength(1);
    expect(siteRows![0]).not.toHaveProperty("stationRevision");
    expect(siteRows![0].facts).not.toHaveProperty("paid");
    expect(siteRows![0].facts).not.toHaveProperty("repeat");
    expect(await pressShift(site, { ...review, revision: 2, action: "dispute" })).toMatchObject({ shift: { status: "disputed" } });
    expect(await pressShift(site, { ...report, revision: 3, facts: { ...facts, accepted: 899 } })).toMatchObject({
      shift: { by: "site", status: "reported", revision: 4, facts: { accepted: 899 } } });
    expect(intro().deploymentShifts.at(-1)).not.toHaveProperty("stationRevision");
    expect(shiftsOf(intro())[0]).not.toHaveProperty("reviewedAtIso");
    expect(await pressShift(company, review)).toMatchObject({ reason: "stale" });
    expect(await pressShift(company, { ...review, revision: 4 })).toMatchObject({ shift: { status: "confirmed" } });
    expect([...docs.keys()].some(key => key.startsWith("captureOutbox/"))).toBe(false);
  });

  it("rejects concurrent duplicate records, supports separate shifts, and never double-counts revisions", async () => {
    await approve();
    const results = await Promise.all([pressShift(site, report), pressShift(company, report)]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(results.find(r => !r.ok)).toMatchObject({ reason: "stale" });
    await pressShift(company, { ...report, shift: 2 });
    await pressShift(company, { ...report, date: "2026-12-09" });
    expect(shiftsOf(intro()).map(s => [s.date, s.shift])).toEqual([[row.date, 2], [row.date, 1], ["2026-12-09", 1]]);
    intro().deploymentShifts = Array(960).fill(intro().deploymentShifts[0]);
    expect(await pressShift(company, { ...report, shift: 4 })).toMatchObject({ reason: "full" });
  });

  it("clears summaries on revocation and prevents an old review from confirming a reused date", async () => {
    await approve();
    await pressShift(company, report);
    expect(await pressShift(site, { ...allow, action: "revoke" })).toMatchObject({ shiftSharing: { site: false, company: false } });
    expect(intro().deploymentShifts).toEqual([]);
    expect(await pressShift(company, report)).toMatchObject({ reason: "permissions" });
    await approve();
    expect(await pressShift(company, report)).toMatchObject({ shift: { revision: 2 } });
    expect(await pressShift(site, review)).toMatchObject({ reason: "stale" });
  });

  it("refuses invalid, unagreed, cancelled, withdrawn and expired deployments", async () => {
    expect(await pressShift({ ...site, alias: "B" }, allow)).toMatchObject({ reason: "not_met" });
    expect(await pressShift({ ...company, requestId: "x/y/z" }, allow)).toMatchObject({ reason: "invalid" });
    docs.set(introKey, { finalTerms: { versions: [] } });
    expect(await pressShift(company, allow)).toMatchObject({ reason: "not_agreed" });
    docs.set(introKey, { finalTerms: { versions: [version] } });
    await approve();
    await pressShift(site, report);
    const current = intro();
    current.cancelledAtIso = new Date().toISOString();
    expect(await pressShift(company, review)).toMatchObject({ reason: "not_met" });
    expect(shiftsOf(current)).toEqual([]);
    delete current.cancelledAtIso;
    job().capture_withdrawal = { legalHold: true };
    for (const actor of [company, site]) expect(await pressShift(actor, allow)).toMatchObject({ reason: "withdrawn" });
    expect(siteFinalTermsOf(current, undefined, Date.now(), job())).not.toHaveProperty("shifts");
    expect((await companyFinalTermsFor(target.requestId, companyId)).finalTerms).not.toHaveProperty("shifts");
    delete job().capture_withdrawal;
    job().website_run_closures = { capture: { closed_at_iso: "2026-12-20T10:00:00.000Z" } };
    expect(deploymentShiftExpiryMs(job(), current)).toBe(Date.parse("2027-12-20T10:00:00.000Z"));
    vi.setSystemTime(new Date("2027-12-20T10:00:00.000Z"));
    expect(shiftsOf(current, Date.now(), job())).toEqual([]);
    expect(await pressShift(company, review)).toMatchObject({ reason: "expired" });
    vi.setSystemTime(new Date("2028-02-01T00:00:00.000Z"));
    expect(shiftSharingOf(current)).toBeUndefined();
  });

  it("strictly validates dates, measurements, discrete counts and the absence of free text or costs", async () => {
    await approve();
    expect(shiftFactsError({ minutes: 480, accepted: 0 })).toBeNull();
    for (const patch of [{ accepted: -1 }, { minutes: 0 }, { minutes: 1.5 }, { minutes: 1441 }, { accepted: "52" },
      { assistanceMinutes: 361 }, { downtimeMinutes: 361 }, { testPassed: 6 }, { crew: 101 }, { unit: "serial" },
      { proof: "photo" }, { serial: "sn" }, { paymentAmount: 100 }, { paid: true }, { rawLog: "private" }]) {
      const invalid = { ...facts, ...patch };
      expect(shiftFactsError(invalid)).toBeTruthy();
      expect(await pressShift(company, { ...report, facts: invalid })).toMatchObject({ reason: "invalid" });
    }
    expect(shiftFactsError({ minutes: 30, accepted: 0, testPassed: 0 })).toBeTruthy();
    for (const patch of [{ date: "2026-11-30" }, { date: "2027-01-15" }, { date: "2026-12-12" }])
      expect(await pressShift(company, { ...report, ...patch })).toMatchObject({ reason: "date" });
    for (const patch of [{ shift: 0 }, { shift: 7 }, { date: "2026-12-32" }, { actor: "site" }, { revision: 1.5 }, { action: "confirm" }])
      expect(await pressShift(company, { ...report, ...patch })).toMatchObject({ reason: "invalid" });
    expect(intro().deploymentShifts).toEqual([]);
  });
});

it("limits writes to the approved company and job owner, checks CSRF and refuses a spoofed actor or job", async () => {
  const [{ default: siteRouter }, { default: companyRouter }, { createCaptureUploadToken }] = await Promise.all([
    import("../routes/site-task-brief"), import("../routes/site-worlds"), import("../utils/captureUploadToken"),
  ]);
  const app = express();
  app.use(express.json());
  app.use("/site", siteRouter);
  app.use("/company", companyRouter);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  try {
    const addr = server.address();
    const base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
    const sitePath = (scope: "owner" | "film") => "/site/" + createCaptureUploadToken({ scope, requestId: target.requestId,
      captureId: "walkthrough-req-shift", sceneId: "site-req-shift" }) + "/final-terms/shift";
    const owner = sitePath("owner"), companyPath = "/company/jobs/req-shift/deployment-shift";
    const post = (path: string, body: unknown, auth = true, csrf = true) => fetch(base + path, { method: "POST", body: JSON.stringify(body),
      headers: { "content-type": "application/json", ...(csrf ? { cookie: "csrf_token=s-test", "x-csrf-token": "s-test" } : {}),
        ...(auth && path.startsWith("/company") ? { authorization: "Bearer company" } : {}) } });
    expect((await post(sitePath("film"), { alias: "A", ...allow })).status).toBe(403);
    expect((await post("/site/invalid/final-terms/shift", { alias: "A", ...allow })).status).toBe(404);
    expect((await post(owner, { alias: "A", ...allow }, true, false)).status).toBe(403);
    expect((await post(owner, { alias: "B", ...allow })).status).toBe(409);
    expect((await post(companyPath, allow, false)).status).toBe(403);
    expect((await post(companyPath, { ...allow, side: "site" })).status).toBe(400);
    expect((await post("/company/jobs/other/deployment-shift", allow)).status).toBe(409);
    expect((await post(owner, { alias: "Company A", ...allow })).status).toBe(200);
    expect((await post(companyPath, allow)).status).toBe(200);
    const submitted = await post(companyPath, report);
    expect(submitted.headers.get("cache-control")).toContain("no-store");
    expect(await submitted.json()).toMatchObject({ shift: { by: "company", status: "reported" } });
    expect((await post(owner, { ...review, alias: "A", by: "site" })).status).toBe(400);
    expect(await (await post(owner, { ...review, alias: "A" })).json()).toMatchObject({ shift: { status: "confirmed" } });
    docs.set("robotTeamAccess/" + companyId, { status: "removed" });
    expect((await post(companyPath, report)).status).toBe(403);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

it("only the paired deployment can submit a first shift, never a review or correction", async()=>{
  const {issueReportCode,JOB_KEYS} = await import("../utils/deploymentShifts");
  const args={termsVersion:1,shift:1,stop:false};
  expect(await issueReportCode(company,args)).toBeNull();
  await approve();
  const result=await issueReportCode(company,args);
  expect(result?.code).toHaveLength(16);
  const id=intro().stationReportKey;
  const key=docs.get(JOB_KEYS+"/"+id)!;
  docs.set(JOB_KEYS+"/"+id,{...key,secretHash:"device"});
  const send=(press:unknown)=>pressShift(company,press,undefined,{id,secretHash:"device"});
  expect(await send(report)).toMatchObject({ok:true,shift:{status:"reported"}});
  expect(await send(report)).toMatchObject({ok:true});
  expect(await send(review)).toMatchObject({ok:false});
  expect(await send({...report,facts:{...facts,accepted:999}})).toMatchObject({ok:false});
  expect(await pressShift(site,review)).toMatchObject({ok:true});
  expect(await pressShift(site,{...allow,action:"revoke"})).toMatchObject({ok:true});
  await approve();
  expect(await send(report)).toMatchObject({ok:false});
});

it("pairs once, rejects incomplete site results and safely retries a job submission over HTTP",async()=>{
  const {issueReportCode}=await import("../utils/deploymentShifts");
  const {default:router}=await import("../routes/fleet");
  await approve();
  const {code}=(await issueReportCode(company,{termsVersion:1,shift:1,stop:false}))!;
  const app=express();app.use(express.json());app.use("/api/fleet",router);
  const server=createServer(app);
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+(server.address() as {port:number}).port+"/api/fleet/";
  const post=(path:string,token:string,data:unknown)=>fetch(base+path,{method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(data)});
  try{
    expect((await post("pair",code!,{})).status).toBe(401);
    const paired=await post("job-pair",code!,{});
    const {token}=await paired.json();
    expect((await post("job-pair",code!,{})).status).toBe(401);
    const r={day:"2026-12-09",hours:"08:00-16:00",minutes:480,delivered:8,failed:1,pending:0,causes:{grip:1},checks:null,checked:null,operations:null,
      coverage:{assigned:9,accepted:8,rejected:1,missing:0,unexpected:0,unresolved:0}};
    expect((await post("shifts",token,r)).status).toBe(401);
    expect((await post("submit",token,{...r,pending:1})).status).toBe(400);
    expect((await post("submit",token,r)).status).toBe(204);
    expect((await post("submit",token,r)).status).toBe(204);
    expect(shiftsOf(intro())).toMatchObject([{by:"company",status:"reported",revision:1,facts:{accepted:8,rejects:1}}]);
    await pressShift(site,{...allow,action:"revoke"});
    expect((await post("submit",token,r)).status).toBe(401);
  }finally{server.close()}
});
