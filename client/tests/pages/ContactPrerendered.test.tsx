/**
 * `/contact/robot-team` is prerendered for a visitor and adopted by the browser as it is (`hydrateRoot`, `main.tsx`).
 * Measured layout shift (2026-12-12), a full load after "Accept and see jobs": a signed-in company's page was the visitor's
 * until the sign-in answered, then moved into the job board's columns, and the header's links changed width twice. In a
 * browser that holds a saved session, the page and its header now take the board's loading layout straight after the
 * prerendered page is adopted, as new elements, without a mismatch and without anything of the account.
 */
import { act, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const firebase = vi.hoisted(() => ({ onAuthStateChanged: vi.fn((..._args: unknown[]) => () => {}), getUserData: vi.fn(async (_uid: string): Promise<unknown> => null) }));
vi.mock("wouter", () => ({ useLocation: () => ["/contact/robot-team", vi.fn()] }));
vi.mock("@/lib/firebase", () => ({
  auth: {},
  browserLocalPersistence: {},
  firebasePersistence: vi.fn(async () => {}),
  onAuthStateChanged: firebase.onAuthStateChanged,
  getUserData: firebase.getUserData,
}));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));

import { AuthProvider } from "@/contexts/AuthContext";
import { SiteLayout } from "@/components/site/SiteLayout";
import Contact from "@/pages/Contact";

const SESSION_KEY = "firebase:authUser:fixture-key:[DEFAULT]";
const page = () => <AuthProvider><SiteLayout><Contact /></SiteLayout></AuthProvider>;
const read = vi.fn((..._args: unknown[]): Promise<unknown> => new Promise(() => undefined));
let container: HTMLDivElement;

beforeEach(() => {
  window.localStorage.clear();
  read.mockReset().mockImplementation(() => new Promise(() => undefined));
  firebase.onAuthStateChanged.mockReset().mockImplementation(() => () => {});
  firebase.getUserData.mockReset().mockResolvedValue(null);
  vi.stubGlobal("fetch", read);
  container = document.createElement("div");
  document.body.appendChild(container);
});
afterEach(() => {
  container.remove();
  vi.unstubAllGlobals();
});

/** The page as the prerender step draws it, adopted by a browser with or without a saved session. */
async function adopt(session: boolean) {
  container.innerHTML = renderToString(page());
  const prerendered = {
    title: container.querySelector("h1#robot-team-title"),
    links: container.querySelector(".bare-site-links"),
    brand: container.querySelector(".ms-brand"),
    footer: container.querySelector("footer"),
  };
  if (session) window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
  const mismatch = vi.fn();
  let root: ReturnType<typeof hydrateRoot> | undefined;
  await act(async () => { root = hydrateRoot(container, page(), { onRecoverableError: mismatch }); });
  return { prerendered, mismatch, unmount: () => act(() => root?.unmount()) };
}

