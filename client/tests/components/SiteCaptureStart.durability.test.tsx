// @vitest-environment jsdom
/** Lifecycle contract with an explicit in-memory durability fake; native IDB proof is the browser runner. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SiteCaptureStart } from '@/components/site/SiteCaptureStart';
import { newSiteCaptureRecovery, siteCaptureDraftKey, SITE_CAPTURE_DRAFT_TTL_MS } from '@/lib/siteCaptureDraft';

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
    await vi.waitFor(() => expect(input).toHaveValue(label));
  } finally { places.answer = null; }
}

const places = vi.hoisted(() => ({ answer: null as null | ((url: string) => unknown) }));
const state = vi.hoisted(() => ({ user: null as any, rows: new Map<string, any>(), writes: vi.fn(), retireFailure: false, failWritesExcept: null as string | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: state.user, loading: false }) }));
vi.mock('@/lib/csrf', () => ({ withCsrfHeader: async (h: any) => h }));
vi.mock('@/lib/siteCaptureDurability', () => ({
    readDurableSiteCaptureRecovery: async (key: string) => state.rows.get(key) ?? null,
    writeDurableSiteCaptureRecovery: async (key: string, value: any, replace = false) => { if (state.failWritesExcept && value.requestId !== state.failWritesExcept)
        throw new Error('isolated durable write failure'); const old = state.rows.get(key); if (!replace && old && (old.retired || old.value?.requestId !== value.requestId || old.value?.retryToken !== value.retryToken))
        throw new Error('retired'); state.writes(key, value); state.rows.set(key, { value: JSON.parse(JSON.stringify(value)), retired: false }); },
    retireDurableSiteCaptureRecovery: async (key: string) => { if (state.retireFailure) throw new Error("isolated retirement failure"); state.rows.set(key, { value: null, retired: true }); },
    durableSiteCaptureRecoveryKeys: async () => [...state.rows.keys()],
}));
const fetchMock = vi.fn();
let hold = false;
let release: undefined | (() => Promise<void>);
let queued = 0;
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); state.rows.clear(); state.retireFailure = false; state.failWritesExcept = null; state.writes.mockClear(); state.user = { uid: 'old-owned-fixture', email: 'owned@example.invalid', getIdToken: async () => 'owned-fixture-token' }; hold = false; release = undefined; queued = 0; vi.stubGlobal('FormData', window.FormData); places.answer = null; vi.stubGlobal('fetch', (url: unknown, init?: unknown) => places.answer?.(String(url)) ?? fetchMock(url, init)); fetchMock.mockReset().mockResolvedValue({ ok: true, status: 200, json: async () => ({ workspaceType: 'site_operator', features: [] }) }); vi.stubGlobal('navigator', { userAgent: 'fixture', locks: { request: async (key: string, action: () => unknown) => { if (hold && key === siteCaptureDraftKey('old-owned-fixture', 'default')) {
            hold = false;
            queued++;
            return new Promise((resolve, reject) => { release = async () => { try {
                resolve(await action());
            }
            catch (e) {
                reject(e);
            } }; });
        } return action(); } } }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
// The form is on screen at once (walk finding F1); it has taken up its account's saved copy once it no longer holds a
// screen's height for the check.
async function ready() { await screen.findByRole('form', { name: 'Post a job' }); await vi.waitFor(() => expect(document.querySelector('.dj-start-pending')).toBeNull()); await act(async () => { }); }
// Both stores hold the fresh draft at once. The form then saves it as it settles (the same draft, a later `savedAt`), and
// that save reaches the mirror once the change pauses (`DRAFT_MIRROR_PAUSE_MS`), as a typed letter's does.
async function bothStoresHold(key: string, fresh: any) {
    expect({ ...state.rows.get(key).value, savedAt: fresh.savedAt }).toEqual(fresh);
    await vi.waitFor(() => expect(state.rows.get(key).value).toEqual(JSON.parse(localStorage.getItem(key)!)));
}
it('queued autosave checks mounted account inside the lock before writing', async () => {
    const view = render(<SiteCaptureStart />);
    await ready();
    const key = siteCaptureDraftKey('old-owned-fixture', 'default');
    const before = localStorage.getItem(key);
    const writes = state.writes.mock.calls.filter(c => c[0] === key).length;
    hold = true;
    fireEvent.change(document.querySelector('#start-task')!, { target: { value: 'Late old-account edit' } });
    await vi.waitFor(() => expect(queued).toBe(1));
    state.user = null;
    view.rerender(<SiteCaptureStart />);
    await ready();
    await act(async () => { await release!(); });
    expect(localStorage.getItem(key)).toBe(before);
    expect(state.writes.mock.calls.filter(c => c[0] === key)).toHaveLength(writes);
    expect(document.querySelector('#start-task')).toHaveValue('');
});
it('queued freeze checks mounted account inside the lock before dispatch', async () => {
    const view = render(<SiteCaptureStart />);
    await ready();
    fireEvent.change(document.querySelector('#start-task')!, { target: { value: 'Owned original task' } });
    fireEvent.change(document.querySelector('#start-location')!, { target: { value: 'Austin TX' } });
    await pickPlace("us");
    await act(async () => { });
    const key = siteCaptureDraftKey('old-owned-fixture', 'default');
    const before = localStorage.getItem(key);
    hold = true;
    fireEvent.submit(screen.getByRole('form'));
    await vi.waitFor(() => expect(queued).toBe(1));
    state.user = null;
    view.rerender(<SiteCaptureStart />);
    await ready();
    await act(async () => { await release!(); });
    expect(localStorage.getItem(key)).toBe(before);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
});

// Owner, 2026-11-12: the form never shows a "clear this browser's draft" control. A saved copy it cannot use starts a
// fresh draft on load, and a job this browser already saved offers "Start a new job", which replaces only this device's
// copy of it once both stores hold the fresh draft.
async function saveJob() {
    fetchMock.mockImplementation(async (_url,init)=>({ok:true,status:200,json:async()=>init?.method==='POST'?{captureUrl:'/capture-upload/owned-new-job-fixture'}:{workspaceType:'site_operator',features:[]}}));
    const first=render(<SiteCaptureStart />);await ready();
    for(const [id,value] of [['start-task','A saved description'],['start-location','Austin, TX']])fireEvent.change(document.querySelector('#'+id)!,{target:{value}});
    await pickPlace('us');
    fireEvent.submit(screen.getByRole('form'));await screen.findByRole('heading',{name:'Your job is saved.'});
    first.unmount();
    const view=render(<SiteCaptureStart />);await ready();
    await screen.findByRole('button',{name:'Return to saved job'});
    return view;
}
it('an unreadable saved copy starts a fresh draft in both stores, with nothing to clear', async () => {
    const key=siteCaptureDraftKey('old-owned-fixture','default');localStorage.setItem(key,'invalid-owned-fixture');
    render(<SiteCaptureStart />);await ready();
    expect(document.querySelector('#start-task')).toBeEnabled();expect(document.querySelector('#start-task')).toHaveValue('');
    const fresh=JSON.parse(localStorage.getItem(key)!);
    expect(fresh.pending).toBeNull();await bothStoresHold(key,fresh);
    expect(screen.queryByRole('button',{name:/clear/i})).toBeNull();
    expect(document.body).not.toHaveTextContent(/recovery details|browser's draft/i);
    expect(fetchMock.mock.calls.filter(c=>c[1]?.method==='POST')).toHaveLength(0);
});
it('a saved copy older than the limit starts a fresh draft instead of stopping the form', async () => {
    const key=siteCaptureDraftKey('old-owned-fixture','default');
    const old={...newSiteCaptureRecovery(),savedAt:Date.now()-SITE_CAPTURE_DRAFT_TTL_MS-60_000};
    old.draft={...old.draft,task:'A draft from last month'};
    localStorage.setItem(key,JSON.stringify(old));state.rows.set(key,{value:JSON.parse(JSON.stringify(old)),retired:false});
    render(<SiteCaptureStart />);await ready();
    expect(document.querySelector('#start-task')).toBeEnabled();expect(document.querySelector('#start-task')).toHaveValue('');
    const fresh=JSON.parse(localStorage.getItem(key)!);
    expect(fresh.requestId).not.toBe(old.requestId);expect(fresh.pending).toBeNull();await bothStoresHold(key,fresh);
    expect(document.body).not.toHaveTextContent(/could not safely check|clear this browser/i);
});
it('a saved job offers Start a new job, shown only once both stores hold the fresh draft', async () => {
    await saveJob();
    const key=siteCaptureDraftKey('old-owned-fixture','default'),before=localStorage.getItem(key);
    expect(JSON.parse(before!).pending.acknowledged).toBe(true);
    expect(screen.getByText('Your job is saved. Return to it to see where it stands.')).toBeInTheDocument();
    hold=true;fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));
    await vi.waitFor(()=>expect(queued).toBe(1));
    expect(screen.getByRole('button',{name:'Starting a new job…'})).toBeDisabled();
    expect(screen.getByRole('button',{name:'Return to saved job'})).toBeDisabled();
    expect(document.querySelector('#start-task')).toBeDisabled();
    expect(localStorage.getItem(key)).toBe(before);
    await act(async()=>{await release!();});
    await vi.waitFor(()=>expect(screen.queryByRole('button',{name:'Return to saved job'})).toBeNull());
    expect(document.querySelector('#start-task')).toBeEnabled();expect(document.querySelector('#start-task')).toHaveValue('');
    const fresh=JSON.parse(localStorage.getItem(key)!);
    expect(fresh.requestId).not.toBe(JSON.parse(before!).requestId);expect(fresh.pending).toBeNull();expect(fresh.draft.task).toBe('');
    await bothStoresHold(key,fresh);
    // Only this device's copy changed: the saved job was sent once and is not touched.
    expect(fetchMock.mock.calls.filter(c=>c[1]?.method==='POST')).toHaveLength(1);
});
it('a failed Start a new job keeps the saved job and says this browser could not save', async () => {
    await saveJob();
    const key=siteCaptureDraftKey('old-owned-fixture','default'),before=localStorage.getItem(key);
    state.retireFailure=true;fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));
    await screen.findByText(/This browser can't save your progress\. Try another browser/);
    expect(screen.getByRole('button',{name:'Return to saved job'})).toBeEnabled();
    expect(screen.getByRole('button',{name:'Start a new job ›'})).toBeEnabled();
    expect(localStorage.getItem(key)).toBe(before);
    state.retireFailure=false;fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));
    await vi.waitFor(()=>expect(document.querySelector('#start-task')).toBeEnabled());
    expect(screen.queryByText(/This browser can't save your progress\. Try another browser/)).toBeNull();
});
it('a Start a new job that fails after the tombstone puts the saved job back, so Return still works', async () => {
    await saveJob();
    const key=siteCaptureDraftKey('old-owned-fixture','default'),saved=JSON.parse(localStorage.getItem(key)!);
    // The old copy is tombstoned and forgotten, then the fresh generation's durable write fails.
    state.failWritesExcept=saved.requestId;fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));
    await screen.findByText(/This browser can't save your progress\. Try another browser/);
    expect(screen.getByRole('button',{name:'Return to saved job'})).toBeEnabled();
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({requestId:saved.requestId,retryToken:saved.retryToken,pending:{acknowledged:true}});
    expect(state.rows.get(key)).toMatchObject({retired:false,value:{requestId:saved.requestId,pending:{acknowledged:true}}});
    // The saved job's own copy is back, so returning to it resends the same submission.
    state.failWritesExcept=null;fireEvent.click(screen.getByRole('button',{name:'Return to saved job'}));
    await screen.findByRole('heading',{name:'Your job is saved.'});
    const posts=fetchMock.mock.calls.filter(c=>c[1]?.method==='POST');
    expect(posts).toHaveLength(2);expect(posts[1][1].body).toBe(posts[0][1].body);
});
it('an account switch drops a queued Start a new job without touching either account', async () => {
    const view=await saveJob();
    const oldKey=siteCaptureDraftKey('old-owned-fixture','default'),oldBefore=localStorage.getItem(oldKey);
    hold=true;fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));await vi.waitFor(()=>expect(queued).toBe(1));
    state.user=null;view.rerender(<SiteCaptureStart />);await ready();
    fireEvent.change(document.querySelector('#start-task')!,{target:{value:'New anonymous work must survive the old account'}});await act(async()=>{});
    const newKey=siteCaptureDraftKey(null,'default'),newBefore=localStorage.getItem(newKey);
    await act(async()=>{await release!();});
    expect(localStorage.getItem(oldKey)).toBe(oldBefore);expect(localStorage.getItem(newKey)).toBe(newBefore);
    expect(document.querySelector('#start-task')).toHaveValue('New anonymous work must survive the old account');
});
it('FIFO: a Start a new job queued before switching accounts A to B to A stays dropped', async () => {
    const oldUser=state.user,view=await saveJob();
    const key=siteCaptureDraftKey('old-owned-fixture','default'),before=localStorage.getItem(key);
    // Model the real same-key FIFO, so returning-A hydration queues behind the old request rather than jumping it.
    const queues=new Map<string,Promise<unknown>>();
    vi.stubGlobal('navigator',{userAgent:'fixture',locks:{request:(scope:string,action:()=>unknown)=>{
      const request=(queues.get(scope)??Promise.resolve()).then(action);queues.set(scope,request.catch(()=>{}));return request;
    }}});
    let unlock!:()=>void;
    const blocker=navigator.locks.request(key,()=>new Promise<void>(resolve=>{unlock=resolve;}));
    await vi.waitFor(()=>expect(unlock).toBeDefined());
    fireEvent.click(screen.getByRole('button',{name:'Start a new job ›'}));
    expect(screen.getByRole('button',{name:'Starting a new job…'})).toBeDisabled();
    state.user=null;view.rerender(<SiteCaptureStart />);await ready();
    state.user=oldUser;view.rerender(<SiteCaptureStart />);
    // A fresh form, still checking the account's saved copy behind the queued request: nothing of it is offered yet.
    expect(document.querySelector('.dj-start-pending')).not.toBeNull();
    expect(screen.queryByRole('button',{name:'Return to saved job'})).toBeNull();
    expect(screen.getByRole('button',{name:'Post my job'})).toBeDisabled();
    await act(async()=>{unlock();await blocker;});
    await screen.findByRole('button',{name:'Return to saved job'});
    expect(localStorage.getItem(key)).toBe(before);
    expect(screen.getByRole('button',{name:'Start a new job ›'})).toBeEnabled();
});
