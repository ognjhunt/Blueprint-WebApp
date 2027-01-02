import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidedResult } from "@/components/site/GuidedResult";
import type { JobAdvice } from "@/lib/jobAdvice";
import { PAY_NOTICE, PAY_PERMISSION } from "@/lib/matchDetails";

vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: object) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: object) => headers }));
vi.mock("@/lib/visitMetrics", () => ({
  measure: vi.fn(),
  measureResponse: vi.fn(),
  reviewAd: vi.fn(),
  measurementHeaders: () => ({}),
}));
vi.mock("@/lib/linkActivity", () => ({ linkStep: vi.fn() }));

const token = "b".repeat(40) + "." + "c".repeat(64);
const writes = vi.fn<typeof fetch>();
const reply = (status = 200) => new Response(JSON.stringify({ ok: status < 300, editToken: token }), { status });
const show = (preferences?: JobAdvice["preferences"]) =>
  render(
    <GuidedResult
      task={{ kind: "palletizing", task: "Stack cases.", source: "accepted" }}
      review={{ goal: "staffing", question: null, preferences }}
      assessment={null}
    >
      <h1>Not yet</h1>
    </GuidedResult>,
  );
beforeEach(() => {
  writes.mockReset().mockImplementation(async (url) => reply(String(url).endsWith("waitlist") ? 202 : 200));
  vi.stubGlobal("fetch", writes);
  show();
});
afterEach(() => vi.unstubAllGlobals());
const body = (n = -1) => JSON.parse(String(writes.mock.calls.at(n)?.[1]?.body));
const change = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const leave = async () =>
  act(async () => {
    window.dispatchEvent(new Event("pagehide"));
  });
const join = async () => {
  change("Work email", "person@fixture.example");
  fireEvent.click(screen.getByLabelText(/Save my job and optional answers/));
  await act(async () => {
    click("Notify me when it’s ready");
  });
};

// The two sides of work between businesses (owner, 2027-01-02), and the question that tells them apart.
const hire = "Would you pay another business to do this work with its robot?";
const own = "Would you buy or finance your own robot?";
const outside = "Would you take paid work from other businesses when your robot is free?";
const monthly = "Up to how much a month? ($)";
const answer = (question: string, name: string) =>
  within(screen.getByRole("group", { name: question })).getByRole("button", { name });
const pick = (question: string, name: string) => fireEvent.click(answer(question, name));

it("asks right after signup what either side would pay or charge, then goes on to the estimate", async () => {
  await join();
  expect(screen.getByRole("heading", { name: "Two quick questions" })).toBeVisible();
  expect(screen.getByText(/We don’t arrange work between businesses yet/)).toBeVisible();
  expect(screen.queryByLabelText(monthly)).toBeNull();
  expect(screen.queryByRole("group", { name: outside })).toBeNull();
  pick(hire, "Maybe");
  change(monthly, "1850");
  pick(own, "Finance");
  pick(outside, "Yes");
  change("Hours a week", "22");
  change("Hourly price ($)", "27.5");
  await leave();
  expect(body().details.preferences).toEqual({
    payment: "finance",
    hire: "maybe",
    hireMonthly: 1850,
    outsideWork: "yes",
    outsideHours: 22,
    outsideRate: 27.5,
  });
  click("Continue");
  expect(screen.getByText("Finish your optional estimate")).toBeVisible();
});

it("saves a price only while its answer stands, gives it back with the answer, and takes back an answer pressed twice", async () => {
  await join();
  pick(hire, "Yes");
  change(monthly, "1850");
  pick(hire, "No");
  pick(own, "Buy");
  pick(outside, "Maybe");
  change("Hours a week", "22");
  pick(own, "Not yet");
  await leave();
  expect(body().details.preferences).toEqual({ payment: "exploring", hire: "no" });
  // A mistaken press costs nobody what they typed.
  pick(hire, "Yes");
  pick(own, "Finance");
  expect(screen.getByLabelText(monthly)).toHaveValue(1850);
  await leave();
  expect(body().details.preferences).toEqual({ payment: "finance", hire: "yes", hireMonthly: 1850, outsideWork: "maybe", outsideHours: 22 });
  pick(hire, "Yes");
  pick(own, "Finance");
  await leave();
  expect(body().details.preferences).toBeUndefined();
});

it("leaves a number it refused behind on Continue instead of asking for it where there is no box", async () => {
  await join();
  pick(hire, "Yes");
  change(monthly, "0");
  expect(screen.getByText(/monthly amount up to/)).toBeVisible();
  click("Continue");
  expect(screen.queryByText(/monthly amount up to/)).toBeNull();
  await leave();
  expect(body().details.preferences).toEqual({ hire: "yes" });
  expect(screen.getByText(/Answers saved/)).toBeVisible();
});

it("does not hold a number against somebody who has since said no", async () => {
  await join();
  pick(hire, "Yes");
  change(monthly, "0");
  pick(hire, "No");
  expect(screen.queryByText(/monthly amount up to/)).toBeNull();
});

it("takes dollars and cents", async () => {
  await join();
  pick(hire, "Yes");
  change(monthly, "1850.50");
  await leave();
  expect(body().details.preferences).toEqual({ hire: "yes", hireMonthly: 1850.5 });
});

it("says which price it cannot save and still saves the other answers", async () => {
  await join();
  pick(hire, "Yes");
  pick(own, "Finance");
  pick(outside, "Yes");
  for (const [label, value, problem] of [
    [monthly, "1000001", /monthly amount up to/],
    ["Hours a week", "169", /168 hours a week/],
    ["Hourly price ($)", "10001", /hourly amount up to/],
  ] as const) {
    change(label, value);
    expect(screen.getByText(problem)).toBeVisible();
    await leave();
    expect(body().details.preferences).toEqual({ payment: "finance", hire: "yes", outsideWork: "yes" });
    change(label, "");
  }
});

