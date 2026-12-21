import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Beta from "@/pages/Beta";
import { COMPANY } from "@/data/company";

// The Questions page (bare bones; frame of 2026-11-12): the one details screen for the public pages, in short rows.
describe("the questions page", () => {
  it("answers cost, which jobs and where, without a reply time, a refunds link or a price", () => {
    render(<Beta />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Questions");
    // The first group (owner, 2026-12-17: "job", not "task").
    expect(screen.getAllByRole("heading", { level: 2 })[0]).toHaveTextContent("Checking a job");
    expect(screen.getByRole("region", { name: "Checking a job" })).toHaveAttribute("id", "checking");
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

  // A video can be added to a check on the home page (owner, 2026-12-20). Owner, 2026-12-21 ("cut it to the minimum"): no
  // sentence of its own here. The two answers still name the video in a few words, because without them they would say
  // a check goes only to OpenAI and keeps only words, which is no longer true.
  it("names a check's video in the two answers it belongs to, in a few words and no sentence of its own", () => {
    render(<Beta />);
    const checking = screen.getByRole("region", { name: "Checking a job" });
    expect(checking).toHaveTextContent("When you check a job, we send the description and any follow-up response to OpenAI, and any video to Google. Pay entered only");
    expect(checking).toHaveTextContent("we privately keep the submitted description, any video, result and technical details for one year, including failed checks.");
    expect(checking).not.toHaveTextContent(/what it shows goes to OpenAI|deleted after a day|without its sound/);
    expect(checking).toHaveTextContent("Companies cannot see them.");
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
