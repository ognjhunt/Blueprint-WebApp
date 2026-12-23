import type { AdExample } from "./campaignTags";
import { HOME_CLIPS, type ExampleClip } from "./exampleClips";
import { JOB_EXAMPLES, parcelStarter, shelfStarter } from "./jobExamples";

const shelf: ExampleClip = {
  slug: "pick-shelves", title: "Pick items from shelves", answers: [],
  line: "A mobile robot with two arms picks boxed items from a shelf into an order tote.",
  checks: [
    "Can the arm reach the back of each shelf?",
    "Can it tell similar items apart if a label is hidden?",
    "Can it lift one item without pulling another along?",
  ],
};

const copy = {
  pack: {
    summary: "See if a robot could keep up with your busiest packing shift and where it may need help.",
    work: "We pack a different mix of bottles, tubes, jars and small boxes for each order.",
    volume: "We pack about 300 orders per shift.",
    exceptions: "Glass jars need extra padding. We set leaking bottles aside.",
  },
  pick: {
    summary: "See if a robot could pick items from your shelves and where it may need help.",
    work: "We pick boxed items from shelves and put them in order totes.",
    volume: "We pick about 600 items per shift.",
    exceptions: "Labels look alike. Some boxes sit behind others or have a crushed corner.",
  },
  sort: {
    summary: "See if a robot could feed parcels onto your sorter and where it may need help.",
    work: "We lift boxes and envelopes from a pile onto a moving belt, one at a time.",
    volume: "We feed about 600 parcels an hour.",
    exceptions: "Flat mailers stick together and crushed cartons can jam the belt.",
  },
  totes: {
    summary: "See if a robot could move totes onto your conveyor and where it may need help.",
    work: "We lift full totes from a roller table onto the outbound conveyor.",
    volume: "We move about 150 totes an hour.",
    exceptions: "The weight varies and totes sometimes arrive sideways.",
  },
  fold: {
    summary: "See if a robot could fold and stack towels in your laundry and where it may need help.",
    work: "We pull clean towels from a cart and fold them into stacks.",
    volume: "We fold about 500 towels per shift.",
    exceptions: "Bath towels and hand towels come out tangled. We set stained ones aside.",
  },
  palletize: {
    summary: "See if a robot could stack cases from your line and where it may need help.",
    work: "We move sealed cases from the conveyor onto a pallet.",
    volume: "We stack about 800 cases per shift.",
    exceptions: "Case sizes vary. Labels face out and we set crushed cases aside.",
  },
} satisfies Record<AdExample, { summary: string; work: string; volume: string; exceptions: string }>;

// Keep the same six places on a phone. On warehouse links, shelf picking takes
// the laundry slot. Derive the card and button order from one list.
export function adLanding(first: AdExample) {
  const jobs = JOB_EXAMPLES.map((job, index) => job.key === "fold" && first !== "fold"
    ? { starter: shelfStarter, clip: shelf }
    : { starter: first === "sort" && job.key === "sort" ? parcelStarter : job, clip: HOME_CLIPS[index] });
  const priority = first === "fold"
    ? ["fold", "sort", "totes", "pack", "palletize", "portion"]
    : [first, "pack", "pick", "palletize", "sort", "totes", "portion"];
  jobs.sort((a, b) => priority.indexOf(a.starter.key) - priority.indexOf(b.starter.key));
  const { summary, work, volume, exceptions } = copy[first];
  return {
    summary: summary + " Free. No email needed.",
    clips: jobs.map(job => job.clip),
    starters: jobs.map(job => job.starter),
    cards: [
      { key: "work", title: "What do you do by hand?", line: work },
      { key: "volume", title: "How often?", line: volume },
      { key: "exceptions", title: "What changes?", line: exceptions },
    ],
  };
}
export type AdStarters = ReturnType<typeof adLanding>["starters"];
