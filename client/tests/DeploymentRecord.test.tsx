import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DeploymentRecord, type DeploymentRecordView } from "@/components/site/DeploymentRecord";
import type { FinalTerms } from "@/lib/finalTerms";
import {
  PROBLEM_KINDS, PROBLEM_NOTE_MAX, PROBLEM_REPORT_NOTE, REVIEW_COMPANY_STATEMENT, REVIEW_COMPANY_STATEMENT_VERSION, REVIEW_SITE_STATEMENT_VERSION,
  reviewSiteStatement, type Problem,
} from "@/lib/deploymentRecord";

/**
 * The deployment record on both job pages (spec 2026-12-09, "The deployment record"): where it stands, what has happened,
 * open problems, the next press, what was agreed and, at the end, how it went. Invented names only.
 */
afterEach(cleanup);

const COMPANY = "Quillfield Robotics";
const TERMS: FinalTerms = { startDate: "2026-10-01", weeks: 8, robots: { count: 2, which: "Rover Arm 2" }, work: "Move totes from the conveyor to carts.",
  successRule: "120 totes an hour across a full shift.", siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
const AGREED = { n: 1, terms: TERMS, sentAtIso: "2026-09-28T10:00:00.000Z", status: "agreed" as const, agreedAtIso: "2026-10-02T10:00:00.000Z" };
const MARKS = [
  { by: "company" as const, state: "robot_on_site" as const, atIso: "2026-10-09T00:00:00.000Z" },
  { by: "site" as const, state: "robot_working" as const, atIso: "2026-10-14T00:00:00.000Z" },
];
const OLD: DeploymentRecordView = { versions: [AGREED], marks: MARKS };

function setUp(view: DeploymentRecordView, reader: "site" | "company" = "site") {
  const pressMark = vi.fn(async (..._args: unknown[]) => null as string | null);
  const pressProblem = vi.fn(async (..._args: unknown[]) => null as string | null);
  const pressReview = vi.fn(async (..._args: unknown[]) => null as string | null);
  const result = render(<DeploymentRecord reader={reader} other={reader === "site" ? COMPANY : "the site"} view={view}
    pressMark={pressMark} pressProblem={pressProblem} pressReview={pressReview} />);
  return { pressMark, pressProblem, pressReview, container: result.container };
}

const problem = (over: Partial<Problem>): Problem => ({ id: "p1", by: "site", kind: "stopped", note: "The gripper drops wet totes.",
  atIso: "2026-11-03T10:00:00.000Z", ...over });

it("an older deployment with two marks shows the four steps, the marks, the action and the terms, and nothing else", () => {
  setUp(OLD);
  const steps = screen.getByRole("list", { name: "Where it stands" });
  expect([...steps.querySelectorAll("li > b")].map(item => item.textContent)).toEqual(["Terms agreed", "Robots on site", "Doing the job", "Stopped"]);
  expect(within(steps).getByText("by you")).toBeTruthy();
  expect(within(steps).getByText("marked by the company")).toBeTruthy();
  expect(steps.querySelector("[aria-current='step'] > b")?.textContent).toBe("Doing the job");
  const history = screen.getByRole("list", { name: "What has happened" });
  expect(within(history).getByText(/Robots on site, marked by Quillfield Robotics/)).toBeTruthy();
  expect(screen.getByRole("group", { name: `${COMPANY}'s final terms` })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Report a problem" })).toBeTruthy();
  expect(screen.queryByText("How did it end?")).toBeNull();
  expect(screen.queryByText("How did it go?")).toBeNull();
  expect(screen.queryByText("Open problems")).toBeNull();
  expect(document.body.textContent).not.toMatch(/undefined/);
});

it("the next mark is the one primary button; Report a problem is quiet", () => {
  setUp({ ...OLD, problems: [] });
  expect(screen.getByRole("button", { name: "Stopped" }).className).toContain("ms-button");
  expect(screen.getByRole("button", { name: "Robots on site" }).className).not.toContain("ms-button");
  expect(screen.getByRole("button", { name: "Report a problem" }).className).not.toContain("ms-button");
  expect(document.querySelectorAll("button.ms-button")).toHaveLength(1);
});

it("reports a problem: a kind, an optional note, and Send to the other side", async () => {
  const { pressProblem } = setUp({ ...OLD, problems: [] });
  fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
  const kinds = screen.getByRole("group", { name: "What happened? Press one." });
  expect([...kinds.querySelectorAll("button")].map(button => button.textContent)).toEqual(PROBLEM_KINDS.map(kind => kind.label));
  expect(screen.getByText(PROBLEM_REPORT_NOTE)).toBeTruthy();
  const send = screen.getByRole("button", { name: `Send to ${COMPANY}` }) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.click(within(kinds).getByRole("button", { name: "It damaged something" }));
  fireEvent.change(screen.getByLabelText(/A note/), { target: { value: "x".repeat(PROBLEM_NOTE_MAX + 1) } });
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText(/A note/), { target: { value: "A cart was dented." } });
  expect(send.disabled).toBe(false);
  // One primary button while the report is open: its Send.
  expect(document.querySelectorAll("button.ms-button")).toHaveLength(1);
  expect(send.className).toContain("ms-button");
  fireEvent.click(send);
  await waitFor(() => expect(pressProblem).toHaveBeenCalledTimes(1));
  expect(pressProblem.mock.calls[0][0]).toEqual({ action: "report", kind: "damage", note: "A cart was dented." });
});

it("the note is optional", async () => {
  const { pressProblem } = setUp({ ...OLD, problems: [] }, "company");
  fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
  fireEvent.click(screen.getByRole("button", { name: "A safety concern" }));
  fireEvent.click(screen.getByRole("button", { name: "Send to the site" }));
  await waitFor(() => expect(pressProblem).toHaveBeenCalledTimes(1));
  expect(pressProblem.mock.calls[0][0]).toEqual({ action: "report", kind: "safety" });
});

it("the reporter sees no We're on it on its own report; the other side does, once", async () => {
  const view = { ...OLD, problems: [problem({})] };
  setUp(view, "site");
  const own = screen.getByRole("region", { name: "Open problems" });
  expect(within(own).queryByRole("button", { name: "We're on it" })).toBeNull();
  expect(within(own).getByRole("button", { name: "Mark as fixed" })).toBeTruthy();
  cleanup();
  const { pressProblem } = setUp(view, "company");
  const theirs = screen.getByRole("region", { name: "Open problems" });
  fireEvent.click(within(theirs).getByRole("button", { name: "We're on it" }));
  await waitFor(() => expect(pressProblem).toHaveBeenCalledTimes(1));
  expect(pressProblem.mock.calls[0][0]).toEqual({ action: "seen", problemId: "p1" });
  cleanup();
  setUp({ ...OLD, problems: [problem({ seenAtIso: "2026-11-03T10:40:00.000Z" })] }, "company");
  expect(screen.queryByRole("button", { name: "We're on it" })).toBeNull();
  expect(within(screen.getByRole("region", { name: "Open problems" })).getByText(/said it is on it, 40 minutes later/)).toBeTruthy();
});

it("Mark as fixed sends the problem's id", async () => {
  const { pressProblem } = setUp({ ...OLD, problems: [problem({})] }, "site");
  fireEvent.click(screen.getByRole("button", { name: "Mark as fixed" }));
  await waitFor(() => expect(pressProblem).toHaveBeenCalledTimes(1));
  expect(pressProblem.mock.calls[0][0]).toEqual({ action: "fixed", problemId: "p1" });
});

it("a fixed problem leaves the alerts and stays in What has happened with marked fixed", () => {
  setUp({ ...OLD, problems: [problem({ seenAtIso: "2026-11-03T10:40:00.000Z", fixedAtIso: "2026-11-04T08:00:00.000Z", fixedBy: "site" })] }, "company");
  expect(screen.queryByRole("region", { name: "Open problems" })).toBeNull();
  const history = screen.getByRole("list", { name: "What has happened" });
  expect(within(history).getByText(/Problem reported by the site: The robot stopped/)).toBeTruthy();
  expect(within(history).getByText("“The gripper drops wet totes.”")).toBeTruthy();
  expect(within(history).getByText("You said it is on it, 40 minutes later.")).toBeTruthy();
  expect(within(history).getByText("Marked fixed by the site, 22 hours later.")).toBeTruthy();
});

it("lists marks and problems in date order", () => {
  setUp({ ...OLD, problems: [problem({ atIso: "2026-10-10T09:00:00.000Z" })] });
  const items = [...screen.getByRole("list", { name: "What has happened" }).children].map(item => item.textContent ?? "");
  expect(items[0]).toMatch(/Robots on site/);
  expect(items[1]).toMatch(/Problem reported by you/);
  expect(items[2]).toMatch(/Doing the job/);
});

it("an open review for the site sends both answers with the site's statement version, under the exact words", async () => {
  const { pressReview } = setUp({ ...OLD, showsEnding: true, problems: [], review: { open: true, answered: false } });
  const card = screen.getByRole("region", { name: "How did it go?" });
  expect(within(card).getByText(reviewSiteStatement(COMPANY))).toBeTruthy();
  const send = within(card).getByRole("button", { name: "Send" }) as HTMLButtonElement;
  // The end question is the one primary action while it is open.
  expect(document.querySelectorAll("button.ms-button")).toHaveLength(1);
  expect(send.className).toContain("ms-button");
  expect(send.disabled).toBe(true);
  fireEvent.click(within(within(card).getByRole("group", { name: "Was the success rule met?" })).getByRole("button", { name: "Partly" }));
  fireEvent.click(within(within(card).getByRole("group", { name: `Would you work with ${COMPANY} again?` })).getByRole("button", { name: "Yes" }));
  fireEvent.click(send);
  await waitFor(() => expect(pressReview).toHaveBeenCalledTimes(1));
  expect(pressReview.mock.calls[0][0]).toEqual({ successRule: "partly", again: "yes", statementVersion: REVIEW_SITE_STATEMENT_VERSION });
});

it("an open review for the company asks one question under the company's words", async () => {
  const { pressReview } = setUp({ ...OLD, showsEnding: true, problems: [], review: { open: true, answered: false } }, "company");
  const card = screen.getByRole("region", { name: "How did it go?" });
  expect(within(card).getByText(REVIEW_COMPANY_STATEMENT)).toBeTruthy();
  expect(within(card).queryByText("Was the success rule met?")).toBeNull();
  fireEvent.click(within(within(card).getByRole("group", { name: "Would you work with this site again?" })).getByRole("button", { name: "No" }));
  fireEvent.click(within(card).getByRole("button", { name: "Send" }));
  await waitFor(() => expect(pressReview).toHaveBeenCalledTimes(1));
  expect(pressReview.mock.calls[0][0]).toEqual({ again: "no", statementVersion: REVIEW_COMPANY_STATEMENT_VERSION });
});

it("an answered review says when, with no buttons", () => {
  setUp({ ...OLD, showsEnding: true, problems: [], review: { open: true, answered: true, answeredAtIso: "2026-12-01T12:00:00.000Z", siteSuccessRule: "yes" } });
  const card = screen.getByRole("region", { name: "How did it go?" });
  expect(within(card).getByText("You answered on Dec 1, 2026.")).toBeTruthy();
  expect(within(card).queryAllByRole("button")).toHaveLength(0);
  // The site's own answer is not read back to it as "the site said".
  expect(within(card).queryByText(/The site said/)).toBeNull();
});

it("the company sees the site's success-rule answer only when the view carries it", () => {
  setUp({ ...OLD, showsEnding: true, problems: [], review: { open: true, answered: true, answeredAtIso: "2026-12-01T12:00:00.000Z" } }, "company");
  expect(screen.queryByText(/The site said the success rule was met/)).toBeNull();
  cleanup();
  setUp({ ...OLD, showsEnding: true, problems: [], review: { open: true, answered: true, answeredAtIso: "2026-12-01T12:00:00.000Z", siteSuccessRule: "partly" } }, "company");
  expect(screen.getByText("The site said the success rule was met: Partly.")).toBeTruthy();
});

it("a stopped-early deployment shows its chip and what each side recorded", () => {
  setUp({ ...OLD, showsEnding: true, problems: [], marks: [...MARKS,
    { by: "site", state: "robot_stopped", atIso: "2026-11-20T00:00:00.000Z", ending: "early", stoppedReason: "broke_down" },
    { by: "company", state: "robot_stopped", atIso: "2026-11-21T00:00:00.000Z", ending: "early", stoppedReason: "needs_changed" }] });
  const steps = screen.getByRole("list", { name: "Where it stands" });
  expect(steps.querySelector("[aria-current='step'] > b")?.textContent).toBe("Stopped");
  expect(screen.getByText("Stopped early", { selector: ".rb-status" })).toBeTruthy();
  expect(screen.getByText("The site recorded: It broke down too often.")).toBeTruthy();
  expect(screen.getByText("The company recorded: The job or the site's needs changed.")).toBeTruthy();
});

it("reads only the current stop: a stop before a resume adds no line", () => {
  // The site stopped early with a reason, the company marked Doing the job again, then stopped: It ran its agreed length.
  const marks = [...MARKS,
    { by: "site" as const, state: "robot_stopped" as const, atIso: "2026-11-01T00:00:00.000Z", ending: "early" as const, stoppedReason: "broke_down" },
    { by: "company" as const, state: "robot_working" as const, atIso: "2026-11-03T00:00:00.000Z" },
    { by: "company" as const, state: "robot_stopped" as const, atIso: "2026-11-10T00:00:00.000Z", ending: "agreed_length" as const }];
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    // Before the agreed end (2026-11-26): Stopped, with the company's line only.
    vi.setSystemTime(new Date("2026-11-15T00:00:00.000Z"));
    const { container } = setUp({ ...OLD, showsEnding: true, problems: [], marks });
    expect([...container.querySelectorAll(".rb-recorded li")].map(line => line.textContent))
      .toEqual(["The company recorded: It ran its agreed length."]);
    expect(document.body.textContent).not.toContain("It broke down too often");
    cleanup();
    // After the agreed end: Finished as agreed.
    vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
    const after = setUp({ ...OLD, showsEnding: true, problems: [], marks });
    expect(after.container.querySelector(".rb-reading")?.textContent).toContain("Finished as agreed");
    expect(after.container.querySelector(".rb-recorded")).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("says no pilot and no dollar sign, on either side", () => {
  for (const reader of ["site", "company"] as const) {
    setUp({ ...OLD, showsEnding: true, review: { open: true, answered: false },
      problems: [problem({}), problem({ id: "p2", by: "company", kind: "other", fixedAtIso: "2026-11-05T00:00:00.000Z", fixedBy: "company" })] }, reader);
    fireEvent.click(screen.getByRole("button", { name: "Report a problem" }));
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/pilot/i);
    // Nothing the record adds carries an amount (the terms sheet is FinalTermsFacts, as today).
    expect(text).not.toContain("$");
    cleanup();
  }
});

/**
 * "Set up your station" (owner, 2026-12-20): the company's side only, above the shift summaries. Open until the robot is
 * doing the job, folded while it works, gone once it has stopped. It holds the one sentence a company says to its own AI
 * agent, and the guide for someone who has never used one.
 */
const STATION_SENTENCE = "Get the Fullshift Station folder from https://github.com/ognjhunt/fullshift-station, read its AGENTS.md, "
  + "and walk me through setting up my station.";
const TERMS_ONLY: DeploymentRecordView = { versions: [AGREED], marks: [] };
const stationFold = () => screen.getByText("Set up your station").closest("details")!;

it("a company with agreed terms reads how to set up its station, open, with the sentence for its own AI agent", () => {
  setUp(TERMS_ONLY, "company");
  const fold = stationFold();
  expect(fold.open).toBe(true);
  expect(within(fold).getByText(`“${STATION_SENTENCE}”`)).toBeTruthy();
  expect(within(fold).getByRole("link", { name: "Fullshift Station folder" }).getAttribute("href")).toBe("https://github.com/ognjhunt/fullshift-station");
  expect(within(fold).getByRole("link", { name: "Start here" }).getAttribute("href"))
    .toBe("https://github.com/ognjhunt/fullshift-station/blob/main/START-HERE.md");
  // It checks; it does not drive the robot. Said on the page, so nobody expects the folder to run the job.
  expect(fold.textContent).toContain("It does not teach or drive your robot.");
  // Still one primary button on the screen: the next mark.
  expect(document.querySelectorAll("button.ms-button")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Robots on site" }).className).toContain("ms-button");
  expect(document.body.textContent).not.toMatch(/undefined/);
});

it("keeps the station set-up open with the robots on site, folds it while the robot does the job, and drops it once stopped", () => {
  setUp({ versions: [AGREED], marks: MARKS.slice(0, 1) }, "company");
  expect(stationFold().open).toBe(true);
  cleanup();
  setUp(OLD, "company");
  expect(stationFold().open).toBe(false);
  cleanup();
  setUp({ versions: [AGREED], marks: [...MARKS,
    { by: "company" as const, state: "robot_stopped" as const, atIso: "2026-11-10T00:00:00.000Z", ending: "agreed_length" as const }] }, "company");
  expect(screen.queryByText("Set up your station")).toBeNull();
});

it("never shows the station set-up on the site's side", () => {
  setUp(TERMS_ONLY);
  expect(screen.queryByText("Set up your station")).toBeNull();
  expect(document.body.textContent).not.toContain("Fullshift Station folder");
});

it("copies the sentence for the agent, and says to select it when the browser refuses", async () => {
  const writeText = vi.fn(async (_text: string) => undefined);
  const before = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    setUp(TERMS_ONLY, "company");
    const copy = within(stationFold()).getByRole("button", { name: "Copy the sentence" });
    expect(copy.className).not.toContain("ms-button");
    fireEvent.click(copy);
    expect(await within(stationFold()).findByText("Copied.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(STATION_SENTENCE);
    writeText.mockRejectedValueOnce(new Error("refused"));
    fireEvent.click(copy);
    expect(await within(stationFold()).findByText("Select the sentence and copy it.")).toBeTruthy();
  } finally {
    if (before) Object.defineProperty(navigator, "clipboard", before);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  }
});
