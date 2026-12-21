import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SiteFleet } from "@/components/site/SiteFleet";

afterEach(() => vi.unstubAllGlobals());

it("shows a new key once, distinguishes missing data and keeps history after disconnection", async () => {
  let connected = false;
  const report = { day: "2026-10-11", hours: "08:00-16:00", minutes: 480, delivered: 80, failed: 1,
    pending: 1, causes: { grip: 1 }, operations: null, checks: null, checked: null };
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    expect(init.headers).toMatchObject({ Authorization: "Bearer owner" });
    const { action } = JSON.parse(String(init.body));
    if (action === "add") { connected = true; return Response.json({ token: "only-once" }); }
    if (action === "disconnect") { connected = false; return new Response(null, { status: 204 }); }
    return Response.json({ stations: [{ id: "a", name: "Bench", connected, reports: [report, { ...report, day: "2026-10-10" }] }] });
  }));
  render(<SiteFleet token="owner" />);
  fireEvent.click(await screen.findByText("Reconnect"));
  expect(await screen.findByDisplayValue("only-once")).toBeTruthy();
  fireEvent.click(screen.getByText("Done"));
  expect(screen.queryByDisplayValue("only-once")).toBeNull();
  expect(screen.getAllByText(/10.0 delivered\/hr/)).toHaveLength(2);
  expect(screen.getAllByText(/No operations log/)).toHaveLength(2);
  fireEvent.click(screen.getByText("Disconnect"));
  fireEvent.click(screen.getByText("Stop uploads and keep history"));
  await waitFor(() => expect(screen.getByText("Disconnected")).toBeTruthy());
  expect(screen.getByText(/Earlier shifts/)).toBeTruthy();
});
