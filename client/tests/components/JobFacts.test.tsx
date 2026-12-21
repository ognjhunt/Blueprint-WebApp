import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { JobFacts } from "@/components/site/JobFacts";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

type Call = [string, RequestInit];
const bodyOf = (fetchMock: ReturnType<typeof vi.fn>, index: number) =>
  JSON.parse(String((fetchMock.mock.calls[index] as unknown as Call)[1].body));

/** The five business questions answered ("Not sure"), so a test about the fit questions or the brief's own walks past them. */
const BIZ = { timing: "unsure", funding: "unsure", deciderRole: "unsure", peopleOnJob: "unsure", hoursPerWeek: "unsure", elsewhere: "unsure", budget: "unsure" } as const;

/** A server that stores what it is sent, as the route does. */
function savingServer(initial: Record<string, string> = {}) {
  const stored: Record<string, string> = { ...initial };
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { key, code } = JSON.parse(String(init.body));
    stored[key] = code;
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-11-12T10:00:00.000Z" } }), { status: 200 });
  });
}

describe("JobFacts", () => {
  afterEach(() => { vi.unstubAllGlobals(); window.sessionStorage.clear(); });

  it("asks a palletizing job for the heaviest load and then its peak rate", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" taskFamily="Palletizing" />);
    expect(screen.getByText("How heavy is the heaviest loaded item?")).toBeVisible();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Weight" }), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("How many items arrive per minute at the busiest time?")).toBeVisible();
    // Pounds, the box's default unit, are saved as typed (stress test, 2026-11-24: never a converted 9.072).
    expect(bodyOf(fetchMock, 0)).toEqual({ key: "maxLoadedWeightKg", code: "20lb" });
  });

  it("saves a weight in kilograms as typed, and reopens either answer in the unit it was typed in", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<JobFacts token="tok" taskFamily="Palletizing" />);
    fireEvent.change(screen.getByRole("combobox", { name: "Unit" }), { target: { value: "kg" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Weight" }), { target: { value: "12.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("How many items arrive per minute at the busiest time?");
    expect(bodyOf(fetchMock, 0)).toEqual({ key: "maxLoadedWeightKg", code: "12.5" });
    unmount();
    for (const [code, value, unit] of [["44lb", "44", "lb"], ["12.5", "12.5", "kg"]]) {
      const facts = { maxLoadedWeightKg: code, peakPerMinute: "unsure", palletPattern: "unsure", hours: "unsure", timing: "unsure",
        funding: "unsure", deciderRole: "unsure", peopleOnJob: "unsure", hoursPerWeek: "unsure", elsewhere: "unsure", budget: "unsure" };
      const page = render(<JobFacts token="tok" taskFamily="Palletizing" facts={facts as never} />);
      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      expect(screen.getByRole("spinbutton", { name: "Weight" })).toHaveValue(Number(value));
      expect(screen.getByRole("combobox", { name: "Unit" })).toHaveValue(unit);
      page.unmount();
    }
  });

  // Owner, 2026-12-02: the facts offer matching reads come first; the kind's own questions after them.
  it("asks an inspection job its rate and hours, then the defect to catch, and never a weight", () => {
    render(<JobFacts token="tok" taskFamily="Quality inspection" facts={{ ...BIZ, updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} />);
    expect(screen.getByText("How many items arrive per minute at the busiest time?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("What should the inspection catch?")).toBeVisible();
    expect(screen.getByRole("button", { name: "Surface or appearance defects" })).toBeVisible();
    expect(screen.queryByText(/heavy/)).toBeNull();
  });
  // Planner, 2026-11-12: one question at a time, "1 of 4", then one line and a Change link.
  it("asks one question at a time, as a radio group with a legend and Not sure, and no typing", () => {
    render(<JobFacts token="tok" facts={null} />);
    expect(screen.getByRole("heading", { name: "A few quick questions help companies answer" })).toBeTruthy();
    const groups = screen.getAllByRole("group");
    expect(groups).toHaveLength(1);
    expect(within(groups[0]).getByText("How heavy is the heaviest thing the robot handles?")).toBeTruthy();
    expect(within(groups[0]).getByRole("button", { name: "Not sure" })).toBeTruthy();
    expect(screen.getByText("1 of 11")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("saves a tap at once and shows the next unanswered question, until all four are answered", async () => {
    const fetchMock = savingServer(BIZ);
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<JobFacts token="tok/1" facts={{ ...BIZ, updatedAtIso: "2026-11-12T09:00:00.000Z" } as never} onSaved={onSaved} />);
    fireEvent.click(screen.getByRole("button", { name: "5 to 15 kg (11 to 33 lb)" }));
    // The order that most often rules an offer in or out (owner, 2026-12-02): weight, how often, hours, size.
    await waitFor(() => expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy());
    expect(screen.getByText("2 of 11")).toBeTruthy();
    expect((fetchMock.mock.calls[0] as unknown as Call)[0]).toBe("/api/job-facts/tok%2F1");
    expect((fetchMock.mock.calls[0] as unknown as Call)[1].method).toBe("POST");
    expect(bodyOf(fetchMock, 0)).toEqual({ key: "weight", code: "5_15kg" });
    await waitFor(() => expect(onSaved).toHaveBeenLastCalledWith({ ...BIZ, weight: "5_15kg", updatedAtIso: "2026-11-12T10:00:00.000Z" }));
    for (const label of ["60 to 300", "One shift", "Not sure"]) {
      fireEvent.click(screen.getAllByRole("button", { name: label })[0]);
      await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(0));
    }
    expect(await screen.findByText(/Thanks\. Your answers help companies decide\./)).toBeTruthy();
    expect(screen.queryByRole("group")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("walks every question again from Change, showing the stored answers, and a tap changes one", async () => {
    const all = { weight: "under_5kg", size: "unsure", perHour: "under_60", hours: "unsure", ...BIZ, updatedAtIso: "2026-11-12T10:00:00.000Z" };
    const { updatedAtIso: _at, ...stored } = all;
    const fetchMock = savingServer(stored);
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" facts={all} />);
    expect(screen.getByText(/Thanks\. Your answers help companies decide\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    expect(screen.getByRole("button", { name: "Under 5 kg (11 lb)" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 of 11")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Over 30 kg (66 lb)" }));
    await waitFor(() => expect(screen.getByText("2 of 11")).toBeTruthy());
    expect(bodyOf(fetchMock, 0)).toEqual({ key: "weight", code: "over_30kg" });
    // Keeping an answer: tap it again and the walk moves on, nothing is sent. How often comes second.
    expect(screen.getByRole("button", { name: "Fewer than 60" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Fewer than 60" }));
    expect(screen.getByText("3 of 11")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Owner, 2026-12-02: what the job's brief read from the site's description shows as "We read", to change or remove.
  it("shows what was read from the description with its words, and changes it in place", async () => {
    const facts = { maxLoadedWeightKg: "30lb", pickupHandoff: "conveyor", fromDescription: { maxLoadedWeightKg: "each up to 30 lb",
      pickupHandoff: "from the end of conveyor 3" }, updatedAtIso: "2026-12-02T10:00:00.000Z" };
    const stored: Record<string, unknown> = { ...facts };
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const { key, code } = JSON.parse(String(init.body));
      stored[key] = code;
      stored.fromDescription = { maxLoadedWeightKg: "each up to 30 lb" };
      return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-02T10:01:00.000Z" } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const onSaved = vi.fn();
    render(<JobFacts token="tok" taskFamily="Material handling" facts={facts as never} onSaved={onSaved} />);
    const weRead = screen.getByTestId("we-read");
    expect(within(weRead).getAllByRole("listitem").map(item => item.textContent)).toEqual([
      "Heaviest loaded item: 30 lb (about 14 kg)Change heaviest loaded itemeach up to 30 lb",
      "Pickup: Moving conveyorChange pickupfrom the end of conveyor 3"]);
    // The weight is answered: the job page asks the rate next.
    expect(screen.getByText("How many items arrive per minute at the busiest time?")).toBeVisible();
    fireEvent.click(within(weRead).getByRole("button", { name: "Change pickup" }));
    expect(within(weRead).getByRole("button", { name: "Moving conveyor" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(weRead).getByRole("button", { name: "Fixed location" }));
    await waitFor(() => expect(screen.getByTestId("we-read")).not.toHaveTextContent("Pickup"));
    expect(bodyOf(fetchMock, 0)).toEqual({ key: "pickupHandoff", code: "fixed" });
    expect(onSaved).toHaveBeenLastCalledWith(expect.objectContaining({ pickupHandoff: "fixed" }));
  });

  it("says when a tap could not be saved and keeps the earlier answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, error: "Your answer could not be saved. Try again shortly." }),
      { status: 503 })));
    render(<JobFacts token="tok" facts={{ weight: "under_5kg", size: "under_30cm", updatedAtIso: "2026-11-12T10:00:00.000Z" }} />);
    // The first unanswered question shows, and stays shown after a failed save.
    fireEvent.click(screen.getByRole("button", { name: "Fewer than 60" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Your answer could not be saved. Try again shortly."));
    expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fewer than 60" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("says the withdrawal refusal when the route gives it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false,
      error: "Recording consent was withdrawn. Your job can no longer be changed." }), { status: 409 })));
    render(<JobFacts token="tok" facts={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Under 5 kg (11 lb)" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Recording consent was withdrawn. Your job can no longer be changed."));
  });

  // Review S5: keyboard use. Buttons, not radios: an arrow key never saves; focus stays in the block after each step;
  // a failed save in Change mode stays on the question and says so.
  it("never saves on an arrow key, and moves focus to the next question after a save", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" facts={null} />);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    const first = screen.getByRole("button", { name: "Under 5 kg (11 lb)" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(first);
    await waitFor(() => expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy());
    // Focus moves in an effect after the next question renders, so wait for it rather than read it in the same tick.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText("How many times an hour is the job done?")));
  });

  it("stays on the question when a save fails while changing an answer, and says so", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 503 })));
    const all = { weight: "under_5kg", size: "unsure", perHour: "under_60", hours: "unsure", ...BIZ, updatedAtIso: "2026-11-12T10:00:00.000Z" };
    render(<JobFacts token="tok" facts={all} />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Over 30 kg (66 lb)" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Your answer could not be saved. Try again shortly."));
    expect(screen.getByText("How heavy is the heaviest thing the robot handles?")).toBeTruthy();
    expect(screen.getByText("1 of 11")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Under 5 kg (11 lb)" })).toHaveAttribute("aria-pressed", "true");
  });

  // Review: a disabled button drops keyboard focus while a save runs, and nothing puts it back after a failure.
  it("keeps keyboard focus on the chosen button while saving and after a failed save, and ignores a second press meanwhile", async () => {
    let release!: (response: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" facts={null} />);
    const choice = screen.getByRole("button", { name: "Not sure" });
    choice.focus();
    fireEvent.click(choice);
    await waitFor(() => expect(choice).toHaveAttribute("aria-disabled", "true"));
    expect(choice).not.toBeDisabled();
    expect(document.activeElement).toBe(choice);
    fireEvent.click(choice);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(new Response(JSON.stringify({ ok: false, error: "Not saved." }), { status: 503 }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(choice).not.toHaveAttribute("aria-disabled");
    expect(document.activeElement).toBe(choice);
  });

  // Owner, 2026-11-23: a question can be skipped. Nothing is saved, so a company sees no line for it.
  it("skips a question without saving, and keeps it skipped after a reload in the same tab", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<JobFacts token="tok" facts={null} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() => expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy());
    expect(screen.getByText("2 of 11")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    unmount();
    render(<JobFacts token="tok" facts={null} />);
    expect(screen.getByText("2 of 11")).toBeTruthy();
  });

  it("says when every question was skipped, and walks them again from Answer them", async () => {
    vi.stubGlobal("fetch", savingServer());
    render(<JobFacts token="tok" facts={null} />);
    for (let step = 0; step < 11; step += 1) fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText(/You skipped these for now\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Answer them" }));
    expect(screen.getByText("1 of 11")).toBeTruthy();
  });

  it("moves on from Skip while changing answers, keeping the stored answer", () => {
    const all = { weight: "under_5kg", size: "unsure", perHour: "under_60", hours: "unsure", ...BIZ, updatedAtIso: "2026-11-12T10:00:00.000Z" };
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" facts={all} />);
    fireEvent.click(screen.getByRole("button", { name: "Change" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("2 of 11")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Owner, 2026-11-23: name the object rather than "the item", once the video reading names it.
  it("names the job's object from the video reading", () => {
    render(<JobFacts token="tok" facts={null} reading={{ kind: "pick_and_place", object: "cake batter", others: [] }} />);
    expect(screen.getByText("How heavy is the cake batter?")).toBeTruthy();
    expect(screen.queryByText(/answer for the heaviest/)).toBeNull();
  });

  it("asks for the heaviest when the reading names other items the job may handle", () => {
    render(<JobFacts token="tok" facts={null} reading={{ kind: "pick_and_place", object: "cardboard boxes", others: ["larger cartons", "bags"] }} />);
    expect(screen.getByText("How heavy are the cardboard boxes?")).toBeTruthy();
    const group = screen.getByRole("group");
    // Why companies ask it (owner, 2026-11-30), then what to answer for.
    expect(group).toHaveAccessibleDescription("Every robot has a weight it can lift. Your video suggests the job may also handle larger cartons and bags. Answer for the heaviest.");
  });

  it("asks a job the reading says works a material its rate and hours, then whether it varies, naming the object, never a weight", () => {
    render(<JobFacts token="tok" facts={{ ...BIZ, updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} taskFamily="Other"
      reading={{ kind: "other", object: "cake batter", others: [] }} />);
    expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy();
    expect(screen.getByText("1 of 11")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("Is the cake batter the same every time?")).toBeTruthy();
    expect(screen.queryByText(/heavy/)).toBeNull();
  });

  it("asks a job that moves between places its rate and hours, then where it goes", () => {
    render(<JobFacts token="tok" facts={{ ...BIZ, updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} reading={{ kind: "transport", object: null, others: [] }} />);
    expect(screen.getByText("How many times an hour is the job done?")).toBeTruthy();
    expect(screen.getByText("1 of 11")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByText("Where does the robot need to go?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Between floors" })).toBeTruthy();
  });

  // Owner, 2026-12-02: the facts offer matching reads first (its weight and hours), then the kind's own questions.
  it("asks a machine tending job its weight and hours, then who opens the machine and its cycle", async () => {
    render(<JobFacts token="tok" facts={{ ...BIZ, updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} taskFamily="Machine tending" />);
    const asked: string[] = [];
    for (let step = 0; step < 4; step += 1) {
      asked.push(screen.getByRole("group").querySelector(".site-job-fact-question")?.textContent ?? "");
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    }
    expect(asked).toEqual(["How heavy is the heaviest thing the robot handles?", "How many hours a day does this job run?",
      "Who opens the machine door or lid?", "How long is the machine’s own cycle?"]);
  });

  // Owner, 2026-11-28: three questions a company's first call asks; owner, 2026-12-07: they and when are asked on every job's
  // page, whether or not a company has applied, after the facts offer matching reads, optional, one at a time, once each.
  it("asks when, whether the job is approved, the site's part in the decision and how many people do it, with no application", () => {
    vi.stubGlobal("fetch", savingServer());
    const walk = () => {
      const asked: string[] = [];
      const choices: string[][] = [];
      while (screen.queryByRole("group")) {
        const group = screen.getByRole("group");
        asked.push(group.querySelector(".site-job-fact-question")?.textContent ?? "");
        choices.push([...group.querySelectorAll(".site-job-fact-choice")].map(button => button.textContent ?? ""));
        fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      }
      return { asked, choices };
    };
    render(<JobFacts token="tok-after" facts={null} />);
    const { asked, choices } = walk();
    expect(asked).toEqual(["How heavy is the heaviest thing the robot handles?", "How many times an hour is the job done?",
      "How many hours a day does this job run?", "How big is the biggest thing the robot handles, on its longest side?",
      "When would you want this?", "Is this job approved to go ahead?", "What is your part in the decision?",
      "How many people do this job on a shift?", "About how many hours a week is someone doing this job?",
      "Rough budget to get started", "Where else is this same job done?"]);
    expect(choices.slice(4, 11)).toEqual([["As soon as possible", "Within three months", "This year", "Just looking", "Not sure"],
      ["Yes, approved", "Planned, not approved yet", "Not yet", "Not sure"],
      ["I decide", "I recommend", "I'm gathering options", "Not sure"], ["1", "2 to 3", "4 to 10", "More than 10", "Not sure"],
      ["Under 10", "10–20", "20–40", "40–80", "More than 80", "Not sure"],
      ["Under $10,000", "$10,000 to $50,000", "$50,000 to $250,000", "Over $250,000", "Not sure yet"],
      ["Just this workstation", "Other workstations here", "Other locations we operate", "Both", "Not sure"]]);
  });

  it("asks a business question once, as the kind's own list and the brief's catalog rows both name when, and never one that is answered", () => {
    vi.stubGlobal("fetch", savingServer());
    const brief = { version: "0123456789abcdef", questions: [{ kind: "catalog" as const, key: "timing" as const }, { kind: "catalog" as const, key: "hours" as const }] };
    render(<JobFacts token="tok-once" taskFamily="Palletizing" brief={brief}
      facts={{ weight: "unsure", peakPerMinute: "unsure", hours: "unsure", funding: "approved", updatedAtIso: "2026-12-07T10:00:00.000Z" } as never} />);
    const asked: string[] = [];
    while (screen.queryByRole("group")) {
      asked.push(screen.getByRole("group").querySelector(".site-job-fact-question")?.textContent ?? "");
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    }
    expect(asked).toEqual(["When would you want this?", "What is your part in the decision?", "How many people do this job on a shift?",
      "About how many hours a week is someone doing this job?", "Rough budget to get started", "Where else is this same job done?"]);
  });

  // Ported from the independent check (review-jobfacts.test.tsx).
  it("two presses in the same tick, on two choices, send one request; focus stays after a failure", async () => {
    let release!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>(resolve => { release = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    render(<JobFacts token="tok" facts={null} />);
    const a = screen.getByRole("button", { name: "Not sure" });
    const b = screen.getByRole("button", { name: /^Under 5 kg/ });
    a.focus();
    fireEvent.click(a); fireEvent.click(b); fireEvent.keyDown(b, { key: "Enter" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(a).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAttribute("aria-disabled", "true");
    release(new Response(JSON.stringify({ ok: false }), { status: 500 }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(document.activeElement).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // Owner, 2026-11-25: once the job has a brief, its questions are asked in place of the catalog's.
  describe("with the job's brief", () => {
    const brief = { version: "0123456789abcdef", questions: [
      { kind: "custom" as const, id: "how_often_moved", question: "How often is the lamp moved?",
        choices: ["Once a day", "A few times a day", "Once a week or less"] },
      { kind: "catalog" as const, key: "hours" as const },
    ] };
    /** A server that stores a brief question's answer under `custom`, as the route does. */
    function briefServer(initial: Record<string, unknown> = {}) {
      const stored: Record<string, unknown> = { custom: {}, ...initial };
      return vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        if ("custom" in body) stored.custom = { ...(stored.custom as object), [body.custom]: body.code };
        else stored[body.key] = body.code;
        return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-11-25T10:00:00.000Z" } }), { status: 200 });
      });
    }

    it("asks the brief's own question with Not sure, after the fit questions and the business ones, and saves the choice's index", async () => {
      const fit = { weight: "unsure", perHour: "unsure", hours: "unsure", size: "unsure", updatedAtIso: "2026-11-25T10:00:00.000Z" };
      const fetchMock = briefServer(fit);
      vi.stubGlobal("fetch", fetchMock);
      render(<JobFacts token="tok" taskFamily="Material handling" reading={{ kind: "pick_and_place", object: "lamp", others: [] }} brief={brief}
        facts={fit as never} />);
      // The fit questions are answered; when, the business questions and where else come before the brief's own (owner, 2026-12-07; design 2026-12-14), each optional.
      expect(screen.getByText("When would you want this?")).toBeVisible();
      expect(screen.getByText("5 of 12")).toBeVisible();
      for (let step = 0; step < 7; step += 1) fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByText("How often is the lamp moved?")).toBeVisible();
      expect(screen.getByText("12 of 12")).toBeVisible();
      expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["Once a day", "A few times a day",
        "Once a week or less", "Not sure", "Skip"]);
      expect(screen.queryByText("Where does the robot pick up the load?")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "A few times a day" }));
      expect(await screen.findByText(/Thanks\. Your answers help companies decide\./)).toBeVisible();
      expect(bodyOf(fetchMock, 0)).toEqual({ custom: "how_often_moved", code: 1, version: "0123456789abcdef" });
    });

    it("saves Not sure as unsure, and shows a stored answer when the walk is changed", async () => {
      const fetchMock = briefServer();
      vi.stubGlobal("fetch", fetchMock);
      const facts = { weight: "unsure", perHour: "unsure", size: "unsure", hours: "one_shift", ...BIZ, custom: { how_often_moved: 2 },
        updatedAtIso: "2026-11-25T10:00:00.000Z" };
      render(<JobFacts token="tok" facts={facts as never} brief={brief} />);
      fireEvent.click(screen.getByRole("button", { name: "Change" }));
      // The fit questions come first, then the six business ones and where else; Skip keeps each answer and moves on.
      expect(screen.getAllByRole("button", { name: "Not sure" })[0]).toHaveAttribute("aria-pressed", "true");
      for (let step = 0; step < 11; step += 1) fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(screen.getByRole("button", { name: "Once a week or less" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(bodyOf(fetchMock, 0)).toEqual({ custom: "how_often_moved", code: "unsure", version: "0123456789abcdef" });
    });

    it("asks the catalog's questions when the brief asks none", () => {
      render(<JobFacts token="tok" taskFamily="Palletizing" brief={{ version: "0123456789abcdef", questions: [] }} />);
      expect(screen.getByText("How heavy is the heaviest loaded item?")).toBeVisible();
    });
  });
});

describe("an older read of the job", () => {
  afterEach(() => { vi.unstubAllGlobals(); window.sessionStorage.clear(); });

  it("does not take back a newer answer, and a newer read still replaces it", () => {
    const at = (second: number, facts: Record<string, string>) => ({ ...BIZ, maxLoadedWeightKg: "12", palletPattern: "unsure",
      hours: "unsure", ...facts, updatedAtIso: `2026-12-07T10:00:0${second}.000Z` }) as never;
    const peak = () => screen.queryByText("How many items arrive per minute at the busiest time?");
    const view = render(<JobFacts token="tok" taskFamily="Palletizing" facts={at(2, { peakPerMinute: "unsure" })} />);
    view.rerender(<JobFacts token="tok" taskFamily="Palletizing" facts={at(1, {})} />);
    expect(peak()).toBeNull();
    view.rerender(<JobFacts token="tok" taskFamily="Palletizing" facts={at(3, {})} />);
    expect(peak()).toBeVisible();
  });
});
