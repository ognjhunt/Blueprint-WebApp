/**
 * `/contact/robot-team` is prerendered for a visitor and adopted by the browser as it is (`hydrateRoot`, `main.tsx`).
 * Measured layout shift (2026-12-12), a full load after "Accept and see jobs": a signed-in company's page was the visitor's
 * until the sign-in answered, then moved into the job board's columns, and the header's links changed width twice. In a
 * browser that holds a saved session, the page and its header now take the board's loading layout straight after the
 * prerendered page is adopted, as new elements, without a mismatch and without anything of the account.
 */
import { act, waitFor } from "@testing-library/react";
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
    expect(container.querySelector("h1#robot-team-title")).toHaveTextContent("Apply to see jobs");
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
    // Nothing of the account, and nothing read before the sign-in answers.
    expect(container.querySelector(".rt-board-overview")).toBeNull();
    expect(container.querySelector('[aria-labelledby="ch-aside"]')).toBeNull();
    expect(container.querySelector("form[aria-label='Deployment company application']")).toBeNull();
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
    expect([...header!.querySelectorAll("a")].map(link => link.textContent)).toEqual(["Overview", "Find jobs", "Settings"]);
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
