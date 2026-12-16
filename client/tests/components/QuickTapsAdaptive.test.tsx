import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickTaps } from "@/components/site/DescribedJob";
import { JobFacts } from "@/components/site/JobFacts";
import { WE_READ_TITLE } from "@/components/site/WeRead";
import { JOB_FACT_WHY } from "@/lib/jobFacts";
import { JOB_BRIEF_SCHEMA_VERSION, jobBriefFitSummary, siteJobBriefPayload, type SiteJobBrief, type StoredJobBrief } from "@/lib/jobBrief";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The quick taps after posting (owner, 2026-12-02: "remove friction"): at most three fact taps, only the facts offer matching
 * reads that are still unknown, in the order weight, rate, hours, size. What the description states, read by the brief,
 * shows as "We read" with Change and is never asked. After them one screen of the business questions still unanswered (owner,
 * 2026-12-07: when, approved, the site's part in the decision, people on a job: one screen, one step). Nothing waits for the brief: a fact it
 * reads while the taps are open leaves them. After those, up to two of the brief's own questions follow when it is
 * ready: at mount, or appended when it lands while the step is open, and never after the step is over.
 */
/** The business questions answered ("Not sure"), so a test about the fact taps or the brief's own walks past them. */
const BIZ = { timing: "unsure", funding: "unsure", deciderRole: "unsure", peopleOnJob: "unsure", hoursPerWeek: "unsure", budget: "unsure",
  elsewhere: "unsure" } as const;
/** What the site would be open to, answered, so with `BIZ` the second screen (design 2026-12-14) is not asked. */
const OPEN = ["conversation"] as const;
const BRIEF: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label." },
  { kind: "catalog", key: "hours" },
] };
const READ = { maxLoadedWeightKg: "40lb", fromDescription: { maxLoadedWeightKg: "each carton is up to 40 lb" }, updatedAtIso: "2026-12-02T10:00:05.000Z" };
const READ_AND_BIZ = { ...READ, ...BIZ };

/** The job-facts route as the server answers it: the questions read (the brief and what it read, once `landsAfter` reads), and each tap stored. */
function server({ landsAfter = 0, pending = true, read = READ as Record<string, unknown> | null, initial = {} as Record<string, unknown>,
  brief = BRIEF as SiteJobBrief, conflict = false, failAt = 0 } = {}) {
  const stored: Record<string, unknown> = { ...initial };
  const reads = { questions: 0, posts: [] as Array<Record<string, unknown>> };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/questions")) {
      reads.questions += 1;
      const landed = reads.questions > landsAfter;
      if (landed && read) Object.assign(stored, read);
      return new Response(JSON.stringify({ ok: true, jobBrief: landed ? brief : null, jobBriefPending: landed ? false : pending,
        jobFacts: Object.keys(stored).length ? stored : null }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body));
    reads.posts.push(body);
    if (conflict && "custom" in body) return new Response(JSON.stringify({ ok: false, code: "job_facts_brief_changed", error: "changed" }), { status: 409 });
    if (failAt && reads.posts.length === failAt) return new Response(JSON.stringify({ ok: false, error: "no" }), { status: 503 });
    if ("custom" in body) {
      stored.custom = { ...(stored.custom as Record<string, unknown> | undefined), [body.custom]: body.code };
      return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-02T10:00:09.000Z" } }), { status: 200 });
    }
    if ("remove" in body) delete stored[body.remove];
    else stored[body.key] = body.code;
    if (stored.fromDescription) {
      const from = { ...(stored.fromDescription as Record<string, string>) };
      delete from[body.remove ?? body.key];
      stored.fromDescription = from;
    }
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-02T10:00:09.000Z" } }), { status: 200 });
  }));
  return reads;
}
const heading = () => screen.getByRole("heading", { level: 1 });
const chip = (name: string) => within(screen.getByRole("group")).getByRole("button", { name });
const barWidth = () => Number((screen.getByRole("progressbar").firstElementChild as HTMLElement).style.width.replace("%", ""));

