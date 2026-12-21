import { inferWorkflow } from "./checkModel";
/**
 * The four optional questions under the description box change with the kind of job (owner, 2026-12-07: "what if it's
 * mostly a navigation task?"), in plain code on the form, with no model call before posting. A kind is one of the offer
 * kinds (`OfferJobType`, `pilotOffers.ts`). Each has four labelled questions and four hints; the four answers keep their
 * places (`JOB_DETAIL_KEYS`) when the kind changes, only the labels and hints change. "Other" and "Pick and place" use the
 * generic four.
 *
 * Which kind: the example pressed (or `&example=` on a link), else the words read by plain code (`jobKindFromWords`), else
 * generic. The words are re-read as the site types until an answer is typed or the site picks a kind itself.
 */
import { JOB_EXAMPLES, GENERIC_DETAIL_HINTS, type JobDetailHints } from "./jobExamples";
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS, type OfferJobType } from "./pilotOffers";

export type JobDetailLabels = readonly [string, string, string, string];

export const GENERIC_DETAIL_LABELS: JobDetailLabels = ["What the robot handles", "Where it picks up and puts down", "How often, and for how long", "Anything unusual"];

const LABELS: Readonly<Partial<Record<OfferJobType, JobDetailLabels>>> = {
  transport: ["What it carries", "Where it starts and where it goes", "On the way (doors, elevators, ramps, people)", "How often, and for how long"],
  cleaning: ["What it cleans", "The area and the floor", "When it can run", "What's in the way"],
  machine_tending: ["The machine and the parts", "Where parts come from and where they go", "Cycle time and hours", "Anything unusual"],
  unloading: ["What it unloads", "From where to where", "How much, and for how long", "Anything unusual"],
  palletizing: ["What it stacks", "From where to where", "How many, and for how long", "The stacking pattern, and anything unusual"],
  laundry_folding: ["What it folds", "From where to where", "How many, and for how long", "The fold, and anything unusual"],
  sorting: ["What it sorts", "Into what, and how the bins are marked", "How many, and for how long", "Anything unusual"],
  food_portioning: ["The food and the portion", "The trays or containers", "How many, and for how long", "Anything unusual"],
  packing_kitting: ["What goes in each order", "From where to where", "How many orders, and for how long", "Anything unusual"],
};

/** Every label of every kind, each once, longest first: what `jobDescriptionParts` reads a composed description back by. */
export const ALL_JOB_DETAIL_LABELS: readonly string[] = [...new Set([GENERIC_DETAIL_LABELS, ...Object.values(LABELS)].flatMap(labels => [...labels!]))]
  .sort((a, b) => b.length - a.length);

const HINTS: Readonly<Partial<Record<OfferJobType, JobDetailHints>>> = {
  transport: ["e.g. carts of linens, totes up to 30 lb", "e.g. from the loading dock to the third-floor supply room",
    "e.g. two doors, one elevator, busy halls at shift change", "e.g. about 20 trips a day, 6am to 6pm"],
  cleaning: ["e.g. floors and glass doors, light dust and spills", "e.g. a lobby and two hallways, sealed concrete",
    "e.g. every night after 10pm, about two hours", "e.g. chairs left out, cords on the floor, a few steps"],
  machine_tending: ["e.g. aluminum blanks, 4 in across, up to 5 lb", "e.g. from a tray beside the machine into the vise and back out",
    "e.g. a 90-second cycle, two shifts", "e.g. a door that opens by hand, oily parts"],
  unloading: ["e.g. boxed cartons, up to 40 lb, stacked floor to ceiling", "e.g. from a trailer to a roller conveyor at the dock",
    "e.g. about 800 cartons an hour, two hours a trailer", "e.g. damaged boxes, a dock plate with a slope"],
  palletizing: ["e.g. sealed cartons, up to 30 lb, two sizes", "e.g. from the end of the line to a pallet by the dock door",
    "e.g. about 12 cases a minute, two shifts", "e.g. five layers high, labels facing out"],
  laundry_folding: ["e.g. bath towels and hand towels, dry", "e.g. from the laundry cart to the folding table",
    "e.g. about 300 pieces an hour, 8 hours a day", "e.g. a three-way fold, stained pieces set aside"],
  sorting: ["e.g. small parcels and bags, up to 5 lb, mixed in a bin", "e.g. bins marked by destination, six bins in a row",
    "e.g. about 600 items an hour, two shifts", "e.g. damaged items, items that look alike"],
  food_portioning: ["e.g. diced vegetables and rice, one scoop per tray", "e.g. six-compartment trays moving on a conveyor",
    "e.g. about 20 trays a minute, one shift", "e.g. sticky food, a cold room, a changeover each hour"],
  packing_kitting: ["e.g. a bottle, a jar and a slip, packed in one box", "e.g. from bins on shelves to the outbound conveyor",
    "e.g. about 200 orders an hour, two shifts", "e.g. fragile items, a slip in each box"],
};

