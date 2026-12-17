// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  user: { email: "eng@robot.example" },
  send: vi.fn(async () => undefined),
}));
vi.mock("@/lib/accountAuth", () => ({
  currentAuthUser: async () => auth.user,
  sendAccountVerification: auth.send,
}));

import { RobotTeamEarlyAccess } from "@/components/site/RobotTeamEarlyAccess";

describe("robot-team verification from the job library", () => {
  it("resends the account verification link to the approved signed-in address", async () => {
    auth.send.mockClear();
    render(<RobotTeamEarlyAccess access={{ status: "approved", signedIn: true,
      emailVerified: false, allowed: false, staff: false }} email="eng@robot.example" />);
    fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
    await waitFor(() => expect(auth.send).toHaveBeenCalledWith(auth.user, `${window.location.origin}/contact/robot-team`));
    expect(screen.getByRole("status")).toHaveTextContent(/verification email sent/i);
  });

  // Bench's access page (2026-12-11, "Request access" since 2026-12-17): the company application itself (the one on Find jobs, `PartnerApplication`)
  // sits beside the intro, under "Your company"; the page's "‹ Find jobs" goes back to its place there (`Contact.tsx`).
  it("gives a company that has not applied the company application, and no early-access form", () => {
    render(<RobotTeamEarlyAccess access={null} email={null} />);
    const region = screen.getByRole("region", { name: "Request access" });
    expect(region).toHaveTextContent("Approved deployment companies can see jobs and respond.");
    expect(screen.getByRole("form", { name: "Deployment company access request" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your company" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Early access application" })).toBeNull();
  });

  it("says approval will be emailed while an application is pending, without printing the viewer's address", () => {
    render(<RobotTeamEarlyAccess access={{ status: "applied", signedIn: true, emailVerified: true, allowed: false, staff: false }}
      email="eng@robot.example" />);
    expect(screen.getByText("We'll email you if your company is approved.")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("eng@robot.example");
    expect(document.body.textContent).not.toMatch(/task fits/i);
  });
});
