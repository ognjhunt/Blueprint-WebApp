import { afterEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legalAcceptance";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AddVideoCard, DescribedAgreement, DescribedJobStatus, HELD_AT_LABEL, PostedState, QuickTaps,
  StartProgress, TAPS_MAX, sanitizeDescribedView } from "@/components/site/DescribedJob";
import { SITE_START_CONSENT_DESCRIBED_V10 } from "@/lib/siteStartConsent";
import { BUSINESS_JOB_FACT_KEYS } from "@/lib/jobFacts";
import { postingTapKeys } from "@/lib/adaptiveTaps";
import { JobFacts } from "@/components/site/JobFacts";
import { CHANGE_EMAIL_BUTTON, CHANGE_EMAIL_LABEL, CHANGE_EMAIL_SAVE, changedTo, jobEmailsTo } from "@/lib/jobLinkEmail";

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

  // Owner, 2026-12-02 ("remove friction"): at most three fact taps, only facts offer matching reads, none already answered;
  // owner, 2026-12-07: the four business questions follow them (`postingBusinessTapKeys`), not among the fact taps.
  it("asks at most three fact questions, only facts offer matching reads, none already answered", () => {
    expect(TAPS_MAX).toBe(3);
    const questions = postingTapKeys({ taskFamily: "Palletizing", answers: {} });
    expect(questions).toEqual(["maxLoadedWeightKg", "peakPerMinute", "hours"]);
    for (const key of BUSINESS_JOB_FACT_KEYS) expect(questions).not.toContain(key);
    expect(postingTapKeys({ taskFamily: "Palletizing", answers: { hours: "one_shift" } })).toEqual(["maxLoadedWeightKg", "peakPerMinute"]);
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

  // J-25 (stress test 2026-11-29, owner-approved): the taps and the job page right after must not disagree about the same
  // question. Since 2026-12-02 the taps ask the job page's first questions (the fit facts), in its order, then one screen of the
  // four business questions (2026-12-07), and count only their own.
  it("asks the job page's first questions in its order, and counts only its own", async () => {
    const counter = () => screen.getByText(/^\d+ of \d+$/).textContent;
    for (const family of ["Packaging", "Palletizing", "Case packing", "Machine tending", "Transport", "Other", "Cleaning"]) {
      for (const facts of [null, { hours: "one_shift", updatedAtIso: "2026-11-29T10:00:00.000Z" }]) {
        const taps = render(<QuickTaps token="tok" taskFamily={family} facts={facts} onDone={() => undefined} />);
        const tapped = { question: screen.getByRole("heading", { level: 1 }).textContent, count: counter() };
        taps.unmount();
        const jobPage = render(<JobFacts token="tok" taskFamily={family} facts={facts as never} reading={null} brief={null} />);
        const asked = screen.getByTestId("job-facts").querySelector(".site-job-fact-question")?.textContent;
        jobPage.unmount();
        const label = `${family} ${facts ? "after an answer" : "at first"}`;
        expect(tapped.question, label).toBe(asked);
        expect(tapped.count, label).toMatch(new RegExp(`^1 of [1-${TAPS_MAX + 1}]$`));
      }
    }
    // A typed number is asked in the taps too, with its own box, and the next one's box starts empty.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true,
      jobFacts: { maxLoadedWeightKg: "50lb", updatedAtIso: "2026-11-29T10:00:00.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} onDone={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How heavy is the heaviest loaded item?");
    expect(counter()).toBe("1 of 4");
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How many items arrive per minute at the busiest time?"));
    expect(counter()).toBe("2 of 4");
    expect(screen.getByRole("spinbutton")).toHaveValue(null);
  });

  // Owner, 2026-12-07: after the fact taps, the brief's own questions (up to two) follow, worded as the job page words them,
  // so a site never meets the same question twice: what the taps answered, the job page does not ask again.
  it("follows the fact taps with the brief's own question, worded as the job page words it, and the page then asks the rest", async () => {
    const brief = { version: "fedcba9876543210", reading: { kind: "transport" as const, object: "carts", others: [] }, questions: [
      { kind: "custom" as const, id: "lifts_doors", question: "Does the route use a lift or go through doors?", choices: ["A lift", "Doors"], why: "A robot has to call a lift." },
      { kind: "catalog" as const, key: "route" as const }, { kind: "catalog" as const, key: "routeObstacles" as const },
    ] };
    const known = { perHour: "60_300", hours: "one_shift", weight: "unsure", timing: "asap", funding: "approved", deciderRole: "decide",
      peopleOnJob: "1", budget: "unsure", updatedAtIso: "2026-12-07T10:00:00.000Z" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true,
      jobFacts: { ...known, custom: { lifts_doors: 1 }, updatedAtIso: "2026-12-07T10:00:05.000Z" } }), { status: 200 })));
    const taps = render(<QuickTaps token="tok" taskFamily="Transport" facts={known} brief={brief} onDone={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Does the route use a lift or go through doors?");
    expect(screen.getByText("A robot has to call a lift.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Doors" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("lift or go through doors"));
    const next = screen.getByRole("heading", { level: 1 }).textContent;
    taps.unmount();
    const answered = { ...known, custom: { lifts_doors: 1 } };
    render(<JobFacts token="tok" taskFamily="Transport" facts={answered as never} reading={null} brief={brief} />);
    // The job page picks up where the taps left off: the question after the one answered, the same words.
    expect(screen.getByTestId("job-facts").querySelector(".site-job-fact-question")?.textContent).toBe(next);
  });

  // Stress test, 2026-12-08: the business screen's rows saved at once, queued on the one job and were refused.
  it("saves the business screen's rows one at a time, the latest tap on a row winning", async () => {
    const known = { perHour: "60_300", hours: "one_shift", weight: "unsure", updatedAtIso: "2026-12-07T10:00:00.000Z" };
    let running = 0, most = 0;
    const sent: string[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      running += 1; most = Math.max(most, running);
      sent.push(String(init?.body));
      await new Promise(resolve => setTimeout(resolve, 15));
      running -= 1;
      return new Response(JSON.stringify({ ok: true, jobFacts: { ...known, updatedAtIso: "2026-12-07T10:00:05.000Z" } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={known} onDone={() => undefined} />);
    const groups = screen.getAllByRole("group");
    expect(groups.length).toBeGreaterThanOrEqual(3);
    fireEvent.click(within(groups[0]).getAllByRole("button")[0]);
    fireEvent.click(within(groups[1]).getAllByRole("button")[0]);
    fireEvent.click(within(groups[2]).getAllByRole("button")[0]);
    fireEvent.click(within(groups[2]).getAllByRole("button")[1]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await new Promise(resolve => setTimeout(resolve, 80));
    expect(most).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sent[2]).toContain(JSON.parse(sent[2]).code);
  });

  // Spec 2026-12-09, part J: with offers that fit, the taps ask first what most of them wait on; still at most three, and the
  // business screen is unchanged.
  it("asks first what the offers that fit wait on, still at most three, with the business screen unchanged", async () => {
    const terms = { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["power"], earliestStart: "within_month", afterPilot: "undecided" };
    const offer = (unknown: string[]) => ({ unknown, offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: "two_shifts",
      states: "all_us" }, terms } }) as never;
    const known = { perHour: "60_300", updatedAtIso: "2026-12-09T10:00:00.000Z" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true,
      jobFacts: { ...known, hours: "one_shift", updatedAtIso: "2026-12-09T10:00:05.000Z" } }), { status: 200 })));
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} offers={[offer(["hours"]), offer(["hours", "weight"])]} onDone={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How many hours a day does this job run?");
    // The two the offers wait on, then the business screen: power is never a tap.
    expect(screen.getByText("1 of 3")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "One shift" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("How heavy is the heaviest loaded item?"));
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("A few more questions"));
    expect(screen.getAllByRole("group")).toHaveLength(5);
    expect(screen.getAllByRole("button", { name: "Next" })).toHaveLength(1);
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
    // Focus moves in an effect that runs just after the new question renders, so wait for it as for the text.
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("puts focus on the posted state's heading when it replaces the taps (stress test, 2026-11-29)", () => {
    render(<PostedState view={{ posted: true, listed: true, askers: 0 }} onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { level: 1, name: "Your job is posted." })).toHaveFocus();
  });

  // Owner, 2026-12-02 ("post and done"): a job is posted as it is saved; nothing asks the site to open its email first.
  it("ends in one clear state with a tick when posted, never asking the site to open its email first", () => {
    const onContinue = vi.fn();
    const { unmount } = render(<PostedState view={{ posted: true, listed: true, askers: 0 }} onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "See my job" }));
    expect(onContinue).toHaveBeenCalled();
    unmount();
    // An unproven guest's job, on the page it was posted from: posted all the same.
    render(<PostedState token="tok" view={{ posted: true, listed: true, unproven: true, askers: 0, sentTo: "site.owner@example.test" }}
      onContinue={onContinue} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    expect(document.body).not.toHaveTextContent(/Open the link|in front of companies|emailed you|Check your email|saved\./);
    expect(screen.queryByLabelText(/6-digit code/)).toBeNull();
  });

  // Stress test 2026-11-29 (lane A, A-6): a verified poster with no approved company yet was told "Approved companies can
  // see it." at the end of the taps, while its job page said no approved company can see jobs yet.
  it("ends the taps with the job page's own line when no approved company can see jobs yet", () => {
    const { unmount } = render(<PostedState view={{ posted: true, listed: true, askers: 0 }} noCompanyCanSee onContinue={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Your job is posted." })).toBeVisible();
    expect(screen.getByText("Your job goes to companies as soon as one is approved.")).toBeVisible();
    // What the site next hears (2026-12-06): each company's answer is emailed (`prepareSiteNotice`).
    expect(screen.getByText("We email you when a company answers.")).toBeVisible();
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
    expect(status).toHaveTextContent("Your job goes to companies as soon as one is approved.We email you when a company answers.");
    expect(status).not.toHaveTextContent(/shows here/);
    // Never that an offer will be emailed: that one email is skipped when the site saw the offers here first.
    expect(status).not.toHaveTextContent(/offer/i);
  });

  it("says where the job stands in one chip and one line", () => {
    const { rerender } = render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("LiveApproved companies can see your job.We email you when a company answers.");
    // Not listed for a reason that is not the site's step (a hold): said plainly, with no step.
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("Not posted yetYour job is not visible to companies right now.");
    expect(screen.getByTestId("described-status")).not.toHaveTextContent(/email/i);
    rerender(<DescribedJobStatus token="tok" view={{ posted: true, listed: false, waiting: "words", askers: 0 }} sentence="Call 512-555-0199"
      onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("Reword your job");
    expect(screen.getByRole("textbox", { name: "Describe the job" })).toHaveValue("Call 512-555-0199");
    expect(document.body).not.toHaveTextContent(/video is required|required/i);
  });

  // Owner, 2026-12-02: a first email held back by the daily limits never keeps the job from companies, and no page says so.
  it("reads no wait for the emailed link from the server, and no held first email", () => {
    expect(sanitizeDescribedView({ posted: true, listed: false, waiting: "proof", emailHeld: true, askers: 0 })).toEqual({ posted: true,
      listed: false, askers: 0, videoReceived: false });
    render(<DescribedJobStatus token="tok" view={sanitizeDescribedView({ posted: true, listed: true, unproven: true, emailHeld: true, askers: 0 })!}
      onChanged={() => undefined} />);
    expect(screen.getByTestId("described-status")).toHaveTextContent("Live");
    expect(document.body).not.toHaveTextContent(/did not email|in front of companies|Email me a new link/);
  });

  // Stress test S-1 (owner-approved, 2026-11-30): a mistyped address stranded the job, and nothing showed the address. The
  // page the job was posted from shows it in full while its poster is unproven, with "Wrong address? Change it" (owner,
  // 2026-12-02: as a quiet link under the job's status, not a step before the job is posted).
  it("shows the job's address and changes it, on the status and the posted state, while the poster is unproven", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
      return url.endsWith("/contact-email") ? new Response(JSON.stringify({ ok: true, sentTo: "site.owner@example.test" }), { status: 200 })
        : new Response(JSON.stringify({ ok: true }), { status: 202 });
    }));
    const onChanged = vi.fn();
    const view = { posted: true, listed: true, unproven: true as const, askers: 0, sentTo: "site.owner@exmaple.test" };
    expect(sanitizeDescribedView(view)).toMatchObject({ unproven: true, sentTo: "site.owner@exmaple.test" });
    expect(sanitizeDescribedView({ ...view, sentTo: "not an address" })).not.toHaveProperty("sentTo");
    // Only while the poster is unproven.
    expect(sanitizeDescribedView({ ...view, unproven: undefined })).not.toHaveProperty("sentTo");
    render(<DescribedJobStatus token="tok" view={view} onChanged={onChanged} />);
    const status = screen.getByTestId("described-status");
    expect(status).toHaveTextContent(`LiveApproved companies can see your job.${jobEmailsTo("site.owner@exmaple.test")}`);
    expect(within(status).queryByRole("button", { name: /Send it again/ })).toBeNull();

    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_BUTTON }));
    const field = within(status).getByLabelText(CHANGE_EMAIL_LABEL);
    expect(field).toHaveFocus();
    // An address the start form would refuse is refused here first, with its sentence, and nothing is sent.
    fireEvent.change(field, { target: { value: "not an address" } });
    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_SAVE }));
    expect(within(status).getByRole("alert")).toHaveTextContent("Check your email address.");
    expect(calls).toHaveLength(0);
    fireEvent.change(field, { target: { value: " Site.Owner@Example.test " } });
    fireEvent.click(within(status).getByRole("button", { name: CHANGE_EMAIL_SAVE }));
    await waitFor(() => expect(status).toHaveTextContent(changedTo("site.owner@example.test")));
    expect(calls[0]).toEqual({ url: "/api/site-task-brief/tok/contact-email", body: { email: "site.owner@example.test" } });
    expect(onChanged).toHaveBeenCalled();
  });

  it("shows the address controls on the posted state of an unproven job, and none without the address", () => {
    const view = { posted: true, listed: true, unproven: true as const, askers: 0, sentTo: "site.owner@exmaple.test" };
    const { unmount } = render(<PostedState token="tok" view={view} onContinue={() => undefined} />);
    expect(screen.getByText(jobEmailsTo("site.owner@exmaple.test"))).toBeVisible();
    expect(screen.getByRole("button", { name: CHANGE_EMAIL_BUTTON })).toBeVisible();
    unmount();
    render(<DescribedJobStatus token="tok" view={{ posted: true, listed: true, askers: 0 }} onChanged={() => undefined} />);
    expect(screen.queryByRole("button", { name: CHANGE_EMAIL_BUTTON })).toBeNull();
  });

  // The 6-digit code is asked for at the presses that need it (`ProofRefusal`), never at the end of the taps.
  it("keeps See my job the one solid press, and asks for no code at the end of the taps", () => {
    const solid = () => screen.getByRole("button", { name: "See my job" });
    for (const view of [{ posted: true, listed: true, askers: 0 },
      { posted: true, listed: true, unproven: true as const, askers: 0, sentTo: "site.owner@example.test" },
      { posted: true, listed: false, waiting: "words" as const, askers: 0 }]) {
      const { unmount } = render(<PostedState token="tok" view={view} onContinue={() => undefined} />);
      const state = screen.getByRole("heading", { level: 1 }).closest("section")!;
      expect([...state.querySelectorAll(".bare-button")]).toEqual([solid()]);
      expect(screen.queryByLabelText(/6-digit code/)).toBeNull();
      unmount();
    }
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
    expect(screen.getByText(SITE_START_CONSENT_DESCRIBED_V10)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(posts).toEqual([{ url: "/api/site-task-brief/tok/description-consent", body: { statementVersion: "2026-12-08.v10",
      termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } }]);
  });

  // Task 30 review, Important 2: the press sends the Terms and Privacy versions its page shows; when they no longer count the
  // server refuses with the start form's message, and the page says it.
  it("says the Terms or Privacy Policy changed when the server refuses the versions the page showed", async () => {
    const CHANGED = "The Terms or Privacy Policy changed while this page was open. Reload the page to see the current versions.";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: CHANGED, code: "legal_versions_changed" }), { status: 400 })));
    const onChanged = vi.fn();
    render(<DescribedAgreement token="tok" onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Post my job" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(CHANGED);
    expect(onChanged).not.toHaveBeenCalled();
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
    expect(screen.getByText(SITE_START_CONSENT_DESCRIBED_V10)).toBeVisible();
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
    expect(within(agreement).getByText(SITE_START_CONSENT_DESCRIBED_V10)).toBeVisible();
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
