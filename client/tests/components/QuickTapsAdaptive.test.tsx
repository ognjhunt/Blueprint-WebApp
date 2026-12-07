import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickTaps } from "@/components/site/DescribedJob";
import { JobFacts } from "@/components/site/JobFacts";
import { WE_READ_TITLE } from "@/components/site/WeRead";
import { JOB_FACT_WHY } from "@/lib/jobFacts";
import { JOB_BRIEF_SCHEMA_VERSION, jobBriefFitSummary, siteJobBriefPayload, type SiteJobBrief, type StoredJobBrief } from "@/lib/jobBrief";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The quick taps after posting (owner, 2026-12-02: "remove friction"): at most three, only the facts offer matching reads
 * that are still unknown, in the order weight, rate, hours, size. What the description states, read by the brief, shows
 * as "We read" with Change and is never asked. No "when" and no decision question. Nothing waits for the brief: a fact it
 * reads while the taps are open leaves them. After the fact taps, up to two of the brief's own questions follow when it is
 * ready (owner, 2026-12-07): at mount, or appended when it lands while the step is open, and never after the step is over.
 */
const BRIEF: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label." },
  { kind: "catalog", key: "hours" },
] };
const READ = { maxLoadedWeightKg: "40lb", fromDescription: { maxLoadedWeightKg: "each carton is up to 40 lb" }, updatedAtIso: "2026-12-02T10:00:05.000Z" };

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

  it("asks only the fit facts still unknown, shows what was read as We read, then the brief's own question, and never when or a decision question", async () => {
    const reads = server({ initial: READ });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={READ} brief={BRIEF} onDone={onDone} />);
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

  it("asks at most three, weight, rate and hours first, with no brief and nothing read", async () => {
    server({ pending: false, read: null });
    render(<QuickTaps token="tok" taskFamily={undefined} facts={null} onDone={() => undefined} />);
    expect(heading()).toHaveTextContent("How heavy is the heaviest thing the robot handles?");
    expect(screen.getByText("1 of 3")).toBeVisible();
    expect(screen.queryByTestId("we-read")).toBeNull();
    for (const [answer, next] of [["5 to 15 kg (11 to 33 lb)", "How many times an hour is the job done?"],
      ["60 to 300", "How many hours a day does this job run?"]]) {
      fireEvent.click(chip(answer));
      await waitFor(() => expect(heading()).toHaveTextContent(next));
    }
    expect(screen.getByText("3 of 3")).toBeVisible();
    expect(screen.queryByText("When would you want this?")).toBeNull();
  });

  it("asks at once while the brief is written, and drops a question once the brief reads it from the description", async () => {
    const reads = server({ landsAfter: 1 });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    // No waiting screen: the first fit question for the kind, at once.
    expect(heading()).toHaveTextContent("How heavy is the heaviest loaded item?");
    expect(screen.getByText("1 of 3")).toBeVisible();
    const before = barWidth();
    // The brief lands with the weight read from the description: it shows as We read and leaves the taps.
    await waitFor(() => expect(screen.getByTestId("we-read")).toHaveTextContent("Heaviest loaded item: 40 lb"), { timeout: 3_000 });
    expect(heading()).toHaveTextContent("How many items arrive per minute at the busiest time?");
    // The brief's own question joined the end of the step: the count grew, the bar did not move back.
    expect(screen.getByText("1 of 3")).toBeVisible();
    expect(barWidth()).toBeGreaterThanOrEqual(before);
    expect(heading()).toHaveFocus();
    expect(reads.questions).toBeGreaterThanOrEqual(2);
    // The brief is in: the questions are read no more.
    const after = reads.questions;
    await new Promise(resolve => setTimeout(resolve, 900));
    expect(reads.questions).toBe(after);
  });

  it("changes or removes what it read in place, and still does not ask it", async () => {
    const reads = server({ pending: false, initial: READ });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={READ} onDone={() => undefined} />);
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

  it("leaves at once when every fit fact is known", async () => {
    server({ pending: false });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Cleaning" facts={{ perHour: "under_60", hours: "unsure", updatedAtIso: "" }} onDone={onDone} />);
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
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
  const facts = { perHour: "60_300", hours: "one_shift", weight: "unsure", updatedAtIso: "2026-12-02T10:00:00.000Z" };

  it("asks two of them, in the brief's order, when it is current at mount: ask_site first, then the catalog route; none after two", async () => {
    const reads = server({ pending: false, brief: TRANSPORT, initial: facts });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} onDone={onDone} />);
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
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} onDone={() => undefined} />);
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
    // Answer the fact taps; the brief's questions follow them.
    for (let guard = 0; guard < 6 && !/lift or go through doors/.test(heading().textContent ?? ""); guard += 1) {
      const text = heading().textContent;
      fireEvent.click(chip("Not sure"));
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
    const view = render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} briefPending onDone={onDone} />);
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
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} briefPending onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(25_000); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(reads.posts).toEqual([]);
  });

  it("drops its questions quietly on a 409 brief_changed and moves on, with no error", async () => {
    const reads = server({ pending: false, brief: TRANSPORT, initial: facts, conflict: true });
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} onDone={onDone} />);
    fireEvent.click(chip("A lift"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(reads.posts).toHaveLength(1);
  });

  it("keeps the question and says so on another failure", async () => {
    server({ pending: false, brief: TRANSPORT, initial: facts, failAt: 1 });
    render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={TRANSPORT} onDone={() => undefined} />);
    fireEvent.click(chip("A lift"));
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(heading()).toHaveTextContent("Does the route use a lift or go through doors?");
  });
});

describe("the job page's quick questions with the job's brief", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows what was read, then the brief's own question; when and the three only once a company applied", async () => {
    server({ pending: false });
    const facts = { ...READ, peakPerMinute: "12", hours: "two_shifts" };
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<JobFacts token="tok" taskFamily="Palletizing" facts={facts as never} brief={BRIEF} />); });
    expect(screen.getByTestId("we-read")).toHaveTextContent("Heaviest loaded item: 40 lb");
    expect(screen.getByText("Do the cartons have to face one way on the pallet?")).toBeVisible();
    expect(screen.getByText("4 of 4")).toBeVisible();
    expect(screen.queryByText("When would you want this?")).toBeNull();
    view.unmount();
    await act(async () => { render(<JobFacts token="tok" taskFamily="Palletizing" facts={facts as never} brief={BRIEF} applied />); });
    expect(screen.getByText("When would you want this?")).toBeVisible();
    expect(screen.getByText("4 of 8")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Is this job approved to go ahead?")).toBeVisible();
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
  const facts = { perHour: "60_300", hours: "one_shift", weight: "unsure", updatedAtIso: "2026-12-07T10:00:00.000Z" };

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
    const taps = render(<QuickTaps token="tok" taskFamily="Transport" facts={facts} brief={brief} onDone={() => undefined} />);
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
