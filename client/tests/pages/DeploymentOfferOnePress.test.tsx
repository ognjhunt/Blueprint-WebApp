import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_VERSION, setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";

/**
 * Owner, 2026-11-30 (friction audit C-10, C-11): a company's deployment offer is one press from its home (`/app`): "Your
 * deployment offer", with "Publish one" or "Edit". The offer form shows its one required field first, the rest under
 * "More about your offer (optional)", folded, and Publish right after, never below the optional fields.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
const workspace = vi.hoisted(() => ({ role: "robot_team" }));
vi.mock("@/lib/workspace", async original => ({
  ...await original<typeof import("@/lib/workspace")>(),
  useWorkspace: () => ({ request: vi.fn(), refresh: vi.fn(),
    data: { role: workspace.role, profile: { name: "", organization: "", email: "" }, tasks: [] } }),
}));
vi.mock("@/components/workspace/WorkspaceUI", async original => ({
  ...await original<typeof import("@/components/workspace/WorkspaceUI")>(),
  Frame: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

const { default: Overview } = await import("@/pages/workspace/Overview");
const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

const TERMS = { weeks: 6, sitePays: { kind: "nothing" as const }, siteProvides: [], earliestStart: "within_month" as const,
  afterPilot: "undecided" as const };
const OFFER = { kinds: ["palletizing"], limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS,
  published: true, revision: "r", statementVersion: PILOT_OFFER_STATEMENT_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z" };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); workspace.role = "robot_team"; setAutoIntroduceOfferedForTests(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const read = (offer: unknown) => ({ ok: true, status: 200, json: async () => ({ offer,
  statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) });

describe("a company's home", () => {
  it("offers its deployment offer in one press: Publish one when it has none", async () => {
    fetchMock.mockResolvedValue(read(null));
    render(<Overview />);
    const section = (await screen.findByRole("heading", { name: "Your deployment offer" })).closest("section")!;
    const press = await within(section).findByRole("link", { name: /^Publish one/ });
    expect(press).toHaveAttribute("href", "/settings/deployment-offer");
    expect(fetchMock).toHaveBeenCalledWith("/api/site-worlds/pilot-offer", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer test-token" }) }));
  });

  it("says Edit, and where the offer stands, when it has one", async () => {
    fetchMock.mockResolvedValue(read(OFFER));
    render(<Overview />);
    const section = (await screen.findByRole("heading", { name: "Your deployment offer" })).closest("section")!;
    expect(await within(section).findByRole("link", { name: /^Edit/ })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(within(section).getByText("Your deployment offer is published.")).toBeVisible();
  });

  it("shows nothing of an offer to a site", async () => {
    workspace.role = "site_operator";
    fetchMock.mockResolvedValue(read(null));
    render(<Overview />);
    expect(screen.queryByRole("heading", { name: "Your deployment offer" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/site-worlds/pilot-offer", expect.anything());
  });
});

describe("the offer form", () => {
  it("shows Jobs you take first, the rest folded under More about your offer (optional), and Publish before the folded fields", async () => {
    fetchMock.mockResolvedValueOnce(read(null));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const kinds = within(form).getByRole("group", { name: "Jobs you take" });
    expect(within(kinds).getByRole("checkbox", { name: "Palletizing" })).toBeVisible();
    const more = form.querySelector("details")!;
    expect(more).not.toHaveAttribute("open");
    expect(within(more).getByText("More about your offer (optional)", { selector: "summary" })).toBeVisible();
    for (const label of [/Heaviest item/, "Booking link (optional)"]) expect(within(more).getByRole("textbox", { name: label })).not.toBeVisible();
    expect(within(more).getByRole("spinbutton", { name: "First stage, in weeks" })).not.toBeVisible();
    // The only field outside the fold is the required one; Publish is not inside it.
    expect([...form.querySelectorAll("input, select, textarea")].filter(field => !more.contains(field))
      .every(field => kinds.contains(field))).toBe(true);
    const publish = within(form).getByRole("button", { name: "Publish" });
    expect(more.contains(publish)).toBe(false);
    expect(publish).toBeVisible();
  });

  it("opens the fold when what it says is about a field inside it", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ offer: null, website: "https://north.example",
      statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }) });
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.change(within(form).getByRole("textbox", { name: "Booking link (optional)" }), { target: { value: "https://south.example/meet" } });
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Use an https link on your website or a calendar service.")).toBeVisible();
    await waitFor(() => expect(form.querySelector("details")).toHaveAttribute("open"));
    expect(within(form).getByRole("textbox", { name: "Booking link (optional)" })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