/** The kind each example's starter is for. */
export const EXAMPLE_KIND: Readonly<Record<string, OfferJobType>> = {
  pack: "packing_kitting", fold: "laundry_folding", palletize: "palletizing", portion: "food_portioning", totes: "transport", sort: "sorting",
};

export const isJobKind = (value: unknown): value is OfferJobType => (PILOT_OFFER_JOB_TYPES as readonly unknown[]).includes(value);
export const jobKindLabel = (kind: OfferJobType) => PILOT_OFFER_JOB_TYPE_LABELS[kind];

/** The four labels for a kind (the generic four for none, "Other" and "Pick and place"). */
export const jobDetailLabels = (kind: OfferJobType | null | undefined): JobDetailLabels => (kind && LABELS[kind]) || GENERIC_DETAIL_LABELS;

/** The four hints for a kind; an example of that same kind brings its own. */
export function jobDetailHints(kind: OfferJobType | null | undefined, exampleKey: string | null | undefined): JobDetailHints {
  const example = JOB_EXAMPLES.find(item => item.key === exampleKey);
  if (example && EXAMPLE_KIND[example.key] === (kind ?? "other")) return example.hints;
  return (kind && HINTS[kind]) || GENERIC_DETAIL_HINTS;
}

/**
 * The kind of job a description says, by plain code; null when it says none plainly. Rules are tried in order, the first
 * that matches wins, and each is a verb or a noun of that kind of work: "linens" or "clean" alone say nothing ("Bring
 * clean linens to each floor" is a delivery, not laundry or cleaning).
 */
// A truck or a trailer alone says nothing either: unloading needs its own word, or things coming off or out of one.
const RULES: ReadonlyArray<[OfferJobType, RegExp]> = [
  ["unloading", /\b(?:un|off)-?load\w*|\bdepalleti[sz]\w*|\bcontainers? off\b|\b(?:off|from|out of)\s+(?:(?:the|a|an|our|each|every|incoming)\s+)?(?:\w+\s+)?(?:trucks?|trailers?|lorr(?:y|ies)|shipping containers?)\b|\bempty(?:ing)?\s+(?:(?:the|a|our|each|every)\s+(?:\w+\s+)?(?:trucks?|trailers?)|(?:(?:the|a|our|each|every)\s+)?shipping containers?)\b|\b(?:trucks?|trailers?)\b[\s\S]{0,200}?\bempty (?:them|it)\b/i],
  // Pallets put into a vehicle are carried there, not stacked.
  ["transport", /\bload(?:s|ed|ing)?\s+(?:(?:the|full|our)\s+)?pallets?\s+(?:into|onto|on)\s+(?:(?:the|a|our)\s+)?(?:trucks?|trailers?|vans?|containers?)\b/i],
  ["palletizing", /\bpalleti[sz]\w*|\bpallets?\b/i],
  ["machine_tending", /\bcnc\b|\blathes?\b|\bmilling\b|\binjection[- ]mold\w*|\bpress brakes?\b|\bstamping\b|\bmachine[- ]tend\w*|\btend(?:s|ing)?\s+(?:the |a |each )?machines?\b|\bload(?:s|ing)?\s+(?:the |a |each |every )?(?:machine|press|lathe|mill|oven|fixture)s?\b|\b(?:power|hydraulic|punch) press\b/i],
  ["cleaning", /\bmop\w*|\bvacuum\w*|\bscrub\w*|\bsweep\w*|\bwip(?:e|es|ed|ing)\b|\bdisinfect\w*|\bsaniti[sz]\w*|\bcleaning\b|\bwash(?:es|ing)?\s+(?:(?:the|our|all|each|every)\s+)?(?:\w+\s+)?(?:trucks?|vans?|trailers?|vehicles?|windows?|floors?|walls?)\b|\bclean(?:s|ed)?\s+(?:the|up|down|all|each|every|floors?|rooms?|restrooms?|bathrooms?|windows?|surfaces?|tables?|counters?|lobbies|lobby|halls?|hallways?)\b/i],
  ["food_portioning", /\bportion(?:s|ing|ed)?\b/i],
  ["laundry_folding", /\bfold(?:s|ed|ing)?\b/i],
  ["sorting", /\bsort(?:s|ed|ing)?\b/i],
  ["packing_kitting", /\bpack(?:s|ed|ing)?\b|\bkit(?:s|ting)?\b|\bmailer\w*|\b(?:bottles?|slips?|tape|label)\b[^.!?]*\bcartons?\b|\bcartons?\b[^.!?]*\b(?:slips?|tape|label)\b/i],
  ["transport", /\bdeliver\w*|\bbring(?:s|ing)?\b|\bcarry(?:ing)?\b|\bcarries\b|\bcarried\b|\btransport\w*|\bshuttl\w*|\bfetch\w*|\bhaul\w*|\bbetween (?:floors|rooms|departments|buildings|stations|areas)\b|\belevators?\b|\broutes?\b|\bcarts?\b|\btotes?\b|\bload(?:s|ed|ing)?\b[^.!?]*\b(?:into|onto|on|in)\s+(?:(?:the|a|an|our|each|every)\s+)?(?:\w+\s+)?(?:trucks?|trailers?|vans?|containers?)\b|\bload(?:s|ing)?\s+(?:(?:the|a|our|each|every)\s+)?(?:\w+\s+)?(?:trucks?|trailers?|vans?|shipping containers?)\b/i],
];

