/**
 * Six kinds of job that companies deploying AI robots take today, offered as a place to start (2026-12-06 redesign):
 * in the home page's hero as buttons that fill its box (2026-12-10), and on the posting form itself while the box is empty. The words are only put in the box; the site
 * edits them and presses "Post my job" itself.
 *
 * A starter is the job's one sentence and nothing else (owner, 2026-12-07): the box holds only the site's own words, so a
 * label such as "What the robot handles" is never text in it. The four parts of a good description (the four
 * `DESCRIBE_HELPS`) are their own labelled, optional fields under the box (`JOB_DETAIL_FIELDS`, `jobDetails.ts`), shown
 * once the box has text. A kind's starter also sets that kind's hints, grey placeholders written as examples ("e.g. ..."),
 * so the site sees what an answer looks like for its job. A hint is a placeholder only: never a value, never posted.
 *
 * Each kind is one that companies in `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06) name as
 * paid or trial work at a customer's site: packing (Ultra, Dyna, Avatar), folding towels and linens (Weave, Dyna),
 * palletizing (Tutor Intelligence, Standard Bots), portioning food into trays (Chef Robotics, Dyna), moving totes and
 * carts (Collaborative Robotics, Avatar) and sorting (Ultra, Avatar). Keep the list in step with that file.
 */
import { POST_PATH } from "./publicCopy";
import type { JobDrawingKind } from "./jobDrawings";

export type JobExampleIcon = "package" | "shirt" | "layers" | "utensils" | "boxes" | "split";

/** The four optional fields under the box, one for each help, in the order they are joined to the description. */
export const JOB_DETAIL_KEYS = ["handles", "where", "often", "unusual"] as const;
export type JobDetailKey = (typeof JOB_DETAIL_KEYS)[number];
/** Placeholder hints for the four fields, in `JOB_DETAIL_KEYS` order. */
export type JobDetailHints = readonly [string, string, string, string];

/**
 * `icon`: the small Lucide icon on the posting form's example chips. `drawing`: the site's own line drawing of the kind of
 * job (`JobDrawing`, the one Find jobs shows), on the home page's example tiles (2026-12-09).
 */
export type JobExample = { key: string; title: string; starter: string; icon: JobExampleIcon; drawing: JobDrawingKind; hints: JobDetailHints };

export const JOB_EXAMPLES_TITLE = "Start from an example";

/** The hints when no example was picked. */
export const GENERIC_DETAIL_HINTS: JobDetailHints = [
  "e.g. cartons, up to 25 lb, on a conveyor",
  "e.g. from the conveyor to a pallet by the dock door",
  "e.g. about 300 an hour, two 8-hour shifts",
  "e.g. fragile items, labels facing out",
];

export const JOB_EXAMPLES: readonly JobExample[] = [
  { key: "pack", title: "Pack orders", icon: "package", drawing: "case_packing",
    starter: "Pick the items for each order from bins and pack them into a box or mailer bag.",
    hints: ["e.g. bottles and jars, up to 2 lb, loose in bins", "e.g. from bins on shelves to the outbound conveyor",
      "e.g. about 200 orders an hour, two shifts", "e.g. fragile items, a slip in each box"] },
  { key: "fold", title: "Fold towels and linens", icon: "shirt", drawing: "laundry_folding",
    starter: "Fold clean towels and linens from a laundry cart and stack them by size.",
    hints: ["e.g. bath towels and hand towels, dry", "e.g. from the laundry cart to the folding table",
      "e.g. about 300 pieces an hour, 8 hours a day", "e.g. a three-way fold, stained pieces set aside"] },
  { key: "palletize", title: "Stack cases on a pallet", icon: "layers", drawing: "palletizing",
    starter: "Take cases off the end of the line and stack them on a pallet.",
    hints: ["e.g. sealed cartons, up to 30 lb, two sizes", "e.g. from the end of the line to a pallet by the dock door",
      "e.g. about 12 cases a minute, two shifts", "e.g. five layers high, labels facing out"] },
  { key: "portion", title: "Portion food into trays", icon: "utensils", drawing: "food_handling",
    starter: "Place a measured portion of each ingredient into trays moving on a conveyor.",
    hints: ["e.g. diced vegetables and rice, one scoop per tray", "e.g. from the pans beside the line to the trays on the conveyor",
      "e.g. about 20 trays a minute, one shift", "e.g. sticky food, a cold room, a changeover each hour"] },
  { key: "totes", title: "Move totes", icon: "boxes", drawing: "transport",
    starter: "Take totes off a cart or conveyor and put them on the right shelf or conveyor.",
    hints: ["e.g. grey totes, 24 x 16 in, up to 40 lb when full", "e.g. from the cart at the dock to the shelves in aisle 4",
      "e.g. about 150 totes an hour, two shifts", "e.g. a narrow aisle, a ramp, a door to prop open"] },
  { key: "sort", title: "Sort items into bins", icon: "split", drawing: "sorting",
    starter: "Sort mixed items into the right bin or tote.",
    hints: ["e.g. small parcels and bags, up to 5 lb, mixed in a bin", "e.g. from the mixed bin to bins marked by destination",
      "e.g. about 600 items an hour, two shifts", "e.g. damaged items, items that look alike"] },
] as const;

/**
 * More sentences the home box types (owner, 2026-12-11), keyed by job. They appear only in the placeholder,
 * where Tab can accept them. They do not change JOB_EXAMPLES, the /post form's examples or its hints. Each is a job a company in
 * docs/reference/ai-robot-deployment-companies.md says it does at a customer's site today (company and its status there):
 * pharmacy, Galbot (pharmacies in China; press report); machine-tending, Standard Bots (machine tending; confirmed);
 * hospital-carts, Collaborative Robotics / Proxie (cart moving in hospitals; confirmed); grocery-restock, Theseus Robotics
 * (overnight store restocking; company's own claim); hotel-rooms, Dyna Robotics (hotel room housekeeping; confirmed);
 * trailer-loading, Dexterity / Mech (trailer loading; confirmed).
 */
