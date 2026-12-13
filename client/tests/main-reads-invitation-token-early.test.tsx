/**
 * An emailed invitation's page (`/signup/business?invitation=…`) checks the invitation as it mounts, with a POST that
 * needs the CSRF token. Measured on a throttled phone: the page's code was in at ~1.47 s, then `/api/csrf` (~155 ms)
 * and only after it the check (~165 ms). main.tsx now starts the token read at boot, while the code downloads, and the
 * page's check joins that read or takes its token: `/api/csrf` is still read once. Any other address reads nothing at
 * boot (`/api/csrf` sets a cookie); which addresses count is `checksInvitationOnLoad`'s question
 * (tests/pages/InvitationCheckOnLoad.test.tsx).
 */
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/contexts/AuthContext", () => ({ startFirebaseEarly: () => {} }));
vi.mock("@/app/AppRoot", () => ({ AppRoot: () => null }));
// The real route table and `checksInvitationOnLoad`; boot loads no page code (the page is rendered by the test).
vi.mock("@/app/routes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/routes")>()),
  preloadMatchedRoute: () => null,
}));
vi.mock("@/utils/clientLogger", () => ({ installClientLogger: () => {} }));
vi.mock("@/lib/arrivalSource", () => ({ rememberArrivalSource: () => {}, carryArrivalTagsOnLinks: () => {} }));
vi.mock("@/lib/csrfWarmUp", () => ({ installCsrfWarmUp: () => {} }));
vi.mock("@/components/auth/AuthLayout", () => ({ AuthLayout: ({ children }: { children?: ReactNode }) => <main>{children}</main> }));
vi.mock("firebase/auth", () => ({ signInWithCustomToken: vi.fn(), sendEmailVerification: vi.fn() }));
vi.mock("@/lib/firebase", () => ({ auth: {}, signInWithGoogle: vi.fn() }));
vi.mock("@/lib/workspaceRequest", () => ({ workspaceRequest: vi.fn() }));

const INVITATION = { email: "team@example.com", name: "Team", organization: "Robot Co", workspaceType: "robot_team",
  returnTo: "/contact/robot-team" };

let requests: Array<{ url: string; init?: RequestInit }> = [];
let answerTokenRead: () => void = () => {};
const tokenReads = () => requests.filter((request) => request.url === "/api/csrf");
const jsonResponse = (body: unknown) => new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  requests = [];
  const tokenAnswered = new Promise<void>((resolve) => { answerTokenRead = resolve; });
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    if (url === "/api/csrf") {
      await tokenAnswered;
      return jsonResponse({ csrfToken: "token-read-at-boot" });
    }
    if (url === "/api/account-invitations/inspect") return jsonResponse(INVITATION);
    throw new Error(`Unexpected request in this test: ${url}`);
  }) as typeof fetch;
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

/** Boots main.tsx afresh at `address`, an app-shell page (nothing prerendered in #root). */
async function bootAt(address: string) {
  window.history.replaceState(null, "", address);
  document.body.innerHTML = `<div id="root"></div>`;
  vi.resetModules();
  // In `act`: main.tsx mounts the app at once on an app-shell page.
  await act(async () => { await import("@/main"); });
}

/** The sign-up page, drawn from the same modules main.tsx booted with: one CSRF token for both. */
async function drawSignUpPage() {
  const { default: BusinessSignUpFlow } = await import("@/pages/BusinessSignUpFlow");
  render(<BusinessSignUpFlow />);
}

const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

async function expectCheckSentWithBootToken() {
  await screen.findByRole("heading", { name: "Create your account" });
  const checks = requests.filter((request) => request.url === "/api/account-invitations/inspect");
  expect(checks).toHaveLength(1);
  expect(checks[0].init?.headers).toMatchObject({ "X-CSRF-Token": "token-read-at-boot" });
  expect(JSON.parse(String(checks[0].init?.body))).toEqual({ invitation: "signed-invitation" });
  expect(tokenReads()).toHaveLength(1);
}

describe("main.tsx on an emailed invitation's address", () => {
  it("starts one token read at boot, and the page's check joins it while it is in flight", async () => {
    await bootAt("/signup/business?invitation=signed-invitation");
    expect(requests.map((request) => request.url)).toEqual(["/api/csrf"]);

    await drawSignUpPage();
    await nextTask();
    expect(screen.getByRole("heading", { name: "Checking your invitation" })).toBeInTheDocument();
    // The check waits on the boot read: no second read, and no check sent without its token.
    expect(requests.map((request) => request.url)).toEqual(["/api/csrf"]);

    answerTokenRead();
    await expectCheckSentWithBootToken();
  });

  it("the page's check takes the token the boot read already has", async () => {
    await bootAt("/signup?invitation=signed-invitation");
    expect(tokenReads()).toHaveLength(1);
    answerTokenRead();
    await nextTask();

    await drawSignUpPage();
    await expectCheckSentWithBootToken();
  });

  it.each([
    "/signup/business",
    "/signup/business?invitation=",
    "/signup/business?persona=robot_team",
    "/signup/business?buyerType=robot_team&source=signup-route",
    "/jobs?invitation=signed-invitation",
    "/sign-in?invitation=signed-invitation",
    "/",
  ])("reads nothing at boot at %s, where no invitation is checked as the page loads", async (address) => {
    await bootAt(address);
    await nextTask();
    expect(requests).toEqual([]);
  });
});
