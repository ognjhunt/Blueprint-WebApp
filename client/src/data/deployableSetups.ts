import installation from "./installation-v1.json" with { type: "json" };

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
    /** Measured attempt and start-to-start times, distinct from billable time at a customer site. */
    timing?: { activeSeconds: number; cycleSeconds: number };
    /** An unedited run from the tries counted above. */
    clip: `https://${string}` | `/${string}`;
    /** A still from the clip, on our own site, so the page asks the publisher for nothing until play is pressed. */
    poster: `/${string}`;
    /** Where the right to show the clip and its still is written: a licence page, or a dated permission. */
    clipPermission: string;
    checked: string;
  }[];
  /**
   * What to buy, by a name the visitor could search for: what is in the clip, one way to keep people away from
   * the arms (`guard`, only a suggestion: the visitor buys it, or uses something else) and spares. Only a thing whose amount we saw on its seller's own page, on the day in `seen`; the rest is named under the
   * total in SetupVideo.tsx.
   */
  equipment: readonly { name: string; count?: number; part?: "guard" | "spare"; href: `https://${string}`; listUsd: number; seen: string; note?: string }[];
  /** The day the private part of the bar was met: the AI's cost, its paid use, and the arms on sale. */
  cleared: string;
};

/** Fullshift’s initial operating limit, separate from measured run data. */
export const trayDailyLimit = 4;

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
      timing: { activeSeconds: 18.6, cycleSeconds: 37 },
      clip: "/setups/tray.mp4", poster: "/setups/tray.webp",
      clipPermission: "Apache License 2.0, client/public/licenses/setups/README.txt",
      checked: "2026-12-29",
    }],
    // The arm's limits: doc.i2rt.com/products/yam-big.html (heavy use), i2rt.com/pages/frequently-asked-questions (what comes
    // with it, warranty) and i2rt.com/policies/refund-policy. The stop button and the lock have two contacts, for the relay's
    // two channels. The lock needs power to open, so it stays shut in a power cut; its key is sold apart.
    // I2RT's ready-made boxes are left out: they aren't what the clip shows, and nothing closes them around the arms.
    equipment: [
      { name: "I2RT YAM robot arm with gripper", count: 2, listUsd: 2999, seen: "2026-12-29",
        href: "https://i2rt.com/products/yam-6-dof-arm",
        note: "Comes with its power supply and table clamps. The maker gives a 30-day warranty, and takes back only unused goods within 7 days of buying, minus 20%." },
      { name: `RealSense ${installation.tray.cameras.above} camera, above the table`, listUsd: 375, seen: "2026-12-29",
        href: "https://store.realsenseai.com/buy-realsense-depth-camera-d435.html",
        note: "On back order: 6 to 8 weeks." },
      { name: `RealSense ${installation.tray.cameras.wrist} camera, one on each wrist`, count: 2, listUsd: 325, seen: "2026-12-29",
        href: "https://store.realsenseai.com/buy-realsense-depth-camera-d405.html" },
      { name: "Framing Tech clear box with 2 doors", part: "guard", listUsd: 2355, seen: "2026-12-29",
        href: "https://www.framingtech.com/shop/fti-2-door-enclosure-72x46x46-2-door-enclosure-kit-72-wide-x-46-long-x-46-tall-45-series-592122",
        note: "72 inches wide, 46 deep and 46 high. Its page also gives a smaller size, so ask the shop to confirm. The lock goes on one door, and the other is fixed shut." },
      { name: "Door lock, IDEM KLP-201002", part: "guard", listUsd: 258, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/KLP-201002" },
      { name: "Key for the door lock, IDEM 140107", part: "guard", listUsd: 12.5, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/140107" },
      { name: "Red stop button, Comepi SB115-105-G", part: "guard", listUsd: 39.5, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/SB115-105-G" },
      { name: "Green start button, Comepi SB114-031-G", part: "guard", listUsd: 24.5, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/SB114-031-G" },
      { name: "Safety relay, Dold LG5925-48-61-24", part: "guard", listUsd: 143, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/LG5925-48-61-24" },
      { name: "Power cut-off switch, WEG CWB25-11-30C03", count: 2, part: "guard", listUsd: 60, seen: "2026-12-29",
        href: "https://www.automationdirect.com/pn/CWB25-11-30C03" },
      { name: "I2RT Linear Gripper", part: "spare", listUsd: 499, seen: "2026-12-29",
        href: "https://i2rt.com/products/yam-gripper-1" },
      { name: "I2RT set of gripper tips", count: 2, part: "spare", listUsd: 69, seen: "2026-12-29",
        href: "https://i2rt.com/products/gripper-tips-for-linear-gear-style-gripper" },
      { name: "I2RT USB-to-CAN converter", part: "spare", listUsd: 79, seen: "2026-12-29",
        href: "https://i2rt.com/products/usb-to-can-converter" },
      { name: "RealSense D405 wrist camera", part: "spare", listUsd: 325, seen: "2026-12-29",
        href: "https://store.realsenseai.com/buy-realsense-depth-camera-d405.html" },
    ],
    cleared: "2026-12-29",
  },
];

/** Catalogue facts for an exact integration. Physical approval belongs to the installed unit. */
export function equipmentEvidenceFor(key: string) {
  const profiles = installation.profiles;
  if (!Object.hasOwn(profiles, key)) return null;
  return { version: installation.version, profile: profiles[key as keyof typeof profiles],
    observed: null, tested: [] };
}

/** Matching requests a profile. Station alone can fill in observed and tested equipment. */
export const installationFor = (setup: DeployableSetup) => setup.id === installation.tray.job
  ? { ...equipmentEvidenceFor("tray"), requested: installation.tray }
  : null;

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
