import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { JobQuestions } from "@/components/site/JobQuestions";
import { MATTER_LEAD_OFFERS, MORE_QUESTIONS_ANSWERED, moreQuestionsSummary } from "@/lib/jobFacts";
import type { MatterOffer } from "@/lib/questionsThatMatter";
import type { PilotFitFact, PilotOfferBody, SiteProvides } from "@/lib/pilotOffers";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

/** A server that stores what it is sent, as the route does. */
function savingServer(initial: Record<string, string> = {}) {
  const stored: Record<string, string> = { ...initial };
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { key, code } = JSON.parse(String(init.body));
    stored[key] = code;
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-09T10:00:00.000Z" } }), { status: 200 });
  });
}

const offer = (unknown: PilotFitFact[], siteProvides: SiteProvides[] = []): MatterOffer => ({ unknown, offer: {
  kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: "two_shifts", states: "all_us" },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides, earliestStart: "within_month", afterPilot: "undecided" },
} as unknown as PilotOfferBody });
/** Two offers that fit: one waiting on the hours, one on the weight and on power. */
const TWO = [offer(["hours"]), offer(["hours", "weight"], ["power"])];

const fold = () => screen.getByTestId("job-questions-more") as HTMLDetailsElement;
const summary = () => fold().querySelector("summary") as HTMLElement;
const toggle = (open: boolean) => act(() => { fold().open = open; fold().dispatchEvent(new Event("toggle")); });
const question = (testId: string) => screen.getByTestId(testId).querySelector(".site-job-fact-question")?.textContent;

