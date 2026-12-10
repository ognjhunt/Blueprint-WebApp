import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IfItStopsFields } from "@/components/site/IfItStopsFields";
import type { IfItStops } from "@/lib/ifItStops";

/** "If it stops" (spec 2026-12-09): three optional selects, "Not stated" first; only the parts chosen are passed on. */
afterEach(cleanup);

it("starts at Not stated and passes on only the parts chosen", () => {
  const seen: Array<IfItStops | undefined> = [];
  function Harness() {
    const [value, setValue] = useState<IfItStops | undefined>(undefined);
    return <IfItStopsFields value={value} onChange={next => { seen.push(next); setValue(next); }} />;
  }
  render(<Harness />);
  expect(screen.getByRole("group", { name: "If it stops" })).toBeTruthy();
  const answer = screen.getByLabelText("A person answers") as HTMLSelectElement;
  expect(answer.value).toBe("");
  expect([...answer.options].map(option => option.text)).toEqual(["Not stated", "A person answers within 2 hours on working days.",
    "A person answers the same working day.", "A person answers by the next working day."]);
  fireEvent.change(screen.getByLabelText("Pay while stopped"), { target: { value: "unchanged" } });
  expect(seen.at(-1)).toEqual({ pay: "unchanged" });
  fireEvent.change(screen.getByLabelText("On site"), { target: { value: "remote_only" } });
  expect(seen.at(-1)).toEqual({ onSite: "remote_only", pay: "unchanged" });
  fireEvent.change(screen.getByLabelText("On site"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("Pay while stopped"), { target: { value: "" } });
  expect(seen.at(-1)).toBeUndefined();
});

it("shows a value it is given", () => {
  render(<IfItStopsFields value={{ answer: "next_working_day" }} onChange={vi.fn()} />);
  expect((screen.getByLabelText("A person answers") as HTMLSelectElement).value).toBe("next_working_day");
  expect((screen.getByLabelText("On site") as HTMLSelectElement).value).toBe("");
});
