import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import Partners from "@/pages/Partners";

describe("the page for deployment companies", () => {
  afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });
  it("explains the offer and gives new and approved companies their own next step", () => {
    render(<Partners />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find jobs for the robots you deploy.");
    // Owner, 2026-12-01: what to do, and what the packet is for; how a meeting is made is said once, by the sample job.
    expect(screen.getByText(/^Review real jobs and apply to the ones you can do\. Know from the job packet whether a site visit is worth it; the visit confirms\.$/)).toBeVisible();
    expect(document.body.textContent).not.toMatch(/Once approved, you can also publish/);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
    expect(screen.getByRole("form", { name: "Deployment company application" })).toBeVisible();
    expect(document.body.textContent).not.toMatch(/\btest (?:it|on|in)\b|to test\b|can test\b/i);
  });

  // Owner, 2026-11-20: the Find jobs page shows one sample job, laid out as a live job, so a company sees what it gets.
  it("shows one sample job, said to be stock footage and not a live job where it starts, with no sound", () => {
    render(<Partners />);
    const sample = screen.getByRole("region", { name: "Load parcels onto a hand truck" });
    expect(within(sample).getByText("Sample job")).toBeVisible();
    expect(within(sample).getByText("Stock footage, not a live job. No site posted it.")).toBeVisible();
    expect(within(sample).getByText("Pick up each parcel and stack it on the hand truck.")).toBeVisible();
    const video = within(sample).getByLabelText("Sample video, without sound") as HTMLVideoElement;
    expect(video).toHaveAttribute("src", "/samples/sample-job-parcels.mp4");
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute("preload", "none");
    // The clip's license (Mixkit, free) is credited beside it.
    expect(within(sample).getByText(/^Video: Mixkit, free license\./)).toBeVisible();
    // A live job's simulation is named, never imitated: no viewer, download or result on the sample. No first look: a
    // company's page shows none (owner, 2026-11-25).
    expect(within(sample).queryByRole("link", { name: /Download|View the simulation/ })).toBeNull();
    expect(within(sample).getByRole("link", { name: "Apply to see jobs" })).toHaveAttribute("href", "#partner-application");
    // Launch copy (2026-11-20): what a live job can include, the answers without a timing promise, and the privacy line
    // where the introduction is explained.
    expect(within(sample).getByRole("heading", { name: "A live job can also include" })).toBeVisible();
    expect(within(sample).getByText("Choose Apply, Not a fit or Need more details.", { exact: true })).toBeVisible();
    expect(sample).not.toHaveTextContent(/Tested it|first look/i);
    expect(within(sample).getByText("The site sees your company's name and website when you answer. You see no site name, address or contact details until the site accepts you. Then we email you both each other's details.")).toBeVisible();
    expect(sample).not.toHaveTextContent(/in a minute|busiest/);
    expect(screen.getByRole("link", { name: "See a sample job" })).toHaveAttribute("href", "#sample-job");
  });

  it("shows the sample job before the application, and /jobs#sample-job opens on the sample", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.history.replaceState(null, "", "/jobs#sample-job");
    render(<Partners />);
    const sample = document.getElementById("sample-job")!;
    const application = screen.getByRole("form", { name: "Deployment company application" });
    expect(sample.compareDocumentPosition(application) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(sample);
  });

  // Owner, 2026-11-30 (friction audit C-4): the page leads with what a company does next, "Apply to see jobs" (to the
  // form) and "Already approved? Sign in", before the live jobs and the sample job.
  it("leads with Apply to see jobs and Already approved? Sign in, before the live jobs and the sample job", () => {
    render(<Partners />);
    const intro = screen.getByRole("heading", { level: 1 }).parentElement!;
    const apply = within(intro).getByRole("link", { name: "Apply to see jobs" });
    expect(apply).toHaveAttribute("href", "#partner-application");
    // The page's filled button (2026-12-06 redesign: one button style for the public pages).
    expect(apply).toHaveClass("pp-button");
    const signIn = within(intro).getByRole("link", { name: "Sign in" });
    expect(signIn.closest("p")).toHaveTextContent(/^Already approved\? Sign in$/);
    const sample = document.getElementById("sample-job")!;
    for (const press of [apply, signIn]) expect(press.compareDocumentPosition(sample) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(apply.compareDocumentPosition(signIn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.getElementById("partner-application")).toContainElement(screen.getByRole("form", { name: "Deployment company application" }));
  });
});
