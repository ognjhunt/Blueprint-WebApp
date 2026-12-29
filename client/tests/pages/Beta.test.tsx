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
    expect(sites).toHaveTextContent(/Cost of a job check\s*Free for everyone\./);
    expect(sites).toHaveTextContent("You buy or finance the equipment. We choose the setup and AI");
    expect(sites).toHaveTextContent("Service starts after both sides accept the agreed production shifts.");
    expect(sites).not.toHaveTextContent("service without ownership");
    expect(sites).toHaveTextContent("doesn’t apply for financing, place an order or book a trial");
    expect(sites).toHaveTextContent(/Jobs\s*Repetitive physical work where AI has to adapt, like packing items that arrive in different positions\./);
    expect(sites).toHaveTextContent(/Where\s*U\.S\. sites only for now\./);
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
    expect(checking).toHaveTextContent("the calculator stays in your browser unless you choose to include it");
    expect(checking).toHaveTextContent("A setup alert lets us email you once when an approved setup meets your requirements.");
  });

  // Posting is off until both sides are ready (owner, 2026-12-21). What a posted job holds, who answers it and who sees it
  // are questions about something nobody can do yet; Beta.postingOpen.test.tsx keeps those answers.
  it("says a job cannot be posted yet and what to do instead, and explains no posted job", () => {
    render(<Beta />);
    expect(screen.getByRole("region", { name: "For sites" })).toHaveTextContent(
      /Can I post my job\?\s*No\. You can request a private review with Fullshift\./);
    for (const name of ["Your job packet", "Deployment companies", "Your job and video"]) expect(screen.queryByRole("region", { name })).toBeNull();
    expect(document.body).not.toHaveTextContent(/Post my job|job page|press Accept|Ask to meet/);
    expect(screen.queryByRole("link", { name: "Post a job" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Check my job" })).toHaveLength(1);
  });

  it("says who we are", () => {
    render(<Beta />);
    const who = screen.getByRole("region", { name: "Who we are" });
    expect(who).toHaveAttribute("id", "who-we-are");
    expect(who).toHaveTextContent(COMPANY.name);
    expect(who).toHaveTextContent(COMPANY.mailingAddress);
  });
});
