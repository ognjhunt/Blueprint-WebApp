/**
 * The example jobs and our check's own answer to each (owner, 2026-12-28, card A): the home and ad pages' card and an
 * untouched example's result read them from here. Each answer is word for word what the live check returned on 2026-12-28
 * for exactly the three sentences above it. Change a job's words only with a new run, and never write an answer by hand.
 * A real result has no cost or company, so neither has an example.
 */
import type { JobVerdict } from "./jobAdvice";
import { JOB_EXAMPLES, fullerTypedExample, isUntouchedExample, parcelStarter, shelfStarter } from "./jobExamples";
import { jobHeadline } from "./taskUpdates";

export type SampleKey = "pack" | "fold" | "palletize" | "portion" | "totes" | "sort" | "pick" | "parcels";
export type SampleAnswer = {
  /** The job in a site's own words: what, how often, what changes. The ad pages show the same three. */
  work: string; volume: string; exceptions: string;
  advice: { verdict: JobVerdict; scope: string; approach: string };
};

export const SAMPLE_LABEL = "What you’d get back (example)";
export const CHECK_MY_OWN_JOB = "Check my own job";

export const SAMPLE_ANSWERS: Readonly<Record<SampleKey, SampleAnswer>> = {
  pack: {
    work: "We pack a different mix of bottles, tubes, jars and small boxes for each order.",
    volume: "We pack about 300 orders per shift.",
    exceptions: "Glass jars need extra padding. We set leaking bottles aside.",
    advice: { verdict: "partial", scope: "placing items in orders",
      approach: "For 300 orders per shift, an arm could place individual items into each order. That doesn’t show it can pack the changing mix, pad glass jars, and catch leaks." },
  },
  fold: {
    work: "We pull clean towels from a cart and fold them into stacks.",
    volume: "We fold about 500 towels per shift.",
    exceptions: "Bath towels and hand towels come out tangled. We set stained ones aside.",
    advice: { verdict: "partial", scope: "folding separated towels",
      approach: "A robot could fold separated towels, but people may still need to untangle them. At 500 towels per shift, that handwork could slow folding, and someone would still need to check for stains." },
  },
  palletize: {
    work: "We move sealed cases from the conveyor onto a pallet.",
    volume: "We stack about 800 cases per shift.",
    exceptions: "Case sizes vary. Labels face out and we set crushed cases aside.",
    advice: { verdict: "likely", scope: "stacking sealed cases",
      approach: "An arm could take sealed cases off the conveyor and stack them labels out. At 800 cases per shift, it still needs to handle changing case sizes without stacking crushed cases." },
  },
  portion: {
    work: "We scoop rice, vegetables and chicken from pans into meal trays on a moving belt.",
    volume: "We fill about 900 trays an hour.",
    exceptions: "Portions have to match by weight, and the chicken comes in uneven pieces.",
    advice: { verdict: "likely", scope: "portioning food into trays",
      approach: "An arm could repeat the same scoop and drop as trays pass. Uneven chicken pieces make it harder to match portion weights while keeping up with 900 trays per hour." },
  },
  totes: {
    work: "We lift full totes from a roller table onto the outbound conveyor.",
    volume: "We move about 150 totes an hour.",
    exceptions: "The weight varies and totes sometimes arrive sideways.",
    advice: { verdict: "unclear", scope: "your heaviest full totes",
      approach: "An arm could lift totes onto the outbound conveyor. At 150 totes per hour, the question is whether it can grip and lift the heaviest totes even when they arrive sideways." },
  },
  sort: {
    work: "We sort returned shirts, shoes and books into bins by type.",
    volume: "We sort about 600 items an hour.",
    exceptions: "Some shoe boxes look alike, and we set damaged returns aside.",
    advice: { verdict: "partial", scope: "sorting clear-cut returns",
      approach: "An arm could sort easy-to-identify returns into bins by type. Look-alike boxes and damaged returns could still need human checks to keep up with 600 items per hour." },
  },
  pick: {
    work: "We pick boxed items from shelves and put them in order totes.",
    volume: "We pick about 600 items per shift.",
    exceptions: "Labels look alike. Some boxes sit behind others or have a crushed corner.",
    advice: { verdict: "partial", scope: "picking accessible boxes",
      approach: "An arm could pick easy-to-reach boxes and put them in order totes. With 600 items per shift, look-alike labels and boxes hidden behind others could still call someone over." },
  },
  parcels: {
    work: "We lift boxes and envelopes from a pile onto a moving belt, one at a time.",
    volume: "We feed about 600 parcels an hour.",
    exceptions: "Flat mailers stick together and crushed cartons can jam the belt.",
    advice: { verdict: "partial", scope: "feeding easy-to-separate parcels",
      approach: "An arm could lift easy-to-separate parcels from the pile onto the belt. Stuck mailers can come up together and crushed cartons can jam the belt, so keeping up with 600 parcels per hour is still an open question." },
  },
};

export const sampleJob = (sample: SampleAnswer) => `${sample.work} ${sample.volume} ${sample.exceptions}`;
/** The headline a real result would have for this answer. Every sample has a scope, so there is always one. */
export const sampleHeadline = (sample: SampleAnswer) => jobHeadline({ ...sample.advice, question: null })!;
export const sampleText = (sample: SampleAnswer) => sample.advice.approach;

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
