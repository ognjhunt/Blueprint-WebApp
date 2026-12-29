import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ManageUpdates } from "@/components/site/ManageUpdates";
import { savedCondition } from "@/lib/matchDetails";

vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (headers: object) => headers }));
vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "csrf" }),
}));

const token = "a".repeat(40) + "." + "b".repeat(64);
const saved = { kind: "palletizing", task: "Stack sealed cases.\nNights only.", state: "TX",
  criterion: { barrier: "pace", minimum: { value: 200, unit: "good_units_hour" } }, verified: true, until: Date.UTC(2027, 11, 17, 12) };
let calls: [string, unknown][];
let answer: (path: string) => Response;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  calls = [];
  window.history.replaceState(null, "", "/post#stop-updates");
  answer = path => path.endsWith("/saved") ? json(saved) : json({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    calls.push([input, JSON.parse(String(init?.body))]);
    expect(init?.referrerPolicy).toBe("no-referrer");
    return answer(input);
  }));
});
afterEach(() => vi.unstubAllGlobals());

function enter(code: string) {
  fireEvent.change(screen.getByLabelText("Stop code from your email"), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Show my saved request" }));
}

it("shows the saved request first, then deletes it only on the press, keeping the code out of the address", async () => {
  render(<ManageUpdates />);
  expect(screen.getByRole("heading", { level: 1, name: "Your saved request" })).toBeInTheDocument();
  enter(token);
  expect(await screen.findByText(/Stack sealed cases/)).toBeInTheDocument();
  expect(screen.getByText("Where · Texas")).toBeInTheDocument();
  expect(screen.getByText("At least 200 good units an hour")).toBeInTheDocument();
  expect(screen.getByText("Saved until December 17, 2027")).toBeInTheDocument();
  expect(screen.getByText(
    "A review link in one of our emails works for seven days. After that, check your job again. Your saved request stays until you delete it.",
  )).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Keep my request" })).toHaveAttribute("href", "/post");
  expect(calls).toEqual([["/api/task-updates/saved", { token }]]);
  fireEvent.click(screen.getByRole("button", { name: "Stop updates and delete my request" }));
  expect(await screen.findByText("Updates stopped and request deleted.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Check a job" })).toHaveAttribute("href", "/post");
  expect(calls).toEqual([["/api/task-updates/saved", { token }], ["/api/task-updates/stop", { token }]]);
  expect(window.location.href).not.toContain(token);
});

it("says to check the code when it does not match, and deletes nothing", async () => {
  answer = () => json(null, 404);
  render(<ManageUpdates />);
  enter(token);
  expect(await screen.findByText("Check the stop code in your email.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Stop updates and delete my request" })).toBeNull();
  expect(calls.map(([path]) => path)).toEqual(["/api/task-updates/saved"]);
});

it("says when a request is not verified yet, and words a ceiling with the money formatter", async () => {
  answer = path => path.endsWith("/saved") ? json({ kind: "palletizing", task: "Stack sealed cases.", verified: false }) : json({ ok: true });
  render(<ManageUpdates />);
  enter(token);
  expect(await screen.findByText("Not verified yet")).toBeInTheDocument();
  expect(screen.queryByText(/^Where/)).toBeNull();
  expect(savedCondition({ barrier: "price", maximum: { value: 0.55, unit: "usd_item" } })).toBe("Lower price · up to $0.55 a completed item");
  expect(savedCondition({ barrier: "price", maximum: { value: 19, unit: "usd_robot_hour" } })).toBe("Lower price · up to $19 a robot-hour");
  expect(savedCondition({ barrier: "step", step: "Seal the mailer" })).toBe("Proof it handles this step · Seal the mailer");
});

it("keeps every limit visible without rounding a service or setup ceiling", () => {
  expect(savedCondition({ barrier: "price", maximum: { value: 19.75, unit: "usd_robot_hour" },
    minimum: { value: 120, unit: "good_units_hour" }, setupMaximum: 9750.5 }))
    .toBe("Lower price · up to $19.75 a robot-hour · At least 120 good units an hour · Setup up to $9,750.50");
  expect(savedCondition({ barrier: "price", maximum: { value: 0.0055, unit: "usd_item" } }))
    .toBe("Lower price · up to $0.0055 a completed item");
  expect(savedCondition({ barrier: "price", setupMaximum: 8000 })).toBe("Setup up to $8,000");
});

it("says plainly when what was saved cannot be opened, and still offers to delete it", async () => {
  answer = path => path.endsWith("/saved") ? json({ unreadable: true, verified: true }) : json({ ok: true });
  render(<ManageUpdates />);
  enter(token);
  expect(await screen.findByText("We can’t open what you saved right now. You can still stop updates and delete it.")).toBeInTheDocument();
  expect(screen.queryByText("Not verified yet")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Stop updates and delete my request" }));
  expect(await screen.findByText("Updates stopped and request deleted.")).toBeInTheDocument();
});

it("shows the saved city alongside the state and the optional role in matching details", async () => {
  answer = () => json({ ...saved, city: "Fort Worth", details: { role: "team" } });
  render(<ManageUpdates />);
  enter(token);
  expect(await screen.findByText("Where · Fort Worth, Texas")).toBeInTheDocument();
  expect(screen.getByText("Role at the site · I do this work on the team")).toBeInTheDocument();
  expect(window.location.href).not.toContain("Fort");
});

it("shows waitlist expiry and stop controls without revealing job details", async () => {
  answer = path => path.endsWith("/saved")
    ? json({ ...saved, waitlisted: true, verified: false, roundup: "robotics-monthly", city: "Fort Worth", details: { role: "team" } })
    : json({ ok: true });
  render(<ManageUpdates />);
  enter(token);
  expect(await screen.findByText("Saved until December 17, 2027")).toBeInTheDocument();
  expect(screen.queryByText(/Stack sealed cases|Where ·|200 good units|Not verified yet|review link/)).toBeNull();
  expect(screen.queryByText("Matching details")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Stop the monthly roundup" }));
  expect(await screen.findByText("Monthly roundup stopped for this email. Job alerts are still on.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Stop updates and delete my request" }));
  expect(await screen.findByText("Updates stopped and request deleted.")).toBeInTheDocument();
  expect(calls).toEqual([["/api/task-updates/saved", { token }], ["/api/task-updates/stop-roundup", { token }], ["/api/task-updates/stop", { token }]]);
});

it("requests an edit link to the original address without displaying the address", async () => {
  answer = path => path.endsWith("/saved")
    ? json({ waitlisted: true, verified: false, until: saved.until })
    : json({ ok: true }, 202);
  render(<ManageUpdates />);
  enter(token);
  fireEvent.click(await screen.findByRole("button", { name: "Email me a new edit link" }));
  expect(await screen.findByRole("status")).toHaveTextContent("It expires in 24 hours.");
  expect(calls).toEqual([["/api/task-updates/saved", { token }], ["/api/task-updates/manage-link", { token }]]);
  expect(screen.getByRole("button", { name: "Stop updates and delete my request" })).toBeEnabled();
  expect(window.location.href).not.toContain(token);
});
