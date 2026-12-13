// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// Explicit unit contract fake: native strict IndexedDB execution is a separate layer.
// `fail` makes the mirror refuse every write.
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>(), fail: false }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => {
    const row = durability.rows.get(key);
    return row ? JSON.parse(JSON.stringify(row)) : null;
  },
  writeDurableSiteCaptureRecovery: async (key: string, value: any, replaceIdentity = false) => {
    if (durability.fail) throw new Error("Fixture durability transaction failed");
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
import { newSiteCaptureRecovery, readSiteCaptureRecovery, writeSiteCaptureRecovery, siteCaptureDraftKey, freezeSiteCaptureRecovery, forgetSiteCaptureRecovery,
  writeSiteCaptureRecoveryDurably, writeSiteCaptureDraft, mirrorSiteCaptureDraft, clearSiteCaptureRecoveryForAccount, SITE_CAPTURE_MIRROR_LAG_MS,
  type SiteCaptureRecovery } from "@/lib/siteCaptureDraft";
const key = siteCaptureDraftKey(null, "default");
function frozen() {
  const value = newSiteCaptureRecovery();
  value.draft = {...value.draft, task:"Move cartons",location:"Austin, TX",region:"us",email:"fixture@example.test"};
  value.pending = {endpoint:"/api/inbound-request",acknowledged:false,body:JSON.stringify({requestId:value.requestId,retryToken:value.retryToken,buyerType:"site_operator",taskStatement:value.draft.task,siteLocation:value.draft.location,captureRegion:value.draft.region})};
  return value;
}
beforeEach(() => {
  durability.rows.clear(); durability.fail = false;
  localStorage.clear();
  const queues=new Map<string,Promise<unknown>>();
  vi.stubGlobal("navigator",{locks:{request:async(name:string, action:()=>unknown)=>{
    const result=(queues.get(name)??Promise.resolve()).then(action);
    queues.set(name,result.catch(()=>{}));return result;
  }}});
});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it("CROSS-TAB-001 stale same-identity autosave cannot erase frozen authority", () => {
  const winner=frozen();writeSiteCaptureRecovery(key,winner);
  writeSiteCaptureRecovery(key,{...winner,pending:null,draft:{...winner.draft,task:"Edited in stale tab"}});
  expect(readSiteCaptureRecovery(key)).toEqual(winner);
});
it("CROSS-TAB-002 stale different-identity autosave cannot erase frozen authority", () => {
  const winner=frozen();writeSiteCaptureRecovery(key,winner);
  writeSiteCaptureRecovery(key,newSiteCaptureRecovery());
  expect(readSiteCaptureRecovery(key)).toEqual(winner);
});
it("CROSS-TAB-003 acknowledgements cannot be downgraded by stale pending writes", () => {
  const winner=frozen();winner.pending!.acknowledged=true;writeSiteCaptureRecovery(key,winner);
  writeSiteCaptureRecovery(key,{...winner,pending:{...winner.pending!,acknowledged:false}});
  expect(readSiteCaptureRecovery(key)?.pending?.acknowledged).toBe(true);
});
it("CROSS-TAB-004 two contenders adopt one frozen whole snapshot under the shared lock",async()=>{
  const first=frozen(),second=frozen();second.draft.task="Other tab task";
  second.pending!.body=JSON.stringify({...JSON.parse(second.pending!.body),taskStatement:second.draft.task});
  const [winner,loser]=await Promise.all([freezeSiteCaptureRecovery(key,first),freezeSiteCaptureRecovery(key,second)]);
  expect(winner.adopted).toBe(false);expect(loser.adopted).toBe(true);expect(loser.value).toEqual(winner.value);
});
it("CROSS-TAB-005 a matching receipt cannot replace frozen draft fields or lower their timestamp",()=>{
  const winner=frozen();writeSiteCaptureRecovery(key,winner);
  writeSiteCaptureRecovery(key,{...winner,savedAt:winner.savedAt-100,draft:{...winner.draft,task:"Changed"}});
  expect(readSiteCaptureRecovery(key)).toEqual(winner);
});
it("CROSS-TAB-006 only an explicit unacknowledged refusal releases the matching frozen row",()=>{
  const winner=frozen();writeSiteCaptureRecovery(key,winner);
  expect(writeSiteCaptureRecovery(key,{...winner,pending:null},{releasePendingBody:winner.pending!.body})).toBe(true);
  winner.pending!.acknowledged=true;writeSiteCaptureRecovery(key,winner);
  expect(writeSiteCaptureRecovery(key,{...winner,pending:null},{releasePendingBody:winner.pending!.body})).toBe(false);
  expect(readSiteCaptureRecovery(key)?.pending?.acknowledged).toBe(true);
});
it("CROSS-TAB-011 a stale refusal cannot release a newer frozen body",()=>{
  const winner=frozen();writeSiteCaptureRecovery(key,winner);
  expect(writeSiteCaptureRecovery(key,{...winner,pending:null},{releasePendingBody:"older refused body"})).toBe(false);
  expect(readSiteCaptureRecovery(key)).toEqual(winner);
});
it("CROSS-TAB-007 unreadable bytes survive autosave and freeze attempts",async()=>{
  localStorage.setItem(key,"{torn");expect(writeSiteCaptureRecovery(key,frozen())).toBe(false);
  await expect(freezeSiteCaptureRecovery(key,frozen())).rejects.toThrow("could not be read");
  expect(localStorage.getItem(key)).toBe("{torn");
});
it("CROSS-TAB-008 missing Web Locks blocks unsafe creation",async()=>{
  vi.stubGlobal("navigator",{});await expect(freezeSiteCaptureRecovery(key,frozen())).rejects.toThrow("cannot safely coordinate");
  expect(localStorage.getItem(key)).toBeNull();
});
it("CROSS-TAB-009 failed storage persistence cannot authorize dispatch",async()=>{
  vi.spyOn(Storage.prototype,"setItem").mockImplementation(()=>{throw new Error("fixture quota");});
  await expect(freezeSiteCaptureRecovery(key,frozen())).rejects.toThrow("No job was submitted");
});
it("CROSS-TAB-010 denied reads expose a safe failure without private exception content",async()=>{
  vi.spyOn(Storage.prototype,"getItem").mockImplementation(()=>{throw new Error("private fixture detail");});
  await expect(freezeSiteCaptureRecovery(key,frozen())).rejects.toThrow("No new job was submitted");
});
it("CROSS-TAB-014 late acknowledgement cannot resurrect an explicitly cleared identity",()=>{
  const old=frozen();writeSiteCaptureRecovery(key,old);forgetSiteCaptureRecovery(key);
  const fresh=newSiteCaptureRecovery();writeSiteCaptureRecovery(key,fresh);
  expect(writeSiteCaptureRecovery(key,{...old,pending:{...old.pending!,acknowledged:true}})).toBe(false);
  expect(readSiteCaptureRecovery(key)).toEqual(fresh);
});
it("CROSS-TAB-015 stale autosave cannot replace an explicitly cleared identity",()=>{
  const old=frozen();writeSiteCaptureRecovery(key,old);forgetSiteCaptureRecovery(key);
  const fresh=newSiteCaptureRecovery();writeSiteCaptureRecovery(key,fresh);
  expect(writeSiteCaptureRecovery(key,{...old,pending:null})).toBe(false);expect(readSiteCaptureRecovery(key)).toEqual(fresh);
});
it("CROSS-TAB-016 retired pending authority cannot freeze under the fresh cleared identity",async()=>{
  const old=frozen();writeSiteCaptureRecovery(key,old);forgetSiteCaptureRecovery(key);
  const fresh=newSiteCaptureRecovery();writeSiteCaptureRecovery(key,fresh);
  await expect(freezeSiteCaptureRecovery(key,old)).rejects.toThrow("changed in another tab");
  expect(readSiteCaptureRecovery(key)).toEqual(fresh);
});
it("DURABILITY-VALIDATION-001 invalid frozen body preserves exact prior recovery bytes", async () => {
  const helper = await import("@/lib/siteCaptureDraft");
  const previous = frozen(); previous.pending = null;
  await helper.writeSiteCaptureRecoveryDurably(key, previous);
  const bytes = localStorage.getItem(key);
  const invalid = { ...previous, pending: { endpoint: "/api/inbound-request" as const, acknowledged: false,
    body: JSON.stringify({ requestId: previous.requestId, retryToken: previous.retryToken, buyerType: "site_operator",
      taskStatement: "A different task", siteLocation: previous.draft.location, captureRegion: previous.draft.region }) } };
  await expect(helper.writeSiteCaptureRecoveryDurably(key, invalid)).rejects.toThrow("could not be read");
  expect(localStorage.getItem(key)).toBe(bytes);
  expect(readSiteCaptureRecovery(key)).toEqual(previous);
  expect(durability.rows.get(key)?.value).toEqual(previous);
});
// The post form saves its draft with each letter typed: the stored bytes are read once per save, and the copy mirrored is
// parsed from what was written (profile, 2026-12-13: five reads of the same bytes per letter before).
it("DURABILITY-WRITE-001 a saved draft leaves both stores holding what was written, read once", async () => {
  const helper = await import("@/lib/siteCaptureDraft");
  const previous = frozen(); previous.pending = null;
  expect(await helper.writeSiteCaptureRecoveryDurably(key, previous)).toBe(true);
  const next = { ...previous, savedAt: previous.savedAt + 1, draft: { ...previous.draft, task: "Move sealed cartons" } };
  const getItem = vi.spyOn(Storage.prototype, "getItem");
  expect(await helper.writeSiteCaptureRecoveryDurably(key, next)).toBe(true);
  expect(getItem).toHaveBeenCalledTimes(1);
  getItem.mockRestore();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(next);
  expect(readSiteCaptureRecovery(key)).toEqual(next);
  expect(durability.rows.get(key)).toEqual({ retired: false, value: next });
});
it("DURABILITY-WRITE-002 a receipt over a frozen job mirrors the frozen job with its acknowledgement", async () => {
  const helper = await import("@/lib/siteCaptureDraft");
  const winner = frozen();
  expect(await helper.writeSiteCaptureRecoveryDurably(key, winner)).toBe(true);
  const receipt = { ...winner, savedAt: winner.savedAt - 100, draft: { ...winner.draft, task: "Changed" },
    pending: { ...winner.pending!, acknowledged: true } };
  expect(await helper.writeSiteCaptureRecoveryDurably(key, receipt)).toBe(true);
  const kept = { ...winner, pending: { ...winner.pending!, acknowledged: true } };
  expect(readSiteCaptureRecovery(key)).toEqual(kept);
  expect(durability.rows.get(key)).toEqual({ retired: false, value: kept });
});
it("DURABILITY-WRITE-003 a write under another identity is refused and leaves both stores as they were", async () => {
  const helper = await import("@/lib/siteCaptureDraft");
  const saved = frozen(); saved.pending = null;
  expect(await helper.writeSiteCaptureRecoveryDurably(key, saved)).toBe(true);
  const bytes = localStorage.getItem(key), mirrored = JSON.stringify(durability.rows.get(key));
  const other = newSiteCaptureRecovery(); other.draft = { ...other.draft, task: "Another tab's job" };
  expect(await helper.writeSiteCaptureRecoveryDurably(key, other)).toBe(false);
  expect(localStorage.getItem(key)).toBe(bytes);
  expect(JSON.stringify(durability.rows.get(key))).toBe(mirrored);
});
// The post form writes this browser's copy with each letter and the durable mirror once typing pauses
// (`writeSiteCaptureDraft`, `mirrorSiteCaptureDraft`, profile 2026-12-13). The pause writes the copy the store holds then.
const typed = (value: SiteCaptureRecovery, task: string, savedAt = value.savedAt + 1): SiteCaptureRecovery =>
  ({ ...value, pending: null, savedAt, draft: { ...value.draft, task } });
it.each([["mirrors that submission", false], ["keeps that submission when the mirror fails", true]])(
  "DURABILITY-DRAFT-001 a pause after another tab saved a submission %s, never the draft typed here", async (_case, fails) => {
  const submission = frozen(), draft: SiteCaptureRecovery = { ...submission, pending: null };
  expect(await writeSiteCaptureRecoveryDurably(key, draft)).toBe(true);
  // A letter typed here: this browser's copy only, until the pause.
  expect(await writeSiteCaptureDraft(key, typed(draft, "Move sealed cartons"))).toBe(true);
  expect(readSiteCaptureRecovery(key)?.draft.task).toBe("Move sealed cartons");
  expect(durability.rows.get(key)?.value).toEqual(draft);
  // Another tab presses the button before the pause: its freeze writes the submission to both stores.
  localStorage.setItem(key, JSON.stringify(submission)); durability.rows.set(key, { retired: false, value: submission });
  durability.fail = fails;
  if (fails) await expect(mirrorSiteCaptureDraft(key)).rejects.toThrow(); else await mirrorSiteCaptureDraft(key);
  expect(readSiteCaptureRecovery(key)).toEqual(submission);
  expect(durability.rows.get(key)?.value).toEqual(submission);
});
it("DURABILITY-DRAFT-002 after the account's drafts are cleared, a pause brings nothing back and a late letter is not kept", async () => {
  const accountKey = siteCaptureDraftKey("draft-owner-fixture", "default");
  const draft = frozen(); draft.pending = null;
  expect(await writeSiteCaptureRecoveryDurably(accountKey, draft)).toBe(true);
  expect(await writeSiteCaptureDraft(accountKey, typed(draft, "Move sealed cartons"))).toBe(true);
  expect(await clearSiteCaptureRecoveryForAccount("draft-owner-fixture")).toBe(true);
  await mirrorSiteCaptureDraft(accountKey);
  expect(localStorage.getItem(accountKey)).toBeNull();
  expect(durability.rows.get(accountKey)).toEqual({ value: null, retired: true });
  // A letter over a cleared copy writes both stores at once: the tombstone refuses it, and this browser's copy is undone.
  await expect(writeSiteCaptureDraft(accountKey, typed(draft, "Move sealed cartons to the dock", draft.savedAt + 2))).rejects.toThrow();
  expect(localStorage.getItem(accountKey)).toBeNull();
  expect(durability.rows.get(accountKey)).toEqual({ value: null, retired: true });
});
it("DURABILITY-DRAFT-003 a letter writes the mirror at once whenever waiting would leave it a minute behind", async () => {
  // A copy saved a while ago, typed in again: the first letter writes both stores, so the mirror is as old as the typing.
  const now = Date.now(), draft = frozen(); draft.pending = null; draft.savedAt = now - 3 * SITE_CAPTURE_MIRROR_LAG_MS;
  expect(await writeSiteCaptureRecoveryDurably(key, draft)).toBe(true);
  const first = typed(draft, "M", now - 2 * SITE_CAPTURE_MIRROR_LAG_MS);
  expect(await writeSiteCaptureDraft(key, first)).toBe(true);
  expect(durability.rows.get(key)?.value).toEqual(first);
  // The letters after it wait for the pause...
  const second = typed(first, "Mo");
  expect(await writeSiteCaptureDraft(key, second)).toBe(true);
  expect(durability.rows.get(key)?.value).toEqual(first);
  // ...unless they come a minute after the copy the mirror holds.
  const third = typed(second, "Mov", now - SITE_CAPTURE_MIRROR_LAG_MS);
  expect(await writeSiteCaptureDraft(key, third)).toBe(true);
  expect(durability.rows.get(key)?.value).toEqual(third);
  expect(readSiteCaptureRecovery(key)).toEqual(third);
  // A submission never waits for the pause.
  const submission = frozen(); submission.requestId = third.requestId; submission.retryToken = third.retryToken;
  submission.draft = third.draft; submission.savedAt = third.savedAt + 1;
  submission.pending!.body = JSON.stringify({ ...JSON.parse(submission.pending!.body), requestId: third.requestId,
    retryToken: third.retryToken, taskStatement: third.draft.task });
  expect(await writeSiteCaptureDraft(key, submission)).toBe(true);
  expect(durability.rows.get(key)?.value).toEqual(submission);
});
