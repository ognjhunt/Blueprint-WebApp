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

  it("records a time agreed off Blueprint with one entry", async () => {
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
