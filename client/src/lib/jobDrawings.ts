/**
 * The line drawings a job's picture is drawn from while it has no frame of its own (`TaskThumbnail`, `JobDrawing`), and
 * which one a job gets (owner, 2026-12-01: "add more drawings for common kinds", not a generated image per job, which
 * would cost per job and could pass for a photo of the site; and "we should be using AI/agents wherever possible / for
 * checking as well as doing work").
 *
 * The job brief chooses: its one model call (`server/agents/tasks/job-brief.ts`) also names the drawing, from the closed
 * list here, with no second call. Plain code checks the choice (`checkJobDrawing`): only a kind in the list is kept, and
 * a kind that clearly disagrees with the job's own words and its kind of job (the model says welding, the words and the
 * category say pallets) is not kept; the disagreement is recorded on the brief's run for staff and nothing waits for it.
 * A job whose brief kept no drawing is drawn by today's rules (`jobIllustrationKind`): the offer kind, else keywords.
 *
 * A drawing is a picture of a kind of job, never of the site: no photo, no face, and it is labelled as an illustration.
 */
import { pilotJobTypeOf } from "./pilotOfferFit";
import type { OfferJobType } from "./pilotOffers";
import type { ReaderJobKind } from "./jobFacts";

/** Every kind of job a drawing exists for, in the order the brief's prompt lists them. "other" is the general drawing. */
export const JOB_DRAWING_KINDS = [
  "pick_and_place", "bin_picking", "palletizing", "depalletizing", "unloading", "case_packing", "sorting", "kitting",
  "labeling", "machine_tending", "assembly", "welding", "painting", "finishing", "inspection", "transport", "floor_delivery",
  "shelf_stocking", "food_handling", "dish_handling", "harvesting", "laundry_folding", "lab_samples", "cleaning", "other",
] as const;
export type JobDrawingKind = (typeof JOB_DRAWING_KINDS)[number];

/** The offer form's kinds of job that have a drawing of their own (the other two are drawn by `offerJobTypeDrawing`). */
type DrawnOfferJobType = Exclude<OfferJobType, "packing_kitting" | "food_portioning">;
const hasOwnDrawing = (kind: OfferJobType): kind is DrawnOfferJobType => kind !== "packing_kitting" && kind !== "food_portioning";
/** The kinds today's rules draw (`jobIllustrationKind`): the offer form's kinds of job with a drawing of their own, and inspection. */
export type JobIllustrationKind = DrawnOfferJobType | "inspection";

/**
 * The drawing for a kind of job an offer names (the offer form's tiles): its own, else the nearest one: packing and
 * kitting as case packing, food portioning as food handling.
 */
export function offerJobTypeDrawing(kind: OfferJobType): JobDrawingKind {
  return kind === "packing_kitting" ? "case_packing" : kind === "food_portioning" ? "food_handling" : kind;
}

/** Each drawing's plain name, for its alt text ("Job illustration: welding"). */
export const JOB_DRAWING_LABELS: Readonly<Record<JobDrawingKind, string>> = {
  pick_and_place: "pick and place",
  bin_picking: "bin picking",
  palletizing: "palletizing",
  depalletizing: "depalletizing",
  unloading: "unloading",
  case_packing: "case packing",
  sorting: "sorting",
  kitting: "kitting",
  labeling: "labeling",
  machine_tending: "machine tending",
  assembly: "assembly",
  welding: "welding",
  painting: "painting and coating",
  finishing: "sanding and polishing",
  inspection: "inspection",
  transport: "moving things across a floor",
  floor_delivery: "delivery between floors",
  shelf_stocking: "shelf stocking",
  food_handling: "food handling",
  dish_handling: "dish handling",
  harvesting: "harvesting",
  laundry_folding: "laundry folding",
  lab_samples: "lab sample handling",
  cleaning: "cleaning",
  other: "a hands-on job",
};

