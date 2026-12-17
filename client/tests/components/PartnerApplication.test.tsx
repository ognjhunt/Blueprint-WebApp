// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const application = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/lib/robotTeamAccess", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/robotTeamAccess")>(),
  applyForEarlyAccess: application.save,
}));
import { PartnerApplication } from "@/components/site/PartnerApplication";

function completeRequiredFields() {
  fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex Example" } });
  fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "alex@example.com" } });
  fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Example Robotics" } });
  fireEvent.change(screen.getByLabelText("Company website"), { target: { value: "https://example.com" } });
}

describe("the one company application", () => {
  beforeEach(() => application.save.mockReset());
  afterEach(cleanup);

  it("asks four fields, agrees to nothing, and saves them through the reviewed application path", async () => {
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "queued" });
    render(<PartnerApplication />);
    const form = screen.getByRole("form", { name: "Deployment company access request" });
    expect([...form.querySelectorAll("input, textarea")].map(field => field.getAttribute("name")))
      .toEqual(["name", "email", "company", "website"]);
    // A notice, not a tick: no box, and no sentence saying that applying agrees to anything.
    expect(form.querySelector('input[type="checkbox"]')).toBeNull();
    expect(form.textContent).not.toMatch(/By applying|agree|Fullshift updates/i);
    // The website is shown and required: the approver's one automatic sign that the company is real.
    expect(screen.getByLabelText("Company website")).toBeVisible();
    expect(screen.getByLabelText("Company website")).toBeRequired();
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    completeRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(application.save).toHaveBeenCalledWith({
      partnerRole: "deployment", name: "Alex Example", email: "alex@example.com", company: "Example Robotics", website: "https://example.com",
    }));
    expect(screen.getByRole("heading", { name: "Your request is saved." })).toBeInTheDocument();
    // Owner, 2026-12-02 and 2026-12-14: the same lines for every address, where to follow it and what happens next, with
    // no timeline.
    expect(screen.getByRole("status")).toHaveTextContent("Your request is saved.We've emailed you a link to follow it. We check that "
      + "your company deploys robots; if it does, we email you a link to accept the Terms and see every listed job.");
    expect(screen.getByRole("status").textContent).not.toMatch(/rule|working days|minutes|each new job|charged|approved|declined/i);
  });

  // Owner, 2026-12-02: a declined company applies again from its own application page, the form filled in.
  it("starts filled in, under its own heading and button, when a company applies again", async () => {
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "not_requested" });
    render(<PartnerApplication heading="Request access again" submitLabel="Request access again"
      initial={{ name: "Alex Example", email: "alex@example.com", company: "Example Robotics", website: "https://example.com" }} />);
    expect(screen.getByRole("heading", { name: "Request access again" })).toBeInTheDocument();
    expect(screen.getByLabelText("Work email")).toHaveValue("alex@example.com");
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Example Robotics Inc" } });
    fireEvent.click(screen.getByRole("button", { name: "Request access again" }));
    await waitFor(() => expect(application.save).toHaveBeenCalledWith({ partnerRole: "deployment", name: "Alex Example",
      email: "alex@example.com", company: "Example Robotics Inc", website: "https://example.com" }));
    expect(await screen.findByRole("heading", { name: "Your request is saved." })).toBeInTheDocument();
  });

  // Owner, 2026-12-01 ("i feel like this is basically internal/TMI"): the form no longer says how approval works, how long
  // it takes, what follows it or that nothing is charged. The rule itself stays in `server/utils/companyCheck.ts`.
  it("says nothing of how approval works before Apply", () => {
    render(<PartnerApplication />);
    const form = screen.getByRole("form", { name: "Deployment company access request" });
    expect(form.textContent).not.toMatch(/How approval works|approved within|we look ourselves|working days|each new job|Nothing is charged/i);
  });

  // C-6: a website typed without https:// was refused by the browser ("Please enter a URL."), though the server reads it.
  it("takes a website typed without https:// and sends it with https://", async () => {
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "queued" });
    render(<PartnerApplication />);
    completeRequiredFields();
    const website = screen.getByLabelText("Company website");
    expect(website).not.toHaveAttribute("type", "url");
    expect(website).not.toHaveAttribute("pattern");
    expect(website).toHaveAttribute("inputmode", "url");
    fireEvent.change(website, { target: { value: "example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(application.save).toHaveBeenCalledWith(expect.objectContaining({ website: "https://example.com" })));
  });

  it("keeps the entries when saving fails, and permits a retry", async () => {
    application.save.mockRejectedValueOnce(new Error("network unavailable"));
    render(<PartnerApplication />);
    completeRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("We could not confirm"));
    expect(screen.getByLabelText("Company")).toHaveValue("Example Robotics");
    expect(screen.queryByRole("heading", { name: "Your request is saved." })).not.toBeInTheDocument();
    application.save.mockResolvedValueOnce({ status: "applied", notificationStatus: "queued" });
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your request is saved." })).toBeInTheDocument());
  });

  it("suppresses repeated submission while the first application is saving", async () => {
    let finish!: (value: unknown) => void;
    application.save.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<PartnerApplication />);
    completeRequiredFields();
    const form = screen.getByRole("form", { name: "Deployment company access request" });
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(application.save).toHaveBeenCalledTimes(1);
    finish({ status: "applied", notificationStatus: "queued" });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Your request is saved." })).toBeInTheDocument());
  });
});

