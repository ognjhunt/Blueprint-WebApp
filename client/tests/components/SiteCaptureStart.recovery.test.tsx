// @vitest-environment jsdom
import { act, fireEvent, render as renderView, screen, cleanup, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { DRAFT_MIRROR_PAUSE_MS, STATEMENTS_CHANGED, SiteCaptureStart, pendingStatementsCurrent } from "@/components/site/SiteCaptureStart";
import { siteCaptureDraftKey } from "@/lib/siteCaptureDraft";

// The posting form's own tests: posting is off by default until both sides are ready (owner, 2026-12-21), so this file
// turns it on. What a site sees while it is off is in SiteCaptureStart.postingOff.test.tsx.
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()), POSTING_OPEN: true }));

/**
 * The place, picked from the suggestions for what the address field holds (owner, 2026-12-01: the country comes only from
 * a picked place; the form shows no country select). The keyless provider answers here, outside `fetchMock`, with one
 * suggestion that reads exactly as typed.
 */
async function pickPlace(country: "us" | "non_us") {
  const input = document.querySelector<HTMLInputElement>("#start-location")!;
  const label = input.value.trim();
  places.answer = (url) => url.startsWith("/api/location-autocomplete") ? { ok: false, status: 503, json: async () => ({}) }
    : url.startsWith("https://photon.komoot.io/") ? { ok: true, json: async () => ({ features: [{ properties: { name: label, countrycode: country === "us" ? "US" : "DE" } }] }) } : null;
  try {
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: label } });
    fireEvent.click(await screen.findByRole("option", { name: label }));
    await waitFor(() => expect(input).toHaveValue(label));
  } finally { places.answer = null; }
}
const places = vi.hoisted(() => ({ answer: null as null | ((url: string) => unknown) }));

