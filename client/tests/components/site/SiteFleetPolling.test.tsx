/** How often an open Fleet page asks: often only while a connect code is waiting, and not at all while hidden. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SiteFleet } from "@/components/site/SiteFleet";

let connected = false, lists = 0;
beforeEach(() => {
  connected = false; lists = 0; vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    if (JSON.parse(String(init.body)).action === "add") return Response.json({ code: "1234567890ABCDEF" });
    lists += 1;
    return Response.json({ now: 1000, stations: [{ id: "a", name: "Austin / Packing", connected, received: null, live: null, reports: [] }] });
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function addStation() {
  render(<SiteFleet token="owner" />);
  await wait(0);
  fireEvent.change(screen.getByPlaceholderText("Austin"), { target: { value: "Austin" } });
  fireEvent.change(screen.getByPlaceholderText("Packing 01"), { target: { value: "Packing" } });
  fireEvent.click(screen.getByText("Add station"));
  await wait(0);
}

it("asks every 3 seconds only until the station connects, then every 15", async () => {
  await addStation();
  lists = 0; await wait(30_000);
  expect(lists).toBe(10);
  connected = true; await wait(3_000);
  expect(screen.getByRole("status")).toHaveTextContent("connected");
  lists = 0; await wait(60_000);
  expect(lists).toBe(4);
});

it("goes back to every 15 seconds once the code has expired", async () => {
  await addStation();
  await wait(600_000);
  lists = 0; await wait(60_000);
  expect(lists).toBe(4);
});

it("asks nothing while the page is hidden, and resumes when it is shown", async () => {
  render(<SiteFleet token="owner" />);
  await wait(0);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  lists = 0; await wait(600_000);
  expect(lists).toBe(0);
  hidden.mockReturnValue(false); await wait(15_000);
  expect(lists).toBe(1);
});
