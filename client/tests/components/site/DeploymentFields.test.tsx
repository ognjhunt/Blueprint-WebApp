import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DeploymentFields, deploymentFields } from "@/components/site/DeploymentFields";
import { preferenceLines, type Preferences } from "@/lib/deploymentPreferences";

// The business owns the robot (owner, 2026-12-29), so "Service only" and "Lowest cost" are not offered.
function show(initial?: Preferences) {
  const { container } = render(<form><DeploymentFields initial={initial} /></form>);
  const select = container.querySelector<HTMLSelectElement>("select[name=payment]")!;
  return { select, choices: () => [...select.options].slice(1).map(option => option.text),
    saved: () => deploymentFields(new FormData(container.querySelector("form")!)) };
}

it("offers buying, financing and exploring only", () => {
  expect(show().choices()).toEqual(["Buy outright", "Finance", "Exploring"]);
});

it.each([["service", "Service only"], ["flexible", "Lowest cost"]] as const)("keeps a saved %s answer until the person changes it", (payment, label) => {
  const form = show({ payment, nextStep: "proof" });
  expect(form.select).toHaveValue(payment);
  expect(form.choices()).toContain(label);
  expect(screen.getByText("You chose this earlier. We don’t offer it.")).toBeVisible();
  expect(form.saved()).toEqual({ payment, nextStep: "proof" });
  fireEvent.change(form.select, { target: { value: "buy" } });
  expect(form.saved()).toEqual({ payment: "buy", nextStep: "proof" });
});

it("drops one that was only suggested from the description, and keeps the other suggestions", () => {
  const form = show({ payment: "service", monthlyBudget: 1800, fromDescription: ["payment", "monthlyBudget"] });
  expect(form.select).toHaveValue("");
  expect(form.choices()).toEqual(["Buy outright", "Finance", "Exploring"]);
  expect(form.saved()).toEqual({ monthlyBudget: 1800, fromDescription: ["monthlyBudget"] });
});

// Every other form with these fields, the emailed edit link's among them, saves what it holds: an answer it did not hold would be lost.
const between: Preferences = { payment: "buy", hire: "maybe", hireMonthly: 1850, outsideWork: "yes", outsideHours: 22, outsideRate: 27.5 };

it("keeps the answers about work between businesses when something else is changed", () => {
  const form = show(between);
  expect(form.saved()).toEqual(between);
  fireEvent.change(screen.getByLabelText("What would help you decide?"), { target: { value: "proof" } });
  expect(form.saved()).toEqual({ ...between, nextStep: "proof" });
});

it("saves a price only beside its answer, and outside work only with a robot, and gives both back after a slip", () => {
  const form = show(between);
  fireEvent.change(screen.getByLabelText("Would you pay another business to do this work with its robot?"), { target: { value: "no" } });
  expect(form.saved()).toEqual({ payment: "buy", hire: "no", outsideWork: "yes", outsideHours: 22, outsideRate: 27.5 });
  fireEvent.change(form.select, { target: { value: "exploring" } });
  expect(screen.queryByLabelText("Would you take paid work from other businesses when your robot is free?")).toBeNull();
  expect(form.saved()).toEqual({ payment: "exploring", hire: "no" });
  fireEvent.change(form.select, { target: { value: "finance" } });
  expect(form.saved()).toEqual({ payment: "finance", hire: "no", outsideWork: "yes", outsideHours: 22, outsideRate: 27.5 });
});

it("tells staff each answer with its price, in plain words", () => {
  expect(preferenceLines(between).slice(1)).toEqual([
    ["Would pay another business to do it", "Maybe · up to $1,850 a month"],
    ["Would take paid work from others", "Yes · 22 hours a week · $27.50 an hour"],
  ]);
  expect(preferenceLines({ payment: "buy", hire: "yes", outsideWork: "no" }).slice(1)).toEqual([
    ["Would pay another business to do it", "Yes"],
    ["Would take paid work from others", "No"],
  ]);
  expect(preferenceLines({ payment: "buy", outsideWork: "maybe", outsideHours: 1, outsideRate: 30 }).slice(1)).toEqual([
    ["Would take paid work from others", "Maybe · 1 hour a week · $30 an hour"],
  ]);
});
