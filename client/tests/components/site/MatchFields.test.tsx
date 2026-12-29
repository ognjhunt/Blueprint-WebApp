import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MatchFields, matchingFields } from "@/components/site/MatchFields";
import { PAY_PERMISSION, type MatchDetails } from "@/lib/matchDetails";

const savedDetails: MatchDetails = {
  role: "team",
  preferences: { payment: "finance", management: "fullshift", robotHours: 48, monthlyBudget: 1800, nextStep: "proof", authority: "help", fromDescription: ["robotHours"] },
  people: 4,
  teamHours: 120,
  volume: { value: 200, unit: "totes", period: "day" },
  followUp: { question: "Which totes?", answer: "The blue ones." },
  timeline: "now",
  notes: "The load varies with the shift.",
  keyRequirement: "Keep totes upright.",
  wage: { hourly: 25, permission: PAY_PERMISSION },
};

it("prefills saved answers and keeps pay behind the explicit checkbox when editing", () => {
  const watch = { clarify: vi.fn(), ...savedDetails, baseline: savedDetails.volume,
    question: savedDetails.followUp?.question, pay: savedDetails.wage?.hourly };
  const save = vi.fn();
  render(<form onSubmit={event => {
    event.preventDefault();
    save(matchingFields(new FormData(event.currentTarget), watch));
  }}>
    <MatchFields watch={watch} savedDetails={savedDetails} busy={false} editing defaultExpanded stateField={null} consent={null} />
  </form>);
  expect(screen.getByText("Improve your match").closest("details")).toHaveAttribute("open");
  expect(screen.getByLabelText("How are you involved in this job?")).toHaveValue("team");
  expect(screen.getByLabelText("Who should manage the robot?")).toHaveValue("fullshift");
  expect(screen.getByLabelText("When would you start?")).toHaveValue(savedDetails.timeline);
  expect(screen.getByLabelText("Which totes?")).toHaveValue("The blue ones.");
  expect(screen.getByLabelText("Key requirement")).toHaveValue("Keep totes upright.");
  expect(screen.getByLabelText("Anything else we should know?")).toHaveValue(savedDetails.notes);
  expect(screen.queryByRole("button", { name: "Update answer" })).toBeNull();

  const payPermission = screen.getByRole("checkbox", { name: /Save my hourly pay estimate privately/ });
  expect(payPermission).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ details: expect.objectContaining(savedDetails) }));
  fireEvent.click(payPermission);
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(save.mock.lastCall?.[0].details).not.toHaveProperty("wage");
});
