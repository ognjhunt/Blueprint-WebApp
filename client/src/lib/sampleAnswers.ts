/**
 * The example jobs and what our check would say about each (owner, 2026-12-28, card A): the home and ad pages' card and an
 * untouched example's result read them from here. The answers are written by hand for now, in the shape our own check
 * returns, and will be replaced by the check's own output for exactly these jobs. Until then the page calls each an
 * example. The figures and the companies of the card they replaced are gone: a real result has no cost or company.
 */
import type { JobVerdict } from "./jobAdvice";
import { JOB_EXAMPLES, fullerTypedExample, isUntouchedExample, parcelStarter, shelfStarter } from "./jobExamples";
import { jobHeadline } from "./taskUpdates";

export type SampleKey = "pack" | "fold" | "palletize" | "portion" | "totes" | "sort" | "pick" | "parcels";
export type SampleAnswer = {
  /** The job in a site's own words: what, how often, what changes. The ad pages show the same three. */
  work: string; volume: string; exceptions: string;
  advice: { verdict: JobVerdict; scope: string; approach: string; limitation: string };
};

export const SAMPLE_LABEL = "What you’d get back (example)";
export const CHECK_MY_OWN_JOB = "Check my own job";

export const SAMPLE_ANSWERS: Readonly<Record<SampleKey, SampleAnswer>> = {
  pack: {
    work: "We pack a different mix of bottles, tubes, jars and small boxes for each order.",
    volume: "We pack about 300 orders per shift.",
    exceptions: "Glass jars need extra padding. We set leaking bottles aside.",
    advice: { verdict: "partial", scope: "packing the bottles and tubes",
      approach: "Two arms could pick up each item and lay it in the carton.",
      limitation: "Padding glass jars and spotting a slow leak are harder, so a person would still do those." },
  },
  fold: {
    work: "We pull clean towels from a cart and fold them into stacks.",
    volume: "We fold about 500 towels per shift.",
    exceptions: "Bath towels and hand towels come out tangled. We set stained ones aside.",
    advice: { verdict: "partial", scope: "folding bath and hand towels",
      approach: "A folding robot could fold towels that are already apart and stack them by size.",
      limitation: "A tangled load can stop it, so a person would still pull towels apart and set stained ones aside." },
  },
  palletize: {
    work: "We move sealed cases from the conveyor onto a pallet.",
    volume: "We stack about 800 cases per shift.",
    exceptions: "Case sizes vary. Labels face out and we set crushed cases aside.",
    advice: { verdict: "partial", scope: "stacking your main case sizes",
      approach: "An arm at the end of the conveyor could stack your most common case sizes with the labels facing out.",
      limitation: "Crushed cases can slip from the gripper, so a person would still set those aside." },
  },
  portion: {
    work: "We scoop rice, vegetables and chicken from pans into meal trays on a moving belt.",
    volume: "We fill about 900 trays an hour.",
    exceptions: "Portions have to match by weight, and the chicken comes in uneven pieces.",
    advice: { verdict: "partial", scope: "portioning the rice and vegetables",
      approach: "Arms over the belt could scoop rice and vegetables into each tray by weight.",
      limitation: "Uneven chicken pieces are harder to match by weight, so a person may still place those." },
  },
  totes: {
    work: "We lift full totes from a roller table onto the outbound conveyor.",
    volume: "We move about 150 totes an hour.",
    exceptions: "The weight varies and totes sometimes arrive sideways.",
    advice: { verdict: "partial", scope: "moving totes that arrive straight",
      approach: "A mobile robot with two arms could lift totes from the table and set them on the conveyor.",
      limitation: "One robot may not reach 150 an hour, and a person would still turn the totes that arrive sideways." },
  },
  sort: {
    work: "We sort returned shirts, shoes and books into bins by type.",
    volume: "We sort about 600 items an hour.",
    exceptions: "Some shoe boxes look alike, and we set damaged returns aside.",
    advice: { verdict: "partial", scope: "sorting the shoes and books",
      approach: "Two arms could pick up each shoe box or book and put it in the right bin.",
      limitation: "Soft shirts and damaged returns are harder, so a person would still sort those." },
  },
  pick: {
    work: "We pick boxed items from shelves and put them in order totes.",
    volume: "We pick about 600 items per shift.",
    exceptions: "Labels look alike. Some boxes sit behind others or have a crushed corner.",
    advice: { verdict: "partial", scope: "picking boxes at the front",
      approach: "A mobile robot with an arm could pick boxes it can see and reach and put them in the order tote.",
      limitation: "Boxes behind others and labels that look alike cause mistakes, so a person would still pick those." },
  },
  parcels: {
    work: "We lift boxes and envelopes from a pile onto a moving belt, one at a time.",
    volume: "We feed about 600 parcels an hour.",
    exceptions: "Flat mailers stick together and crushed cartons can jam the belt.",
    advice: { verdict: "partial", scope: "feeding boxes onto the belt",
      approach: "An arm could lift boxes from the pile and set them on the belt one at a time.",
      limitation: "Mailers that stick together and crushed cartons are harder, so a person would still clear those." },
  },
};

export const sampleJob = (sample: SampleAnswer) => `${sample.work} ${sample.volume} ${sample.exceptions}`;
/** The headline a real result would have for this answer. Every sample has a scope, so there is always one. */
export const sampleHeadline = (sample: SampleAnswer) => jobHeadline({ ...sample.advice, question: null })!;
export const sampleText = (sample: SampleAnswer) => `${sample.advice.approach} ${sample.advice.limitation}`;

const CLIP_SAMPLES: Readonly<Record<string, SampleKey>> = {
  "pack-orders": "pack", "fold-towels": "fold", palletize: "palletize", "portion-food": "portion", "move-totes": "totes",
  "sort-parcels": "parcels", "pick-shelves": "pick",
};
export function sampleForClip(slug: string): SampleAnswer | undefined {
  const key = CLIP_SAMPLES[slug];
  return key && SAMPLE_ANSWERS[key];
}

const EXAMPLE_SAMPLES: readonly (readonly [string, SampleKey])[] = [
  ...JOB_EXAMPLES.map(example => [example.starter, example.key as SampleKey] as const),
  [shelfStarter.starter, "pick"], [parcelStarter.starter, "parcels"],
];
/** The answer for an untouched example's words. The Tab-only sentences have none. */
export function sampleForExample(words: string): SampleAnswer | undefined {
  const trimmed = words.trim();
  if (!isUntouchedExample(trimmed)) return;
  const found = EXAMPLE_SAMPLES.find(([starter]) => starter === trimmed || fullerTypedExample(starter) === trimmed);
  // What is left are the two old shelf sentences a saved request can still hold.
  return SAMPLE_ANSWERS[found?.[1] ?? "pick"];
}
