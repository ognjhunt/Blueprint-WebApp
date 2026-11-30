import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickTaps, TAPS_CHOOSING } from "@/components/site/DescribedJob";
import { JobFacts } from "@/components/site/JobFacts";
import { JOB_FACT_WHY } from "@/lib/jobFacts";
import type { SiteJobBrief } from "@/lib/jobBrief";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The quick taps after posting adapt to the job (owner, 2026-11-30): when the site wants it first, while the brief is
 * chosen; then the brief's questions, a follow-up only after the choice that asks it; then the three fixed questions.
 * "Choosing questions for your job…" for at most about three seconds after the first, then today's questions. The count
 * is honest and may grow by a follow-up; the bar never moves back; each question says why companies ask it.
 */
const BRIEF: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label.",
    followUp: { id: "label_sides", question: "How many sides carry a label?", choices: ["One side", "Two sides", "All sides"], on: [0],
      why: "More labelled sides give the robot more ways to place it." } },
  { kind: "catalog", key: "hours" },
] };

/** The job-facts route as the server answers it: the questions read (`brief` once `landsAfter` reads), and each tap stored. */
function server({ brief = BRIEF as SiteJobBrief | null, landsAfter = 0, pending = true } = {}) {
  const stored: Record<string, unknown> = {};
  const reads = { questions: 0, posts: [] as Array<Record<string, unknown>> };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/questions")) {
      reads.questions += 1;
      const landed = brief && reads.questions > landsAfter;
      return new Response(JSON.stringify({ ok: true, jobBrief: landed ? brief : null, jobBriefPending: landed ? false : pending,
        jobFacts: null }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body));
    reads.posts.push(body);
    if ("custom" in body) stored.custom = { ...(stored.custom as object ?? {}), [body.custom]: body.code };
    else stored[body.key] = body.code;
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-11-30T10:00:00.000Z" } }), { status: 200 });
  }));
  return reads;
}
const heading = () => screen.getByRole("heading", { level: 1 });
const chip = (name: string) => within(screen.getByRole("group")).getByRole("button", { name });
const barWidth = () => Number((screen.getByRole("progressbar").firstElementChild as HTMLElement).style.width.replace("%", ""));

