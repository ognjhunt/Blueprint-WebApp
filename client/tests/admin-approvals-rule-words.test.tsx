import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRobotTeamAccess from "../src/pages/AdminRobotTeamAccess";

/**
 * Owner, 2026-11-30 (friction audit C-22): the owner's approvals page said "No application is approved automatically;
 * each is decided here." and that approved companies "see only the site jobs shared with their team", while the published
 * rule (`server/utils/companyCheck.ts`) approves a deployment company at once and every listed job is shown to every
 * approved deployment company. It states the rule as the code applies it.
 */
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "staff" } }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: unknown) => headers ?? {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("states the automatic rule as it is, and what an approved company sees", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ applications: [], count: 0,
    library: { listedTaskCount: 3 } }) })));
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  await screen.findByRole("heading", { name: "Company applications" });
  expect(await screen.findByText(/^3 site tasks listed\.$/)).toBeVisible();
  const header = screen.getByRole("heading", { name: "Company applications" }).parentElement!;
  // Owner, 2026-12-02: the tie also holds when the website's home page names the email's domain or sends visitors to it.
  expect(header).toHaveTextContent("The published rule approves a deployment company at once when its work email is at its website's "
    + "domain (or the website's home page names the email's domain, or sends visitors to it) and that website shows it deploys robots, "
    + "or when both are at the domain of a company on the reference list of AI-robot deployment companies; "
    + "those are marked auto-approved. Every other application, and every technology partner, waits for you here.");
  expect(header).toHaveTextContent("Approved deployment companies see every listed site job once signed in with a verified email and the current Terms accepted.");
  expect(document.body).not.toHaveTextContent(/No application is approved automatically|shared with their team/);
});
