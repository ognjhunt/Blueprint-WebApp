import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { RobotReviews } from "@/components/admin/RobotReviews";
import { FIRST_ROBOT_VERSION, type ReviewItem } from "@/lib/firstRobot";

const { post } = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/components/admin/useStaffRecords", () => ({ useStaffRecords: () => post }));
afterEach(() => {
  cleanup();
  post.mockReset();
});

function item(id: string, stage: ReviewItem["stage"]): ReviewItem {
  const waiting = stage === "watch" || stage === "paused" || stage === "notified";
  return {
    id: id.repeat(40),
    revision: 123,
    at: 123,
    business: "contact-" + id,
    stage,
    ready: stage === "review" || stage === "watch",
    outcome: "matched",
    request: {
      task: "Task " + id,
      kind: "other",
      source: "self",
      firstRobot: true,
      payment: "buy",
      consent: FIRST_ROBOT_VERSION,
      intent: waiting ? "watch" : "review",
      email: id + "@example.org",
      work: {
        task: "tray",
        item: "bag",
        feed: "separate",
        variation: ["pose"],
        finish: ["up", "single"],
        unit: "tray",
        units: 600,
        windowHours: 8,
        minimumSuccess: 98,
      },
    },
  };
}
const row = (id: string) => {
  const panel = screen.getByText("Task " + id).closest("details")!;
  if (!panel.open) fireEvent.click(panel.querySelector("summary")!);
  return within(panel);
};
const decisions = () => post.mock.calls.filter(([action]) => action === "robot-decision").map(([, body]) => body);

describe("one-operator deployment reviews", () => {
  it("does not report zero demand when a review page is unavailable", async () => {
    post.mockResolvedValueOnce({ items: [item("a", "review")], cursor: "next" })
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce({ items: [] });
    render(<RobotReviews />);
    await screen.findByText("Private reviews unavailable. Try again.");
    expect(screen.queryByText(/qualified businesses requesting reviews/)).toBeNull();
    expect(screen.queryByText("Task a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Recheck setups" }));
    await screen.findByText("0 qualified businesses requesting reviews");
  });

  it("counts distinct confirmed businesses across pages, distinguishes alerts and releases just the selected review", async () => {
    const linked = { ...item("a", "transferred"), confirmedBusiness: "one-company" };
    const review = item("b", "review");
    post.mockImplementation(async (action, body) => {
      if (action === "robot-decision") return { ok: true };
      if (body.cursor)
        return { items: [{ ...item("c", "transferred"), confirmedBusiness: "one-company" }, item("d", "watch")] };
      return { items: [linked, review, item("e", "paused")], cursor: "second", pendingStops: true };
    });
    render(<RobotReviews />);
    await screen.findByText(/1 qualified business requesting reviews/);
    expect(screen.getByText(/1 newly eligible alert/)).toHaveTextContent(/3 eligible contacts/);
    expect(screen.getByText(/waiting for Office to confirm removal/)).toBeVisible();
    expect(screen.queryByText(/d@example\.org/)).toBeNull();
    expect(post).toHaveBeenCalledWith("robot-reviews", { cursor: "second" });
    const b = row("b"),
      d = row("d");
    const transfer = b.getByRole("button", { name: "Send reviewed job to Office" });
    expect(transfer).toBeDisabled();
    expect(d.queryByRole("button", { name: /to Office/ })).toBeNull();
    fireEvent.click(d.getByRole("checkbox"));
    expect(d.getByRole("button", { name: "Send one setup alert" })).toBeEnabled();
    fireEvent.click(b.getByRole("checkbox"));
    expect(d.getByRole("button", { name: "Send one setup alert" })).toBeDisabled();
    expect(decisions()).toEqual([]);
    fireEvent.change(b.getByRole("combobox"), { target: { value: "new" } });
    fireEvent.click(transfer);
    await screen.findByText("Office received the private review.");
    expect(decisions()).toEqual([
      { op: "transfer", id: review.id, revision: review.revision, business: "new", reviewed: true },
    ]);
    expect(JSON.stringify(decisions())).not.toMatch(/@|Task b/);
  });
  it("withholds contact, action and approval when a setup alert goes stale on refresh", async () => {
    const watch = item("a", "watch");
    post
      .mockResolvedValueOnce({ items: [watch] })
      .mockResolvedValueOnce({ items: [{ ...watch, outcome: "pace", ready: false }] });
    render(<RobotReviews />);
    await screen.findByText("Task a");
    fireEvent.click(row("a").getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Recheck setups" }));
    await screen.findByText("No matching requests.");
    fireEvent.change(screen.getByRole("combobox", { name: "Review filter" }), { target: { value: "watch" } });
    expect(row("a").queryByRole("button")).toBeNull();
    expect(screen.queryByText(/a@example\.org/)).toBeNull();
    expect(decisions()).toEqual([]);
  });
  it("an uncertain alert delivery stays on hold after an explicit operator decision", async () => {
    const watch = item("d", "watch");
    post
      .mockResolvedValueOnce({ items: [watch] })
      .mockRejectedValueOnce(new Error("uncertain"))
      .mockResolvedValueOnce({ items: [item("d", "paused")] });
    render(<RobotReviews />);
    await screen.findByText("Task d");
    const panel = row("d");
    fireEvent.click(panel.getByRole("checkbox"));
    fireEvent.click(panel.getByRole("button", { name: "Send one setup alert" }));
    await screen.findByText(/Action unconfirmed/);
    expect(row("d").queryByRole("button")).toBeNull();
    expect(decisions()).toEqual([{ op: "notify", id: watch.id, revision: watch.revision, reviewed: true }]);
  });
});