const identity = vi.hoisted(() => ({ user: null as any }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: identity.user, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
// Explicit unit durability contract fake; native storage is exercised separately.
// Native strict IndexedDB execution is a separate layer.
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => {
    const row = durability.rows.get(key);
    return row ? JSON.parse(JSON.stringify(row)) : null;
  },
  writeDurableSiteCaptureRecovery: async (key: string, value: any, replaceIdentity = false) => {
    const current = durability.rows.get(key);
    if (!replaceIdentity && current && (current.retired || current.value?.requestId !== value.requestId
      || current.value?.retryToken !== value.retryToken)) throw new Error("Fixture durability transaction aborted");
    const { task, location, email, method, region, regionManuallySet } = value.draft;
    durability.rows.set(key, { retired: false, value: {
      version: value.version, savedAt: value.savedAt, requestId: value.requestId, retryToken: value.retryToken,
      draft: { task, location, email, method, region, regionManuallySet },
      pending: value.pending ? { body: value.pending.body, endpoint: value.pending.endpoint, acknowledged: value.pending.acknowledged } : null,
    } });
  },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

async function renderReady(ui: React.ReactElement) {
  let result!: ReturnType<typeof renderView>;
  await act(async () => { result = renderView(ui); });
  return result;
}
const fetchMock = vi.fn();
const sent: {url: string; body: Record<string, any>}[] = [];
/** The optional sentence; typing it is the confirmation (owner direction 2026-11-11). */
function describeTask(task: string) {
  fireEvent.change(document.querySelector("#start-task")!, {target: {value: task}});
}
async function fill(task = "Move sealed cartons") {
  describeTask(task);
  fireEvent.change(document.querySelector("#start-location")!, {target: {value: "Austin, TX"}});
  await pickPlace("us");
  fireEvent.change(document.querySelector("#start-email")!, {target: {value: "operator@example.test"}});
}
function submit() { fireEvent.submit(screen.getByRole("form")); }
/**
 * Footage waits for a saved job (owner decision 2026-10-18): only a signed-in
 * site account sends its video with the form, so the upload cases are its.
 */
const SITE_OWNER = { uid: "site-owner-fixture", email: "owner@example.test", getIdToken: async () => "fixture" };
async function renderAsSiteOwner() {
  identity.user = SITE_OWNER;
  const view = await renderReady(<SiteCaptureStart />);
  await screen.findByText(/This job will be saved to your account\./);
  return view;
}
/** A site account is not asked for an email: the account has one. */
async function fillSigned(task = "Move sealed cartons") {
  describeTask(task);
  fireEvent.change(document.querySelector("#start-location")!, {target: {value: "Austin, TX"}});
  await pickPlace("us");
}
beforeEach(() => {
  durability.rows.clear();
  vi.stubGlobal("navigator", {userAgent:navigator.userAgent, locks:{request:async (_key:string, action:()=>unknown)=>action()}});
  localStorage.clear(); sessionStorage.clear(); identity.user = null; sent.length = 0;
  vi.stubGlobal("FormData", window.FormData);
  places.answer = null;
  vi.stubGlobal("fetch", (url: unknown, init?: unknown) => places.answer?.(String(url)) ?? fetchMock(url, init));
  fetchMock.mockReset().mockImplementation(async (url: string, init?: any) => {
    if (init?.method === "POST") { sent.push({url, body: JSON.parse(init.body)}); throw new Error("response lost after acceptance"); }
    return {ok: true, status: 200, json: async () => ({features: [], workspaceType: "site_operator"})};
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("RETURN-001: restores the draft after remount", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill(); { const toUpload = document.querySelector("#start-method-upload"); if (toUpload) fireEvent.click(toUpload); };
  view.unmount(); await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toHaveValue("Move sealed cartons");
  expect(document.querySelector("#start-location")).toHaveValue("Austin, TX");
  expect(document.querySelector("#start-email")).toHaveValue("operator@example.test");
});
it("RETURN-001b: a phone capture restores without any recording checkbox", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill();
  view.unmount(); await renderReady(<SiteCaptureStart />);
  expect(document.querySelector("#start-task")).toHaveValue("Move sealed cartons");
  expect(document.querySelector("#start-rights")).toBeNull();
});
it("RETURN-002: recovers a lost intake response across remount without another identity", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill(); submit();
  await screen.findByRole("alert"); expect(sent).toHaveLength(1);
  const original = sent[0].body; view.unmount(); await renderReady(<SiteCaptureStart />);
  // The frozen retry is a separate action, so a file input need not survive.
  fireEvent.click(await screen.findByRole("button", {name: /Recover saved job/}));
  await screen.findByRole("alert"); expect(sent).toHaveLength(2);
  expect(sent[1].body).toEqual(original);
});
// The draft's durable mirror waits for the typing to pause (`DRAFT_MIRROR_PAUSE_MS`): a button pressed before that pause
// saves its submission to both stores, and the pause that follows never puts the draft typed before it in its place.
it("RETURN-002a: a submission pressed before the typing pauses stays in both stores after the pause", async () => {
  await renderReady(<SiteCaptureStart />); await fill(); submit();
  await screen.findByRole("alert"); expect(sent).toHaveLength(1);
  const key = "bp-site-capture:v1:anonymous:default";
  const saved = JSON.parse(localStorage.getItem(key)!);
  expect(saved.pending).toMatchObject({ acknowledged: false });
  expect(durability.rows.get(key)?.value.pending).toEqual(saved.pending);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, DRAFT_MIRROR_PAUSE_MS + 200)); });
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(saved);
  expect(durability.rows.get(key)?.value).toMatchObject({ requestId: saved.requestId, savedAt: saved.savedAt, pending: saved.pending });
});
it("RETURN-002b: a saved submission recorded under other statements is not resent; the form asks for a fresh press", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill(); submit();
  await screen.findByRole("alert"); expect(sent).toHaveLength(1);
  view.unmount();
  // The saved submission was made under the long form (2026-10-06.v1); the form now shows the one-line consent (the
  // shipped default since 2026-11-11), so that body is not what the person would agree to now.
  // The confirmation is recorded under the line's own version too since 2026-12-01; the long form sent its own line's (v2).
  const swap = (body: string) => body
    .replace('"taskConfirmation":{"granted":true,"statementVersion":"2026-12-15.v11"}', '"taskConfirmation":{"granted":true,"statementVersion":"2026-11-21.v2"}')
    .replace('"descriptionAuthority":{"granted":true,"statementVersion":"2026-12-15.v11"}', '"descriptionAuthority":{"granted":true,"statementVersion":"2026-10-06.v1"}');
  for (const [key, row] of durability.rows) if (row.value?.pending) durability.rows.set(key, { ...row, value: { ...row.value,
    pending: { ...row.value.pending, body: swap(row.value.pending.body) } } });
  for (const key of Object.keys(localStorage)) {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null");
    if (stored?.pending) localStorage.setItem(key, JSON.stringify({ ...stored, pending: { ...stored.pending, body: swap(stored.pending.body) } }));
  }
  await renderReady(<SiteCaptureStart />);
  fireEvent.click(await screen.findByRole("button", {name: /Recover saved job/}));
  expect(await screen.findByText(STATEMENTS_CHANGED)).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});
