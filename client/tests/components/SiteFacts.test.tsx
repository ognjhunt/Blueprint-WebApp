import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { SITE_FACTS_NOT_SAVED, SiteFacts } from "@/components/site/SiteFacts";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

type Call = [string, RequestInit];

/** A server that stores what it is sent, as the route does. */
function savingServer(initial: Record<string, string> = {}) {
  const stored: Record<string, string> = { ...initial };
  return vi.fn(async (_url: string, init: RequestInit) => {
    const { key, code } = JSON.parse(String(init.body));
    stored[key] = code;
    return new Response(JSON.stringify({ ok: true, jobFacts: { ...stored, updatedAtIso: "2026-12-06T10:00:00.000Z" } }), { status: 200 });
  });
}

// Owner brief, 2026-12-06: what an AI-robot deployment company judges a job by, asked on the job page after posting.
describe("SiteFacts", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("shows all nine at once, says companies see the answers with the job, and saves one tap as a fixed code", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    render(<SiteFacts token="tok" />);
    const block = screen.getByRole("region", { name: "About your site" });
    expect(within(block).getByText("Optional, one tap each. Companies see your answers with your job.")).toBeVisible();
    const recording = within(block).getByRole("group", { name: "Could a deployment company record video at the work area while its robot works?" });
    expect(recording).toHaveAccessibleDescription("Your answer is not a permission. Any recording is agreed between you and the company.");
    const place = within(block).getByRole("group", { name: "What kind of place is it?" });
    expect(place).toHaveAccessibleDescription("Companies see this with the city and state.");
    expect(within(block).getAllByRole("group")).toHaveLength(9);
    // No typing anywhere.
    expect(within(block).queryByRole("textbox")).toBeNull();
    fireEvent.click(within(place).getByRole("button", { name: "Laundry" }));
    expect(await within(place).findByRole("button", { name: "Laundry", pressed: true })).toBeVisible();
    const [url, init] = fetchMock.mock.calls[0] as unknown as Call;
    expect(url).toBe("/api/job-facts/tok");
    expect(JSON.parse(String(init.body))).toEqual({ key: "siteKind", code: "laundry" });
    // Another tap changes it.
    fireEvent.click(within(place).getByRole("button", { name: "Hotel" }));
    expect(await within(place).findByRole("button", { name: "Hotel", pressed: true })).toBeVisible();
    expect(within(place).getByRole("button", { name: "Laundry" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows stored answers, and says so when a tap could not be saved", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false }), { status: 503 })));
    render(<SiteFacts token="tok" facts={{ training: "this_site_only", updatedAtIso: "2026-12-06T10:00:00.000Z" }} />);
    const training = screen.getByRole("group", { name: "Could the company use those recordings to improve its robot?" });
    expect(within(training).getByRole("button", { name: "Only for the robot working here" })).toHaveAttribute("aria-pressed", "true");
    const near = screen.getByRole("group", { name: "Who is near the work area while the job runs?" });
    fireEvent.click(within(near).getByRole("button", { name: "Staff work alongside" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(SITE_FACTS_NOT_SAVED);
    expect(within(near).getByRole("button", { name: "Staff work alongside" })).toHaveAttribute("aria-pressed", "false");
  });

  // Spec 2026-12-09, "Site facts": four more about the space, their own short group under the five, each saved as tapped.
  it("asks the four about the space in their own short group, all shown, one tap each, saved at once", async () => {
    const fetchMock = savingServer();
    vi.stubGlobal("fetch", fetchMock);
    render(<SiteFacts token="tok" facts={{ conditions: "wet", updatedAtIso: "2026-12-06T10:00:00.000Z" }} />);
    const space = screen.getByRole("region", { name: "The space" });
    expect(within(space).getByText("4 quick taps. Companies see these with your job.")).toBeVisible();
    const questions = within(space).getAllByRole("group");
    expect(questions).toHaveLength(4);
    expect(questions.map(group => group.querySelector(".site-job-fact-question")?.textContent)).toEqual([
      "How much clear floor is there by the work?", "What power is near the work?", "Can a robot get on a network there?",
      "What is it like where the work is?"]);
    // Comes after the five, nothing to type, nothing required.
    const five = screen.getByRole("group", { name: "What kind of place is it?" });
    expect(five.compareDocumentPosition(space) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(space).queryByRole("textbox")).toBeNull();
    const conditions = within(space).getByRole("group", { name: "What is it like where the work is?" });
    expect(within(conditions).getByRole("button", { name: "Wet or washed down" })).toHaveAttribute("aria-pressed", "true");
    const power = within(space).getByRole("group", { name: "What power is near the work?" });
    fireEvent.click(within(power).getByRole("button", { name: "Higher-voltage power too (240-volt or three-phase)" }));
    expect(await within(power).findByRole("button", { name: "Higher-voltage power too (240-volt or three-phase)", pressed: true })).toBeVisible();
    const [, init] = fetchMock.mock.calls[0] as unknown as Call;
    expect(JSON.parse(String(init.body))).toEqual({ key: "power", code: "higher_voltage" });
    const network = within(space).getByRole("group", { name: "Can a robot get on a network there?" });
    fireEvent.click(within(network).getByRole("button", { name: "Not sure" }));
    expect(await within(network).findByRole("button", { name: "Not sure", pressed: true })).toBeVisible();
    expect(JSON.parse(String((fetchMock.mock.calls[1] as unknown as Call)[1].body))).toEqual({ key: "network", code: "unsure" });
  });

  // Spec 2026-12-09, part J: the job page shows the space questions the offers wait on open (`only`) and folds the rest (`exclude`).
  it("shows only the questions given, or every one but those, under the same headings", () => {
    const only = render(<SiteFacts token="tok" only={["power", "network"]} />);
    let block = screen.getByRole("region", { name: "About your site" });
    expect(within(block).getAllByRole("group").map(group => group.querySelector(".site-job-fact-question")?.textContent))
      .toEqual(["What power is near the work?", "Can a robot get on a network there?"]);
    // Space questions alone come without the sub-heading (the fold's copy carries "The space"), and the count of four is
    // not said over two.
    expect(within(block).queryByRole("region", { name: "The space" })).toBeNull();
    expect(within(block).queryByText("4 quick taps. Companies see these with your job.")).toBeNull();
    only.unmount();
    render(<SiteFacts token="tok" exclude={["power"]} />);
    block = screen.getByRole("region", { name: "About your site" });
    expect(within(block).getAllByRole("group")).toHaveLength(8);
    expect(within(block).queryByRole("group", { name: "What power is near the work?" })).toBeNull();
    expect(within(block).getByRole("group", { name: "What kind of place is it?" })).toBeVisible();
    expect(within(block).getByRole("group", { name: "How much clear floor is there by the work?" })).toBeVisible();
  });

  it("drops the space group when every space question is left out", () => {
    render(<SiteFacts token="tok" exclude={["floorSpace", "power", "network", "conditions"]} />);
    expect(screen.queryByRole("region", { name: "The space" })).toBeNull();
    expect(screen.getAllByRole("group")).toHaveLength(5);
  });
});
