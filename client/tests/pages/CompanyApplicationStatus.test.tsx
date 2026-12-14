// @vitest-environment jsdom
/**
 * A deployment company's own application page (owner, 2026-12-02), behind the private link emailed to its address: where
 * the application stands in plain words, and for a declined company the note written for it and the form to apply again.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("wouter", () => ({ useParams: () => ({ token: "status.token" }) }));
vi.mock("@/components/site/MinimalSiteLayout", () => ({ MinimalSiteLayout: ({ children }: { children: unknown }) => <>{children as never}</> }));
vi.mock("@/lib/helmet", () => ({ Helmet: () => null }));
const application = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/robotTeamAccess", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/robotTeamAccess")>(),
  applyForEarlyAccess: application.save,
}));

const { default: CompanyApplicationStatus } = await import("@/pages/CompanyApplicationStatus");
const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce({ ok: status < 400, status, json: async () => body });

beforeEach(() => { fetchMock.mockReset(); application.save.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("your application", () => {
  it("reads its own link only, and says the rule is checking it", async () => {
    answer(200, { state: "checking", company: "Arm Co", appliedAtIso: "2026-12-01T12:00:00.000Z" });
    render(<CompanyApplicationStatus />);
    expect(await screen.findByText("We're checking automatically.")).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Your access request" })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith("/api/company-application/status/status.token", { referrerPolicy: "no-referrer" });
  });

  it("says it waits for a person at Fullshift since the day it applied, and promises no date", async () => {
    answer(200, { state: "waiting", company: "Arm Co", appliedAtIso: "2026-12-01T12:00:00.000Z" });
    render(<CompanyApplicationStatus />);
    expect(await screen.findByText("Waiting for a person at Fullshift since December 1, 2026.")).toBeVisible();
    expect(document.body.textContent).not.toMatch(/within|working days|hours|minutes/i);
  });

  it("says approved, with a fresh set-up link and a way to sign in", async () => {
    answer(200, { state: "approved", company: "Arm Co", decidedAtIso: "2026-12-02T12:00:00.000Z",
      setUpUrl: "https://tryblueprint.io/signup/business?invitation=fresh" });
    render(<CompanyApplicationStatus />);
    expect(await screen.findByText("Approved: set up your account.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Set up your account" })).toHaveAttribute("href", "https://tryblueprint.io/signup/business?invitation=fresh");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
  });

  it("says not approved on a date, shows the note written for the company, and applies again from the form filled in", async () => {
    answer(200, { state: "declined", company: "Arm Co", decidedAtIso: "2026-12-02T12:00:00.000Z", note: "Your website does not show robots yet.",
      application: { name: "Ada Lovelace", email: "ada@arm.example", company: "Arm Co", website: "https://arm.example" } });
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "not_requested" });
    render(<CompanyApplicationStatus />);
    expect(await screen.findByText("Not approved on December 2, 2026.")).toBeVisible();
    expect(screen.getByText("Your website does not show robots yet.")).toBeVisible();
    expect(screen.getByLabelText("Company website")).toHaveValue("https://arm.example");
    // The form turns usable in an effect after the fetched status renders; a press before that is ignored, as for a person.
    const again = screen.getByRole("button", { name: "Request access again" });
    await waitFor(() => expect(again).toBeEnabled());
    fireEvent.click(again);
    await waitFor(() => expect(application.save).toHaveBeenCalledWith({ partnerRole: "deployment", name: "Ada Lovelace",
      email: "ada@arm.example", company: "Arm Co", website: "https://arm.example" }));
    expect(await screen.findByRole("heading", { name: "Your request is saved." })).toBeVisible();
  });

  it("says plainly when the link has ended, and where to get a new one", async () => {
    answer(404, { error: "ended" });
    render(<CompanyApplicationStatus />);
    expect(await screen.findByText("This link has expired or does not work.")).toBeVisible();
    expect(screen.getByRole("link", { name: "To get a new one, enter your email at the top of the sign-in page." })).toHaveAttribute("href", "/sign-in");
  });
});