it("asks about outside work only once a payment read from the description is confirmed", async () => {
  cleanup();
  show({ payment: "finance", fromDescription: ["payment"] });
  await join();
  expect(answer(own, "Finance")).toHaveAttribute("aria-pressed", "false");
  expect(screen.queryByRole("group", { name: outside })).toBeNull();
  pick(own, "Finance");
  expect(answer(own, "Finance")).toHaveAttribute("aria-pressed", "true");
  pick(outside, "No");
  await leave();
  expect(body().details.preferences).toEqual({ payment: "finance", outsideWork: "no" });
});

it("asks the same of somebody who signs up from the summary, then returns there", async () => {
  click("Continue estimate without email");
  click("I’m not sure yet");
  click("I’m not sure");
  click("Skip this step");
  click("Notify me when it’s ready");
  await join();
  expect(screen.getByRole("heading", { name: "Two quick questions" })).toBeVisible();
  click("Continue");
  expect(screen.getByRole("heading", { name: "Refine your alert" })).toBeVisible();
});

it("offers the whole estimate privately, then saves earlier answers on signup without a private rate", async () => {
  click("Continue estimate without email");
  click("Reduce paid hours");
  change("Hours on this task per day", "4");
  change("Days per week", "5");
  change("People doing it together", "1");
  click("Continue to labor costs");
  change("Labor cost per hour ($)", "25");
  click("Show my estimate");
  expect(screen.getByText("$2,167/month")).toBeVisible();
  await leave();
  expect(writes).not.toHaveBeenCalled();
  click("Notify me when it’s ready");
  await join();
  expect(writes).toHaveBeenCalledTimes(1);
  expect(body().request.details).toMatchObject({
    teamHours: 20,
    estimate: { objective: "reduce", dailyHours: 4, daysPerWeek: 5 },
  });
  expect(body().request.details.wage).toBeUndefined();
  expect(screen.getByText("Alert requested")).toBeVisible();
});

it("requires an accepted signup before asking for optional answers and allows retry without any hours", async () => {
  writes.mockResolvedValueOnce(reply(503));
  await join();
  expect(screen.getByRole("alert")).toHaveTextContent(/temporarily unavailable/);
  expect(screen.queryByText("Alert requested")).toBeNull();
  expect(screen.getByLabelText("Work email")).toHaveValue("person@fixture.example");
  expect(screen.queryByRole("group", { name: hire })).toBeNull();
  await act(async () => {
    click("Notify me when it’s ready");
  });
  expect(screen.getByRole("group", { name: hire })).toBeVisible();
  click("Continue");
  expect(screen.getByText("Finish your optional estimate")).toBeVisible();
  expect(body().request.email).toBe("person@fixture.example");
  expect(body().request.details.estimate.dailyHours).toBeUndefined();
  expect(writes.mock.calls[1][1]?.keepalive).toBe(true);
});

it("flushes each partial answer on exit and honors both granting and withdrawing wage permission", async () => {
  await join();
  click("Continue");
  click("Free time for other work");
  change("Days per week", "3");
  await leave();
  expect(writes).toHaveBeenCalledTimes(2);
  expect(writes.mock.calls[1][0]).toBe("/api/task-updates/estimate");
  expect(writes.mock.calls[1][1]?.keepalive).toBe(true);
  expect(body()).toMatchObject({ token, details: { estimate: { objective: "redeploy", daysPerWeek: 3 } } });
  expect(body().email).toBeUndefined();
  const sequence = body().sequence;
  click("Continue to labor costs");
  change("Labor cost per hour ($)", "25");
  await leave();
  expect(writes).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByLabelText(PAY_NOTICE));
  await leave();
  expect(body().details.wage).toEqual({ hourly: 25, permission: PAY_PERMISSION });
  expect(body().sequence).toBeGreaterThan(sequence);
  click("Show my estimate");
  fireEvent.click(screen.getByLabelText(PAY_NOTICE));
  await leave();
  expect(body().details.wage).toBeUndefined();
  expect(body().details.estimate.daysPerWeek).toBe(3);
});

it("reports offline changes and retries the latest answers without repeating signup", async () => {
  await join();
  click("Continue");
  writes.mockRejectedValueOnce(new Error("offline"));
  click("Add capacity without hiring");
  await leave();
  expect(screen.getByText(/Latest changes unsaved/)).toBeVisible();
  await act(async () => {
    click("Retry save");
  });
  expect(screen.getByText(/Answers saved/)).toBeVisible();
  expect(body().details.estimate.objective).toBe("capacity");
  expect(writes.mock.calls.filter(([url]) => String(url).endsWith("waitlist"))).toHaveLength(1);
  writes.mockResolvedValueOnce(reply(409));
  change("Days per week", "5");
  await leave();
  expect(screen.getByText(/can’t save more answers/)).toBeVisible();
  change("Days per week", "6");
  await leave();
  expect(body().details.estimate.daysPerWeek).toBe(5);
});

it("keeps obvious contact and pay details out of notes without blocking unrelated answers", async () => {
  await join();
  click("Continue");
  click("Skip to summary");
  fireEvent.click(screen.getByText("Job and location"));
  const notes = "What varies or slows the team down?";
  for (const text of ["Email me at staff@fixture.example", "Pay is $18 per hour", "Call 512-555-0199"]) {
    change(notes, text);
    expect(screen.getByText(/Remove contact details/)).toBeVisible();
    change("Your role", "team");
    await leave();
    expect(body().details.role).toBe("team");
    expect(body().details.notes).toBeUndefined();
  }
  change(notes, "The packages vary in size.");
  await leave();
  expect(body().details.notes).toBe("The packages vary in size.");
});