/** What each drawing stands for, one line each, as the job brief's prompt lists them. */
export const JOB_DRAWING_MEANINGS: Readonly<Record<JobDrawingKind, string>> = {
  pick_and_place: "picking items up and setting them down in another place (a table, a conveyor, a cart), when nothing below fits better",
  bin_picking: "picking parts or items out of a bin or tote where they lie loose or jumbled",
  palletizing: "stacking cartons, bags or cases onto a pallet",
  depalletizing: "taking cartons, bags or cases off a pallet",
  unloading: "unloading boxes or goods from a truck, trailer or container",
  case_packing: "putting items into boxes, cases or bags, and closing them",
  sorting: "sorting items by type or destination: onto a sorter, into chutes or into separate bins",
  kitting: "picking a set of different parts into one kit or tray",
  labeling: "putting labels, tags or stickers on items or boxes",
  machine_tending: "loading and unloading a machine (a CNC machine, a press, a lathe, a molding machine)",
  assembly: "fitting parts together: screwing, bolting, fastening, inserting or gluing",
  welding: "welding, soldering or brazing",
  painting: "painting, spraying, coating or sealing a surface",
  finishing: "sanding, polishing, grinding or deburring a surface",
  inspection: "checking items or surfaces for defects with a camera or a sensor",
  transport: "carrying things across one floor (totes, carts, parts between stations)",
  floor_delivery: "a mobile robot delivering things between floors of a building, by a lift or elevator",
  shelf_stocking: "stocking or restocking shelves in a store or a stockroom",
  food_handling: "handling food: produce, baked goods, meals or trays of food",
  dish_handling: "handling dishes, cups, cutlery or trays, or loading and unloading a dishwasher",
  harvesting: "picking crops, fruit or plants on a farm or in a greenhouse",
  laundry_folding: "folding laundry, towels, linens or garments",
  lab_samples: "handling lab samples: tubes, vials, plates or racks",
  cleaning: "cleaning floors or surfaces: scrubbing, mopping, wiping or vacuuming",
  other: "none of the above fits",
};

const DRAWING_KIND_SET: ReadonlySet<string> = new Set(JOB_DRAWING_KINDS);
export const isJobDrawingKind = (value: unknown): value is JobDrawingKind => typeof value === "string" && DRAWING_KIND_SET.has(value);

/** A stored or sent drawing kind, or null when it is not one of the list (a value from anywhere is untrusted). */
export const sanitizeJobDrawingKind = (value: unknown): JobDrawingKind | null => isJobDrawingKind(value) ? value : null;

/** Today's keyword rules, in their order: a pallet or a stack, then inspection, unloading, cleaning, machines, carrying, picking. */
const TODAYS_RULES: ReadonlyArray<readonly [JobIllustrationKind, RegExp]> = [
  ["palletizing", /pallet|stack/i],
  ["inspection", /inspect|scan/i],
  ["unloading", /unload|truck|trailer|container/i],
  ["cleaning", /clean|wipe|sweep|wash/i],
  ["machine_tending", /tend|machine|cnc|press|lathe/i],
  ["transport", /move|carry|transport|deliver|tote|cart/i],
  ["pick_and_place", /pick|place|pack|sort|kit|load/i],
];

/**
 * Which drawing a job gets by today's rules: the kind the offer form names, read from the job's keyword type
 * (`pilotJobTypeOf`), else from words in its title and type, else "other". Never a photo, so never mistaken for one.
 */
export function jobIllustrationKind(title: string, taskFamily: string): JobIllustrationKind {
  const typed = pilotJobTypeOf(null, taskFamily);
  if (typed && typed !== "other" && hasOwnDrawing(typed)) return typed;
  const words = `${title} ${taskFamily}`;
  return TODAYS_RULES.find(([, rule]) => rule.test(words))?.[0] ?? "other";
}

/** The drawing a job's picture shows: the kind its brief chose and kept, when there is one, else today's rules. */
export function jobDrawingFor(job: { drawing?: unknown; title: string; taskFamily: string }): JobDrawingKind {
  return sanitizeJobDrawingKind(job.drawing) ?? jobIllustrationKind(job.title, job.taskFamily);
}

/* ------------------------------------------------------------------------------------------ the check on the brief's choice */

/**
 * Words that say a kind of job outright. When the job's own description holds one, the brief's choice of that kind
 * stands, whatever the category says ("Weld the brackets and place them on the cart" is a welding job).
 */
