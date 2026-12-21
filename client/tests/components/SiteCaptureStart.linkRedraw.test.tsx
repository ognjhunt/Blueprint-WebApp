// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { JOB_EXAMPLES } from "@/lib/jobExamples";

// The posting form's own tests: posting is off by default until both sides are ready (owner, 2026-12-21), so this file
// turns it on. What a site sees while it is off is in SiteCaptureStart.postingOff.test.tsx.
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()), POSTING_OPEN: true }));

/**
 * A link's example fills the description when the browser's saved copy is checked (`takeUpSavedCopy`, `fillFromLink`),
 * by redrawing the form; it fills only a form nothing was typed in. What is typed between that check and the redraw
 * must not be lost: CI, 2026-12-08 and 2026-12-09, the address typed into a form opened from an example tile was
 * redrawn away, under load, and its suggestions never came (`e2e/description-first-intake.spec.ts`). The check and the
 * redraw are one step, with no turn of the browser between them in which a keystroke can land.
 */
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: null, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
const durability = vi.hoisted(() => ({ rows: new Map<string, unknown>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => durability.rows.get(key) ?? null,
  writeDurableSiteCaptureRecovery: async (key: string, value: unknown) => {
    durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) });
  },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const wasActEnvironment = actEnvironment.IS_REACT_ACT_ENVIRONMENT;
beforeEach(() => {
  durability.rows.clear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
});
afterEach(() => {
  cleanup();
  delete window.__jobEmailLink;
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = wasActEnvironment;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("keeps an outreach check available when typing beats draft recovery", async () => {
  window.history.replaceState(null, "", "/post");
  window.__jobEmailLink = { token: "ab".repeat(24), until: Date.now() + 60000 };
  const { container, findByRole } = render(<SiteCaptureStart />);
  const words = "Inspect incoming boxes for damage before sorting.";
  fireEvent.change(container.querySelector("#start-task")!, { target: { value: words } });
  expect(await findByRole("button", { name: "Check my job" })).toBeEnabled();
  expect(container.querySelector("#start-task")).toHaveValue(words);
  expect(container.querySelector("#ai-notice")).toHaveTextContent("original email invitation");
});

const turn = () => new Promise<void>(resolve => setImmediate(resolve));

it("allows typing a task immediately but keeps example numbers read-only until the draft has loaded", async () => {
  const { container } = render(<SiteCaptureStart />);
  const hours = () => container.querySelector<HTMLInputElement>("#start-week-hours")!;
  expect(container.querySelector<HTMLTextAreaElement>("#start-task")!.disabled).toBe(false);
  expect(hours().disabled).toBe(true);
  await waitFor(() => expect(hours().disabled).toBe(false));
});

it("keeps an address typed while a link's example is being filled in", async () => {
  const words = JOB_EXAMPLES[1].starter;
  window.history.replaceState(null, "", `/post?job=${encodeURIComponent(words)}&example=${JOB_EXAMPLES[1].key}`);
  // The browser's own turns, as on a page: React schedules its work and a keystroke lands between two of them.
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
  const typeAddress = () => {
    const field = document.querySelector<HTMLInputElement>("#start-location")!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setValue.call(field, "Austin");
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  // The moment the link's words are saved is the moment the form decided to fill them in. A loaded machine is slow
  // there (as CI was), and the person types in the browser's next turn.
  let typed = false;
  const setItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
    setItem.call(this, key, value);
    if (!typed && value.includes(JSON.stringify(words).slice(1, -1))) {
      typed = true;
      const until = Date.now() + 20;
      while (Date.now() < until) { /* a loaded machine */ }
      setImmediate(typeAddress);
    }
  });
  render(<SiteCaptureStart />);
  for (let i = 0; i < 200 && !(typed && document.querySelector<HTMLTextAreaElement>("#start-task")?.value === words); i++) await turn();
  for (let i = 0; i < 20; i++) await turn();
  expect(typed).toBe(true);
  expect(document.querySelector("#start-task")).toHaveValue(words);
  expect(document.querySelector("#start-location")).toHaveValue("Austin");
});

// The redraw replaces the fields; the one the person was in keeps the focus, so what they type next reaches it (CI,
// 2026-12-09: Playwright's `fill` focuses the field, then inserts the text; the redraw between the two lost the text).
it("keeps the focus in the field the person is in while a link's example is filled in", async () => {
  const words = JOB_EXAMPLES[1].starter;
  window.history.replaceState(null, "", `/post?job=${encodeURIComponent(words)}&example=${JOB_EXAMPLES[1].key}`);
  actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
  render(<SiteCaptureStart />);
  const before = document.querySelector<HTMLInputElement>("#start-location")!;
  before.focus();
  for (let i = 0; i < 200 && document.querySelector<HTMLTextAreaElement>("#start-task")?.value !== words; i++) await turn();
  for (let i = 0; i < 20; i++) await turn();
  expect(document.querySelector("#start-task")).toHaveValue(words);
  const after = document.querySelector<HTMLInputElement>("#start-location")!;
  expect(after).not.toBe(before);
  expect(document.activeElement).toBe(after);
});
