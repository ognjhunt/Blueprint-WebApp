import { existsSync } from "node:fs";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SetupVideo } from "@/components/site/SetupVideo";
import { TaskUpdates } from "@/components/site/TaskUpdates";
import type { UpdateTask } from "@/lib/taskUpdates";
import { equipmentEvidenceFor, installationFor, currentSetups, deployableSetups, passingTests, setupForJob, type DeployableSetup } from "@/data/deployableSetups";

const now = Date.parse("2026-12-29");
const setup: DeployableSetup = {
  id: "setup-fixture", scope: "Stack loose bowls of one size on a table", title: "Stacking bowls",
  tests: [
    { by: "Bench One", href: "https://one.example/runs", right: 20, tries: 20, unitsPerHour: 90.7, clip: "https://one.example/run.mp4", poster: "/one.webp",
      clipPermission: "https://one.example/licence", checked: "2026-12-20" },
    { by: "Bench Two", href: "https://two.example/runs", right: 58, tries: 60, unitsPerHour: 60, clip: "https://two.example/run.mp4", poster: "/two.webp",
      clipPermission: "Email of 2026-12-22", checked: "2026-12-22" },
  ],
  equipment: [
    { name: "Example robot arm", count: 2, href: "https://arms.example/arm", listUsd: 1000, seen: "2026-12-22", note: "Ships in a week." },
    { name: "Overhead camera", href: "https://cameras.example/one", listUsd: 99.5, seen: "2026-12-20" },
    { name: "Clear box", part: "guard", href: "https://guards.example/box", listUsd: 700.5, seen: "2026-12-22" },
    { name: "Gripper", part: "spare", href: "https://arms.example/gripper", listUsd: 200, seen: "2026-12-22" },
  ],
  cleared: "2026-12-22",
};
const yes = { verdict: "likely", demoId: setup.id };
const first = setup.tests[0];
const withTest = (change: Partial<typeof first>) => ({ ...setup, tests: [{ ...first, ...change }] });