// Owner, 2026-12-16 ("Add all four"): "Is this your company? Request access" under "Not on Fullshift yet" carries a key
// for that listing; the form prefills only empty fields from our own list.
describe("the application from a listing's claim link", () => {
  beforeEach(() => application.save.mockReset());
  afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

  it("prefills the company's name and website from our list, and says the listing is where it came from", async () => {
    window.history.replaceState(null, "", "/jobs?claim=collaborative-robotics-cobot");
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "queued" });
    render(<PartnerApplication />);
    await waitFor(() => expect(screen.getByLabelText("Company")).toHaveValue("Collaborative Robotics (Cobot)"));
    expect(screen.getByLabelText("Company website")).toHaveValue("www.co.bot");
    expect(screen.getByLabelText("Your name")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Alex Example" } });
    fireEvent.change(screen.getByLabelText("Work email"), { target: { value: "alex@co.bot" } });
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(application.save).toHaveBeenCalledWith({ partnerRole: "deployment", name: "Alex Example",
      email: "alex@co.bot", company: "Collaborative Robotics (Cobot)", website: "https://www.co.bot" },
    { fallbackRef: "companies-claim-collaborative-robotics-cobot" }));
  });

  // Site audit, 2026-12-17: what claiming does, said above the fields; approval changes nothing on the listing itself.
  it("says what claiming the listing does, above the fields", async () => {
    window.history.replaceState(null, "", "/jobs?claim=collaborative-robotics-cobot");
    render(<PartnerApplication />);
    expect(await screen.findByText("You're claiming Collaborative Robotics (Cobot)'s listing. We check that your work email matches the "
      + "company's website before we approve your request. To correct the listing, email hello@tryblueprint.io.")).toBeVisible();
    expect([...screen.getByRole("form", { name: "Deployment company access request" }).querySelectorAll("input")]).toHaveLength(4);
  });

  it("never overwrites what the form started with", async () => {
    window.history.replaceState(null, "", "/jobs?claim=ultra");
    render(<PartnerApplication initial={{ company: "Ultra Robotics Inc", website: "" }} />);
    await waitFor(() => expect(screen.getByLabelText("Company website")).toHaveValue("ultra.tech"));
    expect(screen.getByLabelText("Company")).toHaveValue("Ultra Robotics Inc");
  });

  it("takes nothing from a key that is not in our list, nor any other text in the address", async () => {
    window.history.replaceState(null, "", "/jobs?claim=acme-robotics&company=Acme&website=acme.example");
    application.save.mockResolvedValue({ status: "applied", notificationStatus: "queued" });
    render(<PartnerApplication />);
    await Promise.resolve();
    expect(screen.getByLabelText("Company")).toHaveValue("");
    expect(screen.getByLabelText("Company website")).toHaveValue("");
    completeRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Request access" }));
    await waitFor(() => expect(application.save).toHaveBeenCalledTimes(1));
    expect(application.save.mock.calls[0]).toHaveLength(1);
  });
});

// Site audit, 2026-12-17: a request started from a job says so above the fields; the approved company's sign-in link and
// invitation bring it back to that job (`returnToJob`).
describe("the application from a job", () => {
  afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });
  const FROM_JOB = "You're requesting access to see this job. We'll email you a link to follow your request, and bring you back to the job once you're approved.";

  it("says so when the form is given the job", async () => {
    render(<PartnerApplication returnToJob="/jobs/job-1" />);
    expect(await screen.findByText(FROM_JOB)).toBeVisible();
  });

  it("says so when the address carries the job in next", async () => {
    window.history.replaceState(null, "", "/jobs?next=%2Fjobs%2Fjob-1#partner-application");
    render(<PartnerApplication />);
    expect(await screen.findByText(FROM_JOB)).toBeVisible();
  });

  it("says nothing of a job without one", async () => {
    render(<PartnerApplication />);
    await Promise.resolve();
    expect(screen.queryByText(FROM_JOB)).toBeNull();
  });
});
