import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AddVideoCard, DescribedAgreement, DescribedJobStatus, EMAIL_HELD_LINE, FRESH_LINK_ASKED, HELD_AT_LABEL, MAIL_LINE, PostedState, QuickTaps,
  StartProgress, TAPS_MAX, quickTapQuestions, sanitizeDescribedView } from "@/components/site/DescribedJob";
import { SITE_START_CONSENT_DESCRIBED_V7 } from "@/lib/siteStartConsent";
import { DECISION_JOB_FACT_KEYS } from "@/lib/jobFacts";
import { JobFacts } from "@/components/site/JobFacts";
import { CHANGE_EMAIL_BUTTON, CHANGE_EMAIL_LABEL, CHANGE_EMAIL_SAVE, SEND_AGAIN_BUTTON, changedTo, mailSentTo, sendAgainAsked } from "@/lib/jobLinkEmail";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/** Every element under `root`, in document order (a tree walk: the test DOM's `compareDocumentPosition` is not relied on). */
const inDocumentOrder = (root: Element): Element[] => [...root.querySelectorAll("*")];

/**
 * A job posted by describing it (owner, 2026-11-29; spec 12): the three-dot progress, the quick taps as one focused step,
 * the posted state, the status chip with the one press it may owe, and "Add a video". No word says a video is required.
 */
