import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SiteFleet } from "@/components/site/SiteFleet";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const station = { id: "s1", name: "Dock / A", role: "technician", connected: false, reports: [], live: null, received: null, pairing: false };

/** A fleet whose one station was connected by someone else after this page last read it. */
function fleet(repair: number, list = () => 200) {
  return vi.fn(async (_url: string, init: RequestInit) => JSON.parse(String(init.body)).action === "repair"
    ? new Response("", { status: repair }) : json({ now: 1, members: [], stations: [station] }, list()));
}

it.each([[409, "That station is connected already."], [403, "Your access to that station has changed."]])(
  "keeps the fleet when a reconnect answers %i", async (status, line) => {
    const fetcher = fleet(status);
    vi.stubGlobal("fetch", fetcher);
    render(<SiteFleet token="t" />);
    fireEvent.click(await screen.findByRole("button", { name: /Reconnect/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(line);
    expect(screen.queryByText("Sign in again to see your fleet")).toBeNull();
    await vi.waitFor(() => expect(fetcher.mock.calls.length).toBe(3));
  });

it("still asks for a new sign-in when the link has expired", async () => {
  let reads = 0;
  vi.stubGlobal("fetch", fleet(403, () => reads++ ? 403 : 200));
  render(<SiteFleet token="t" />);
  fireEvent.click(await screen.findByRole("button", { name: /Reconnect/ }));
  expect(await screen.findByText("Sign in again to see your fleet")).toBeVisible();
});