describe("the owner's bar", () => {
  it.each<[string, DeployableSetup]>([
    ["under 95% right", withTest({ right: 18 })],
    ["private checks that were never made", { ...setup, cleared: "" }],
    ["private checks older than 180 days", { ...setup, cleared: "2026-06-01" }],
    ["a clip we have no permission to show", withTest({ clipPermission: "" })],
    ["a result nobody has rechecked in 180 days", withTest({ checked: "2026-06-01" })],
    ["no tries", withTest({ right: 0, tries: 0 })],
  ])("leaves out %s", (_reason, candidate) => {
    expect(currentSetups(now, [candidate])).toEqual([]);
    expect(setupForJob(yes, 10, now, [candidate])).toBeNull();
  });
  it("requests the exact tray kit without granting physical qualification", () => {
    const kit = installationFor(deployableSetups[0]);
    expect(kit?.requested.cameras).toEqual({ above: "D435", wrist: "D405", wrist2: "D405" });
    expect(kit?.observed).toBeNull();
    expect(kit?.tested).toEqual([]);
    expect(installationFor(setup)).toBeNull();
  });
  it("keeps feedback, simulation and installed evidence separate across arms", () => {
    expect(equipmentEvidenceFor("ur10e")?.profile).toMatchObject({ feedback: true, simulation: false });
    expect(equipmentEvidenceFor("two-arx")?.profile).toMatchObject({ feedback: false, simulation: true });
    expect(equipmentEvidenceFor("openyam")?.profile.driver).toBe("anvil");
    expect(equipmentEvidenceFor("xarm6")?.tested).toEqual([]);
    expect(equipmentEvidenceFor("constructor")).toBeNull();
  });
  it("keeps exactly 95%", () => expect(currentSetups(now, [withTest({ right: 19 })])).toHaveLength(1));
  // Every real entry, on the day it was checked: a listed setup that fails the bar would be a promise we cannot keep.
  it("is met by everything on the real list", () => {
    for (const real of deployableSetups) {
      const checked = Math.max(...real.tests.map(test => Date.parse(test.checked)));
      expect(passingTests(real, checked), real.id).toHaveLength(real.tests.length);
      // The arms are never listed without one way to keep people away from them, and no amount is older than the setup's own last check.
      for (const part of [undefined, "guard", "spare"]) expect(real.equipment.some(item => item.part === part), `${real.id} ${part}`).toBe(true);
      for (const { name, listUsd, seen, href } of real.equipment) {
        expect(listUsd, name).toBeGreaterThan(0);
        expect(seen >= real.cleared && Date.parse(seen) <= checked, name).toBe(true);
        expect(href, name).toMatch(/^https:\/\//);
      }
      expect(Object.keys(real).sort(), real.id).toEqual(["cleared", "equipment", "id", "scope", "tests", "title"]);
      for (const { clip, poster } of real.tests) for (const file of [clip, poster].filter(path => path.startsWith("/")))
        expect(existsSync("client/public" + file), file).toBe(true);
    }
    expect(new Set(deployableSetups.map(s => s.id)).size).toBe(deployableSetups.length);
  });
});

describe("when it is shown", () => {
  it("needs a yes for that very setup", () => {
    expect(setupForJob(yes, null, now, [setup])?.tests).toHaveLength(2);
    for (const review of [null, { ...yes, verdict: "partial" }, { ...yes, uncertain: true }, { ...yes, demoId: "cassie" }])
      expect(setupForJob(review, null, now, [setup])).toBeNull();
  });
  it("needs the speed of the job", () => {
    expect(setupForJob(yes, 75, now, [setup])?.tests.map(test => test.by)).toEqual(["Bench One"]);
    expect(setupForJob(yes, 200, now, [setup])).toBeNull();
  });
});

it("shows the clips with their source, then what to buy", () => {
  const { container } = render(<SetupVideo match={setupForJob(yes, null, now, [setup])!} />);
  const videos = [...container.querySelectorAll("video")];
  expect(videos.map(v => v.getAttribute("src"))).toEqual(setup.tests.map(test => test.clip));
  for (const video of videos) {
    expect(video).toHaveAttribute("preload", "none");
    expect(video.getAttribute("poster")).toMatch(/^\//);
    expect(video).not.toHaveAttribute("autoplay");
  }
  expect(screen.getByText("20 of 20 successful attempts")).toBeVisible();
  expect(screen.getByText("~90.7")).toBeVisible();
  expect(screen.getAllByText("Not given")).toHaveLength(4);
  expect(screen.queryByText("Target met")).toBeNull();
  expect(screen.getByText("2 × Example robot arm")).not.toBeVisible();
  fireEvent.click(screen.getByText("Equipment and technical details"));
  screen.getAllByText(/items$/).forEach(label => fireEvent.click(label.closest("summary")!));
  expect(screen.getAllByRole("link", { name: /See the test/ })[1]).toHaveAttribute("href", setup.tests[1].href);
  const items = (name: string) => within(screen.getByRole("list", { name })).getAllByRole("listitem").map(li => li.textContent);
  expect(items("The equipment in the video")).toEqual(["2 × Example robot arm$2,000$1,000 each. Ships in a week.", "Overhead camera$99.50"]);
  expect(items("A clear box you could use, with its lock and buttons")).toEqual(["Clear box$700.50"]);
  expect(items("Spare parts, so one broken piece doesn’t stop the work")).toEqual(["Gripper$200"]);
  expect(screen.getByRole("link", { name: "2 × Example robot arm" })).toHaveAttribute("href", "https://arms.example/arm");
});

// Cutting the power makes the arms fall, so an opened door must never be sold as what makes them safe (owner, 2026-12-29).
// The box is a link and a suggestion. The visitor buys it, or uses something else (owner, 2026-12-29).
it("says plainly that people are kept away, that the box is only one way, and how long the arms should run", () => {
  const { container } = render(<SetupVideo match={setupForJob({ ...yes, demoId: "setup-clear-table-to-tray" }, 75, now)!} />);
  expect(container).toHaveTextContent("Nobody should be able to reach the arms while they move, and they fall when their power is cut.");
  expect(container).toHaveTextContent("Fullshift coordinates a site assessment and safety planning with qualified professionals");
  expect(container).toHaveTextContent("One option to evaluate");
  expect(container).not.toHaveTextContent("How you keep people away is up to you");
  expect(container).toHaveTextContent("Plan for up to four hours a day with light items, about half a pound each. That’s our own starting limit. The maker warns against heavy daily use of these arms.");
  expect(container.textContent + JSON.stringify(deployableSetups)).not.toMatch(/safe to touch|collaborative|certified|YAM Box|ABC Box/i);
});

it("adds up the sellers' amounts, dates them by the oldest one and takes no order", () => {
  const { container } = render(<SetupVideo match={setupForJob(yes, null, now, [setup])!} />);
  expect(container).toHaveTextContent("Total with this box and the spare parts $3,000");
  expect(container).toHaveTextContent("Spread over 36 months, that’s about $83 a month before interest.");
  expect(container).not.toHaveTextContent("A computer and camera stand still need prices");
  expect(container).toHaveTextContent("The amounts in the list are the sellers’ own, seen on December 20, 2026. They can change.");
  expect(container).toHaveTextContent("For equipment, you pay the suppliers directly. Fullshift bills its service separately.");
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("spinbutton")).toBeNull();
});

it("shows the agreed managed rate once per station, separately from equipment, with no payment step", () => {
  const match = setupForJob({ ...yes, demoId: "setup-clear-table-to-tray" }, 75, now)!;
  render(<SetupVideo match={match} compare={() => null} />);
  const service = screen.getByRole("region", { name: "You own the robot. We manage it." });
  expect(service).toHaveTextContent("We run the AI, analyze output and errors, and alert your team to problems.");
  expect(service).toHaveTextContent("we coordinate with a technician.");
  expect(service).toHaveTextContent("$3 per active hour for AI, plus $100–$500 a month for management.");
  expect(service).toHaveTextContent("One rate covers the whole station, even with two arms. No hourly charge while it waits.");
  expect(service.querySelector("form, button, input")).toBeNull();
});

it("asks about the setup and stops saying we are still looking for a match", () => {
  const task = { kind: "other", task: "Stack the bowls", source: "typed" } as unknown as UpdateTask;
  const { container } = render(<TaskUpdates compact setup={setup.id} task={task} initialState="TX" watch={{} as never} />);
  expect(screen.getByRole("heading", { name: "Get your personalized deployment plan" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Request a deployment review" })).toBeVisible();
  expect(container).toHaveTextContent("number of stations, installed cost and payback");
  expect(container).not.toHaveTextContent(/No match on Fullshift yet|Be among the first|Notify me when|Add job details|before there’s a match|On-site trial/);
  // The notice of what is saved and who may write stays with the press.
  expect(container).toHaveTextContent("When you sign up, Fullshift staff can review this request and email you");
});
