// What we can put to work today (owner, 2026-12-29): one task, with the whole setup that a public benchmark filmed
// and scored doing it. A setup is listed only when it clears the owner's bar, and the check answers "yes" with its
// video. The model reads the id and the scope alone. This file reaches the browser: which AI moves the arms, what it
// costs us and its terms stay in the private list, and `cleared` is the day that part of the bar was last met.
export type DeployableSetup = {
  id: `setup-${string}`;
  /** The work it was tested on, in plain words. This is what a job is compared with. */
  scope: string;
  /** Names the clip: "Stacking bowls". */
  title: string;
  /** One entry per benchmark that filmed this same setup at this task. */
  tests: readonly {
    by: string;
    /** The page a visitor can open to see the result. */
    href: `https://${string}`;
    right: number;
    tries: number;
    /** Good units an hour from one start to the next, so with misses and with putting the next one ready. */
    unitsPerHour: number;
    /** An unedited run from the tries counted above. */
    clip: `https://${string}` | `/${string}`;
    /** A still from the clip, on our own site, so the page asks the publisher for nothing until play is pressed. */
    poster: `/${string}`;
    /** Where the right to show the clip and its still is written: a licence page, or a dated permission. */
    clipPermission: string;
    checked: string;
  }[];
  /** Only what is in the clip, by a name the visitor could search for. */
  equipment: readonly { name: string; count?: number }[];
  /** The day the private part of the bar was met: the AI's cost, its paid use, and the arms on sale. */
  cleared: string;
};

export const deployableSetups: readonly DeployableSetup[] = [
  {
    id: "setup-clear-table-to-tray",
    scope: "Pick up a few loose, light items from a table, such as cutlery, a small lid and a paper cup, and put them on a tray",
    title: "Clearing a table onto a tray",
    tests: [{
      by: "RoboColosseum",
      href: "https://huggingface.co/datasets/RoboColosseum/RoboColosseum-25K/tree/main/fine-tune/bimanual-yam-tray-pi05-evals",
      // Their file says 25. The video of try 4 ends with the cup still on the table.
      // A try took 18.6 seconds. From one start to the next it was 37, as a person laid the table again.
      right: 24, tries: 25, unitsPerHour: 93,
      clip: "/setups/tray.mp4", poster: "/setups/tray.webp",
      clipPermission: "Apache License 2.0, client/public/licenses/setups/README.txt",
      checked: "2026-12-29",
    }],
    equipment: [
      { name: "I2RT YAM robot arm with gripper", count: 2 },
      { name: "Intel RealSense D435 camera, above the table" },
      { name: "Intel RealSense D405 camera, one on each wrist", count: 2 },
    ],
    cleared: "2026-12-29",
  },
];

const DAY = 86_400_000;
const fresh = (checked: string, now: number) => {
  const age = now - Date.parse(checked);
  return age >= 0 && age <= 180 * DAY;
};

/** The part of the bar a visitor can check: 95% right at that task, in a result and with private checks under 180 days old. */
export const passingTests = (setup: DeployableSetup, now = Date.now()) =>
  fresh(setup.cleared, now)
    ? setup.tests.filter(test => test.tries > 0 && test.right / test.tries >= 0.95 && test.clipPermission && fresh(test.checked, now))
    : [];

export const currentSetups = (now = Date.now(), all = deployableSetups) => all.filter(setup => passingTests(setup, now).length > 0);

/** The setup to show with a "yes". The bar's last part, speed, is the visitor's: a setup slower than the job is no yes. */
export function setupForJob(review: { verdict?: string; demoId?: string; uncertain?: boolean } | null | undefined,
  neededPerHour?: number | null, now = Date.now(), all = deployableSetups) {
  if (!review || review.uncertain || review.verdict !== "likely") return null;
  const setup = currentSetups(now, all).find(s => s.id === review.demoId);
  if (!setup) return null;
  const tests = passingTests(setup, now).filter(test => !neededPerHour || test.unitsPerHour >= neededPerHour);
  return tests.length ? { setup, tests } : null;
}