const OWN_WORDS: Readonly<Record<Exclude<JobDrawingKind, "other">, RegExp>> = {
  pick_and_place: /\b(?:pick|place|put|set|transfer|lift)\w*/,
  bin_picking: /\bbins?\b|\btotes?\b|\bjumbl\w*|\bloose\b|\bheaps?\b/,
  palletizing: /\bpallet\w*|\bstack\w*/,
  depalletizing: /\bde-?palleti[sz]\w*|\bunstack\w*|\bdestack\w*|\b(?:off|from|out of)\s+(?:\w+\s+){0,3}pallets?\b/,
  unloading: /\b(?:un|off)-?load\w*|\btrucks?\b|\btrailers?\b|\bcontainers?\b|\bvans?\b/,
  case_packing: /\bpack\w*|\bbox(?:es|ed|ing)?\b|\bcase[- ]?pack\w*|\binto\s+(?:\w+\s+){0,3}(?:cases?|cartons?|crates?)\b/,
  sorting: /\bsort\w*|\binduct\w*|\bsingulat\w*|\bdivert\w*|\bchutes?\b/,
  kitting: /\bkit(?:s|ting|ted)?\b/,
  labeling: /\blabel\w*|\btag(?:s|ged|ging)?\b|\bstickers?\b|\bbarcodes?\b/,
  machine_tending: /\btend\w*|\bmachin\w*|\bcnc\b|\bpress(?:es)?\b|\blathes?\b|\bmill(?:s|ing)?\b|\bmou?ld\w*/,
  assembly: /\bassembl\w*|\bscrew\w*|\bfasten\w*|\bbolt\w*|\brivet\w*|\bnuts?\b|\bglu(?:e|es|ed|ing)\b|\binsert\w*|\bsnap\w*/,
  welding: /\bweld\w*|\bsolder\w*|\bbraz(?:e|es|ed|ing)\b/,
  painting: /\bpaint\w*|\bspray\w*|\bcoat(?:s|ed|ing|ings)?\b|\bprimer\b|\bvarnish\w*|\blacquer\w*|\bglaz\w*|\bseal(?:ant|ants|ing)\b|\bdispens\w*/,
  finishing: /\bsand(?:s|ed|ing|er|ers)?\b|\bpolish\w*|\bgrind\w*|\bdeburr\w*|\bbuff(?:s|ed|ing)?\b|\bfinishing\b/,
  inspection: /\binspect\w*|\bscan\w*|\bcheck\w*|\bdefects?\b|\bquality\b|\bmeasur\w*|\bcameras?\b/,
  transport: /\bmov(?:e|es|ed|ing)\b|\bcarr(?:y|ies|ied|ying)\b|\btransport\w*|\bdeliver\w*|\btotes?\b|\bcarts?\b|\bhaul\w*/,
  floor_delivery: /\belevators?\b|\b(?:between|each|every|other|upper|lower|different)\s+floors?\b|\bupstairs\b|\bdownstairs\b|\bstor(?:ey|eys|ies)\b|\bwards?\b/,
  shelf_stocking: /\bshel(?:f|ves|ving)\b|\b(?:re)?stock(?:s|ed|ing)?\b|\bplanograms?\b|\baisles?\b|\bretail\w*|\bsupermarkets?\b|\bgrocer\w*/,
  food_handling: /\bfoods?\b|\bproduce\b|\bfruits?\b|\bvegetables?\b|\bmeats?\b|\bpoultry\b|\bbak(?:e|ed|ery|eries|ing)\b|\bbread\w*|\bbuns?\b|\bdough\b|\b(?:cup)?cakes?\b|\bpastr(?:y|ies)\b|\bcookies?\b|\bcheese\w*|\bsandwich\w*|\bpizzas?\b|\bmeals?\b|\bsnacks?\b|\bchocolates?\b|\beggs?\b|\bbatter\b|\bingredients?\b|\bkitchens?\b|\btrays?\b/,
  dish_handling: /\bdish\w*|\bplates\b|\bcutlery\b|\bcups?\b|\bmugs?\b|\bglasses\b|\bbowls?\b|\bwarewash\w*|\btrays?\b/,
  harvesting: /\bharvest\w*|\bcrops?\b|\bfarm\w*|\bgreenhouses?\b|\borchards?\b|\bberr(?:y|ies)\b|\bstrawberr\w*|\bapples?\b|\btomato(?:es)?\b|\bpeppers?\b|\bcucumbers?\b|\blettuce\b|\bvines?\b|\bseedlings?\b/,
  laundry_folding: /\blaundr\w*|\bfold\w*|\btowels?\b|\blinens?\b|\bgarments?\b|\bcloth(?:es|ing)\b|\btextiles?\b|\bshirts?\b|\buniforms?\b|\bfabrics?\b/,
  lab_samples: /\blab(?:s|oratory|oratories)?\b|\bsamples?\b|\bvials?\b|\btubes?\b|\bpipett\w*|\bspecimens?\b|\bmicroplates?\b|\bassays?\b|\bcentrifug\w*|\breagents?\b/,
  cleaning: /\bclean\w*|\bwip(?:e|es|ed|ing)\b|\bsweep\w*|\bwash\w*|\bscrub\w*|\bmop\w*|\bvacuum\w*|\bdisinfect\w*|\bsaniti[sz]\w*/,
};

/**
 * The kinds today's rules may give a job the brief drew as each kind: the same job seen less sharply. A drawing whose
 * kind is none of these, with no word of its own in the description, clearly disagrees with the job.
 */