export const MORE_TYPED_STARTERS = {
  "pharmacy": "Pick each pharmacy order from the shelves and bring it to the counter.",
  "machine-tending": "Load raw parts into a CNC machine and unload the finished ones.",
  "hospital-carts": "Move supply carts between the storeroom and the hospital floors.",
  "grocery-restock": "Restock grocery shelves overnight from carts of incoming stock.",
  "hotel-rooms": "Reset hotel rooms between guests: make the beds and swap the towels.",
  "trailer-loading": "Load parcels from the conveyor into a trailer, stacked floor to ceiling.",
} as const;
export type TabStarter = keyof typeof MORE_TYPED_STARTERS;

/** The twelve sentences the home box types, in turn: each hero example's starter, then one of the more, alternating so the settings vary. */
export const TYPED_STARTERS: readonly string[] = JOB_EXAMPLES.flatMap((example, index) => [example.starter, Object.values(MORE_TYPED_STARTERS)[index]]);

/**
 * What each typed sentence's site wants to improve, keyed like the sentences (owner, 2026-12-17: Tab in the home box takes
 * the example and adds what the site wants to improve; no figures in them; the home page's six example buttons add it too,
 * "make the example buttons add the second sentence too"). Each reads as one goal to `inferGoal`,
 * leaves the kind read from the sentence as it was and adds no restriction to the check ("avoid" would read as one):
 * client/tests/lib/typedExampleGoals.test.ts.
 */
export const TYPED_IMPROVEMENTS = {
  "pack": "We have a backlog at peak and want to handle orders faster.",
  "pharmacy": "We want fewer mistakes and consistent accuracy at busy times.",
  "fold": "We're short staffed and cannot find people to hire.",
  "machine-tending": "We want to cover nights and run the overnight shift unattended.",
  "palletize": "We pay a lot of overtime here and want to cut labor costs.",
  "hospital-carts": "We are short staffed and cannot hire porters.",
  "portion": "We want consistent servings and fewer mistakes.",
  "grocery-restock": "We struggle to staff the night shift.",
  "totes": "We want to reduce overtime and cut labor costs.",
  "hotel-rooms": "We're short staffed at weekends and want rooms ready sooner.",
  "sort": "We want fewer errors and less damage.",
  "trailer-loading": "It is our bottleneck and we want to speed up output.",
} as const;

// Paid warehouse landings have their own starters. Keep this out of the
// ordinary homepage rotation, but give it the same free example-preview path.
export const shelfStarter = {
  key: "pick", title: "Pick items", starter: "Pick boxed items from shelves and put them in order totes.",
} as const;

export const parcelStarter = {
  key: "sort", title: "Feed parcels", starter: "Feed boxes and envelopes from a pile onto the sorter belt one at a time.",
} as const;

const TYPED_BY_SENTENCE = new Map<string, string>([
  ...JOB_EXAMPLES.map(example => [example.starter, example.key] as const),
  ...Object.entries(MORE_TYPED_STARTERS).map(([key, sentence]) => [sentence, key] as const),
]);

/** A typed sentence and what its site wants to improve, one space between; any other words come back as they are. */
export function fullerTypedExample(sentence: string): string {
  if (sentence === shelfStarter.starter) return sentence + " We want fewer picking mistakes when labels look alike.";
  if (sentence === parcelStarter.starter) return sentence + " We want to keep the belt moving during the evening rush.";
  const key = TYPED_BY_SENTENCE.get(sentence) as keyof typeof TYPED_IMPROVEMENTS | undefined;
  return key ? `${sentence} ${TYPED_IMPROVEMENTS[key]}` : sentence;
}

/** Only a Tab acceptance can identify a typed-only example. Never use this to replace a draft or classify free text. */
export function acceptedTabStarter(words: string): TabStarter | undefined {
  return (Object.keys(MORE_TYPED_STARTERS) as TabStarter[]).find(key => fullerTypedExample(MORE_TYPED_STARTERS[key]) === words);
}

/** The exact warehouse starters have their own steps. A tote in the destination does not make shelf picking a cart move. */
export function warehouseStarter(words: string) {
  const trimmed = words.trim();
  return [shelfStarter, parcelStarter].find(example => example.starter === trimmed || fullerTypedExample(example.starter) === trimmed);
}

/**
 * Whether the words are one of the six examples, untouched: its starter, or the starter with what its site wants to improve
 * (2026-12-17: the home buttons, Tab and the placeholder hand over the fuller text; an untouched example is still an
 * example, so a link may replace it and no AI check is offered for it).
 */
export function isUntouchedExample(words: string): boolean {
  const trimmed = words.trim();
  // Existing saved requests can still contain either version of the original ad starter.
  const oldShelf = "Pick bagged shirts from shelves and put them in order totes.";
  if (trimmed === oldShelf || trimmed === oldShelf + " We want fewer picking mistakes when sizes look alike.") return true;
  return !!warehouseStarter(trimmed) || JOB_EXAMPLES.some(example => example.starter === trimmed || fullerTypedExample(example.starter) === trimmed);
}

/** The example with this key, or null. */
export const jobExampleByKey = (key: unknown): JobExample | null => JOB_EXAMPLES.find(example => example.key === key) ?? null;

/** The posting form's address with the example's words in its `?job=` (read by `jobFromLink`) and its key in `example`. */
export function jobExampleHref(example: Pick<JobExample, "starter" | "key">): string {
  return `${POST_PATH}?${new URLSearchParams({ job: example.starter, example: example.key })}`;
}
