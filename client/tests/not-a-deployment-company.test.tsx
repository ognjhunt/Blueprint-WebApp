/**
 * C-7 (stress test lane C, owner 2026-11-30): an approved technology partner and Fullshift's internal test company are
 * shown no site's job (correct), but Find jobs told them to "Apply" and a job's page said the job was "no longer
 * available" (it never was for them). Both now say one plain line: jobs are shown to approved deployment companies.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEPLOYMENT_COMPANIES_ONLY_LINE, type LibraryAccess } from "@/lib/robotTeamAccess";
import { RobotTeamEarlyAccess } from "@/components/site/RobotTeamEarlyAccess";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "partner@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("wouter", () => ({ useParams: () => ({ jobId: "job-1" }) }));

const { default: CompanyJob } = await import("@/pages/CompanyJob");

const notDeployment: LibraryAccess = { status: "approved", signedIn: true, emailVerified: true, allowed: false, staff: false,
  notDeploymentCompany: true };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("an approved account that is not a deployment company (C-7)", () => {
  it("reads on Find jobs that jobs are shown to approved deployment companies, with no Apply", () => {
    render(<RobotTeamEarlyAccess access={notDeployment} email="partner@example.test" />);
    expect(screen.getByText(DEPLOYMENT_COMPANIES_ONLY_LINE)).toBeInTheDocument();
    expect(DEPLOYMENT_COMPANIES_ONLY_LINE).toBe("Jobs are shown to approved deployment companies.");
    expect(screen.queryByRole("link", { name: /Request access|Get access/ })).toBeNull();
    expect(screen.queryByText("Approved deployment companies can see jobs and respond.")).toBeNull();
  });

  it("reads the same line on a job's page, never that the job is no longer available", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ error: "This job is not available.", access: notDeployment }) });
    render(<CompanyJob />);
    expect(await screen.findByText(DEPLOYMENT_COMPANIES_ONLY_LINE)).toBeInTheDocument();
    expect(screen.queryByText("This job is no longer available")).toBeNull();
    expect(screen.queryByText(/Apply/)).toBeNull();
  });

  it("still tells an approved deployment company whose job has gone that it is no longer available", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({ access: { ...notDeployment, notDeploymentCompany: undefined } }) });
    render(<CompanyJob />);
    expect(await screen.findByText("This job is no longer available")).toBeInTheDocument();
    expect(screen.queryByText(DEPLOYMENT_COMPANIES_ONLY_LINE)).toBeNull();
  });
});
