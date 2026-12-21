import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SiteFleet } from "@/components/site/SiteFleet";

afterEach(() => vi.unstubAllGlobals());

it("pairs using a short code, shows live data and keeps history after disconnect", async () => {
  let added = false, connected = false;
  const report = { day: "2026-10-11", hours: "08:00-16:00", minutes: 480, delivered: 80, failed: 1,
    pending: 1, causes: { grip: 1 }, operations: null, checks: null, checked: null };
  vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
    expect(init.headers).toMatchObject({ Authorization: "Bearer owner" });
    const { action,name } = JSON.parse(String(init.body));
    if (action === "add") {
      expect(name).toBe("Austin / Packing");
      added = true;
      return Response.json({code:"1234567890ABCDEF"});
    }
    if (action === "disconnect") { connected = false; return new Response(null, { status: 204 }); }
    return Response.json({ now: 1000, stations: added ? [{ id: "a", name: "Austin / Packing", connected,
      received: connected ? 980 : null, live: connected ? { state:"fault",current:report } : null, reports:[report] }] : [] });
  }));
  render(<SiteFleet token="owner" />);
  await screen.findByText(/Add your first station/);
  fireEvent.change(screen.getByLabelText("Site"),{target:{value:"Austin"}});
  fireEvent.change(screen.getByLabelText("Station"),{target:{value:"Packing"}});
  fireEvent.click(screen.getByText("Add station"));
  expect(await screen.findByDisplayValue("1234567890ABCDEF")).toBeTruthy();
  connected = true;
  fireEvent.click(screen.getByText("Done"));
  fireEvent.click(await screen.findByText("Fault"));
  expect(screen.getByText(/grip 1/)).toBeVisible();
  expect(screen.queryByText("98.8%")).toBeNull();
  expect(screen.getByText(/1 pending review/)).toBeVisible();
  expect(screen.getAllByText(/Order coverage unknown/)).toHaveLength(2);
  expect(screen.getByText(/No operations log/)).toBeVisible();
  fireEvent.click(screen.getByText("Disconnect"));
  fireEvent.click(screen.getByText("Stop reports and keep history"));
  await waitFor(() => expect(screen.getByText("Disconnected")).toBeTruthy());
  expect(screen.getByText(/80 delivered/)).toBeVisible();
  expect(screen.queryByDisplayValue("1234567890ABCDEF")).toBeNull();
});

it("shows a viewer the site counts without offering owner actions on that station", async () => {
  const report = {day:"2026-10-11",hours:"08:00-16:00",minutes:480,delivered:8,failed:0,pending:2,causes:{},
    operations:null,checks:null,checked:null,coverage:{assigned:11,accepted:8,missing:1,unresolved:2,unexpected:0,rejected:0}};
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({now:1000,stations:[{id:"b",role:"viewer",name:"Austin / Pick",
    connected:true,received:999,live:{state:"running",current:report},reports:[]}]})));
  render(<SiteFleet token="member"/>);
  fireEvent.click(await screen.findByText("Pick"));
  expect(screen.getByText(/8 of 11 orders accepted/)).toBeVisible();
  expect(screen.getByText(/1 missing/)).toBeVisible();
  expect(screen.queryByText("Disconnect")).toBeNull();
  expect(screen.queryByText("Team access")).toBeNull();
});
