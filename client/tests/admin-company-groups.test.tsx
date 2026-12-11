import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRobotTeamAccess from "../src/pages/AdminRobotTeamAccess";

/**
 * The approvals page made simple (owner, 2026-12-11): the applications in three groups, waiting first; one status tag
 * per card; a decided company is a compact row whose opposite action is a quiet text button inside it.
 */
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "staff" } }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: unknown) => headers ?? {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, "", "/"); });

const base = { email: "fixture@example.invalid", website: "https://example.invalid", partnerRole: "deployment", appliedAtIso: "2026-11-20T00:00:00.000Z",
  decidedAtIso: null, decidedBy: null, decisionNote: null };
const waiting = { ...base, id: "a".repeat(64), name: "Waiting applicant", company: "Arms Co", status: "applied" };
const notIn = { ...base, id: "b".repeat(64), name: "Approved applicant", company: "Rent Co", status: "approved", decidedBy: "auto:company-check.v1",
  approvalLink: { notYetIn: true, lastLinkAtIso: "2026-11-21T00:00:00.000Z", lapsesAtIso: "2026-11-28T00:00:00.000Z", lapsed: true } };
const approved = { ...base, id: "c".repeat(64), name: "In applicant", company: "Humanoid Co", status: "approved", decidedBy: "owner" };
const declined = { ...base, id: "d".repeat(64), name: "Declined applicant", company: "Old Co", status: "declined", partnerRole: "technology",
  decidedBy: "owner", decisionNote: "Please apply with a work email.", noteForCompany: true,
  pilotPackage: "Two weeks on site", testSite: "Our own warehouse", supportedSystems: null };

function load(applications: unknown[]) {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => ({ ok: true,
    json: async () => init?.method === "POST" ? { application: {} } : { applications, count: applications.length } }));
  vi.stubGlobal("fetch", fetchMock);
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  return fetchMock;
}

it("puts the applications in three groups, waiting first, each with its count, and one status tag per card", async () => {
  load([approved, declined, notIn, waiting]);
  await screen.findByText("Waiting applicant · Arms Co");
  expect(screen.getAllByRole("heading", { level: 2 }).map(heading => heading.textContent))
    .toEqual(["Waiting for you 1", "Approved, not signed in yet 1", "Decided 2"]);
  const waitingCard = document.getElementById(`application-${waiting.id}`)!;
  expect(waitingCard.querySelectorAll(".staff-tag")).toHaveLength(1);
  expect(within(waitingCard).getByText("Waiting")).toBeVisible();
  expect(waitingCard).toHaveTextContent("Deployment company");
  const notInCard = document.getElementById(`application-${notIn.id}`)!;
  expect(notInCard.querySelectorAll(".staff-tag")).toHaveLength(1);
  expect(notInCard).toHaveTextContent("Deployment company · auto-approved");
  expect(within(notInCard).getByRole("button", { name: "Send a new link" })).toBeVisible();
  expect(within(notInCard).getByRole("button", { name: "Get invitation link" })).toBeVisible();
  // Decided: compact rows, closed, with no full Approve or Decline button.
  const decidedRow = document.getElementById(`application-${approved.id}`) as HTMLDetailsElement;
  expect(decidedRow.tagName).toBe("DETAILS");
  expect(decidedRow.open).toBe(false);
  expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Decline" })).toHaveLength(1);
});

it("shows no group that is empty", async () => {
  load([approved]);
  await screen.findByText("In applicant · Humanoid Co");
  expect(screen.getAllByRole("heading", { level: 2 }).map(heading => heading.textContent)).toEqual(["Decided 1"]);
});

it("keeps the opposite action on a decided company, quiet, posting the same decision as before", async () => {
  const prompt = vi.spyOn(window, "prompt").mockReturnValue("");
  const fetchMock = load([approved, declined]);
  const declinedRow = (await screen.findByText("Declined applicant · Old Co")).closest("details") as HTMLDetailsElement;
  fireEvent.click(within(declinedRow).getByText("Declined applicant · Old Co"));
  await waitFor(() => expect(declinedRow.open).toBe(true));
  expect(declinedRow).toHaveTextContent("Shown to the company: Please apply with a work email.");
  // Kept only for applications from before 2026-11-23, under their own small heading, and not called a pilot.
  const older = within(declinedRow).getByText("From the older application form").parentElement!;
  expect(older).toHaveTextContent("Access and evaluation notes");
  expect(older).toHaveTextContent("Two weeks on site");
  expect(older).toHaveTextContent("Site they would test at");
  expect(older).not.toHaveTextContent(/pilot|Supported systems/i);
  fireEvent.click(within(declinedRow).getByRole("button", { name: "Approve this company" }));
  await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
  const [url, init] = fetchMock.mock.calls.find(([, call]) => call?.method === "POST")!;
  expect(url).toBe(`/api/admin/robot-team-access/${declined.id}/decision`);
  expect(JSON.parse(String(init!.body))).toEqual({ status: "approved" });
  expect(prompt).not.toHaveBeenCalled();
});

it("opens and marks a decided company the link names", async () => {
  window.history.replaceState(null, "", `/admin/robot-team-access?application=${approved.id}`);
  const scrolled = vi.fn();
  Element.prototype.scrollIntoView = scrolled;
  load([waiting, approved]);
  await screen.findByText("In applicant · Humanoid Co");
  const row = document.getElementById(`application-${approved.id}`) as HTMLDetailsElement;
  expect(row.open).toBe(true);
  expect(row).toHaveAttribute("aria-current", "true");
  await waitFor(() => expect(scrolled).toHaveBeenCalled());
  expect(document.getElementById(`application-${waiting.id}`)).not.toHaveAttribute("aria-current");
});
