import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QuickTaps } from "@/components/site/DescribedJob";
import { JobFacts } from "@/components/site/JobFacts";
import { WE_READ_TITLE } from "@/components/site/WeRead";
import { JOB_FACT_WHY } from "@/lib/jobFacts";
import type { SiteJobBrief } from "@/lib/jobBrief";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/**
 * The quick taps after posting (owner, 2026-12-02: "remove friction"): at most three, only the facts offer matching reads
 * that are still unknown, in the order weight, rate, hours, size. What the description states, read by the brief, shows
 * as "We read" with Change and is never asked. No "when", none of the brief's own and no decision question. Nothing waits
 * for the brief: a fact it reads while the taps are open leaves them.
 */
const BRIEF: SiteJobBrief = { version: "0123456789abcdef", reading: { kind: "palletizing", object: "cartons", others: [] }, questions: [
  { kind: "catalog", key: "maxLoadedWeightKg" },
  { kind: "custom", id: "facing_one_way", question: "Do the cartons have to face one way on the pallet?", choices: ["Yes, labels out", "No, any way"],
    why: "Facing one way needs a robot that can find the label." },
  { kind: "catalog", key: "hours" },
] };
const READ = { maxLoadedWeightKg: "40lb", fromDescription: { maxLoadedWeightKg: "each carton is up to 40 lb" }, updatedAtIso: "2026-12-02T10:00:05.000Z" };

/** The job-facts route as the server answers it: the questions read (the brief and what it read, once `landsAfter` reads), and each tap stored. */
function server({ landsAfter = 0, pending = true, read = READ as Record<string, unknown> | null, initial = {} as Record<string, unknown> } = {}) {
  const stored: Record<string, unknown> = { ...initial };
  const reads = { questions: 0, posts: [] as Array<Record<string, unknown>> };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/questions")) {
      reads.questions += 1;
      const landed = reads.questions > landsAfter;
      if (landed && read) Object.assign(stored, read);
      return new Response(JSON.stringify({ ok: true, jobBrief: landed && read ? BRIEF : null, jobBriefPending: landed ? false : pending,
        jobFacts: Object.keys(stored).length ? stored : null }), { status: 200 });
    }
    const body = JSON.parse(String(init?.body));
    reads.posts.push(body);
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

  it("asks only the fit facts still unknown, shows what was read as We read, and never when, the brief's own or a decision question", async () => {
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
    expect(screen.getByText("1 of 2")).toBeVisible();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(heading()).toHaveTextContent("How many hours a day does this job run?"));
    expect(screen.getByText("2 of 2")).toBeVisible();
    fireEvent.click(chip("Two shifts"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(reads.posts).toEqual([{ key: "peakPerMinute", code: "12" }, { key: "hours", code: "two_shifts" }]);
    expect(onDone.mock.calls[0][0]).toMatchObject({ peakPerMinute: "12", hours: "two_shifts" });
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
    expect(screen.getByText("1 of 2")).toBeVisible();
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