describe("the prerendered robot page", () => {
  it("is a visitor's, as before", async () => {
    container.innerHTML = renderToString(page());
    expect(container.querySelector(".rt-apply-page")).not.toBeNull();
    expect(container.querySelector("h1#robot-team-title")).toHaveTextContent("Get access to jobs");
    expect(container.querySelector(".bare-site-links")).toHaveTextContent("Sign in");
  });

  it("takes the board's loading layout and holds the header's links once adopted in a browser with a saved session", async () => {
    const { prerendered, mismatch, unmount } = await adopt(true);
    expect(mismatch).not.toHaveBeenCalled();
    // The board's loading layout, as new elements in place of the visitor's.
    expect(container.querySelector(".rt-board-page")).toHaveClass("cw", "bare-site-loading");
    expect(container.querySelector(".rt-board")).toHaveClass("rt-board-company");
    expect(container.querySelector("h1#robot-team-title")).toHaveTextContent("Find jobs");
    expect(prerendered.title?.isConnected).toBe(false);
    expect(container.querySelector("#robot-team-access [role=status]")).toHaveTextContent("Loading…");
    // The header: no links until the account is read, in a new place; the brand and the footer are the adopted ones.
    expect(container.querySelector(".bare-site-links")).toBeEmptyDOMElement();
    expect(prerendered.links?.isConnected).toBe(false);
    expect(container.querySelector(".ms-brand")).toBe(prerendered.brand);
    expect(container.querySelector("footer")).toBe(prerendered.footer);
    // Nothing of the account, and nothing read before the sign-in answers. The row holds an invisible, unannounced
    // stand-in of Overview's size (main's, so the jobs do not move down when it arrives), not the link.
    expect(container.querySelector("a.rt-board-overview")).toBeNull();
    expect(container.querySelector("span.rt-board-overview")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector('[aria-labelledby="ch-aside"]')).toBeNull();
    expect(container.querySelector("form[aria-label='Deployment company access request']")).toBeNull();
    expect(read).not.toHaveBeenCalled();
    expect(firebase.onAuthStateChanged).toHaveBeenCalledTimes(1);
    unmount();
  });

  // The rest of the load for an approved company: the sign-in answers (the account's record is read after it), then the
  // record, then the jobs. Nothing drawn after the page was adopted is drawn again or moved: the title and the board are
  // the same elements throughout, and the header's links come once, as the account's own.
  it("keeps the board's elements while the sign-in, the account and the jobs answer, and draws the links once", async () => {
    let answer: (user: unknown) => Promise<void> = async () => undefined;
    firebase.onAuthStateChanged.mockImplementation((_auth: unknown, next: unknown) => { answer = next as typeof answer; return () => {}; });
    let record: (data: unknown) => void = () => undefined;
    firebase.getUserData.mockImplementation(() => new Promise(resolve => { record = resolve; }));
    let respond: (response: unknown) => void = () => undefined;
    read.mockImplementation(() => new Promise(resolve => { respond = resolve; }));
    const { mismatch, unmount } = await adopt(true);
    await waitFor(() => expect(firebase.onAuthStateChanged).toHaveBeenCalledTimes(1));
    const title = container.querySelector("h1#robot-team-title");
    const board = container.querySelector(".rt-board");
    const links = container.querySelector(".bare-site-links");
    let signedIn: Promise<void> = Promise.resolve();
    await act(async () => { signedIn = answer({ uid: "company-1", email: "ops@north.example.test", getIdTokenResult: async () => ({ claims: {} }) }); });
    // Signed in, the record still being read: nothing changes.
    expect(container.querySelector(".bare-site-links")).toBe(links);
    expect(links).toBeEmptyDOMElement();
    expect(container.querySelector("h1#robot-team-title")).toBe(title);
    expect(read).not.toHaveBeenCalled();
    await act(async () => { record({ buyerType: "robot_team", finishedOnboarding: true }); await signedIn; });
    const header = container.querySelector(".bare-site-links");
    expect(header).not.toBe(links);
    expect([...header!.querySelectorAll("a")].map(link => link.textContent)).toEqual(["Companies", "Overview", "Find jobs", "Settings"]);
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(async () => { respond({ ok: true, json: async () => ({ items: [],
      access: { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false } }) }); });
    await waitFor(() => expect(container.querySelector(".rt-board-overview")).toHaveAttribute("href", "/app"));
    expect(container.querySelector(".rt-board-page")).not.toHaveClass("bare-site-loading");
    expect(container.querySelector("h1#robot-team-title")).toBe(title);
    expect(container.querySelector(".rt-board")).toBe(board);
    expect(container.querySelector(".bare-site-links")).toBe(header);
    expect(mismatch).not.toHaveBeenCalled();
    unmount();
  });

  it("stays the visitor's page, element for element, in a browser with no saved session", async () => {
    const { prerendered, mismatch, unmount } = await adopt(false);
    expect(mismatch).not.toHaveBeenCalled();
    expect(container.querySelector(".rt-apply-page")).not.toBeNull();
    expect(container.querySelector("h1#robot-team-title")).toBe(prerendered.title);
    expect(container.querySelector(".bare-site-links")).toBe(prerendered.links);
    expect(prerendered.links).toHaveTextContent("Sign in");
    unmount();
  });
});

