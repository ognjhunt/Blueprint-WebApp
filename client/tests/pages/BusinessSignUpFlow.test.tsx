import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BusinessSignUpFlow from "@/pages/BusinessSignUpFlow";
vi.mock("@/components/auth/AuthLayout", () => ({ AuthLayout: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/pages/RobotTeamSignUpFlow", () => ({ default: () => <div>Robot invitation flow</div> }));
vi.mock("@/pages/MarketingRedirect", () => ({ MarketingRedirect: ({to, preserveQuery}: any) => <a href={to} data-preserve-query={String(preserveQuery)}>Continue to your job</a> }));
beforeEach(() => window.history.replaceState({}, "", "/signup/business"));
describe("intake-first site signup", () => {
  it.each(["", "?buyerType=site_operator", "?persona=site-operator"])("starts with the site and job rather than credentials (%s)", query => {
    window.history.replaceState({}, "", `/signup/business${query}`);
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("link", { name: "Continue to your job" })).toHaveAttribute("href", "/post");
    expect(screen.getByRole("link", { name: "Continue to your job" })).toHaveAttribute("data-preserve-query", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });
  // Stress test 2026-11-29 (C-9): /signup said "Send a video of the job first." A job is posted from its description
  // (owner, 2026-11-29; as detailed as the site likes, 2026-11-30): a description, the place and an email; a video is optional.
  // Posting is off until both sides are ready (owner, 2026-12-21): an account is only for a job already posted, so the page says none is needed.
  it("says a check needs no account, without restating the form, never a video", () => {
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("heading", { level: 1, name: "Check my job" })).toBeInTheDocument();
    expect(screen.getByText("You don’t need an account to check a job.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/post/i);
    expect(document.body).not.toHaveTextContent(/video/i);
  });
  it("preserves intake attribution without forwarding credentials or an arbitrary redirect", () => {
    window.history.replaceState({}, "", "/signup/business?source=faq&utm_campaign=beta&email=private@example.com&returnTo=https://other.test");
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("link", { name: "Continue to your job" })).toHaveAttribute("href", "/post?source=faq&utm_campaign=beta");
  });
  it("resumes a signed job claim without another intake", () => {
    window.history.replaceState({}, "", "/signup/business?returnTo=%2Fclaim%2Fsigned.job-token");
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("link", { name: "Continue to your job" })).toHaveAttribute("href", "/claim/signed.job-token");
  });
  it.each(["?buyerType=robot_team", "?persona=robot-team", "?invitation=token&buyerType=site_operator"])("keeps robot invitations authoritative (%s)", query => {
    window.history.replaceState({}, "", `/signup/business${query}`);
    render(<BusinessSignUpFlow />);
    expect(screen.getByText("Robot invitation flow")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
