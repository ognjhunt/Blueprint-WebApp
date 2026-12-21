/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render as renderView, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteCaptureStart } from "@/components/site/SiteCaptureStart";
import { POSTING_OPEN } from "@/lib/client-env";
import { JOB_EXAMPLES } from "@/lib/jobExamples";
import { HERO_EMPTY_PRESS_PHONE } from "@/lib/publicCopy";
import { newSiteCaptureRecovery } from "@/lib/siteCaptureDraft";

/**
 * The job form as it ships: posting is off until outreach shows both sides are ready (owner, 2026-12-21), so /post is
 * the private check alone. SiteCaptureStart.test.tsx covers the same form with posting on.
 */
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: null, loading: false }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
const durability = vi.hoisted(() => ({ rows: new Map<string, { value: any; retired: boolean }>() }));
vi.mock("@/lib/siteCaptureDurability", () => ({
  readDurableSiteCaptureRecovery: async (key: string) => durability.rows.get(key) ?? null,
  writeDurableSiteCaptureRecovery: async (key: string, value: any) => { durability.rows.set(key, { retired: false, value: JSON.parse(JSON.stringify(value)) }); },
  retireDurableSiteCaptureRecovery: async (key: string) => { durability.rows.set(key, { value: null, retired: true }); },
  durableSiteCaptureRecoveryKeys: async () => [...durability.rows.keys()],
}));

/** Every request that is not a read, by path. */
const writes: string[] = [];
async function open(ui = <SiteCaptureStart />) {
  await act(async () => { renderView(ui); });
  await waitFor(() => expect(document.querySelector("#start-task")).not.toBeNull());
}
const box = () => document.querySelector<HTMLTextAreaElement>("#start-task")!;
const checkButton = () => screen.getByRole("button", { name: "Check my job" });
function expectNoPosting() {
  expect(document.querySelector("#post-details")).toBeNull();
  for (const id of ["start-location", "start-email", "start-dates-start"]) expect(document.getElementById(id), id).toBeNull();
  // The one mention left is the email request's recorded consent, which says no job will be posted.
  const words = document.body.textContent!.replace("No job will be posted.", "");
  expect(words).not.toMatch(/\bpost(s|ed|ing)?\b|Ask to meet/i);
  expect(words).not.toMatch(/tell companies|helps a company decide|Companies see your/);
}

beforeEach(() => {
  window.history.replaceState(null, "", "/post");
  durability.rows.clear(); localStorage.clear(); sessionStorage.clear(); writes.length = 0;
  vi.stubGlobal("navigator", { userAgent: navigator.userAgent, locks: { request: async (_key: string, action: () => unknown) => action() } });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if ((init?.method ?? "GET") !== "GET") writes.push(new URL(String(url), "https://tryblueprint.io").pathname);
    return { ok: true, status: 200, json: async () => ({ companies: [], items: [], features: [] }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("is off unless it is switched on", () => {
  expect(POSTING_OPEN).toBe(false);
});

it("prerenders the check, with no address, no email and nothing to post", () => {
  const page = new DOMParser().parseFromString(renderToString(<SiteCaptureStart />), "text/html");
  expect(page.querySelector("h1")?.textContent).toBe("Check your job");
  expect(page.querySelector("#start-task")).not.toBeNull();
  for (const id of ["post-details", "start-location", "start-email"]) expect(page.getElementById(id), id).toBeNull();
  expect(page.body.textContent).not.toMatch(/\bpost(s|ed|ing)?\b/i);
  // Held until the page's script runs, as every button that needs it is.
  const button = [...page.querySelectorAll("button")].find(entry => entry.textContent === "Check my job")!;
  expect(button.disabled).toBe(true);
});

it("asks for the job when the button is pressed over an empty box, and sends nothing", async () => {
  await open();
  await waitFor(() => expect(checkButton()).toBeEnabled());
  fireEvent.click(checkButton());
  expect(await screen.findByText(HERO_EMPTY_PRESS_PHONE)).toBeVisible();
  expect(document.activeElement).toBe(box());
  expectNoPosting();
  expect(writes).toEqual([]);
});

it("offers the check, and nothing to post, for a job the site types", async () => {
  await open();
  fireEvent.change(box(), { target: { value: "Sort returns by condition in Columbus, Ohio. Flag unreadable labels for a person." } });
  await waitFor(() => expect(checkButton()).toBeEnabled());
  expect(screen.getByRole("heading", { level: 1, name: "Check your job" })).toBeInTheDocument();
  expectNoPosting();
  // Enter in one of the optional fields submits the form: it still sends nothing and asks for nothing.
  fireEvent.submit(screen.getByRole("form", { name: "Check your job" }));
  await act(async () => {});
  expect(writes).toEqual([]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("shows an untouched example's own results on the press, with nothing sent", async () => {
  await open();
  fireEvent.change(box(), { target: { value: JOB_EXAMPLES[0].starter } });
  await waitFor(() => expect(checkButton()).toBeEnabled());
  fireEvent.click(checkButton());
  // The results page, with the way back to the words.
  expect(await screen.findByRole("button", { name: "Edit job" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 1, name: "Check your job" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Check my job" })).toBeNull();
  expectNoPosting();
  expect(writes).toEqual([]);
});

// What stays (owner, 2026-12-21: "UNLESS … both sides are ready"): the site whose match our staff checked and emailed.
it("still lets a site that opened its match email post to meet that company", async () => {
  await open(<SiteCaptureStart reviewed={{ slug: "north", company: "North Robotics", kind: "palletizing", task: "Stack cases on a pallet", ask: true } as never} />);
  await waitFor(() => expect(box()).toHaveValue("Stack cases on a pallet"));
  expect(document.querySelector("#post-details")).not.toBeNull();
  expect(document.querySelector("#start-location")).not.toBeNull();
});

// A job sent before posting closed, whose answer never arrived: the site can still get it back.
it("still recovers a job that was already on its way", async () => {
  const saved = newSiteCaptureRecovery();
  const key = "bp-site-capture:v1:anonymous:default";
  const value = { ...saved, draft: { ...saved.draft, task: "Move sealed cartons", location: "Austin, TX", region: "us" as const },
    pending: { body: JSON.stringify({ requestId: saved.requestId, retryToken: saved.retryToken, buyerType: "site_operator",
      taskStatement: "Move sealed cartons", siteLocation: "Austin, TX", captureRegion: "us" }), endpoint: "/api/inbound-request", acknowledged: true } };
  localStorage.setItem(key, JSON.stringify(value));
  durability.rows.set(key, { retired: false, value });
  await open();
  expect(await screen.findByRole("button", { name: /Return to saved job|Recover saved job/ })).toBeEnabled();
});