const SAME_JOB: Readonly<Record<Exclude<JobDrawingKind, "other">, readonly JobIllustrationKind[]>> = {
  pick_and_place: ["pick_and_place", "palletizing", "machine_tending", "transport", "unloading", "inspection"],
  bin_picking: ["pick_and_place", "machine_tending", "transport"],
  palletizing: ["palletizing", "pick_and_place", "transport", "unloading"],
  depalletizing: ["palletizing", "unloading", "pick_and_place", "transport"],
  unloading: ["unloading", "palletizing", "pick_and_place", "transport"],
  case_packing: ["pick_and_place", "palletizing", "transport"],
  sorting: ["pick_and_place", "transport", "inspection", "unloading"],
  kitting: ["pick_and_place", "transport"],
  labeling: ["pick_and_place", "palletizing", "transport", "inspection"],
  machine_tending: ["machine_tending", "pick_and_place", "transport", "inspection"],
  assembly: ["pick_and_place", "machine_tending"],
  welding: ["machine_tending", "inspection"],
  painting: ["machine_tending", "cleaning"],
  finishing: ["machine_tending", "cleaning", "inspection"],
  inspection: ["inspection", "pick_and_place", "machine_tending", "transport"],
  transport: ["transport", "pick_and_place", "unloading", "palletizing"],
  floor_delivery: ["transport", "pick_and_place"],
  shelf_stocking: ["pick_and_place", "transport", "palletizing", "unloading"],
  food_handling: ["pick_and_place", "palletizing", "transport", "cleaning", "inspection", "machine_tending"],
  dish_handling: ["cleaning", "pick_and_place", "transport", "palletizing"],
  harvesting: ["pick_and_place", "transport", "inspection"],
  laundry_folding: ["pick_and_place", "cleaning", "transport"],
  lab_samples: ["pick_and_place", "machine_tending", "inspection", "transport"],
  cleaning: ["cleaning"],
};

/** What the job says of its own kind, by plain code: its offer kind, its category and its first sentence by today's rules. */
export interface JobDrawingEvidence {
  /** The site's description (after the identity pass), as the brief read it. */
  sentence: string;
  /** The job's keyword category (`anonymizedOpportunityDraft`), "" when none. */
  taskFamily: string;
  /** The video reading's kind of job, or null (never the brief's own reading: that is the same call). */
  readerKind: ReaderJobKind | null;
}

/** A drawing the brief chose that the job's evidence clearly does not support: what it chose, and what the rules say. */
export interface JobDrawingDisagreement { chosen: JobDrawingKind; rules: JobIllustrationKind[] }

/**
 * The kinds today's rules read in the job (none "other"): the offer kind (`pilotJobTypeOf`), the kind its category
 * names, and the kind its first sentence names by keywords. The first sentence only: a long description names pallets,
 * carts and scanners in passing.
 */
export function jobDrawingRuleKinds(job: JobDrawingEvidence): JobIllustrationKind[] {
  const type = pilotJobTypeOf(job.readerKind, job.taskFamily);
  const offer = type && hasOwnDrawing(type) ? type : null;
  const first = job.sentence.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0] ?? "";
  const kinds = [offer, jobIllustrationKind("", job.taskFamily), jobIllustrationKind(first, "")];
  return [...new Set(kinds.filter((kind): kind is JobIllustrationKind => Boolean(kind) && kind !== "other"))];
}

/**
 * Plain code's check of the brief's drawing (the brief's model chose it; nothing else is asked). A value not in the list,
 * or "other", keeps nothing: today's rules draw the job. A kind is kept when the description holds a word of its own,
 * when the rules read no kind in the job, or when one they read is the same job seen less sharply (`SAME_JOB`); else it
 * clearly disagrees: nothing is kept, so the rules draw the job, and the disagreement is returned for staff.
 */
export function checkJobDrawing(raw: unknown, job: JobDrawingEvidence):
  { drawing: JobDrawingKind | null; disagreement: JobDrawingDisagreement | null } {
  const chosen = sanitizeJobDrawingKind(raw);
  if (!chosen || chosen === "other") return { drawing: null, disagreement: null };
  if (OWN_WORDS[chosen].test(job.sentence.toLowerCase())) return { drawing: chosen, disagreement: null };
  const rules = jobDrawingRuleKinds(job);
  if (!rules.length || rules.some(kind => SAME_JOB[chosen].includes(kind))) return { drawing: chosen, disagreement: null };
  return { drawing: null, disagreement: { chosen, rules } };
}
