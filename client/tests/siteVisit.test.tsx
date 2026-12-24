/**
 * The site visit (owner, 2026-12-08): the time-zone helpers, the sanitizers, the words, and the two pages' controls.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  VISIT_RULE_CHOICES, sanitizeVisitAgreed, sanitizeVisitProposal, sanitizeVisitRules, sanitizeVisitTimes, visitLine, visitRuleLines,
  visitWhen, visitZoneForPlace, visitZonedToUtcIso, type SiteVisitView,
} from "@/lib/siteVisit";
import { SiteVisitCard, VisitRulesSetting } from "@/components/site/SiteVisit";
import { entryWaitsOnSite } from "@/lib/jobPageSections";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("zones and times", () => {
  it("reads a zone from the state, and refines a split state by coordinates", () => {
    expect(visitZoneForPlace({ state: "IL" })).toBe("America/Chicago");
    expect(visitZoneForPlace({ state: "CA" })).toBe("America/Los_Angeles");
    expect(visitZoneForPlace({ state: "ZZ" })).toBeNull();
    expect(visitZoneForPlace({})).toBeNull();
  });

  it("turns a time typed in a zone into UTC and back into words, across a clock change", () => {
    expect(visitZonedToUtcIso("2027-01-06", "10:00", "America/Chicago")).toBe("2027-01-06T16:00:00.000Z");
    expect(visitZonedToUtcIso("2027-07-06", "10:00", "America/Chicago")).toBe("2027-07-06T15:00:00.000Z");
    expect(visitZonedToUtcIso("2027-03-14", "02:30", "America/Chicago")).toBeNull();
    expect(visitWhen("2027-01-06T16:00:00.000Z", 120, "America/Chicago")).toBe("Wed 6 Jan, 10:00–12:00 Central Time");
    expect(visitLine("Wed 6 Jan, 10:00–12:00 Central Time")).toBe("Site visit: Wed 6 Jan, 10:00–12:00 Central Time (site's time zone)");
  });
});

describe("what is accepted", () => {
  const start = "2027-01-06T16:00:00.000Z";
  it("keeps up to three times, in order, without repeats", () => {
    expect(sanitizeVisitTimes([start])).toEqual([start]);
    expect(sanitizeVisitTimes([])).toBeNull();
    expect(sanitizeVisitTimes([start, "2027-01-07T16:00:00.000Z", "2027-01-08T16:00:00.000Z", "2027-01-09T16:00:00.000Z"])).toBeNull();
  });
  it("limits length, people, names and the check text", () => {
    expect(sanitizeVisitProposal({ zone: "America/Chicago", times: [start], lengthMinutes: 120, people: 2, names: ["Ana"], check: "Dock", bring: [] })).not.toBeNull();
    expect(sanitizeVisitProposal({ zone: "America/Chicago", times: [start], lengthMinutes: 90 })).toBeNull();
    expect(sanitizeVisitProposal({ zone: "America/Chicago", times: [start], lengthMinutes: 60, people: 11 })).toBeNull();
    expect(sanitizeVisitProposal({ zone: "America/Chicago", times: [start], lengthMinutes: 60, check: "x".repeat(1001) })).toBeNull();
    expect(sanitizeVisitAgreed({ zone: "America/Chicago", start, lengthMinutes: 240 })).not.toBeNull();
  });
  it("keeps the site's rules to the closed choices and a 200-character arrival line", () => {
    expect(sanitizeVisitRules({ choices: ["photo_id"], arrive: "Dock 4" })).toEqual({ choices: ["photo_id"], arrive: "Dock 4" });
    expect(sanitizeVisitRules({ choices: ["selfie"], arrive: "" })).toBeNull();
    expect(sanitizeVisitRules({ choices: [], arrive: "x".repeat(201) })).toBeNull();
    expect(VISIT_RULE_CHOICES).toHaveLength(6);
    expect(visitRuleLines({ choices: ["no_photos"], arrive: "Dock 4" })).toEqual(["No photos", "Where to arrive: Dock 4"]);
  });
  it("says site visit, meet, deployment: never introduction or pilot in the visit's words", async () => {
    const words = Object.values(await import("@/lib/siteVisit")).filter((value): value is string => typeof value === "string").join(" ");
    expect(words).not.toMatch(/pilot|introduc/i);
  });
});

const proposed: SiteVisitView = { state: "proposed", zone: "America/Chicago", rev: 1, options: ["2027-01-06T16:00:00.000Z", "2027-01-07T16:00:00.000Z"],
  details: { lengthMinutes: 120, people: 2, check: "Floor flatness", bring: ["tools"] } };

describe("times offered that have passed", () => {
  const passed = "2027-01-06T16:00:00.000Z", ahead = "2027-01-07T16:00:00.000Z";
  const show = async (reader: "site" | "company", view: SiteVisitView) => {
    const { VisitPanel } = await import("@/components/site/SiteVisit");
    render(<VisitPanel reader={reader} view={view} company="North Robotics" press={async () => null} check="" />);
  };

  it("offers a button only for a time still ahead", async () => {
    await show("site", { ...proposed, options: [passed, ahead], past: [passed] });
    expect(screen.queryByRole("button", { name: "Wed 6 Jan, 10:00" })).toBeNull();
    expect(screen.getByText("Wed 6 Jan, 10:00 (passed)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Thu 7 Jan, 10:00" })).toBeTruthy();
    expect(screen.getByText("North Robotics wants to visit. Pick a time.")).toBeTruthy();
  });

  it("tells each side when none is ahead, and leads with the next step", async () => {
    await show("site", { ...proposed, options: [passed], past: [passed] });
    expect(screen.queryByText("North Robotics wants to visit. Pick a time.")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("These times have passed. Press None of these work and suggest others.");
    expect(screen.getByRole("button", { name: "None of these work" })).toHaveClass("ms-button");
    cleanup();
    await show("company", { ...proposed, options: [passed], past: [passed] });
    expect(screen.queryByText("Waiting for the site to pick a time.")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("The times you proposed have passed. Propose other times.");
    expect(screen.getByRole("button", { name: "Propose other times" })).toHaveClass("ms-button");
    cleanup();
    const suggested: SiteVisitView = { ...proposed, state: "suggested", options: undefined, suggested: [passed], past: [passed] };
    await show("company", suggested);
    expect(screen.getByRole("status")).toHaveTextContent("The site's times have passed. Propose other times.");
    expect(screen.queryByRole("button", { name: "Wed 6 Jan, 10:00" })).toBeNull();
    cleanup();
    await show("site", suggested);
    expect(screen.getByRole("status")).toHaveTextContent("Your times have passed. North Robotics can propose others.");
  });
});

describe("the site's card", () => {
  it("leads the page while the company's times wait for the site", () => {
    expect(entryWaitsOnSite({ kind: "answered", siteVisit: proposed } as never)).toBe(true);
    expect(entryWaitsOnSite({ kind: "answered", siteVisit: { ...proposed, state: "confirmed" } } as never)).toBe(false);
  });

  it("shows one button per time and None of these work, and picks with one press", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const changed = vi.fn();
    render(<SiteVisitCard token="tok" alias="A" company="North Robotics" view={proposed} onChanged={changed} />);
    expect(screen.getByText("North Robotics wants to visit. Pick a time.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "None of these work" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Wed 6 Jan, 10:00" }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/site-task-brief/tok/site-visit/pick");
    expect(JSON.parse(String(init.body))).toEqual({ alias: "A", start: "2027-01-06T16:00:00.000Z" });
  });

  it("records a time agreed off Fullshift with one entry", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<SiteVisitCard token="tok" alias="A" company="North Robotics" view={{ state: "none", zone: "America/Chicago", rev: 0 }} />);
    expect(screen.queryByRole("button", { name: "Propose a site visit" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "We already agreed a time" }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2027-01-06" } });
    fireEvent.click(screen.getByRole("button", { name: "Record this time" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/site-task-brief/tok/site-visit/record");
    expect(JSON.parse(String(init.body)).agreed).toMatchObject({ zone: "America/Chicago", start: "2027-01-06T16:00:00.000Z", lengthMinutes: 120 });
  });

  it("shows the confirmed visit with its rules, Change time and Cancel visit", () => {
    render(<SiteVisitCard token="tok" alias="A" company="North Robotics" view={{ ...proposed, state: "confirmed", start: proposed.options![0],
      rules: { choices: ["safety_shoes"], arrive: "Dock 4" } }} />);
    expect(screen.getByText("Site visit: Wed 6 Jan, 10:00–12:00 Central Time (site's time zone)")).toBeTruthy();
    expect(screen.getByText("Where to arrive: Dock 4")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change time" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel visit" })).toBeTruthy();
  });

  it("asks Did the visit happen? with Yes and No once it is over", () => {
    render(<SiteVisitCard token="tok" alias="A" company="North Robotics" view={{ ...proposed, state: "confirmed", start: proposed.options![0], askHappened: true }} />);
    expect(screen.getByText("Did the visit happen?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yes" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "No" })).toBeTruthy();
  });
});

describe("the rules for visitors", () => {
  it("saves the choices and the arrival line to the job", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<VisitRulesSetting token="tok" rules={null} />);
    fireEvent.click(screen.getByLabelText("Photo ID at the front desk"));
    fireEvent.change(screen.getByLabelText(/Where to arrive/), { target: { value: "Dock 4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Saved.")).toBeTruthy());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/job-facts/tok/visit-rules");
    expect(JSON.parse(String(init.body))).toEqual({ choices: ["photo_id"], arrive: "Dock 4" });
  });
});

describe("the company's page and the site's rules", () => {
  it("shows the rules to a company that met the site while no visit is confirmed, and once only when it is", async () => {
    const { SiteVisitCompanySection } = await import("@/components/site/SiteVisitCompany");
    const rules = { choices: ["photo_id" as const], arrive: "Dock 4" };
    const none: SiteVisitView = { state: "none", zone: "America/Chicago", rev: 0 };
    const user = {} as never;
    const { unmount } = render(<SiteVisitCompanySection user={user} jobId="j" check="" data={{ visit: none, rules }} onChanged={() => undefined} />);
    expect(screen.getByText("Site's rules for visitors", { selector: "h3" })).toBeTruthy();
    expect(screen.getByText("Where to arrive: Dock 4")).toBeTruthy();
    unmount();
    render(<SiteVisitCompanySection user={user} jobId="j" check="" onChanged={() => undefined}
      data={{ visit: { ...proposed, state: "confirmed", start: proposed.options![0], rules }, rules }} />);
    expect(screen.getAllByText("Where to arrive: Dock 4")).toHaveLength(1);
    expect(screen.queryByText("Site's rules for visitors", { selector: "h3" })).toBeNull();
  });
  it("shows no block when the site set no rules", async () => {
    const { SiteVisitCompanySection } = await import("@/components/site/SiteVisitCompany");
    render(<SiteVisitCompanySection user={{} as never} jobId="j" check="" data={{ visit: { state: "none", zone: null, rev: 0 }, rules: null }} onChanged={() => undefined} />);
    expect(screen.queryByText("Site's rules for visitors", { selector: "h3" })).toBeNull();
  });
});

describe("a confirmed visit waiting for a new time", () => {
  const replaces = { start: "2027-01-06T16:00:00.000Z", lengthMinutes: 60 as const };
  const views: SiteVisitView[] = [{ ...proposed, changed: true, replaces },
    { ...proposed, state: "suggested", options: undefined, suggested: ["2027-01-08T16:00:00.000Z"], changed: true, replaces }];

  it("names the time that no longer stands and offers Cancel visit, to both sides", async () => {
    const { VisitPanel } = await import("@/components/site/SiteVisit");
    for (const view of views) for (const reader of ["site", "company"] as const) {
      const press = vi.fn(async () => null);
      render(<VisitPanel reader={reader} view={view} company="North Robotics" press={press} check="" />);
      expect(screen.getByText("This replaces the visit planned for Wed 6 Jan, 10:00–11:00 Central Time. That time no longer stands.")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Cancel visit" }));
      await waitFor(() => expect(press).toHaveBeenCalledWith("cancel", {}));
      cleanup();
    }
  });

  it("offers neither for times never confirmed", () => {
    render(<SiteVisitCard token="tok" alias="A" company="North Robotics" view={proposed} />);
    expect(screen.queryByText(/no longer stands/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel visit" })).toBeNull();
  });
});

describe("the visit forms", () => {
  const stored: SiteVisitView = { state: "confirmed", zone: "America/Chicago", rev: 2, start: "2027-01-06T16:00:00.000Z",
    details: { lengthMinutes: 240, people: 3, names: ["Ana", "Bo", "Cy"], check: "Floor flatness", bring: ["tools", "demo"] } };
  const panel = async (view: SiteVisitView, reader: "site" | "company" = "site") => {
    const { VisitPanel } = await import("@/components/site/SiteVisit");
    const press = vi.fn(async (_action: string, _body: Record<string, unknown>) => null as string | null);
    const element = (next: SiteVisitView) => <VisitPanel reader={reader} view={next} company="North Robotics" press={press} check="" />;
    const { rerender } = render(element(view));
    return { press, rerender: (next: SiteVisitView) => rerender(element(next)), body: () => press.mock.calls[0]?.[1] as any };
  };
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const date = () => screen.getByLabelText("Date") as HTMLInputElement;
  const zoneField = () => screen.getByLabelText("Time zone") as HTMLSelectElement;

  it("Change time keeps every detail that was not edited", async () => {
    const { body } = await panel(stored);
    click("Change time");
    expect([date().value, (screen.getByLabelText("Time") as HTMLInputElement).value]).toEqual(["2027-01-06", "10:00"]);
    fireEvent.change(date(), { target: { value: "2027-01-08" } });
    click("Record this time");
    expect(body().agreed).toEqual({ zone: "America/Chicago", start: "2027-01-08T16:00:00.000Z", lengthMinutes: 240, people: 3,
      names: ["Ana", "Bo", "Cy"], check: "Floor flatness", bring: ["tools", "demo"] });
  });

  it("sends no number of people nobody typed", async () => {
    const { body } = await panel({ state: "none", zone: "America/Chicago", rev: 0 });
    click("We already agreed a time");
    fireEvent.change(date(), { target: { value: "2027-01-06" } });
    click("Record this time");
    expect(body().agreed).not.toHaveProperty("people");
  });

  it("follows a zone that arrives later, and keeps one picked by hand", async () => {
    const view = await panel({ state: "none", zone: null, rev: 0 });
    click("We already agreed a time");
    expect(zoneField().value).toBe("");
    expect(screen.getByText("Pick the site's time zone: the job holds no place to read it from.")).toBeTruthy();
    fireEvent.change(date(), { target: { value: "2027-01-06" } });
    click("Record this time");
    expect(view.press).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("Pick the site's time zone.");
    view.rerender({ ...proposed, rev: 1 });
    expect(zoneField().value).toBe("America/Chicago");
    fireEvent.change(zoneField(), { target: { value: "America/Denver" } });
    view.rerender({ ...proposed, zone: "America/New_York", rev: 2 });
    expect(zoneField().value).toBe("America/Denver");
  });

  it("asks to check the zone of a state with two, never calling it the site's", async () => {
    await panel({ state: "none", zone: null, zoneGuess: "America/Chicago", rev: 0 });
    click("We already agreed a time");
    expect(zoneField().value).toBe("America/Chicago");
    expect(screen.getByText("Check the site's time zone: this state has two.")).toBeTruthy();
    expect(screen.queryByText("Times are in the site's time zone.")).toBeNull();
  });

  it("the site can change the zone it suggests times in", async () => {
    const { body } = await panel(proposed);
    click("None of these work");
    fireEvent.change(zoneField(), { target: { value: "America/New_York" } });
    expect(zoneField().value).toBe("America/New_York");
    fireEvent.change(date(), { target: { value: "2027-01-06" } });
    click("Send these times");
    expect(body()).toEqual({ times: ["2027-01-06T15:00:00.000Z"], zone: "America/New_York" });
  });

  it("offers the days the server takes, counted in the site's zone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-22T01:30:00.000Z")); // 19:30 on the 21st in Chicago
      await panel({ state: "none", zone: "America/Chicago", rev: 0 }, "company");
      click("We already agreed a time");
      expect([date().min, date().max]).toEqual(["2026-11-21", "2027-12-21"]);
      click("Propose a site visit");
      expect(date().min).toBe("2026-12-21");
      expect(date().max).toBe("");
    } finally { vi.useRealTimers(); }
  });

  it("draws its fields as the page's forms do, and takes one time when recording", async () => {
    await panel({ state: "none", zone: "America/Chicago", rev: 0 }, "company");
    click("We already agreed a time");
    expect(date().closest(".ms-form")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Add another time" })).toBeNull();
    click("Propose a site visit");
    expect(screen.getByRole("button", { name: "Add another time" })).toBeTruthy();
  });

  it("says Saved only over the rules that were sent", async () => {
    let answer!: () => void;
    const fetchMock = vi.fn(() => new Promise<Response>(resolve => { answer = () => resolve(new Response("{}", { status: 200 })); }));
    vi.stubGlobal("fetch", fetchMock);
    render(<VisitRulesSetting token="tok" rules={null} />);
    fireEvent.click(screen.getByLabelText("Safety shoes"));
    click("Save");
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    fireEvent.click(screen.getByLabelText("Photo ID at the front desk"));
    answer();
    await waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText("Saved.")).toBeNull();
    click("Save");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    answer();
    await waitFor(() => expect(screen.getByText("Saved.")).toBeTruthy());
  });
});
