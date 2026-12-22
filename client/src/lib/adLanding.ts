import type { AdExample } from "./campaignTags";
import { HOME_CLIPS, type ExampleClip } from "./exampleClips";
import { JOB_EXAMPLES, shelfStarter } from "./jobExamples";

const shelf: ExampleClip = {
  slug: "pick-shelves", title: "Pick items from shelves", answers: [],
  line: "Warehouse aisle. A mobile arm picks a bagged shirt for an order.",
  still: "/illustrations/shelf-picking.webp",
  checks: [
    "Can the arm reach the back of each shelf?",
    "Can it tell similar sizes apart if a label folds over?",
    "Can it lift one bag without pulling another along?",
  ],
};

const copy = {
  pack: {
    summary: "See how an AI robot arm could pack your mix of orders.",
    work: "We pack bottles from bins into cartons. Each order is different.",
    volume: "We pack about 300 orders per shift.",
    exceptions: "Some bottles need extra padding. We set leaking bottles aside.",
  },
  pick: {
    summary: "See how a mobile robot could pick items from your shelves.",
    work: "We pick bagged shirts from shelves and put them in order totes.",
    volume: "We pick about 600 items per shift.",
    exceptions: "Sizes look alike. Bags can slide behind each other or tear.",
  },
  fold: {
    summary: "See how robot arms could fold and stack towels in your laundry.",
    work: "We pull clean towels from a cart and fold them into stacks.",
    volume: "We fold about 500 towels per shift.",
    exceptions: "Bath towels and hand towels come out tangled. We set stained ones aside.",
  },
  palletize: {
    summary: "See how a robot arm could stack cases from your line.",
    work: "We move sealed cases from the conveyor onto a pallet.",
    volume: "We stack about 800 cases per shift.",
    exceptions: "Case sizes vary. Labels face out and we set crushed cases aside.",
  },
};

// Keep the same six places on a phone. On warehouse links, shelf picking takes
// the laundry slot. Derive the card and button order from one list.
export function adLanding(first: AdExample) {
  const jobs = JOB_EXAMPLES.map((job, index) => job.key === "fold" && first !== "fold"
    ? { starter: shelfStarter, clip: shelf }
    : { starter: job, clip: HOME_CLIPS[index] });
  const priority = first === "fold"
    ? ["fold", "sort", "totes", "pack", "palletize", "portion"]
    : [first, "pack", "pick", "palletize", "sort", "totes", "portion"];
  jobs.sort((a, b) => priority.indexOf(a.starter.key) - priority.indexOf(b.starter.key));
  const { summary, work, volume, exceptions } = copy[first];
  return {
    summary: summary + " Free check. No email needed.",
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