describe("the quick taps with the job's brief", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it("asks when first, then the brief's own questions with why-lines, a follow-up after its choice, and the three last", async () => {
    const reads = server();
    const onDone = vi.fn();
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} brief={BRIEF} onDone={onDone} />);
    expect(heading()).toHaveTextContent("When would you want this?");
    expect(screen.getByText(JOB_FACT_WHY.timing)).toBeVisible();
    expect(screen.getByText("1 of 6")).toBeVisible();
    fireEvent.click(chip("Within three months"));
    await waitFor(() => expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?"));
    expect(screen.getByRole("group")).toHaveAccessibleDescription("Facing one way needs a robot that can find the label.");
    expect(within(screen.getByRole("group")).getAllByRole("button").map(button => button.textContent))
      .toEqual(["Yes, labels out", "No, any way", "Not sure"]);
    expect(screen.getByText("2 of 6")).toBeVisible();
    const before = barWidth();
    fireEvent.click(chip("Yes, labels out"));
    // The follow-up, straight after the choice that asks it: the count grows by one, and the bar does not move back.
    await waitFor(() => expect(heading()).toHaveTextContent("How many sides carry a label?"));
    expect(screen.getByText("3 of 7")).toBeVisible();
    expect(barWidth()).toBeGreaterThanOrEqual(before);
    fireEvent.click(chip("Two sides"));
    await waitFor(() => expect(heading()).toHaveTextContent("How many hours a day does this job run?"));
    for (const [answer, next] of [["Two shifts", "Is this job approved to go ahead?"], ["Not yet", "What is your part in the decision?"],
      ["I recommend", "How many people do this job on a shift?"]]) {
      fireEvent.click(chip(answer));
      await waitFor(() => expect(heading()).toHaveTextContent(next));
    }
    fireEvent.click(chip("2 to 3"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(reads.posts).toEqual([{ key: "timing", code: "3_months" },
      { custom: "facing_one_way", code: 0, version: "0123456789abcdef" }, { custom: "label_sides", code: 1, version: "0123456789abcdef" },
      { key: "hours", code: "two_shifts" }, { key: "funding", code: "not_yet" }, { key: "deciderRole", code: "recommend" },
      { key: "peopleOnJob", code: "2_3" }]);
    expect(onDone.mock.calls[0][0]).toMatchObject({ custom: { facing_one_way: 0, label_sides: 1 }, peopleOnJob: "2_3" });
  });

  it("asks no follow-up after another choice", async () => {
    server();
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={{ timing: "asap", updatedAtIso: "2026-11-30T10:00:00.000Z" }} brief={BRIEF}
      onDone={() => undefined} />);
    expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?");
    fireEvent.click(chip("No, any way"));
    await waitFor(() => expect(heading()).toHaveTextContent("How many hours a day does this job run?"));
    expect(screen.getByText("3 of 6")).toBeVisible();
  });

  it("asks when first while the brief is chosen, then its questions once it lands, with no wait seen", async () => {
    const reads = server({ landsAfter: 1 });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    expect(heading()).toHaveTextContent("When would you want this?");
    // While the questions are still chosen, the count has no total yet.
    expect(screen.getByText("Question 1")).toBeVisible();
    await waitFor(() => expect(reads.questions).toBeGreaterThanOrEqual(2));
    fireEvent.click(chip("As soon as possible"));
    await waitFor(() => expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?"));
    expect(screen.getByText("2 of 6")).toBeVisible();
    expect(heading()).toHaveFocus();
  });

  it("says it is choosing questions after the first, then asks the brief's when it lands within the wait", async () => {
    const reads = server({ landsAfter: 1_000 });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    fireEvent.click(chip("This year"));
    await waitFor(() => expect(heading()).toHaveTextContent(TAPS_CHOOSING));
    expect(heading()).toHaveFocus();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeVisible();
    // The brief lands on the next read.
    reads.questions = 1_000;
    await waitFor(() => expect(heading()).toHaveTextContent("Do the cartons have to face one way on the pallet?"), { timeout: 2_500 });
  });

  it("asks today's questions for the job's kind after about three seconds without the brief, the first one not again", async () => {
    server({ brief: null });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    fireEvent.click(chip("This year"));
    await waitFor(() => expect(heading()).toHaveTextContent(TAPS_CHOOSING));
    const choosingWidth = barWidth();
    await waitFor(() => expect(heading()).toHaveTextContent("How heavy is the heaviest loaded item?"), { timeout: 4_500 });
    expect(screen.getByText("2 of 8")).toBeVisible();
    expect(barWidth()).toBeGreaterThanOrEqual(choosingWidth);
  });

  it("asks today's questions at once when the server says no brief can come", async () => {
    server({ brief: null, pending: false });
    render(<QuickTaps token="tok" taskFamily="Palletizing" facts={null} briefPending onDone={() => undefined} />);
    fireEvent.click(chip("This year"));
    await waitFor(() => expect(heading()).toHaveTextContent("How heavy is the heaviest loaded item?"));
  });
});

describe("the job page's quick questions with the job's brief", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("walks and counts the same questions as the taps, with each question's why-line and the follow-up after its choice", async () => {
    server();
    await act(async () => { render(<JobFacts token="tok" taskFamily="Palletizing" brief={BRIEF} />); });
    expect(screen.getByText("When would you want this?")).toBeVisible();
    expect(screen.getByText("1 of 6")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "As soon as possible" }));
    expect(await screen.findByText("Do the cartons have to face one way on the pallet?")).toBeVisible();
    expect(screen.getByText("Facing one way needs a robot that can find the label.")).toBeVisible();
    expect(screen.getByText("2 of 6")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Yes, labels out" }));
    expect(await screen.findByText("How many sides carry a label?")).toBeVisible();
    expect(screen.getByText("3 of 7")).toBeVisible();
  });
});