// Spec 2026-12-09, part J: the questions the offers that fit are waiting on, open; every other optional question folded.
describe("JobQuestions", () => {
  afterEach(() => { vi.unstubAllGlobals(); window.sessionStorage.clear(); });

  it("asks what the offers wait on, open under one line, and folds the rest under one quiet line with its count", () => {
    vi.stubGlobal("fetch", savingServer());
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    const open = screen.getByTestId("job-facts");
    expect(within(open).getByText(MATTER_LEAD_OFFERS)).toBeVisible();
    expect(question("job-facts")).toBe("How many hours a day does this job run?");
    expect(within(open).getByText("1 of 2")).toBeVisible();
    // Power, which one offer asks the site for, is open too; the other space and site questions are not.
    const site = screen.getAllByTestId("site-facts");
    expect(within(site[0]).getAllByRole("group").map(group => group.querySelector(".site-job-fact-question")?.textContent))
      .toEqual(["What power is near the work?"]);
    // The fold: closed, a summary that is not a button, and inside it the rest.
    expect(fold().open).toBe(false);
    expect(summary().className).not.toMatch(/ms-button/);
    // Inside: the rate, the five business questions, the kind's other, then the eight site questions not open.
    expect(summary()).toHaveTextContent(moreQuestionsSummary(1 + 5 + 1 + 8));
    const more = screen.getByTestId("job-facts-more");
    expect(fold()).toContainElement(more);
    expect(more.querySelector(".site-job-fact-question")).not.toBeVisible();
    expect(question("job-facts-more")).toBe("How many items arrive per minute at the busiest time?");
    expect(fold()).toContainElement(site[1]);
    expect(within(site[1]).queryByRole("group", { name: "What power is near the work?" })).toBeNull();
    expect(within(site[1]).getByRole("group", { name: "What kind of place is it?" })).toBeInTheDocument();
    // The open block is the first thing rendered, with the fold after it.
    expect(open.compareDocumentPosition(fold()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps a half-typed number and an answer in the fold through closing and opening it", async () => {
    vi.stubGlobal("fetch", savingServer());
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    toggle(true);
    const more = screen.getByTestId("job-facts-more");
    fireEvent.change(within(more).getByRole("spinbutton"), { target: { value: "12" } });
    toggle(false);
    toggle(true);
    expect(within(more).getByRole("spinbutton")).toHaveValue(12);
    fireEvent.click(within(more).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(question("job-facts-more")).toBe("When would you want this?"));
    expect(summary()).toHaveTextContent(moreQuestionsSummary(5 + 1 + 8));
    toggle(false);
    toggle(true);
    expect(question("job-facts-more")).toBe("When would you want this?");
    fireEvent.click(within(more).getByRole("button", { name: "Skip" }));
    expect(question("job-facts-more")).toBe("Is this job approved to go ahead?");
  });

  it("keeps a skip in one block when the other block skips", () => {
    vi.stubGlobal("fetch", savingServer());
    const first = render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    fireEvent.click(within(screen.getByTestId("job-facts")).getByRole("button", { name: "Skip" }));
    toggle(true);
    fireEvent.click(within(screen.getByTestId("job-facts-more")).getByRole("button", { name: "Skip" }));
    first.unmount();
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    // Both skips held: the open block starts past the hours, the fold past the rate.
    expect(question("job-facts")).toBe("How heavy is the heaviest loaded item?");
    expect(question("job-facts-more")).toBe("When would you want this?");
  });

  it("with no offers, asks the first three fit questions open, with no line about offers", () => {
    vi.stubGlobal("fetch", savingServer());
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={null} />);
    expect(screen.queryByText(MATTER_LEAD_OFFERS)).toBeNull();
    expect(question("job-facts")).toBe("How heavy is the heaviest loaded item?");
    expect(within(screen.getByTestId("job-facts")).getByText("1 of 3")).toBeVisible();
    // No space question open: the whole site block is in the fold.
    expect(screen.getAllByTestId("site-facts")).toHaveLength(1);
    expect(fold()).toContainElement(screen.getByTestId("site-facts"));
    expect(question("job-facts-more")).toBe("When would you want this?");
  });

  it("shows only the fold when nothing is left to ask open, and says the answers are in it when none is left", () => {
    vi.stubGlobal("fetch", savingServer());
    const fit = { maxLoadedWeightKg: "20", peakPerMinute: "10", hours: "one_shift" };
    const some = render(<JobQuestions token="tok" taskFamily="Palletizing" offers={null} facts={fit} />);
    expect(screen.queryByTestId("job-facts")).toBeNull();
    expect(screen.queryByText(MATTER_LEAD_OFFERS)).toBeNull();
    expect(summary()).toHaveTextContent(moreQuestionsSummary(5 + 1 + 9));
    some.unmount();
    const all = { ...fit, timing: "unsure", funding: "unsure", deciderRole: "unsure", peopleOnJob: "unsure", budget: "unsure",
      pickupHandoff: "unsure", palletPattern: "unsure", recording: "unsure", training: "unsure", peopleNear: "unsure", mistakeCost: "unsure",
      siteKind: "other", floorSpace: "unsure", power: "unsure", network: "unsure", conditions: "unsure" };
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={null} facts={all} />);
    expect(summary()).toHaveTextContent(MORE_QUESTIONS_ANSWERED);
  });

  it("opens the fold by itself when a save in it fails after it was closed", async () => {
    let fail: (() => void) | undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => {
      fail = () => resolve(new Response(JSON.stringify({ ok: false }), { status: 503 }));
    })));
    render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    toggle(true);
    const site = within(fold()).getByTestId("site-facts");
    fireEvent.click(within(within(site).getByRole("group", { name: "What kind of place is it?" })).getByRole("button", { name: "Laundry" }));
    toggle(false);
    await waitFor(() => expect(fold().open).toBe(true));
    toggle(false);
    await act(async () => { fail?.(); });
    await waitFor(() => expect(within(site).getByRole("alert")).toBeInTheDocument());
    expect(fold().open).toBe(true);
  });

  it("does not reorder the open questions after a save, and does again when the offers that fit change", async () => {
    vi.stubGlobal("fetch", savingServer());
    const view = render(<JobQuestions token="tok" taskFamily="Palletizing" offers={TWO} />);
    fireEvent.click(within(screen.getByTestId("job-facts")).getByRole("button", { name: "One shift" }));
    await waitFor(() => expect(question("job-facts")).toBe("How heavy is the heaviest loaded item?"));
    expect(within(screen.getByTestId("job-facts")).getByText("2 of 2")).toBeVisible();
    view.rerender(<JobQuestions token="tok" taskFamily="Palletizing" offers={[offer(["rate"])]} facts={{ hours: "one_shift" }} />);
    expect(question("job-facts")).toBe("How many items arrive per minute at the busiest time?");
  });
});