it("RETURN-002c: knows which statements a saved submission must carry, in both switch positions", () => {
  const body = (description: string, recording: string | null) => JSON.stringify({ descriptionOnly: recording === null,
    descriptionAuthority: { granted: true, statementVersion: description }, consentAttestation: recording ? { granted: true, statementVersion: recording } : null });
  // Switch off: the full statements.
  expect(pendingStatementsCurrent(body("2026-10-06.v1", null), false)).toBe(true);
  expect(pendingStatementsCurrent(body("2026-11-11.v3", null), false)).toBe(false);
  expect(pendingStatementsCurrent(body("2026-10-06.v1", "2026-11-02.v2"), false)).toBe(true);
  // Switch on: the one-line consent's versions, by whether a video is sent (2026-11-23: v6 with a video; without one,
  // outside the United States, v9 from 2026-11-30, finding A-15). An unsent submission saved under v3 ("By continuing")
  // is pressed again under v9 ("By saving"); a job the server already saved under v3 keeps it.
  const outside = (version: string) => JSON.stringify({ ...JSON.parse(body(version, null)), captureRegion: "non_us" });
  expect(pendingStatementsCurrent(outside("2026-11-30.v9"), true)).toBe(true);
  expect(pendingStatementsCurrent(outside("2026-11-11.v3"), true)).toBe(false);
  expect(pendingStatementsCurrent(outside("2026-12-15.v11"), true)).toBe(false);
  // A job whose country no provider could give (owner, 2026-12-01) is pressed under "Post my job" and its line, v7.
  expect(pendingStatementsCurrent(JSON.stringify({ ...JSON.parse(body("2026-12-15.v11", null)), captureRegion: "" }), true)).toBe(true);
  expect(pendingStatementsCurrent(JSON.stringify({ ...JSON.parse(body("2026-11-30.v9", null)), captureRegion: "" }), true)).toBe(false);
  expect(pendingStatementsCurrent(JSON.stringify({ ...JSON.parse(body("2026-12-15.v11", null)), captureRegion: "us" }), true)).toBe(true);
  // A submission saved under v10 ("Blueprint's public jobs page") before v11 is not what the person would agree to now: pressed again.
  expect(pendingStatementsCurrent(JSON.stringify({ ...JSON.parse(body("2026-12-08.v10", null)), captureRegion: "us" }), true)).toBe(false);
  expect(pendingStatementsCurrent(body("2026-11-23.v6", "2026-11-23.v6"), true)).toBe(true);
  // A video sent under v4, saved before v6 named the city and state, must be pressed again under the new wording.
  expect(pendingStatementsCurrent(body("2026-11-12.v4", "2026-11-12.v4"), true)).toBe(false);
  // A draft saved under the older description-sharing wording must be reviewed again.
  expect(pendingStatementsCurrent(body("2026-11-12.v5", null), true)).toBe(false);
  expect(pendingStatementsCurrent(body("2026-11-11.v2", "2026-11-11.v3"), true)).toBe(false);
  expect(pendingStatementsCurrent(body("2026-10-06.v1", null), true)).toBe(false);
  expect(pendingStatementsCurrent("not json", true)).toBe(false);
});
it("RETURN-003: account changes discard mounted anonymous fields and retry authority", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill(); { const toUpload = document.querySelector("#start-method-upload"); if (toUpload) fireEvent.click(toUpload); };
  identity.user = {uid: "other-account", email: "other@example.test", getIdToken: async () => "fixture"};
  await act(async () => { view.rerender(<SiteCaptureStart />); });
  expect(document.querySelector("#start-task")).toHaveValue("");
});
// The form takes no video since 2026-11-29 (it is added on the job page): an acknowledged job recovers by its saved body.
it("RETURN-004: an acknowledged job recovers by its saved body and uploads nothing", async () => {
  const upload = await import("@/lib/selfCaptureVideo");
  const sender = vi.spyOn(upload,"uploadSelfCaptureVideo").mockResolvedValue({status:"failed",message:"interrupted"});
  fetchMock.mockImplementation(async (url: string, init?: any) => {
    if (init?.method === "POST") {sent.push({url,body:JSON.parse(init.body)}); return {ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})};}
    return {ok:true,status:200,json:async()=>({state:"pending",captureReceived:false,features:[],workspaceType:"site_operator"})};
  });
  const view=await renderAsSiteOwner();await fillSigned();
  submit();
  await screen.findByRole("heading",{name:"Your job is saved."});
  view.unmount();await renderAsSiteOwner();
  fireEvent.click(screen.getByRole("button",{name:"Return to saved job"}));
  await screen.findByRole("link",{name:"Open my job"});
  expect(sent).toHaveLength(2);expect(sent[1].body).toEqual(sent[0].body);expect(sender).not.toHaveBeenCalled();
  sender.mockRestore();
});
it("RETURN-004b: an acknowledged job saved under statements the form no longer shows still opens its saved job, never cleared", async () => {
  fetchMock.mockImplementation(async (url: string, init?: any) => {
    if (init?.method === "POST") {sent.push({url,body:JSON.parse(init.body)}); return {ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})};}
    return {ok:true,status:200,json:async()=>({state:"pending",captureReceived:false,features:[],workspaceType:"site_operator"})};
  });
  const view = await renderAsSiteOwner(); await fillSigned(); submit();
  await screen.findByRole("heading", { name: "Your job is saved." });
  view.unmount();
  // Accepted while the long form was shown (2026-10-06.v1): the server already has this job.
  // The confirmation is recorded under the line's own version too since 2026-12-01; the long form sent its own line's (v2).
  const swap = (body: string) => body
    .replace('"taskConfirmation":{"granted":true,"statementVersion":"2026-12-15.v11"}', '"taskConfirmation":{"granted":true,"statementVersion":"2026-11-21.v2"}')
    .replace('"descriptionAuthority":{"granted":true,"statementVersion":"2026-12-15.v11"}', '"descriptionAuthority":{"granted":true,"statementVersion":"2026-10-06.v1"}');
  let swapped = 0;
  for (const [key, row] of durability.rows) if (row.value?.pending?.acknowledged) { swapped++; durability.rows.set(key, { ...row, value: { ...row.value,
    pending: { ...row.value.pending, body: swap(row.value.pending.body) } } }); }
  for (const key of Object.keys(localStorage)) {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null");
    if (stored?.pending?.acknowledged) localStorage.setItem(key, JSON.stringify({ ...stored, pending: { ...stored.pending, body: swap(stored.pending.body) } }));
  }
  expect(swapped).toBeGreaterThan(0);
  await renderAsSiteOwner();
  fireEvent.click(await screen.findByRole("button", { name: "Return to saved job" }));
  await screen.findByRole("heading", { name: "Your job is saved." });
  expect(screen.queryByText(STATEMENTS_CHANGED)).toBeNull();
  // The same accepted job, exactly as before: the stored body under its own statements, never a new one.
  expect(sent).toHaveLength(2);
  expect(sent[1].body.descriptionAuthority.statementVersion).toBe("2026-10-06.v1");
  expect(sent[1].body.requestId).toBe(sent[0].body.requestId);
});
it("ACCESS-004: late intake acceptance after account switch starts nothing for the original account", async () => {
  const upload=await import("@/lib/selfCaptureVideo"); const sender=vi.spyOn(upload,"uploadSelfCaptureVideo");
  let accept!: (value:any)=>void;
  fetchMock.mockImplementation(async (url:string,init?:any)=>{
    if(init?.method==="POST") {sent.push({url,body:JSON.parse(init.body)});return new Promise(resolve=>{accept=resolve;});}
    return {ok:true,status:200,json:async()=>({features:[],workspaceType:"site_operator"})};
  });
  const view=await renderAsSiteOwner();await fillSigned();
  submit();
  await vi.waitFor(()=>expect(sent).toHaveLength(1));
  identity.user={uid:"another-owner",email:"another@example.test",getIdToken:async()=>"fixture"}; view.rerender(<SiteCaptureStart />);
  accept({ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})});
  await vi.waitFor(()=>expect(document.querySelector("#start-task")).toHaveValue(""));
  expect(sender).not.toHaveBeenCalled(); sender.mockRestore();
});
it("INTAKE-REGRESSION-031: malformed failure fields retain a safe actionable error and correlation", async()=>{
  fetchMock.mockImplementation(async(url:string,init?:any)=>init?.method==="POST"
    ? {ok:false,status:400,json:async()=>({message:{stack:"private fixture"},error:["invalid shape"]})}
    : {ok:true,status:200,json:async()=>({features:[]})});
  await renderReady(<SiteCaptureStart />);await fill();submit();
  await expect(screen.findByRole("alert")).resolves.toHaveTextContent("We could not save that. Please try again");
  expect(screen.getByText(/If this keeps happening, email hello@tryblueprint\.io and include this reference: capture-/)).toBeInTheDocument();
  expect(screen.queryByText(/private fixture/)).toBeNull();
});
// Owner, 2026-11-12: the form never asks a site to clear its browser. A copy it cannot read starts a fresh draft, and
// nothing is sent until the site presses the button.
it("RETURN-REGRESSION-031: unreadable recovery starts a fresh draft and sends nothing by itself",async()=>{
  const key="bp-site-capture:v1:anonymous:default";
  localStorage.setItem(key,"{torn-json");
  await renderReady(<SiteCaptureStart />);
  expect(screen.getByRole("form")).toBeInTheDocument();
  expect(document.querySelector("#start-task")).toBeEnabled();expect(document.querySelector("#start-task")).toHaveValue("");
  const fresh=JSON.parse(localStorage.getItem(key)!);
  expect(fresh).toMatchObject({version:1,pending:null,draft:{task:""}});
  expect(durability.rows.get(key)?.value).toMatchObject({requestId:fresh.requestId,pending:null});
  expect(document.body).not.toHaveTextContent(/clear this browser|recovery details/i);
  expect(sent).toHaveLength(0);
});
it("CROSS-TAB-012 adopting another tab's freeze sends that tab's submission and uploads nothing",async()=>{
  const helper=await import("@/lib/siteCaptureDraft");
  const upload=await import("@/lib/selfCaptureVideo");const sender=vi.spyOn(upload,"uploadSelfCaptureVideo");
  fetchMock.mockImplementation(async(url:string,init?:any)=>{
    if(init?.method==="POST"){sent.push({url,body:JSON.parse(init.body)});return {ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})};}
    return {ok:true,status:200,json:async()=>({features:[],workspaceType:"site_operator"})};
  });
  await renderAsSiteOwner();await fillSigned();
  // A competing tab shares the hydrated identity and freezes through the real helper.
  await act(async () => {});
  const key=helper.siteCaptureDraftKey(SITE_OWNER.uid,"default");
  const winner=helper.readSiteCaptureRecovery(key)!;winner.draft={...winner.draft,method:"phone",task:"Winning description",location:"Austin, TX",region:"us"};
  winner.pending={endpoint:"/api/workspace/capture-start",acknowledged:false,body:JSON.stringify({requestId:winner.requestId,retryToken:winner.retryToken,buyerType:"site_operator",taskStatement:winner.draft.task,siteLocation:winner.draft.location,captureRegion:"us",descriptionOnly:true})};
  await helper.freezeSiteCaptureRecovery(key,winner);
  submit();
  await screen.findByRole("heading",{name:"Your job is saved."});
  expect(sent).toHaveLength(1);expect(sent[0].body).toEqual(JSON.parse(winner.pending.body));expect(sender).not.toHaveBeenCalled();sender.mockRestore();
});
// Finding B-10 (owner, 2026-11-29; lane B, B7c): a tab whose own sentence differed from the job another tab saved showed
// only "Your job is saved", and what it typed was never sent, with nothing to say so. It now says so; one that typed the
// same job says nothing more.
it("CROSS-TAB-014 a tab that sends another tab's job says that what it typed was not sent",async()=>{
  const helper=await import("@/lib/siteCaptureDraft");
  fetchMock.mockImplementation(async(url:string,init?:any)=>{
    if(init?.method==="POST"){sent.push({url,body:JSON.parse(init.body)});return {ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})};}
    return {ok:true,status:200,json:async()=>({features:[],workspaceType:"site_operator"})};
  });
  await renderAsSiteOwner();await fillSigned("Sort each returned parcel onto the right shelf");
  await act(async () => {});
  const key=helper.siteCaptureDraftKey(SITE_OWNER.uid,"default");
  const winner=helper.readSiteCaptureRecovery(key)!;winner.draft={...winner.draft,method:"phone",task:"Pick up each tray of cups and stack it on the cart",location:"Austin, TX",region:"us"};
  winner.pending={endpoint:"/api/workspace/capture-start",acknowledged:false,body:JSON.stringify({requestId:winner.requestId,retryToken:winner.retryToken,buyerType:"site_operator",taskStatement:winner.draft.task,siteLocation:winner.draft.location,captureRegion:"us",descriptionOnly:true})};
  await helper.freezeSiteCaptureRecovery(key,winner);
  submit();
  await screen.findByRole("heading",{name:"Your job is saved."});
  expect(sent).toHaveLength(1);expect(sent[0].body.taskStatement).toBe("Pick up each tray of cups and stack it on the cart");
  expect(screen.getByText("What you typed in this tab was not sent. The job saved is the one from your other tab.")).toBeInTheDocument();
});
it("CROSS-TAB-015 a tab that typed the same job as the one saved says nothing more",async()=>{
  const helper=await import("@/lib/siteCaptureDraft");
  fetchMock.mockImplementation(async(url:string,init?:any)=>{
    if(init?.method==="POST"){sent.push({url,body:JSON.parse(init.body)});return {ok:true,status:200,json:async()=>({captureUrl:"/capture-upload/fixture"})};}
    return {ok:true,status:200,json:async()=>({features:[],workspaceType:"site_operator"})};
  });
  await renderAsSiteOwner();await fillSigned("Move sealed cartons");
  await act(async () => {});
  const key=helper.siteCaptureDraftKey(SITE_OWNER.uid,"default");
  const winner=helper.readSiteCaptureRecovery(key)!;winner.draft={...winner.draft,method:"phone",task:"Move sealed cartons",location:"Austin, TX",region:"us"};
  winner.pending={endpoint:"/api/workspace/capture-start",acknowledged:false,body:JSON.stringify({requestId:winner.requestId,retryToken:winner.retryToken,buyerType:"site_operator",taskStatement:winner.draft.task,siteLocation:winner.draft.location,captureRegion:"us",descriptionOnly:true})};
  await helper.freezeSiteCaptureRecovery(key,winner);
  submit();
  await screen.findByRole("heading",{name:"Your job is saved."});
  expect(screen.queryByText(/was not sent/)).toBeNull();
});
it("CROSS-TAB-013 unsupported coordination still shows the form, says so, and blocks dispatch with a next step",async()=>{
  vi.stubGlobal("navigator",{userAgent:"fixture"});await renderReady(<SiteCaptureStart />);
  expect(screen.getByRole("form")).toBeInTheDocument();
  expect(await screen.findByText(/This browser can't save your progress\. Try another browser/)).toBeInTheDocument();
  await fill();submit();
  await expect(screen.findByRole("alert")).resolves.toHaveTextContent("email hello@tryblueprint.io");
  expect(sent).toHaveLength(0);
});
it("RETURN-005: a 409 on 'Recover saved job' opens the saved job with its emailed-link sentence and offers a new job", async () => {
  const view = await renderReady(<SiteCaptureStart />); await fill(); submit();
  await screen.findByRole("alert"); expect(sent).toHaveLength(1);
  view.unmount(); await renderReady(<SiteCaptureStart />);
  const conflict = "This job was already started from another page. Open the private link we emailed you to continue.";
  fetchMock.mockImplementation(async (url: string, init?: any) => {
    if (init?.method === "POST") { sent.push({url, body: JSON.parse(init.body)}); return {ok: false, status: 409, json: async () => ({ok: false, message: conflict})}; }
    return {ok: true, status: 200, json: async () => ({features: [], workspaceType: "site_operator"})};
  });
  fireEvent.click(await screen.findByRole("button", {name: /Recover saved job/}));
  expect(await screen.findByRole("alert")).toHaveTextContent(conflict);
  expect(screen.queryByRole("button", {name: /Recover saved job/})).toBeNull();
  expect(screen.getByText("Your job is saved. Return to it to see where it stands.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", {name: /Start a new job/}));
  await vi.waitFor(() => expect(document.querySelector("#start-task")).not.toBeDisabled());
  expect(document.querySelector("#start-task")).toHaveValue("");
});

// Pay is taken out of what is sent, never out of what the site typed: a refusal leaves the draft as it was.
it("RETURN-006: after a refusal the draft is as typed, and the body sent held no amount", async () => {
  const words = "Fold hotel towels into stacks of ten. We pay $18 an hour.";
  fetchMock.mockImplementation(async (_url: string, init?: any) => {
    if (init?.method !== "POST") return { ok: true, status: 200, json: async () => ({ features: [] }) };
    sent.push({ url: _url, body: JSON.parse(init.body) });
    // The server takes a moment, as a real one does: the page draws while it waits.
    await new Promise(resolve => setTimeout(resolve, 50));
    return { ok: false, status: 400, json: async () => ({ error: "Check the job and try again." }) };
  });
  await renderReady(<SiteCaptureStart />);
  await fill(words);
  fireEvent.change(document.querySelector<HTMLTextAreaElement>(".dj-detail textarea")!, { target: { value: "About 200 a day" } });
  const key = siteCaptureDraftKey(null, "default");
  const typed = () => JSON.parse(localStorage.getItem(key)!).draft;
  await waitFor(() => expect(typed().details).toBeDefined());
  const before = typed();
  await act(async () => { submit(); });
  await screen.findByText("Check the job and try again.");
  expect(sent[0]!.body.taskStatement).not.toContain("18");
  expect(JSON.parse(localStorage.getItem(key)!).pending).toBeNull();
  expect(typed()).toEqual(before);
});
