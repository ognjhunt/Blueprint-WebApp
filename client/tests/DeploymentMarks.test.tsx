import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeploymentMarks } from "@/components/site/FinalTerms";

/**
 * The marks of a running deployment (spec 2026-12-09, "Marks"): under .2 terms, "Stopped" asks how it ended and the press
 * of an ending is the mark; "It stopped early" asks why, and a reason or "Rather not say" is the mark. Otherwise "Stopped"
 * is one press, as before.
 */
afterEach(cleanup);

const REASONS = ["The robot could not do the job well enough", "It broke down too often", "The site could not give the robot what it needed",
  "The job or the site's needs changed", "Cost", "A safety concern", "Something else", "Rather not say"];

function setUp(showsEnding: boolean | undefined) {
  const press = vi.fn(async (..._args: unknown[]) => null as string | null);
  render(<DeploymentMarks marks={[]} company="Robo Co" reader="site" press={press} showsEnding={showsEnding} />);
  return press;
}

it("asks how it ended under .2 terms, and It ran its agreed length is the mark", async () => {
  const press = setUp(true);
  fireEvent.click(screen.getByRole("button", { name: "Stopped" }));
  expect(press).not.toHaveBeenCalled();
  expect(screen.getByRole("group", { name: "How did it end?" })).toBeTruthy();
  expect(screen.getByText("How did it end?")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "It ran its agreed length" }));
  await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
  expect(press.mock.calls[0][0]).toBe("robot_stopped");
  expect(press.mock.calls[0][2]).toEqual({ ending: "agreed_length" });
});

it("after It stopped early asks why; a reason is the mark", async () => {
  const press = setUp(true);
  fireEvent.click(screen.getByRole("button", { name: "Stopped" }));
  fireEvent.click(screen.getByRole("button", { name: "It stopped early" }));
  expect(press).not.toHaveBeenCalled();
  const why = screen.getByRole("group", { name: "Why? Press one." });
  expect([...why.querySelectorAll("button")].map(button => button.textContent)).toEqual(REASONS);
  fireEvent.click(screen.getByRole("button", { name: "It broke down too often" }));
  await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
  expect(press.mock.calls[0][2]).toEqual({ ending: "early", stoppedReason: "broke_down" });
});

it("Rather not say sends It stopped early with no reason", async () => {
  const press = setUp(true);
  fireEvent.click(screen.getByRole("button", { name: "Stopped" }));
  fireEvent.click(screen.getByRole("button", { name: "It stopped early" }));
  fireEvent.click(screen.getByRole("button", { name: "Rather not say" }));
  await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
  expect(press.mock.calls[0][2]).toEqual({ ending: "early" });
});

it("keeps Stopped one press without .2 terms", async () => {
  for (const showsEnding of [false, undefined]) {
    const press = setUp(showsEnding);
    fireEvent.click(screen.getByRole("button", { name: "Stopped" }));
    await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
    expect(press.mock.calls[0][0]).toBe("robot_stopped");
    expect(press.mock.calls[0][2]).toBeUndefined();
    expect(screen.queryByText("How did it end?")).toBeNull();
    cleanup();
  }
});

it("sends the other marks at once, under .2 terms too", async () => {
  const press = setUp(true);
  fireEvent.click(screen.getByRole("button", { name: "Doing the job" }));
  await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
  expect(press.mock.calls[0][0]).toBe("robot_working");
  expect(press.mock.calls[0][2]).toBeUndefined();
});

it("sends the browser's own day, read at the press", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-12-22T01:30:00.000Z")); // 5:30 pm on the 21st there
    const press = setUp(false);
    const field = screen.getByLabelText("Date") as HTMLInputElement;
    expect([field.value, field.max]).toEqual(["2026-12-21", "2026-12-21"]);
    // Left open past midnight.
    vi.setSystemTime(new Date("2026-12-22T18:00:00.000Z"));
    fireEvent.click(screen.getByRole("button", { name: "Robots on site" }));
    await waitFor(() => expect(press).toHaveBeenCalledTimes(1));
    expect(press.mock.calls[0][1]).toBe("2026-12-22");
  } finally { vi.useRealTimers(); vi.unstubAllEnvs(); }
});
