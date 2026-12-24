// @vitest-environment jsdom
/** A page load on which Firebase's database has not yet said whose session it holds. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { US_MEASUREMENT_PRIVACY_VERSION, legalEffectiveAtMs } from "@/lib/legalAcceptance";

vi.mock("@/lib/client-env", async original => ({
  ...await original<typeof import("@/lib/client-env")>(),
  measurementConfig: () => ({ analytics: true, replay: true, pixelId: "12345678", usStartsOn: true, accountsTold: false }),
}));
vi.mock("@/lib/metaPixel", () => ({ firePixel: vi.fn(), clearPixel: vi.fn() }));
vi.mock("@/lib/csrf", () => ({ getCsrfToken: async () => "csrf" }));

const VISITOR = "fullshift.measurement.visitor.v1", SESSION = "fullshift.measurement.session.v1";
const visitor = "1bbf6880-99f2-4937-9ac1-ec953bc965c6", session = "440367a2-6c14-4d6b-bcad-33eef70163c1";
const IN_FORCE = legalEffectiveAtMs(US_MEASUREMENT_PRIVACY_VERSION);
const post = vi.fn(async (_url: string, _options: RequestInit) => ({ status: 200 }));
let stop: (() => void) | undefined;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"], now: IN_FORCE + 60_000 });
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "America/Chicago" } as Intl.ResolvedDateTimeFormatOptions);
  localStorage.clear(); sessionStorage.clear(); post.mockClear();
  history.replaceState({}, "", "/");
  localStorage.setItem(VISITOR, JSON.stringify({ id: visitor, until: Date.now() + 86400000 }));
  sessionStorage.setItem(SESSION, JSON.stringify({ id: session, visitor, returning: false, test: false,
    last: Date.now() - 1000, tags: { source: "ig", medium: "paid_social", ad: "120252725030760564" } }));
  vi.stubGlobal("fetch", post);
});
afterEach(() => { stop?.(); stop = undefined; vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

/** Install the page's measurement while the database holds its answer, then let it answer. */
async function load(account?: object) {
  let answer!: () => void;
  const held = new Promise<void>(resolve => { answer = resolve; });
  const request = (result: unknown) => {
    const pending: Record<string, any> = {};
    setTimeout(() => { pending.result = result; pending.onsuccess?.(); }, 0);
    return pending;
  };
  const store = { getAll: () => request(account ? [{ fbase_key: "firebase:authUser:key:[DEFAULT]", value: account }] : []) };
  vi.stubGlobal("indexedDB", { databases: () => held.then(() => [{ name: "firebaseLocalStorageDb" }]),
    open: () => request({ objectStoreNames: { contains: () => true }, transaction: () => ({ objectStore: () => store }), close: () => {} }) });
  const consent = await import("@/lib/measurementConsent");
  const metrics = await import("@/lib/visitMetrics");
  stop = metrics.installVisitMetrics();
  const before = { sent: post.mock.calls.length, headers: metrics.measurementHeaders(), stored: localStorage.getItem(VISITOR) };
  const answered = new Promise(resolve => window.addEventListener(consent.CHOICES_CHANGED, resolve, { once: true }));
  answer();
  await answered;
  await new Promise(resolve => setTimeout(resolve, 0));
  return before;
}

it("keeps the visitor, the session and its ad across a page load", async () => {
  const before = await load();
  expect(before).toMatchObject({ sent: 0, headers: {} });
  expect(post).toHaveBeenCalledOnce();
  // One request, with the visit's fields once and its one event.
  const { events, ...visit } = JSON.parse(String(post.mock.calls[0][1].body));
  expect(visit).toMatchObject({ visitor, session, tags: { ad: "120252725030760564" } });
  expect(events).toEqual([expect.objectContaining({ name: "page_view" })]);
});

it("still removes the identifiers, having sent nothing, when an older untold account is signed in", async () => {
  const before = await load({ createdAt: String(IN_FORCE - 1) });
  expect(before).toMatchObject({ sent: 0, headers: {} });
  expect(post).not.toHaveBeenCalled();
  expect(localStorage.getItem(VISITOR)).toBeNull();
  expect(sessionStorage.getItem(SESSION)).toBeNull();
});