describe("a described job's own pieces", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows three steps, the current one marked", () => {
    render(<StartProgress step={1} />);
    const steps = screen.getByRole("list", { name: "Step 2 of 3" });
    expect(within(steps).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Describe", "A few taps", "Live"]);
    expect(within(steps).getAllByRole("listitem")[1]).toHaveAttribute("aria-current", "step");
  });

  it("asks at most eight questions: the kind's own and the three decision questions, none already answered", () => {
    const questions = quickTapQuestions("Palletizing", null);
    expect(questions.length).toBeLessThanOrEqual(TAPS_MAX);
    for (const key of DECISION_JOB_FACT_KEYS) expect(questions).toContain(key);
    expect(quickTapQuestions("Palletizing", { funding: "approved", updatedAtIso: "2026-11-29T10:00:00.000Z" })).not.toContain("funding");
  });

  it("asks one question per screen with large choices, saves a tap and moves on, and Skip for now leaves at once", async () => {
    const posts: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      posts.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ ok: true, jobFacts: { weight: "5_15kg", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 });
    }));
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Material handling" facts={null} onDone={onDone} />);
    const first = screen.getByRole("heading", { level: 1 }).textContent;
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    const chips = within(screen.getByRole("group")).getAllByRole("button");
    expect(chips.map(chip => chip.textContent)).toContain("Not sure");
    fireEvent.click(chips[0]);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(first));
    expect(posts).toHaveLength(1);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  // J-25 (stress test 2026-11-29, owner-approved): the taps said "1 of 7" and the job page right after said "1 of 8" for the
  // same question, because the taps left out the question answered with a typed number. Both walk one list now, and number
  // each question by its place in it.
  it("counts the same questions the same way as the job page's quick questions", async () => {
    const counter = () => screen.getByText(/^\d+ of \d+$/).textContent;
    for (const family of ["Packaging", "Palletizing", "Case packing", "Machine tending", "Transport", "Other", "Cleaning"]) {
      for (const facts of [null, { funding: "approved", updatedAtIso: "2026-11-29T10:00:00.000Z" }]) {
        const taps = render(<QuickTaps token="tok" taskFamily={family} facts={facts} onDone={() => undefined} />);
        const tapped = { question: screen.getByRole("heading", { level: 1 }).textContent, count: counter() };
        taps.unmount();
        const jobPage = render(<JobFacts token="tok" taskFamily={family} facts={facts as never} reading={null} brief={null} />);
        const asked = { question: screen.getByTestId("job-facts").querySelector(".site-job-fact-question")?.textContent, count: counter() };
        jobPage.unmount();
        expect(tapped, `${family} ${facts ? "after an answer" : "at first"}`).toEqual(asked);
      }
    }
    // A typed number is asked in the taps too, with its own box, and the next one's box starts empty.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true,
      jobFacts: { maxLoadedWeightKg: "50lb", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} onDone={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How heavy is the heaviest loaded item?");
    expect(counter()).toBe("1 of 8");
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How many items arrive per minute at the busiest time?"));
    expect(counter()).toBe("2 of 8");
    expect(screen.getByRole("spinbutton")).toHaveValue(null);
  });

  it("puts focus on the next question after a tap, so a keyboard or screen reader stays on the step (stress test, 2026-11-29)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, jobFacts: { weight: "5_15kg", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Material handling" facts={null} onDone={() => undefined} />);
    const first = screen.getByRole("heading", { level: 1 }).textContent;
    const chip = within(screen.getByRole("group")).getAllByRole("button")[0];
    chip.focus();
    fireEvent.click(chip);
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe(first));
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("puts focus on the posted state's heading when it replaces the taps (stress test, 2026-11-29)", () => {
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your job is saved." })).toHaveFocus();
  });

  it("ends in one clear state with a tick when posted, or the mail line while the emailed link is unopened", () => {
    const onContinue = vi.fn();
    const { unmount } = render(<PostedState view={{ posted: true, listed: true, askers: 0 }} onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "See my job" }));
    expect(onContinue).toHaveBeenCalled();
    unmount();
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is saved." })).toBeVisible();
    expect(screen.getByText(MAIL_LINE)).toBeVisible();
  });

  // Stress test 2026-11-29 (lane A, A-6): a verified poster with no approved company yet was told "Approved companies can
  // see it." at the end of the taps, while its job page said no approved company can see jobs yet.
  it("ends the taps with the job page's own line when no approved company can see jobs yet", () => {
    const { unmount } = render(<PostedState view={{ posted: true, listed: true, askers: 0 }} noCompanyCanSee onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    expect(screen.getByText("Your job goes to companies as soon as one is approved.")).toBeVisible();
    expect(screen.queryByText(/Approved companies can see it/)).toBeNull();
    unmount();
    render(<PostedState view={{ posted: true, listed: true, askers: 0 }} onContinue={() => undefined} />);
    expect(screen.getByText("Approved companies can see it. Offers that fit show on your page.")).toBeVisible();
  });

  // Stress test 2026-11-29 (H-23; owner-approved words): while no approved company can see jobs, the chip said "Live"
  // beside a line saying no company can see the job, and "shows here" read as this page.
  it("does not say Live while no approved company can see jobs, and says the job goes to companies once one is approved", () => {
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} noCompanyCanSee onChanged={() => undefined} />);
    const status = screen.getByTestId("described-status");
    expect(status).not.toHaveTextContent(/Live/);
    expect(status).toHaveTextContent("Your job goes to companies as soon as one is approved.");
    expect(status).not.toHaveTextContent(/shows here/);
  });

  it("says where the job stands in one chip and one line", () => {
    const { rerender } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("LiveApproved companies can see your job.");
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent(`Check your email${MAIL_LINE}`);
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "words", askers: 0 }} sentence="Call 512-555-0199"
      onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("Reword your job");
    expect(screen.getByRole("textbox", { name: "Describe the job" })).toHaveValue("Call 512-555-0199");
    expect(document.body).not.toHaveTextContent(/video is required|required/i);
  });

  // Stress test B-1 (owner-approved, 2026-11-30): a job whose first email was held back by the daily email limits was told
  // "Open the link we emailed you", and no email had been sent. The page now says so, once, and offers the new-link press.
  it("says plainly, once, that the link was not emailed when the first email was held back, and offers a new link", async () => {
    const posts: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      posts.push(url);
      return new Response(JSON.stringify({ ok: true, message: "x" }), { status: 202 });
    }));
    const view = { posted: true, listed: false, waiting: "proof" as const, emailHeld: true as const, askers: 0 };
    render(<DescribedJobStatus token="tok" view={view} onChanged={() => undefined} />);
    const status = screen.getByTestId("described-status");
    expect(status).toHaveTextContent(`Not posted yet${EMAIL_HELD_LINE}`);
    expect(screen.getAllByText(EMAIL_HELD_LINE)).toHaveLength(1);
    expect(status).not.toHaveTextContent(MAIL_LINE);
    expect(status).not.toHaveTextContent("Check your email");
    expect(status).not.toHaveTextContent(/limit|today|reason/i);
    fireEvent.click(within(status).getByRole("button", { name: "Email me a new link" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(FRESH_LINK_ASKED));
    expect(posts).toEqual(["/api/site-task-brief/tok/fresh-link"]);
    expect(within(status).queryByRole("button", { name: "Email me a new link" })).toBeNull();
    expect(FRESH_LINK_ASKED).not.toMatch(/on its way|sent you|will/i);
  });

  it("shows the held-back line and its press only when the first email was held back", () => {
    const { unmount } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }}
      onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent(`Check your email${MAIL_LINE}`);
    expect(screen.queryByText(EMAIL_HELD_LINE)).toBeNull();
    expect(screen.queryByRole("button", { name: "Email me a new link" })).toBeNull();
    unmount();
    render(<PostedState view={{ posted: true, listed: false, waiting: "proof", emailHeld: true, askers: 0 }} onContinue={() => undefined} />);
    expect(screen.getByText(EMAIL_HELD_LINE)).toBeVisible();
    expect(screen.queryByText(MAIL_LINE)).toBeNull();
    // Only a boolean reaches the page; anything else is dropped.
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "proof", emailHeld: true, askers: 0 })).toMatchObject({ emailHeld: true });
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "proof", emailHeld: "recipient_daily_limit", askers: 0 }))
      .not.toHaveProperty("emailHeld");
  });

  // Stress test S-1 (owner-approved, 2026-11-30): a mistyped address stranded the job, and nothing showed the address. The
  // page the job was posted from shows it in full, with "Send it again" and "Wrong address? Change it".
  it("shows the address the link went to, sends it again and changes it, on the status and the posted state", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
      return url.endsWith("/contact-email") ? new Response(JSON.stringify({ ok: true, sentTo: "site.owner@example.test" }), { status: 200 })
        : new Response(JSON.stringify({ ok: true }), { status: 202 });
    }));
    const onChanged = vi.fn();
    const view = { posted: true, listed: false, waiting: "proof" as const, askers: 0, sentTo: "site.owner@exmaple.test" };
    expect(sanitizeDescribedView(view)).toMatchObject({ sentTo: "site.owner@exmaple.test" });
    expect(sanitizeDescribedView({ ...view, sentTo: "not an address" })).not.toHaveProperty("sentTo");
    expect(sanitizeDescribedView({ ...view, waiting: "words" })).not.toHaveProperty("sentTo");
    render(<DescribedJobStatus token="tok" view={view} onChanged={onChanged} />);
    const status = screen.getByTestId("described-status");
    expect(status).toHaveTextContent(`Check your email${MAIL_LINE}${mailSentTo("site.owner@exmaple.test")}`);
    fireEvent.click(within(status).getByRole("button", { name: SEND_AGAIN_BUTTON }));
    await waitFor(() => expect(within(status).getByRole("status")).toHaveTextContent(sendAgainAsked("site.owner@exmaple.test")));
    expect(calls).toEqual([{ url: "/api/site-task-brief/tok/link-email", body: {} }]);
    expect(sendAgainAsked("x@example.test")).not.toMatch(/on its way|sent you|will/i);

    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_BUTTON }));
    const field = within(status).getByLabelText(CHANGE_EMAIL_LABEL);
    expect(field).toHaveFocus();
    // An address the start form would refuse is refused here first, with its sentence, and nothing is sent.
    fireEvent.change(field, { target: { value: "not an address" } });
    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_SAVE }));
    expect(within(status).getByRole("alert")).toHaveTextContent("Check your email address.");
    expect(calls).toHaveLength(1);
    fireEvent.change(field, { target: { value: " Site.Owner@Example.test " } });
    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_SAVE }));
    await waitFor(() => expect(status).toHaveTextContent(changedTo("site.owner@example.test")));
    expect(calls[1]).toEqual({ url: "/api/site-task-brief/tok/contact-email", body: { email: "site.owner@example.test" } });
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows the address controls on the posted state of an unproven job, and none without the address", () => {
    const view = { posted: true, listed: false, waiting: "proof" as const, askers: 0, sentTo: "site.owner@exmaple.test" };
    const { unmount } = render(<PostedState token="tok" view={view} onContinue={() => undefined} />);
    expect(screen.getByText(mailSentTo("site.owner@exmaple.test"))).toBeVisible();
    expect(screen.getByRole("button", { name: SEND_AGAIN_BUTTON })).toBeVisible();
    expect(screen.getByRole("button", { name: CHANGE_EMAIL_BUTTON })).toBeVisible();
    unmount();
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0 }} onChanged={() => undefined} />);
    expect(screen.queryByRole("button", { name: SEND_AGAIN_BUTTON })).toBeNull();
    expect(screen.queryByRole("button", { name: CHANGE_EMAIL_BUTTON })).toBeNull();
  });

  // Owner, 2026-11-30 (friction audit S2-1): "Your job is saved." had no code field and two solid presses, "Send it again"
  // and "See my job". Under the address now: the code field, "Use code" the one solid press, and quiet links after it.
  it("takes the 6-digit code under the address on the posted state, with Use code its one solid press", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onChanged = vi.fn();
    const view = { posted: true, listed: false, waiting: "proof" as const, askers: 0, sentTo: "site.owner@example.test" };
    render(<PostedState token="tok" view={view} codeEntry onContinue={() => undefined} onChanged={onChanged} />);
    const state = screen.getByRole("heading", { level: 1, name: "Your job is saved." }).closest("section")!;
    const address = within(state).getByText(mailSentTo("site.owner@example.test"));
    const field = within(state).getByLabelText("Enter the 6-digit code from the email");
    const useCode = within(state).getByRole("button", { name: "Use code" });
    const quiet = ["Didn't get it? Send it again", "Wrong address? Change it", "See my job"]
      .map(name => within(state).getByRole("button", { name }));
    // In this order: the address, the field and its press, then the three quiet links.
    const order = [address, field, useCode, ...quiet].map(element => inDocumentOrder(state).indexOf(element));
    expect(order.every(at => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // "Use code" is the one solid press; the others are quiet links.
    expect([...state.querySelectorAll(".bare-button")]).toEqual([useCode]);
    for (const link of quiet) expect(link).toHaveClass("dj-skip");
    expect(SEND_AGAIN_BUTTON).toBe("Didn't get it? Send it again");
    fireEvent.change(field, { target: { value: "482 913" } });
    fireEvent.click(useCode);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls).toEqual([{ url: "/api/site-task-brief/tok/email-code", body: { code: "482913" } }]);
  });

  it("keeps See my job the one solid press where there is no code to type", () => {
    const solid = () => screen.getByRole("button", { name: "See my job" });
    const { unmount } = render(<PostedState token="tok" view={{ posted: true, listed: true, askers: 0 }} codeEntry onContinue={() => undefined} />);
    expect(solid()).toHaveClass("bare-button");
    unmount();
    // The first email was held back by the limits: no code went, so none is asked for.
    const held = render(<PostedState token="tok" view={{ posted: true, listed: false, waiting: "proof", emailHeld: true, askers: 0,
      sentTo: "site.owner@example.test" }} codeEntry onContinue={() => undefined} />);
    expect(screen.queryByLabelText("Enter the 6-digit code from the email")).toBeNull();
    expect(solid()).toHaveClass("bare-button");
    held.unmount();
    render(<PostedState token="tok" view={{ posted: true, listed: false, waiting: "words", askers: 0 }} codeEntry onContinue={() => undefined} />);
    expect(solid()).toHaveClass("bare-button");
  });

  it("puts the code field under the address on the job page too, before the quiet links", () => {
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "proof", askers: 0, sentTo: "site.owner@example.test" }}
      onChanged={() => undefined} codeEntry />);
    const status = screen.getByTestId("described-status");
    const address = within(status).getByText(mailSentTo("site.owner@example.test"));
    const field = within(status).getByLabelText("Enter the 6-digit code from the email");
    const again = within(status).getByRole("button", { name: "Didn't get it? Send it again" });
    const at = (element: Element) => inDocumentOrder(status).indexOf(element);
    expect(at(address)).toBeLessThan(at(field));
    expect(at(field)).toBeLessThan(at(again));
    expect([...status.querySelectorAll(".bare-button")].map(button => button.textContent)).toEqual(["Use code"]);
    expect(again).toHaveClass("dj-skip");
    expect(within(status).getAllByLabelText(/6-digit code/)).toHaveLength(1);
  });

  // The describe box's probes (2026-11-30): on a long held description the page did not say where the detail is.
  it("quotes where a held description holds its detail, above the box to change it", () => {
    const view = sanitizeDescribedView({ posted: true, listed: false, waiting: "words", askers: 0,
      heldAt: ["For the layout, call our shift lead on 512-555-0147 any morning.", 7, "x".repeat(400)] })!;
    expect(view.heldAt).toEqual(["For the layout, call our shift lead on 512-555-0147 any morning."]);
    render(<DescribedJobStatus token="tok" view={view} sentence="Stack cartons. For the layout, call our shift lead on 512-555-0147 any morning."
      onChanged={() => undefined} />);
    const status = screen.getByTestId("described-status");
    expect(within(status).getByText(HELD_AT_LABEL)).toBeInTheDocument();
    expect(within(status).getByText("For the layout, call our shift lead on 512-555-0147 any morning.")).toBeInTheDocument();
    // Only while it waits for its words.
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "proof", askers: 0, heldAt: ["a"] })).not.toHaveProperty("heldAt");
  });

  // Stress test 2026-11-29 (H-22): "Save and post" was disabled while it saved and then replaced by the new status, so the
  // keyboard fell to the page's body. It keeps focus while it saves; the status that replaces the form then takes it.
  it("keeps focus on Save and post while it saves, then puts it on the new status", async () => {
    let answer!: (value: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { answer = resolve; })));
    const onChanged = vi.fn();
    const words = { posted: true, listed: false, waiting: "words" as const, askers: 0 };
    const { rerender } = render(<DescribedJobStatus token="tok" view={words} sentence="Call 512-555-0199" onChanged={onChanged} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Describe the job" }), { target: { value: "Move the totes to the dock." } });
    const save = screen.getByRole("button", { name: "Save and post" });
    save.focus();
    fireEvent.click(save);
    const busy = await screen.findByRole("button", { name: "Saving…" });
    expect(busy).not.toBeDisabled();
    expect(busy).toHaveAttribute("aria-disabled", "true");
    expect(busy).toHaveFocus();
    answer(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={onChanged} />);
    await waitFor(() => expect(screen.getByTestId("described-status")).toHaveFocus());
  });

  it("offers v7 to an older no-video job: the sentence beside the one button, and its version sent", async () => {
    const posts: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      posts.push({ url, body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }));
    const onChanged = vi.fn();
    render(<DescribedAgreement token="tok" onChanged={onChanged} />);
    expect(screen.getByText(SITE_START_CONSENT_DESCRIBED_V7)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(posts).toEqual([{ url: "/api/site-task-brief/tok/description-consent", body: { statementVersion: "2026-11-29.v7" } }]);
  });

  // Finding B-08 (owner, 2026-11-29): a 409 means the job cannot be posted this way now (posted already, from another tab,
  // or no longer offered the agreement), so the page reads the job again rather than say it could not be posted and offer
  // a press that cannot work. Another failure still says so, and the sentence beside the button never changes.
  it("reads the job again after a 409 on Post my job, and says nothing failed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: "description_consent_unavailable",
      error: "This job cannot be posted this way." }), { status: 409 })));
    const onChanged = vi.fn();
    render(<DescribedAgreement token="tok" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(SITE_START_CONSENT_DESCRIBED_V7)).toBeVisible();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your job could not be posted just now. Try again.");
  });

  // Owner, 2026-12-02: an older job listed as its card only meanwhile (`olderJobCard.ts`): the status says so, and the same
  // v7 sentence and button share it in full.
  it("says a job listed as its card only is posted as a job card, and offers v7 beside the same button", () => {
    const view = sanitizeDescribedView({ posted: false, listed: false, agreementAvailable: true, card: true, askers: 0 });
    expect(view).toMatchObject({ agreementAvailable: true, card: true });
    render(<DescribedJobStatus token="tok" view={view!} onChanged={() => undefined} />);
    const agreement = screen.getByTestId("described-agreement");
    expect(agreement).toHaveTextContent("Posted as a job card");
    expect(agreement).toHaveTextContent("Approved companies see your description, the kind of job and the country. Nothing else.");
    expect(agreement).not.toHaveTextContent("Not posted yet");
    expect(within(agreement).getByText(SITE_START_CONSENT_DESCRIBED_V7)).toBeVisible();
    expect(within(agreement).getByRole("button", { name: "Post my job" })).toBeVisible();
    // `card` is read only beside the agreement.
    expect(sanitizeDescribedView({ posted: true, listed: true, card: true, askers: 0 })).not.toHaveProperty("card");
  });

  it("shows the Add a video card with a camera, one line, and how many companies asked", () => {
    const onAdd = vi.fn();
    const { rerender } = render(<AddVideoCard askers={0} onAdd={onAdd} />);
    const card = screen.getByTestId("add-video-card");
    expect(card).toHaveTextContent("Add a videoShow companies the job. About 30 seconds on your phone.");
    expect(card).not.toHaveTextContent(/asked/);
    rerender(<AddVideoCard askers={2} onAdd={onAdd} />);
    expect(card).toHaveTextContent("2 companies asked to see it.");
    fireEvent.click(within(card).getByRole("button", { name: "Add a video" }));
    expect(onAdd).toHaveBeenCalled();
  });

  it("reads the server's view defensively", () => {
    expect(sanitizeDescribedView(null)).toBeNull();
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "elsewhere", askers: -1 })).toEqual({ posted: true, listed: false, askers: 0,
      videoReceived: false });
  });
});
