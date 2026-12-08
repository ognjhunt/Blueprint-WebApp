import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Beta from "@/pages/Beta";
import { COMPANY } from "@/data/company";

// The Questions page (bare bones; frame of 2026-11-12): the one details screen for the public pages, in short rows.
describe("the questions page", () => {
  it("answers cost, which jobs and where, without a reply time, a refunds link or a price", () => {
    render(<Beta />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Questions");
    const sites = screen.getByRole("region", { name: "For sites" });
    expect(sites).toHaveAttribute("id", "scope");
    expect(sites).toHaveTextContent(/Cost\s*Free for everyone\./);
    expect(sites).toHaveTextContent(/Jobs\s*Any job someone does over and over, like moving boxes, loading a cart or sorting items\./);
    expect(sites).toHaveTextContent(/Where\s*We post jobs from sites in the United States\./);
    // Launch copy (2026-11-20): no promised reply time, and no refunds link beside the only money sentence.
    expect(document.body.textContent).not.toMatch(/reply within|Refunds/i);
    expect(screen.queryByRole("link", { name: /Refunds/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/\$\s?\d|per introduction|fee on/i);
  });

  it("says what is in the job packet and what it is not", () => {
    render(<Beta />);
    const packet = screen.getByRole("region", { name: "Your job packet" });
    // A video is optional (owner, 2026-11-29).
    // The simulation is built when a company asks and the job has a video (owner, 2026-11-28); a company cannot ask on a
    // job without one (stress test 2026-11-29, lane J).
    expect(packet).toHaveTextContent(/Your job description and answers, a first look, any video you add, and a simulation of your site if you add a video and a company asks for one\./);
    expect(packet).not.toHaveTextContent(/early trial|openly available/i);
    expect(packet).toHaveTextContent(/It does not certify performance or safety\./);
    expect(packet).not.toHaveTextContent(/proof|guarantee|which did best|AI robot/i);
  });

  it("promises no response from a company", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "Deployment companies" }))
      .toHaveTextContent("A company can choose Apply, Not a fit or Need more details. We can't promise any will say yes.");
    expect(screen.getByRole("region", { name: "Deployment companies" }))
      .toHaveTextContent("You see each company's name and website with its answer. To meet a company that applied, press Accept beside it. We email the company your email address and the place you gave us, and email you theirs.");
    // The form offers no tested answer (owner, 2026-11-25), so the page names none.
    expect(screen.getByRole("region", { name: "Deployment companies" })).not.toHaveTextContent(/Tested it|once the simulation can be downloaded/i);
  });

  // Stress test 2026-11-29 (J-22; owner-approved words): the page named only Accept, not the deployment offer presses.
  it("says how a site meets a company through its deployment offer", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "Deployment companies" })).toHaveTextContent(
      /Offers\s*A company's offer that fits your job shows on your job page\. Press Ask to meet, or Accept this offer if the company sent it\./);
    expect(screen.getByRole("region", { name: "Deployment companies" })).not.toHaveTextContent(/pilot/i);
  });

  it("says who sees the job and any video, what stays with us, how to stop, and who we are", () => {
    render(<Beta />);
    // A job is posted from its description (owner, 2026-11-29): the video is optional, and the row says so.
    const video = screen.getByRole("region", { name: "Your job and video" });
    expect(video).toHaveTextContent(/Video\s*Optional\. Add one any time from your job page\. A company can ask you for one\./);
    expect(video).toHaveTextContent(/Who sees it\s*We share your job, your answers and its city and state, and any video without its sound, with the deployment companies we approve\. Your name, address and contact details go to a company only if you accept it\./);
    expect(video).toHaveTextContent("Posting a job means we share it. You agree to that once, when you post.");
    // Owner, 2026-12-01: an older job's case is said on its own job page, which asks, not on Questions.
    expect(video).not.toHaveTextContent(/asks you to agree/);
    expect(video).not.toHaveTextContent(/12 November 2026/);
    expect(video).toHaveTextContent(/withdraw your job, or stop us using your video, at any time from your job page\. Your job then leaves every company's view at once\./);
    expect(video).toHaveTextContent("We ask any company that saved a copy to delete it, but we cannot take that copy back.");
    expect(video).not.toHaveTextContent(/stays private|summary/);
    const who = screen.getByRole("region", { name: "Who we are" });
    expect(who).toHaveAttribute("id", "who-we-are");
    expect(who).toHaveTextContent(COMPANY.legalName);
    expect(who).toHaveTextContent(COMPANY.mailingAddress);
    expect(screen.getAllByRole("link", { name: "Post a job" })).toHaveLength(1);
  });
});
