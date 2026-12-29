import { expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DeploymentFields, deploymentFields } from "@/components/site/DeploymentFields";
import type { Preferences } from "@/lib/deploymentPreferences";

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
