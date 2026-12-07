import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { OpenNow, OPEN_NOW_NOTE, openNowRead } from "@/components/site/OpenNow";

/** Owner-approved, 2026-12-07: /jobs shows the work listed to companies as counts only, never one job. */
describe("OpenNow", () => {
  afterEach(() => vi.unstubAllGlobals());
  const kinds = [
    { kind: "Palletize cartons", kindKey: "palletizing", count: 7, states: [{ code: "TX", name: "Texas", count: 4 }, { code: "OH", name: "Ohio", count: 3 }], elsewhere: 0 },
    { kind: "Pick and place job", kindKey: "pick_and_place", count: 1, states: [], elsewhere: 1 },
  ];

  it("shows each kind with its count, the states named, and the rest as elsewhere in the US", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ total: 8, kinds }), { status: 200 })));
    render(<OpenNow />);
    expect(await screen.findByRole("heading", { name: "Work listed to deployment companies right now." })).toBeTruthy();
    const palletize = screen.getByRole("list", { name: "Palletize cartons, by state" });
    expect(within(palletize).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Texas 4", "Ohio 3"]);
    const pick = screen.getByRole("list", { name: "Pick and place job, by state" });
    expect(within(pick).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Elsewhere in the US 1"]);
    expect(screen.getByText("7 jobs")).toBeTruthy();
    expect(screen.getByText("1 job")).toBeTruthy();
    expect(screen.getByText(OPEN_NOW_NOTE)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows no section at all with no listed job, never a zero, and when the counts cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ total: 0, kinds: [] }), { status: 200 })));
    const { container, unmount } = render(<OpenNow />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
    unmount();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const failed = render(<OpenNow />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(failed.container.innerHTML).toBe("");
  });

  it("keeps only well-formed kinds with a count above zero", () => {
    expect(openNowRead({ kinds: [{ kind: "A", kindKey: "other", count: 0, states: [], elsewhere: 0 }, { kind: "B" }] })).toBeNull();
    expect(openNowRead({ kinds })).toHaveLength(2);
  });
});
