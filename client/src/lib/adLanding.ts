import type { AdExample } from "./campaignTags";
import { HOME_CLIPS, type ExampleClip } from "./exampleClips";
import { JOB_EXAMPLES, parcelStarter, shelfStarter } from "./jobExamples";
import { SAMPLE_ANSWERS, type SampleKey } from "./sampleAnswers";

const shelf: ExampleClip = { slug: "pick-shelves", title: "Pick items from shelves", answers: [] };

// The ad's line under the headline, and the example job its three cards describe (`sampleAnswers.ts`). The "sort" ad is
// the parcel job.
const copy = {
  pack: { sample: "pack", summary: "See if a robot could keep up with your busiest packing shift and where it may need help." },
  pick: { sample: "pick", summary: "See if a robot could pick items from your shelves and where it may need help." },
  sort: { sample: "parcels", summary: "See if a robot could feed parcels onto your sorter and where it may need help." },
  totes: { sample: "totes", summary: "See if a robot could move totes onto your conveyor and where it may need help." },
  fold: { sample: "fold", summary: "See if a robot could fold and stack towels in your laundry and where it may need help." },
  palletize: { sample: "palletize", summary: "See if a robot could stack cases from your line and where it may need help." },
} satisfies Record<AdExample, { sample: SampleKey; summary: string }>;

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
  const { summary, sample } = copy[first];
  const { work, volume, exceptions } = SAMPLE_ANSWERS[sample];
  return {
    summary: summary + " Explore how Fullshift could manage a robot you own.",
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
