import { existsSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SetupVideo } from "@/components/site/SetupVideo";
import { TaskUpdates } from "@/components/site/TaskUpdates";
import type { UpdateTask } from "@/lib/taskUpdates";
import { currentSetups, deployableSetups, passingTests, setupForJob, type DeployableSetup } from "@/data/deployableSetups";

const now = Date.parse("2026-12-29");
const setup: DeployableSetup = {
  id: "setup-fixture", scope: "Stack loose bowls of one size on a table", title: "Stacking bowls",
  tests: [
    { by: "Bench One", href: "https://one.example/runs", right: 20, tries: 20, unitsPerHour: 90.7, clip: "https://one.example/run.mp4", poster: "/one.webp",
      clipPermission: "https://one.example/licence", checked: "2026-12-20" },
    { by: "Bench Two", href: "https://two.example/runs", right: 58, tries: 60, unitsPerHour: 60, clip: "https://two.example/run.mp4", poster: "/two.webp",
      clipPermission: "Email of 2026-12-22", checked: "2026-12-22" },
  ],
  equipment: [{ name: "Example robot arm", count: 2 }, { name: "Overhead camera" }],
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
  it("keeps exactly 95%", () => expect(currentSetups(now, [withTest({ right: 19 })])).toHaveLength(1));
  // Every real entry, on the day it was checked: a listed setup that fails the bar would be a promise we cannot keep.
  it("is met by everything on the real list", () => {
    for (const real of deployableSetups) {
      const checked = Math.max(...real.tests.map(test => Date.parse(test.checked)));
      expect(passingTests(real, checked), real.id).toHaveLength(real.tests.length);
      expect(real.equipment.length, real.id).toBeGreaterThan(0);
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

it("shows the clips with their source, then the equipment", () => {
  const { container } = render(<SetupVideo match={setupForJob(yes, null, now, [setup])!} />);
  const videos = [...container.querySelectorAll("video")];
  expect(videos.map(v => v.getAttribute("src"))).toEqual(setup.tests.map(test => test.clip));
  for (const video of videos) {
    expect(video).toHaveAttribute("preload", "none");
    expect(video.getAttribute("poster")).toMatch(/^\//);
    expect(video).not.toHaveAttribute("autoplay");
  }
  expect(screen.getByText(/Bench One tested this setup\. It got 20 of 20 right, at about 90 an hour\. This isn’t your site\./)).toBeVisible();
  expect(screen.getAllByRole("link", { name: /See the test/ })[1]).toHaveAttribute("href", setup.tests[1].href);
  const section = screen.getByRole("region", { name: "Want this setup?" });
  expect(within(section).getAllByRole("listitem").map(li => li.textContent)).toEqual(["2 × Example robot arm", "Overhead camera"]);
});

it("asks about the setup and stops saying we are still looking for a match", () => {
  const task = { kind: "other", task: "Stack the bowls", source: "typed" } as unknown as UpdateTask;
  const { container } = render(<TaskUpdates compact setup={setup.id} task={task} initialState="TX" watch={{} as never} />);
  expect(screen.getByRole("heading", { name: "Talk to us about it" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Ask about this setup" })).toBeVisible();
  expect(container).toHaveTextContent("we’ll write to you about this setup");
  expect(container).not.toHaveTextContent(/No match on Fullshift yet|Be among the first|Notify me when|Improve your match|before there’s a match|On-site trial/);
  // The notice of what is saved and who may write stays with the press.
  expect(container).toHaveTextContent("When you sign up, Fullshift staff can review this request and email you");
});
