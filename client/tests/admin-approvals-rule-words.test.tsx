import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRobotTeamAccess from "../src/pages/AdminRobotTeamAccess";
import { APPROVED_COMPANIES_SEE } from "../src/lib/companyCheck";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "staff" } }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: unknown) => headers ?? {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("states that approval is manual, and what an approved company sees", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ applications: [], count: 0,
    library: { listedTaskCount: 3 } }) })));
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  await screen.findByRole("heading", { name: "Company applications" });
  const header = screen.getByRole("heading", { name: "Company applications" }).parentElement!;
  expect(within(header).getByRole("link", { name: "Robot companies directory" })).toHaveAttribute("href", "/companies");
  // The rule sits directly under the heading, closed until opened (owner, 2026-12-11: a much simpler console).
  const rule = within(header).getByText("How review works", { selector: "summary" }).parentElement as HTMLDetailsElement;
  expect(rule.open).toBe(false);
  expect(header).toHaveTextContent("Every application needs your approval.");
  expect(header).toHaveTextContent("Approved deployment companies see every listed site job once signed in with a verified email and the current Terms accepted.");
  expect(rule).toHaveTextContent(APPROVED_COMPANIES_SEE);
  expect(document.body).not.toHaveTextContent(/approves a deployment company at once|shared with their team/);
  // The task count approves nothing (`autoApproveMinimumTasks()` is always null), so the page no longer shows it.
  expect(document.body).not.toHaveTextContent(/site tasks? listed/);
});

it("shows local submission times and combines search with status", async () => {
  const appliedAtIso = "2026-01-05T12:34:00Z";
  const applications = [
    { id: "a", status: "applied", name: "Ada", company: "Arm", email: "ada@arm.example", appliedAtIso },
    { id: "b", status: "declined", name: "Ben", company: "Lift", email: "ben@lift.example", appliedAtIso },
  ];
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ applications }) })));
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  const search = await screen.findByRole("searchbox");
  expect(document.body.textContent).toContain(new Date(appliedAtIso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
  fireEvent.change(search, { target: { value: " ARM.EXAMPLE " } });
  expect(document.body).toHaveTextContent("Ada · Arm");
  expect(document.body).not.toHaveTextContent("Ben · Lift");
  fireEvent.change(screen.getByLabelText("Status"), { target: { value: "declined" } });
  expect(screen.getByText("No matching applications.")).toBeVisible();
  fireEvent.change(search, { target: { value: "" } });
  expect(document.body).toHaveTextContent("Ben · Lift");
  expect(document.body).not.toHaveTextContent("Ada · Arm");
});