describe("the quick taps after posting", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("asks only the fit facts still unknown, shows what was read as We read, then the brief's own question", async () => {
    const reads = server({ initial: READ_AND_BIZ });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={READ_AND_BIZ} brief={BRIEF} openTo={OPEN} onDone={onDone} />);
    const weRead = screen.getByTestId("we-read");
    expect(within(weRead).getByText(WE_READ_TITLE)).toBeVisible();
    expect(weRead).toHaveTextContent("Heaviest loaded item: 40 lb (about 18 kg)");
    expect(weRead).toHaveTextContent("each carton is up to 40 lb");
    // The weight is read: the rate and the hours are asked, in that order.
    expect(heading()).toHaveTextContent("How many items arrive per minute at the busiest time?");
    expect(screen.getByText(JOB_FACT_WHY.peakPerMinute)).toBeVisible();
    expect(screen.getByText("1 of 3")).toBeVisible();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(heading()).toHaveTextContent("How many hours a day does this job run?"));
    expect(screen.getByText("2 of 3")).toBeVisible();
    fireEvent.click(chip("Two shifts"));
    // The brief's own question follows, as the job page shows it: its why-line, its choices and "Not sure".
    await waitFor(() => expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?"));
    expect(screen.getByText("3 of 3")).toBeVisible();
    expect(screen.getByText("Facing one way needs a robot that can find the label.")).toBeVisible();
    expect(within(screen.getByRole("group")).getAllByRole("button").map(button => button.textContent)).toEqual(["Yes, labels out", "No, any way", "Not sure"]);
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(chip("No, any way"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(reads.posts).toEqual([{ key: "peakPerMinute", code: "12" }, { key: "hours", code: "two_shifts" },
      { custom: "facing_one_way", code: 1, version: "0123456789abcdef" }]);
    expect(onDone.mock.calls[0][0]).toMatchObject({ peakPerMinute: "12", hours: "two_shifts", custom: { facing_one_way: 1 } });
  });

  const next = () => fireEvent.click(screen.getByRole("button", { name: "Next" }));
  const rowGroup = (question: string) => screen.getByRole("group", { name: question });

  it("asks at most three fact taps, weight, rate and hours first, then the five business questions on one screen, with no brief and nothing read", async () => {
    const reads = server({ pending: false, read: null });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={null} onDone={onDone} />);
    expect(heading()).toHaveTextContent("How heavy is the heaviest thing the robot handles?");
    // Three fact taps, one business screen and the second screen (design 2026-12-14): five steps in all.
    expect(screen.getByText("1 of 5")).toBeVisible();
    expect(screen.queryByTestId("we-read")).toBeNull();
    for (const [answer, following] of [["5 to 15 kg (11 to 33 lb)", "How many times an hour is the job done?"],
      ["60 to 300", "How many hours a day does this job run?"], ["One shift", "A few more questions"]]) {
      fireEvent.click(chip(answer));
      await waitFor(() => expect(heading()).toHaveTextContent(following));
    }
    expect(screen.getByText("4 of 5")).toBeVisible();
    // One labelled group per row, in order, each with its why line and its own choices, "Not sure" included.
    const rows = ["When would you want this?", "Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?",
      "About how many hours a week is someone doing this job?", "Rough budget to get started"];
    expect(screen.getAllByRole("group").map(group => group.getAttribute("aria-labelledby")).map(id => document.getElementById(id!)?.textContent)).toEqual(rows);
    expect(within(rowGroup(rows[3])).getAllByRole("button").map(button => button.textContent)).toEqual(["1", "2 to 3", "4 to 10", "More than 10", "Not sure"]);
    // The rough budget's four fixed bands and "Not sure yet": the site's own figure, choices only.
    // Hours a week (design 2026-12-14): six fixed bands, "Not sure" included.
    expect(within(rowGroup(rows[4])).getAllByRole("button").map(button => button.textContent)).toEqual(["Under 10", "10–20", "20–40", "40–80",
      "More than 80", "Not sure"]);
    expect(within(rowGroup(rows[5])).getAllByRole("button").map(button => button.textContent)).toEqual(["Under $10,000", "$10,000 to $50,000",
      "$50,000 to $250,000", "Over $250,000", "Not sure yet"]);
    expect(screen.getByText(JOB_FACT_WHY.peopleOnJob)).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Next" })).toHaveLength(1);
    // Each tap saves at once, one key per tap, and the row stays where it is, its choice marked.
    fireEvent.click(within(rowGroup(rows[0])).getByRole("button", { name: "This year" }));
    await waitFor(() => expect(within(rowGroup(rows[0])).getByRole("button", { name: "This year" })).toHaveAttribute("aria-pressed", "true"));
    // A chosen choice reads as a filled radio card, not as the green press of "Save" or "Next".
    expect(within(rowGroup(rows[0])).getByRole("button", { name: "This year" })).not.toHaveClass("dj-chip-solid");
    expect(screen.getAllByRole("group")).toHaveLength(6);
    expect(onDone).not.toHaveBeenCalled();
    next();
    expect(heading()).toHaveTextContent("Two more questions");
    next();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(reads.posts.map(post => post.key)).toEqual(["weight", "perHour", "hours", "timing"]);
    expect(reads.posts.at(-1)).toEqual({ key: "timing", code: "this_year" });
  });

  it("leaves off the rows already answered or read, counts the screen as one step, and Next with two answered leaves the other two for the job page", async () => {
    const answered = { weight: "unsure", perHour: "unsure", hours: "unsure", size: "unsure", funding: "approved", peopleOnJob: "2_3", hoursPerWeek: "unsure",
      budget: "unsure",
      updatedAtIso: "2026-12-07T10:00:00.000Z" };
    const reads = server({ pending: false, read: null, initial: answered });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} onDone={onDone} />);
    expect(heading()).toHaveTextContent("A few more questions");
    expect(screen.getByText("1 of 2")).toBeVisible();
    expect(screen.getAllByRole("group")).toHaveLength(2);
    expect(screen.queryByText("Is this job approved to go ahead?")).toBeNull();
    fireEvent.click(within(rowGroup("When would you want this?")).getByRole("button", { name: "Within three months" }));
    fireEvent.click(within(rowGroup("What is your part in the decision?")).getByRole("button", { name: "I recommend" }));
    await waitFor(() => expect(reads.posts).toHaveLength(2));
    next();
    next();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toMatchObject({ timing: "3_months", deciderRole: "recommend", funding: "approved", peopleOnJob: "2_3" });
    // Answer two of five and press Next: the others stay unanswered, and the job page asks exactly them.
    const four = { ...BIZ, timing: "asap", deciderRole: "decide" } as Record<string, string>;
    delete four.funding; delete four.peopleOnJob;
    const taps = render(<QuickTaps token="tok" taskFamily="Cleaning" facts={{ perHour: "unsure", hours: "unsure", updatedAtIso: "" }} onDone={onDone} />);
    expect(screen.getAllByRole("group")).toHaveLength(6);
    taps.unmount();
    render(<JobFacts token="tok-two-left" taskFamily="Cleaning" facts={{ perHour: "unsure", hours: "unsure", ...four, updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} />);
    expect(screen.getByText("Is this job approved to go ahead?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("How many people do this job on a shift?")).toBeVisible();
  });

  it("Skip for now ends the whole step in one press from the business screen", async () => {
    server({ pending: false, read: null });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Cleaning" facts={{ perHour: "unsure", hours: "unsure", updatedAtIso: "" }} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("puts the business screen after the fact taps and before the brief's own question", async () => {
    const reads = server({ pending: false, read: null, brief: BRIEF });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} brief={BRIEF} onDone={() => undefined} />);
    const asked: string[] = [];
    while (asked.length < 6 && screen.queryByRole("heading", { level: 1 })) {
      const text = heading().textContent ?? "";
      asked.push(text);
      if (text === "A few more questions" || text === "Two more questions") next(); else fireEvent.click(chip("Not sure"));
      await waitFor(() => expect(screen.queryByRole("heading", { level: 1 })?.textContent ?? null).not.toBe(text));
    }
    expect(asked).toEqual(["How heavy is the heaviest loaded item?", "How many items arrive per minute at the busiest time?",
      "How many hours a day does this job run?", "A few more questions", "Two more questions", "Do the cartons have to face one way on the pallet?"]);
    expect(reads.posts.at(-1)).toEqual({ custom: "facing_one_way", code: "unsure", version: "0123456789abcdef" });
  });

  it("asks at once while the brief is written, and drops a question once the brief reads it from the description", async () => {
    const reads = server({ landsAfter: 1 });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    // No waiting screen: the first fit question for the kind, at once.
    expect(heading()).toHaveTextContent("How heavy is the heaviest loaded item?");
    expect(screen.getByText("1 of 5")).toBeVisible();
    const before = barWidth();
    // The brief lands with the weight read from the description: it shows as We read and leaves the taps.
    await waitFor(() => expect(screen.getByTestId("we-read")).toHaveTextContent("Heaviest loaded item: 40 lb"), { timeout: 3_000 });
    expect(heading()).toHaveTextContent("How many items arrive per minute at the busiest time?");
    // The brief's own question joined the end of the step (the weight left it): the count holds, the bar did not move back.
    expect(screen.getByText("1 of 5")).toBeVisible();
    expect(barWidth()).toBeGreaterThanOrEqual(before);
    expect(heading()).toHaveFocus();
    expect(reads.questions).toBeGreaterThanOrEqual(2);
    // The brief is in: the questions are read no more.
    const after = reads.questions;
    await new Promise(resolve => setTimeout(resolve, 900));
    expect(reads.questions).toBe(after);
  });

  it("changes or removes what it read in place, and still does not ask it", async () => {
    const reads = server({ pending: false, initial: READ_AND_BIZ });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={READ_AND_BIZ} openTo={OPEN} onDone={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Change heaviest loaded item" }));
    const edit = within(screen.getByTestId("we-read"));
    expect(edit.getByText("How heavy is the heaviest loaded item?")).toHaveFocus();
    expect(edit.getByRole("spinbutton")).toHaveValue(40);
    fireEvent.click(edit.getByRole("button", { name: "Remove heaviest loaded item" }));
    await waitFor(() => expect(screen.queryByTestId("we-read")).toBeNull());
    expect(reads.posts).toEqual([{ remove: "maxLoadedWeightKg" }]);
    expect(heading()).toHaveTextContent("How many items arrive per minute at the busiest time?");
    expect(screen.getByText("1 of 2")).toBeVisible();
  });

  it("leaves at once when every fit fact and every business question is known", async () => {
    server({ pending: false });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Cleaning" facts={{ perHour: "under_60", hours: "unsure", ...BIZ, updatedAtIso: "" }} openTo={OPEN} onDone={onDone} />);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("still asks the business questions when every fit fact is known", async () => {
    server({ pending: false });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Cleaning" facts={{ perHour: "under_60", hours: "unsure", updatedAtIso: "" }} onDone={onDone} />);
    expect(heading()).toHaveTextContent("A few more questions");
    expect(screen.getByText("1 of 2")).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
  });
});