export function jobKindFromWords(words: string): OfferJobType | null {
  // Blank text (an empty draft, read as the form is first drawn) says no kind: every rule needs a letter. Answering at
  // once spares compiling the rules' patterns, which a first test does (~8 ms on a phone, in the post form's hydration).
  if (!words.trim()) return null;
  // Already sorted stock describes an input. Keep actual sorting instructions elsewhere.
  const work = words
    .replace(/\bbring(?:ing)? in [^,.;!?]{0,50}\b(?:employees|workers|temps|staff|people)\b/gi, " ")
    .replace(/\bpre[\s\u2010-\u2015-]*sorted\b/gi, " ");
  // A destination like a laundry cart is weak evidence of the primary action.
  const inferred = inferWorkflow(work);
  if (inferred === "bedding") return "other";
  // When inspection drives disposition, packaging and carts are incidental.
  if (/\b(?:inspection|inspect|classif\w*)\b/i.test(work) && /\b(?:resal\w*|sellable|liquidation|grading)\b/i.test(work)) return "sorting";
  // A directed move takes precedence over a package label or a destination.
  const move = /\b(?:mov(?:e|ing)|carry|bring|transport|take|run|haul(?:ing)?|deliver)\b[^,;.!?\n]*\b(?:to|between)\b/i.test(work);
  if (move && !/\b(?:stack|unload|palletize)\b/i.test(work)) return "transport";
  if (/(?:^|[.!?] | to )(?:sort(?:ing)?|separate) /i.test(work) && !/\b(?:fold|pack|portion)\b/i.test(work)) return "sorting";
  if (inferred === "packing_kitting" && !/\b(?:unload|palletize|sort|move|carry)\b/i.test(work)) return inferred;
  if (inferred === "pick_and_place") return /\bpick\w*\b/i.test(work) ? inferred : null;
  if (inferred === "machine_tending") return inferred;
  if (inferred === "food_portioning" && /\b(?:scoop|fill|serv|dispens|portion|ladle)/i.test(work)) return inferred;
  for (const [kind, pattern] of RULES) if (pattern.test(work)) return kind;
  if (inferred === "laundry_folding" && !/\b(?:fold\w*|stack|stain\w*)\b/i.test(work)) return null;
  return inferred ?? (/\b(?:scoop|dispense|weigh|ladle)\b[^.!?]{0,50}\bingredients?\b/i.test(work) ? "food_portioning" : null);
}
