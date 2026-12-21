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
    operations:{seconds:30,fault:0,intervention:1},checks:null,checked:null,
    ai:{provider:"Example",model:"Arm",tracked:10,calls:100,errors:2,cloud_calls:10,cloud_attempts:5,
      elapsed_ms:6500,micros:200000,human_s:2,offline_s:0,unassisted:6},
    controller_time:{human_s:12,offline_s:9},coverage:{assigned:11,accepted:8,missing:1,unresolved:2,unexpected:0,rejected:0}};
  vi.stubGlobal("fetch",vi.fn(async()=>Response.json({now:1000,stations:[{id:"b",role:"viewer",name:"Austin / Pick",
    connected:true,received:999,live:{state:"running",current:report},reports:[{...report,ai:{...report.ai,micros:400000}}]}]})));
  render(<SiteFleet token="member"/>);
  fireEvent.click(await screen.findByText("Pick"));
  expect(screen.getAllByText(/8 of 11 orders accepted/)).toHaveLength(2);
  for (const value of ["$0.025","$0.05","75.0%","65.0 ms","2 / 100","5 / 10","12s","9s"]) {
    expect(screen.getAllByText(value)[0]).toBeVisible();
  }
  expect(screen.getAllByText(/1 missing/)).toHaveLength(2);
  expect(screen.queryByText("Disconnect")).toBeNull();
  expect(screen.queryByText("Team access")).toBeNull();
});