// Design 2026-12-14: where else the same job is done, about how many, and what the site would be open to, on one screen
// after "A few more questions"; skippable, and "Next" moves on.
describe("the second screen after the business questions", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answered = { weight: "unsure", perHour: "unsure", hours: "unsure", size: "unsure", ...BIZ, updatedAtIso: "2026-12-14T10:00:00.000Z" };
  const known = { ...answered } as Record<string, unknown>;
  delete known.elsewhere;
  /** The job-facts route and the open-to route as the server answers them. */
  function routes() {
    const stored: Record<string, unknown> = { ...known };
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      posts.push({ url, body });
      if (url.endsWith("/open-to")) return new Response(JSON.stringify({ ok: true, openTo: body.openTo }), { status: 200 });
      stored[body.key] = body.code;
      if (!["other_stations", "other_locations", "both"].includes(String(stored.elsewhere))) delete stored.elsewhereCount;
      return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-14T10:00:09.000Z" } }), { status: 200 });
    }));
    return posts;
  }

  it("asks where else, then about how many once that answer asks it, and saves each at once", async () => {
    const posts = routes();
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={known} onDone={onDone} />);
    expect(heading()).toHaveTextContent("Two more questions");
    expect(screen.getByText("1 of 1")).toBeVisible();
    const where = screen.getByRole("group", { name: "Where else is this same job done?" });
    expect(within(where).getAllByRole("button").map(button => button.textContent)).toEqual(["Just this workstation", "Other workstations here",
      "Other locations we operate", "Both", "Not sure"]);
    expect(screen.queryByText("About how many?")).toBeNull();
    fireEvent.click(within(where).getByRole("button", { name: "Other locations we operate" }));
    expect(await screen.findByText("About how many?")).toBeVisible();
    // The chosen answer is pressed and drawn as a filled radio card, not as the green "Save".
    expect(within(where).getByRole("button", { name: "Other locations we operate" })).toHaveAttribute("aria-pressed", "true");
    expect(within(where).getByRole("button", { name: "Other locations we operate" })).not.toHaveClass("dj-chip-solid");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Number" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts.map(post => post.body)).toEqual([{ key: "elsewhere", code: "other_locations" }, { key: "elsewhereCount", code: "4" }]);
    // An answer that needs no count takes the count off the screen.
    fireEvent.click(within(where).getByRole("button", { name: "Just this workstation" }));
    await waitFor(() => expect(screen.queryByText("About how many?")).toBeNull());
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("asks what the site would be open to as checkboxes, saved at once, with Just exploring for now alone", async () => {
    const posts = routes();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} onDone={() => undefined} />);
    expect(heading()).toHaveTextContent("Two more questions");
    const open = screen.getByRole("group", { name: "If a company looks like a good fit, what would you be open to?" });
    expect(within(open).getAllByRole("checkbox").map(box => box.closest("label")?.textContent)).toEqual(["A conversation", "A demonstration",
      "A visit to our site", "Trying a robot here", "Just exploring for now"]);
    fireEvent.click(within(open).getByRole("checkbox", { name: "A conversation" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    fireEvent.click(within(open).getByRole("checkbox", { name: "A visit to our site" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    fireEvent.click(within(open).getByRole("checkbox", { name: "Just exploring for now" }));
    await waitFor(() => expect(posts).toHaveLength(3));
    expect(posts.map(post => [post.url, post.body])).toEqual([["/api/job-facts/tok/open-to", { openTo: ["conversation"] }],
      ["/api/job-facts/tok/open-to", { openTo: ["conversation", "site_visit"] }], ["/api/job-facts/tok/open-to", { openTo: ["exploring"] }]]);
    expect(within(open).getByRole("checkbox", { name: "A conversation" })).not.toBeChecked();
    expect(within(open).getByRole("checkbox", { name: "Just exploring for now" })).toBeChecked();
    expect(await within(open).findByRole("status")).toHaveTextContent("Saved.");
  });

  it("is skipped as the rest are, and not asked when both are answered", () => {
    routes();
    const onDone = vi.fn();
    const taps = render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} onDone={onDone} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    taps.unmount();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} openTo={OPEN} onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(2);
  });
});

// Design 2026-12-14, 6: what counts as done, the last screen after posting, worded for the job; saved through the brief's
// confirm route with only the success rule, the rate and cycle time on file sent back as they are.
describe("what counts as done, last after posting", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answered = { weight: "unsure", perHour: "unsure", hours: "unsure", size: "unsure", ...BIZ, updatedAtIso: "2026-12-14T10:00:00.000Z" };
  const ASK = { question: "What should a finished pallet look like?", criteria: { successDefinition: null, successRate: 95, cycleTimeSeconds: null, unknown: true } };
  function confirmRoute(reply: { status: number; body: Record<string, unknown> } = { status: 200, body: { ok: true } }) {
    const posts: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      posts.push({ url, body });
      if (url.endsWith("/confirm")) return new Response(JSON.stringify(reply.body), { status: reply.status });
      return new Response(JSON.stringify({ ok: true, jobFacts: { ...answered, ...(body.custom ? { custom: { [body.custom]: body.code } } : {}) } }), { status: 200 });
    }));
    return posts;
  }

  it("comes after the brief's own questions, and Save records the answer with the site's confirmation", async () => {
    const posts = confirmRoute();
    const onDone = vi.fn();
    const onSaved = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={{ ...answered, maxLoadedWeightKg: "unsure", peakPerMinute: "unsure" }} brief={BRIEF}
      openTo={OPEN} successRule={{ ...ASK, onSaved }} onDone={onDone} />);
    expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?");
    expect(screen.getByText("1 of 2")).toBeVisible();
    fireEvent.click(chip("Yes, labels out"));
    await waitFor(() => expect(heading()).toHaveTextContent("What should a finished pallet look like?"));
    expect(screen.getByText("2 of 2")).toBeVisible();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeVisible();
    fireEvent.change(screen.getByRole("textbox", { name: "What should a finished pallet look like?" }), { target: { value: "  Ten layers, labels out.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    // The save is a chain of awaited calls; on a busy runner it has taken longer than the default second (main's CI,
    // 2026-12-16), so this wait gets the same three seconds as this file's other slow waits.
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1), { timeout: 3_000 });
    expect(posts.at(-1)).toEqual({ url: "/api/site-task-brief/tok/confirm", body: { confirmedBy: "site",
      successCriteria: { successDefinition: "Ten layers, labels out.", successRate: 95, cycleTimeSeconds: null, unknown: false } } });
    expect(onSaved).toHaveBeenCalledWith("Ten layers, labels out.");
  });

  it("says the server's own words when a deployment agreement holds the job's scope, and stays", async () => {
    const locked = "A deployment agreement is recorded. Agree scope changes with Fullshift and the deployment company before changing this brief.";
    confirmRoute({ status: 409, body: { code: "pilot_scope_locked", error: locked } });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} openTo={OPEN} successRule={ASK} onDone={onDone} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Ten layers." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(locked);
    expect(heading()).toHaveTextContent("What should a finished pallet look like?");
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  // "The draft": typed in the box from the site's own description, with a line saying so; saved as an answer typed.
  it("shows the brief's draft typed in the box with a line saying so, and Save records it as the site's answer", async () => {
    const posts = confirmRoute();
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} openTo={OPEN} onDone={onDone}
      successRule={{ ...ASK, draft: "Five full layers, wrapped." }} />);
    const box = screen.getByRole("textbox", { name: "What should a finished pallet look like?" });
    expect(box).toHaveValue("Five full layers, wrapped.");
    expect(screen.getByText("We drafted this from your description. Change anything that is not right, then save.")).toBeVisible();
    expect(box).toHaveAccessibleDescription("We drafted this from your description. Change anything that is not right, then save.");
    // Nothing is saved until the site presses Save; a change takes the line away.
    expect(posts).toHaveLength(0);
    fireEvent.change(box, { target: { value: "Five full layers, wrapped twice." } });
    expect(screen.queryByText(/We drafted this/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(posts.at(-1)?.body).toEqual({ confirmedBy: "site", successCriteria: { successDefinition: "Five full layers, wrapped twice.",
      successRate: 95, cycleTimeSeconds: null, unknown: false } });
  });

  it("joins the end of the step when the page's read of the brief lands while the step is open", async () => {
    confirmRoute();
    const onDone = vi.fn();
    const facts = { ...answered } as Record<string, unknown>;
    delete facts.elsewhere;
    const taps = render(<QuickTaps token="tok" taskFamily={undefined} facts={facts} openTo={OPEN} successRule={null} onDone={onDone} />);
    expect(heading()).toHaveTextContent("Two more questions");
    expect(screen.getByText("1 of 1")).toBeVisible();
    taps.rerender(<QuickTaps token="tok" taskFamily={undefined} facts={facts} openTo={OPEN} successRule={ASK} onDone={onDone} />);
    expect(await screen.findByText("1 of 2")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(heading()).toHaveTextContent("What should a finished pallet look like?");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("is not asked when an answer is on file, or before the page has read the brief", () => {
    confirmRoute();
    const onDone = vi.fn();
    const taps = render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} openTo={OPEN} onDone={onDone}
      successRule={{ ...ASK, criteria: { successDefinition: "Ten layers.", successRate: null, cycleTimeSeconds: null, unknown: false } }} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    taps.unmount();
    render(<QuickTaps token="tok" taskFamily={undefined} facts={answered} openTo={OPEN} successRule={null} onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(2);
  });
});

const TRANSPORT: SiteJobBrief = { version: "fedcba9876543210", reading: { kind: "transport", object: "carts", others: [] }, questions: [
  { kind: "custom", id: "lifts_doors", question: "Does the route use a lift or go through doors?", choices: ["A lift", "Doors", "Both", "Neither"],
    why: "A robot has to call a lift and open doors itself.", followUp: { id: "lift_size", question: "How big is the lift?", choices: ["Small", "Large"], on: [0, 2] } },
  { kind: "catalog", key: "route" },
  { kind: "catalog", key: "routeObstacles" },
] };

describe("the brief's own questions in the taps after posting (owner, 2026-12-07)", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  const facts = { perHour: "60_300", hours: "one_shift", weight: "unsure", ...BIZ, updatedAtIso: "2026-12-02T10:00:00.000Z" };

  it("asks two of them, in the brief's order, when it is current at mount: ask_site first, then the catalog route; none after two", async () => {
    const reads = server({ pending: false, brief: TRANSPORT, initial: facts });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} openTo={OPEN} onDone={onDone} />);
    expect(heading()).toHaveTextContent("Does the route use a lift or go through doors?");
    expect(screen.getByText("1 of 2")).toBeVisible();
    fireEvent.click(chip("Both"));
    // No follow-up in the taps, though "Both" asks one on the job page.
    await waitFor(() => expect(heading()).toHaveTextContent(/route/i));
    expect(heading()).not.toHaveTextContent("How big is the lift?");
    expect(screen.getByText("2 of 2")).toBeVisible();
    fireEvent.click(within(screen.getByRole("group")).getAllByRole("button")[0]);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(reads.posts).toHaveLength(2);
    expect(reads.posts[0]).toEqual({ custom: "lifts_doors", code: 2, version: "fedcba9876543210" });
    expect(reads.posts[1]).toMatchObject({ key: "route" });
  });

  it("saves \"Not sure\" as unsure", async () => {
    const reads = server({ pending: false, brief: TRANSPORT, initial: facts });
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} openTo={OPEN} onDone={() => undefined} />);
    fireEvent.click(chip("Not sure"));
    await waitFor(() => expect(reads.posts).toEqual([{ custom: "lifts_doors", code: "unsure", version: "fedcba9876543210" }]));
  });

  it("appends them when the brief lands while the site is still in the step; the count grows and the bar holds", async () => {
    server({ landsAfter: 1, read: null, brief: TRANSPORT });
    render(<QuickTaps token="tok" taskFamily="Transport" facts={null} briefPending onDone={() => undefined} />);
    const total = Number(screen.getByText(/^1 of \d$/).textContent!.split(" of ")[1]);
    const before = barWidth();
    await waitFor(() => expect(screen.getByText(`1 of ${total + 2}`)).toBeVisible(), { timeout: 3_000 });
    // Still the first fact tap (its wording now names the object the brief read), not the brief's question.
    expect(heading()).toHaveTextContent(/How heavy/);
    expect(barWidth()).toBeGreaterThanOrEqual(before);
    // Answer the fact taps and the business screen; the brief's questions follow them.
    for (let guard = 0; guard < 10 && !/lift or go through doors/.test(heading().textContent ?? ""); guard += 1) {
      const text = heading().textContent;
      if (text === "A few more questions" || text === "Two more questions") fireEvent.click(screen.getByRole("button", { name: "Next" })); else fireEvent.click(chip("Not sure"));
      await waitFor(() => expect(heading().textContent).not.toBe(text));
    }
    expect(heading()).toHaveTextContent("Does the route use a lift or go through doors?");
    expect(screen.getByText(`${total + 1} of ${total + 2}`)).toBeVisible();
  });

  it("asks none when the brief lands after the site has finished the step", async () => {
    vi.useFakeTimers();
    server({ landsAfter: 1, read: null, brief: TRANSPORT, initial: facts });
    const onDone = vi.fn();
    // Every fit fact is known: the step is over at once, while the brief is still pending.
    const view = render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} briefPending openTo={OPEN} onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(3_000); });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(onDone).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("ends as before when the brief never lands", async () => {
    vi.useFakeTimers();
    const reads = server({ landsAfter: 1000, read: null });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} briefPending openTo={OPEN} onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(25_000); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(reads.posts).toEqual([]);
  });

  it("drops its questions quietly on a 409 brief_changed and moves on, with no error", async () => {
    const reads = server({ pending: false, brief: TRANSPORT, initial: facts, conflict: true });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} openTo={OPEN} onDone={onDone} />);
    fireEvent.click(chip("A lift"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(reads.posts).toHaveLength(1);
  });

  it("keeps the question and says so on another failure", async () => {
    server({ pending: false, brief: TRANSPORT, initial: facts, failAt: 1 });
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} openTo={OPEN} onDone={() => undefined} />);
    fireEvent.click(chip("A lift"));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(heading()).toHaveTextContent("Does the route use a lift or go through doors?");
  });
});