// Firebase's own start (`getAuth`: IndexedDB first, then local storage) moves a saved user out of local storage into
// IndexedDB and deletes the local key; the provider's `setPersistence(browserLocalPersistence)` moves it back afterwards.
// Measured 2026-12-12 on a throttled phone (390x844), a full load after "Accept and see jobs": Firebase, started at boot,
// was in before React adopted the page, so the page read no saved session, stayed the visitor's, and became the board's
// loading layout in the same elements when the sign-in answered (CLS 0.051): the title from y=151 to y=97 (the way back
// above it on the visitor's page), the jobs' column from y=155 (the application, from the title's row down) to y=181.
// The page now reads the session as this browser held it when the page loaded.
describe("the robot page while Firebase starts, which empties local storage's saved session for a moment", () => {
  const COMPANY = { uid: "company-1", email: "ops@north.example.test", getIdTokenResult: async () => ({ claims: {} }) };
  const APPROVED = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };

  /** The page's code as a full load runs it, in a browser holding a saved session: the session is read as the code first runs. */
  async function loadPage() {
    vi.resetModules();
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ uid: "fixture" }));
    const [auth, layout, contact, signal] = await Promise.all([import("@/contexts/AuthContext"), import("@/components/site/SiteLayout"),
      import("@/pages/Contact"), import("@/lib/firebaseLoadSignal")]);
    const { AuthProvider: Provider } = auth;
    const { SiteLayout: Layout } = layout;
    const Page = contact.default;
    return {
      page: () => <Provider><Layout><Page /></Layout></Provider>,
      /** Firebase's module runs, and its start moves the saved user out of local storage. */
      firebaseStarts: () => { window.localStorage.removeItem(SESSION_KEY); signal.markFirebaseClientLoaded(); },
    };
  }

  /**
   * Firebase's sign-in as the provider meets it: every listener hears the user once Firebase knows it, and a listener added
   * after that hears it at once. The account's record and the job list answer every read, and the reads are counted.
   */
  function firebaseAnswers() {
    const listeners = new Set<(user: unknown) => Promise<void> | void>();
    let known: { user: unknown } | null = null;
    firebase.onAuthStateChanged.mockImplementation((_auth: unknown, next: unknown) => {
      const listener = next as (user: unknown) => Promise<void>;
      listeners.add(listener);
      if (known) { const { user } = known; void Promise.resolve().then(() => listener(user)); }
      return () => { listeners.delete(listener); };
    });
    let record: (data: unknown) => void = () => undefined;
    const recordRead = new Promise(resolve => { record = resolve; });
    firebase.getUserData.mockImplementation(() => recordRead);
    let respond: (response: unknown) => void = () => undefined;
    read.mockImplementation(() => new Promise(resolve => { respond = resolve; }));
    return {
      signIn: (user: unknown) => { known = { user }; return Promise.all([...listeners].map(listener => listener(user))); },
      record: (data: unknown) => record(data),
      jobs: (access: unknown) => respond({ ok: true, json: async () => ({ items: [], access }) }),
    };
  }

  async function hydrate(page: () => ReactElement) {
    const mismatch = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => { root = hydrateRoot(container, page(), { onRecoverableError: mismatch }); });
    return { mismatch, unmount: () => act(() => root?.unmount()) };
  }

  /** The sign-in answers an approved company, then its record, then the jobs: the title and the board stay `title` and `board`. */
  async function approvedCompanyArrives(answers: ReturnType<typeof firebaseAnswers>, title: Element | null, board: Element | null) {
    await waitFor(() => expect(firebase.onAuthStateChanged).toHaveBeenCalled());
    let signedIn: Promise<unknown> = Promise.resolve();
    await act(async () => { signedIn = answers.signIn(COMPANY); });
    expect(container.querySelector("h1#robot-team-title")).toBe(title);
    expect(container.querySelector(".rt-board")).toBe(board);
    expect(container.querySelector(".rt-apply-page")).toBeNull();
    await act(async () => { answers.record({ buyerType: "robot_team", finishedOnboarding: true }); await signedIn; });
    await waitFor(() => expect(read).toHaveBeenCalled());
    await act(async () => { answers.jobs(APPROVED); });
    await waitFor(() => expect(container.querySelector(".rt-board-overview")).toHaveAttribute("href", "/app"));
    expect(container.querySelector(".rt-board-page")).not.toHaveClass("bare-site-loading");
    expect(container.querySelector("h1#robot-team-title")).toBe(title);
    expect(container.querySelector(".rt-board")).toBe(board);
    // One sign-in, one read of the account's record and one of the jobs: the provider kept its first listener while
    // Firebase's start had the session out of local storage (before, 2 listeners and 2 record reads on the laptop's order).
    expect(firebase.onAuthStateChanged).toHaveBeenCalledTimes(1);
    expect(firebase.getUserData).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledTimes(1);
  }

  // The phone's order: Firebase is in before React adopts the page.
  it("draws the board as new elements once adopted, and keeps them through the sign-in, when Firebase started first", async () => {
    const { page, firebaseStarts } = await loadPage();
    const answers = firebaseAnswers();
    container.innerHTML = renderToString(page());
    const visitorTitle = container.querySelector("h1#robot-team-title");
    expect(visitorTitle).toHaveTextContent("Get access to jobs");
    firebaseStarts();
    const { mismatch, unmount } = await hydrate(page);
    expect(mismatch).not.toHaveBeenCalled();
    // Not the visitor's page waiting for the sign-in: the board's loading layout, as new elements.
    expect(visitorTitle?.isConnected).toBe(false);
    expect(container.querySelector(".rt-board-page")).toHaveClass("cw", "bare-site-loading");
    expect(container.querySelector(".rt-board")).toHaveClass("rt-board-company");
    expect(container.querySelector(".b-back")).toBeNull();
    const title = container.querySelector("h1#robot-team-title");
    expect(title).toHaveTextContent("Find jobs");
    expect(container.querySelector("#robot-team-access")).toHaveClass("cw-main", "rt-board-jobs");
    await approvedCompanyArrives(answers, title, container.querySelector(".rt-board"));
    expect(mismatch).not.toHaveBeenCalled();
    unmount();
  });

  // The laptop's order: React adopts the page first, then Firebase starts before the sign-in answers.
  it("keeps the board's elements through the sign-in when Firebase starts after the page was adopted", async () => {
    const { page, firebaseStarts } = await loadPage();
    const answers = firebaseAnswers();
    container.innerHTML = renderToString(page());
    const { mismatch, unmount } = await hydrate(page);
    const title = container.querySelector("h1#robot-team-title");
    expect(title).toHaveTextContent("Find jobs");
    expect(container.querySelector(".rt-board-page")).toHaveClass("bare-site-loading");
    act(() => firebaseStarts());
    await approvedCompanyArrives(answers, title, container.querySelector(".rt-board"));
    expect(mismatch).not.toHaveBeenCalled();
    unmount();
  });

  // A saved session that answers no account (it lapsed): the visitor's page comes as new elements, not the board's moved.
  it("draws the visitor's page as new elements when the saved session answers no account", async () => {
    const { page, firebaseStarts } = await loadPage();
    const answers = firebaseAnswers();
    container.innerHTML = renderToString(page());
    firebaseStarts();
    const { mismatch, unmount } = await hydrate(page);
    const boardTitle = container.querySelector("h1#robot-team-title");
    expect(boardTitle).toHaveTextContent("Find jobs");
    await waitFor(() => expect(firebase.onAuthStateChanged).toHaveBeenCalled());
    await act(async () => { await answers.signIn(null); });
    expect(container.querySelector(".rt-apply-page")).not.toBeNull();
    expect(container.querySelector("h1#robot-team-title")).toHaveTextContent("Get access to jobs");
    expect(boardTitle?.isConnected).toBe(false);
    expect(container.querySelector("form[aria-label='Deployment company access request']")).not.toBeNull();
    expect(mismatch).not.toHaveBeenCalled();
    unmount();
  });
});
