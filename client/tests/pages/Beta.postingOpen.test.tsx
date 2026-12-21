import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Beta from "@/pages/Beta";
import { COMPANY } from "@/data/company";

// Posting is off until both sides are ready (owner, 2026-12-21). These are the Questions page's answers about a posted
// job, as they read once `VITE_POSTING_OPEN` is "1" again.
vi.mock("@/lib/client-env", async (original) => ({ ...(await original<typeof import("@/lib/client-env")>()), POSTING_OPEN: true }));

describe("the questions page, once a job can be posted", () => {
  it("says where jobs are posted from, and never that posting is closed", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "For sites" })).toHaveTextContent(/Where\s*We post jobs from sites in the United States\./);
    expect(screen.queryByText("Can I post my job?")).toBeNull();
  });

  it("says what is in the job packet and what it is not", () => {
    render(<Beta />);
    const packet = screen.getByRole("region", { name: "Your job packet" });
    // A video is optional (owner, 2026-11-29).
    // The simulation is built when a company asks and the job has a video (owner, 2026-11-28); a company cannot ask on a
    // job without one (stress test 2026-11-29, lane J).
    expect(packet).toHaveTextContent(/Your description and answers, a first look and any video you add\. With a video, a company can ask for a simulation\./);
    expect(packet).not.toHaveTextContent(/early trial|openly available/i);
    expect(packet).toHaveTextContent(/It does not certify performance or safety\./);
    expect(packet).not.toHaveTextContent(/proof|guarantee|which did best|AI robot/i);
  });

  it("promises no response from a company", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "Deployment companies" }))
      .toHaveTextContent("A company can choose Apply, Not a fit or Need more details. We can't promise any will say yes.");
    expect(screen.getByRole("region", { name: "Deployment companies" }))
      .toHaveTextContent("You see each company's answer. To meet one that applied, press Accept and we email you each other's details.");
    // The form offers no tested answer (owner, 2026-11-25), so the page names none.
    expect(screen.getByRole("region", { name: "Deployment companies" })).not.toHaveTextContent(/Tested it|once the simulation can be downloaded/i);
  });

  // Stress test 2026-11-29 (J-22; owner-approved words): the page named only Accept, not the deployment offer presses.
  it("says how a site meets a company through its deployment offer", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "Deployment companies" })).toHaveTextContent(
      /Offers\s*A company's offer that fits your job shows on your job page\. Press Ask to meet, or Agree to meet if the company sent it\./);
    expect(screen.getByRole("region", { name: "Deployment companies" })).not.toHaveTextContent(/pilot/i);
  });

  it("says who sees the job and any video, what stays with us, how to stop, and who we are", () => {
    render(<Beta />);
    // A job is posted from its description (owner, 2026-11-29): the video is optional, and the row says so.
    const video = screen.getByRole("region", { name: "Your job and video" });
    expect(video).toHaveTextContent(/Video\s*Optional\. Add one any time from your job page\. A company can ask you for one\./);
    expect(video).toHaveTextContent(/Who sees it\s*Deployment companies we approve see your job and any video, without sound\. Your name and contact details go only to companies you agree to meet\./);
    expect(video).toHaveTextContent("Posting a job means we share it. You agree to that once, when you post.");
    // Owner, 2026-12-01: an older job's case is said on its own job page, which asks, not on Questions.
    expect(video).not.toHaveTextContent(/asks you to agree/);
    expect(video).not.toHaveTextContent(/12 November 2026/);
    expect(video).toHaveTextContent(/Withdraw your job or video any time from your job page\. It leaves every company's view at once\./);
    expect(video).not.toHaveTextContent(/stays private|summary/);
    const who = screen.getByRole("region", { name: "Who we are" });
    expect(who).toHaveAttribute("id", "who-we-are");
    expect(who).toHaveTextContent(COMPANY.legalName);
    expect(who).toHaveTextContent(COMPANY.mailingAddress);
    expect(screen.getAllByRole("link", { name: "Post a job" })).toHaveLength(1);
  });
});