describe("the job page's quick questions with the job's brief", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows what was read, then the five business questions with no application, then the brief's own question", async () => {
    server({ pending: false });
    const facts = { ...READ, peakPerMinute: "12", hours: "two_shifts" };
    await act(async () => { render(<JobFacts token="tok" taskFamily="Palletizing" facts={facts as never} brief={BRIEF} />); });
    expect(screen.getByTestId("we-read")).toHaveTextContent("Heaviest loaded item: 40 lb");
    // The fit questions are answered: when and the three come before the brief's own, whether or not a company applied.
    expect(screen.getByText("When would you want this?")).toBeVisible();
    expect(screen.getByText("4 of 11")).toBeVisible();
    for (const next of ["Is this job approved to go ahead?", "What is your part in the decision?", "How many people do this job on a shift?",
      "About how many hours a week is someone doing this job?", "Rough budget to get started", "Where else is this same job done?",
      "Do the cartons have to face one way on the pallet?"]) {
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByText(next)).toBeVisible();
    }
    expect(screen.getByText("11 of 11")).toBeVisible();
  });
});

describe("an answer given in the taps reads to a company as one given on the job page (owner, 2026-12-07)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stored: StoredJobBrief = { schemaVersion: JOB_BRIEF_SCHEMA_VERSION, generatedAtIso: "2026-12-07T10:00:00.000Z", inputDigest: "fedcba9876543210".repeat(2),
    rows: [
      { id: "lifts_doors", label: "Lifts and doors", evidence: "ask_site", question: "Does the route use a lift or go through doors?",
        choices: ["A lift", "Doors", "Both", "Neither"], why: "A robot has to call a lift and open doors itself." },
      { id: "the_route", label: "The route", evidence: "site_answer", answer_key: "route" },
      { id: "on_the_way", label: "On the way", evidence: "site_answer", answer_key: "routeObstacles" },
    ] };
  const facts = { perHour: "60_300", hours: "one_shift", weight: "unsure", ...BIZ, updatedAtIso: "2026-12-07T10:00:00.000Z" };

  it("sends the same body, stores it in the same place and shows the same \"At a glance\" row", async () => {
    const brief = siteJobBriefPayload(stored);
    const bodies: unknown[] = [];
    const sent = async () => {
      vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ ok: true, jobFacts: { ...facts, custom: { lifts_doors: 1 } } }), { status: 200 });
      }));
    };
    await sent();
    const taps = render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={brief} openTo={OPEN} onDone={() => undefined} />);
    fireEvent.click(chip("Doors"));
    await waitFor(() => expect(bodies).toHaveLength(1));
    taps.unmount();
    await act(async () => { render(<JobFacts token="tok" taskFamily="Transport" facts={facts as never} brief={brief} />); });
    fireEvent.click(screen.getByRole("button", { name: "Doors" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[0]).toEqual({ custom: "lifts_doors", code: 1, version: brief.version });
    expect(bodies[1]).toEqual(bodies[0]);
    // What the route stores under `job_facts.custom` is what a company's screening reads.
    const rows = jobBriefFitSummary(stored, { facts: { ...facts, custom: { lifts_doors: 1 } }, estimates: null, sentence: "Move carts between floors.",
      shown: () => true })!;
    expect(rows.find(row => row.label === "Lifts and doors")).toMatchObject({ value: "Doors", state: "stated" });
  });
});
