/**
 * Every public page is prerendered and taken up by React (`hydrateRoot`, main.tsx). Between the two the page is on
 * screen and takes typing, and the browser that takes it up is not the machine that built it: another year, other
 * settings. Each page here is rendered as the build renders it, typed into, and then hydrated in next year's browser
 * with "reduce motion" on: React must report no mismatch, and nothing typed may be lost.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, fireEvent } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { AppRoot } from "@/app/AppRoot";
import { preloadMatchedRoute } from "@/app/routes";

vi.mock("@/lib/csrf", async original => ({ ...(await original<typeof import("@/lib/csrf")>()),
  withCsrfHeader: async (headers: Record<string, string>) => headers }));

const PAGES = ["/", "/jobs", "/questions", "/beta", "/companies", "/contact/robot-team", "/post", "/contact/site-operator",
  "/sign-in", "/signup", "/signup/business", "/forgot-password", "/privacy", "/terms"];

it("covers every page the build prerenders", () => {
  const script = readFileSync(path.resolve(__dirname, "../../../scripts/prerender.tsx"), "utf8");
  const table = script.slice(script.indexOf("const staticRoutes"), script.indexOf("const rootPattern"));
  const built = [...table.matchAll(/path: "([^"]+)"/g)].map(match => match[1]!);
  // A path the client redirects is replaced, not hydrated; the fallback is not a page.
  const hydrated = built.filter(route => !route.startsWith("/__") && !["/signup/robot-team", "/signup/site-operator"].includes(route));
  expect(hydrated.sort()).toEqual([...PAGES].sort());
});

/** The markup as the build makes it: with no window, on the build's clock. */
async function prerendered(route: string) {
  await preloadMatchedRoute(route);
  const render = () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try { return renderToString(<AppRoot ssrPath={route} />); }
    finally { quiet.mockRestore(); vi.unstubAllGlobals(); }
  };
  render();
  await new Promise(resolve => setImmediate(resolve));
  return render();
}

const TYPABLE = 'textarea, input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="search"], input[type="url"], input[type="tel"]';
/** The value React would draw into the field; undefined where the field keeps its own (uncontrolled). */
function heldByReact(field: Element): unknown {
  const key = Object.keys(field).find(name => name.startsWith("__reactProps$"));
  return key ? (field as unknown as Record<string, { value?: unknown }>)[key]!.value : undefined;
}
let root: Root | undefined;
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = undefined;
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});
afterAll(() => { vi.restoreAllMocks(); });

const reply = () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });

/** The built page on screen, its boxes typed in as `fill` says, then taken up by React as the browser does. */
async function takeUp(route: string, fill: (page: HTMLElement) => void, { nextYear = false, reduceMotion = false } = {}) {
  window.history.replaceState(null, "", route);
  const markup = await prerendered(route);
  const container = document.createElement("div");
  container.innerHTML = markup;
  document.body.append(container);
  fill(container);
  if (nextYear) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(new Date().getFullYear() + 1, 0, 2));
  }
  if (reduceMotion) vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  const request = vi.fn(async (_url: string, _init?: RequestInit) => reply());
  vi.stubGlobal("fetch", request);
  const mismatches: string[] = [];
  await preloadMatchedRoute(route);
  await act(async () => {
    root = hydrateRoot(container, <AppRoot />, { onRecoverableError: error => { mismatches.push(String((error as Error).message)); } });
  });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
  return { container, request, mismatches };
}
const press = async (element: Element) => {
  await act(async () => { fireEvent.click(element); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
};
const button = (page: HTMLElement, name: string) => [...page.querySelectorAll("button")].find(entry => entry.textContent!.trim() === name)!;
const bodyTo = (request: ReturnType<typeof vi.fn>, url: string) => {
  const call = request.mock.calls.find(entry => entry[0] === url);
  return call ? JSON.parse(String((call[1] as RequestInit).body)) : undefined;
};

it.each(PAGES)("%s is taken up as it stands, keeping what was typed", async route => {
  let fields: HTMLInputElement[] = [];
  const typed = (field: HTMLInputElement) => field.type === "email" ? "dana@example.test" : "typed early";
  const { container, mismatches } = await takeUp(route, page => {
    fields = [...page.querySelectorAll<HTMLInputElement>(TYPABLE)].filter(field => !field.disabled && !field.readOnly
      // What a visitor can reach before the page's script runs.
      && !field.closest("[hidden], details:not([open])"));
    fields.forEach(field => { field.value = typed(field); });
  }, { nextYear: true, reduceMotion: true });
  // A field's own state is drawn again when it is left, as it is by the first press elsewhere.
  for (const field of fields) {
    await act(async () => { fireEvent.focus(field); });
    await act(async () => { fireEvent.blur(field); });
  }

  expect(mismatches).toEqual([]);
  expect(fields.filter(field => !field.isConnected).length).toBe(0);
  const expected = fields.map(field => [field.id || field.name, typed(field)]);
  expect(fields.map(field => [field.id || field.name, field.value])).toEqual(expected);
  // A field React holds the value of must hold the same words, or its next draw erases them and its press sends nothing.
  expect(fields.map(field => [field.id || field.name, heldByReact(field) ?? typed(field)])).toEqual(expected);
});

it("carries the words typed early in the home box to /post", async () => {
  const { container } = await takeUp("/", page => { page.querySelector("textarea")!.value = "Pack 400 orders a day"; });
  await press(button(container, "Check my job"));
  expect(window.location.pathname).toBe("/post");
  expect(window.history.state?.bpJob).toBe("Pack 400 orders a day");
});

it("emails the sign-in link to the address typed early", async () => {
  const { container, request } = await takeUp("/sign-in", page => { page.querySelector<HTMLInputElement>("#email")!.value = "dana@example.test"; });
  await press(button(container, "Email me a link"));
  expect(bodyTo(request, "/api/robot-team-access/email-link")?.email).toBe("dana@example.test");
  expect(container.textContent).not.toContain("Enter your email.");
});

it("sends a password reset to the address in the box, and confirms that one", async () => {
  const { container, request } = await takeUp("/forgot-password", page => { page.querySelector<HTMLInputElement>("#email")!.value = "dana@example.test"; });
  await press(button(container, "Send reset link"));
  expect(bodyTo(request, "/api/password-reset")).toEqual({ email: "dana@example.test" });
  expect(container.textContent).toContain("If an account exists for dana@example.test");
});

it("never sends or confirms an empty address", async () => {
  const { container, request } = await takeUp("/forgot-password", () => {});
  await act(async () => { fireEvent.submit(container.querySelector("form")!); });
  expect(request.mock.calls.filter(call => call[0] === "/api/password-reset")).toEqual([]);
  expect(container.textContent).not.toContain("If an account exists");
});

it("starts still, and says so, under \"reduce motion\"", async () => {
  const { container, mismatches } = await takeUp("/", () => {}, { reduceMotion: true });
  expect(mismatches).toEqual([]);
  expect(container.querySelector(".bare-example-pause")?.getAttribute("aria-label")).toBe("Play examples");
});
