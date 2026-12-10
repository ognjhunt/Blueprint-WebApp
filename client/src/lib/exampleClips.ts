/**
 * The twelve computer-made example clips (muted loops, 730x450) and where they go (owner, 2026-12-10: the clips in the
 * hero card, six here and six on /jobs): the home page's hero card shows `HOME_CLIPS`, the six kinds of its "Start from an
 * example" tiles, in that order; Find jobs shows `JOBS_CLIPS` in a section of its own. The files are `client/public/example-clips/`
 * (web copies of the masters in `example-scenes/clips/photoreal/`) with a poster each in `example-clip-posters/`.
 * Every job, site and answer is made up; the page says so.
 */
import type { CompanyResponseState } from "./companyResponses";

export type ExampleClip = { slug: string; title: string; line: string; answers: CompanyResponseState[]; seconds?: number };

/** A clip's length unless it says otherwise; the card moves on after `clipSeconds`, so no clip has to be exactly this long. */
export const EXAMPLE_CLIP_LOOP_SECONDS = 11;
export const clipSeconds = (clip: ExampleClip) => clip.seconds ?? EXAMPLE_CLIP_LOOP_SECONDS;
export const EXAMPLE_CLIPS_NOTE = "Computer-made examples, not real sites.";
export const clipSrc = (slug: string) => `/example-clips/${slug}.mp4`;
export const clipPoster = (slug: string) => `/example-clip-posters/${slug}.jpg`;

export const EXAMPLE_CLIPS: readonly ExampleClip[] = [
  { slug: "pack-orders", title: "Pack orders into cartons", line: "Warehouse packing station. Two fixed arms with parallel grippers.", answers: ["interested", "needs_something", "declined"] },
  { slug: "palletize", title: "Stack cases on a pallet at the end of a packaging line", line: "Plant end of line. Arm with a suction tool on a mobile base.", answers: ["interested", "interested", "needs_something"] },
  { slug: "move-totes", title: "Move totes from a cart lane onto a conveyor", line: "Warehouse tote transfer point. Legged humanoid.", answers: ["interested", "declined"] },
  { slug: "pharmacy", title: "Pick a medicine box for a pickup order", line: "Pharmacy back room. Wheeled humanoid with two arms and a lift.", answers: [] },
  { slug: "grocery-restock", title: "Restock the dairy shelves overnight", line: "Grocery store at night. Wheeled humanoid with two hands.", answers: ["needs_something", "declined"] },
  { slug: "hospital-carts", title: "Move a supply cart into its bay", line: "Hospital service corridor. Wheeled humanoid.", answers: ["interested"] },
  { slug: "fold-towels", title: "Fold towels and linens", line: "Hotel laundry room. Two fixed arms with parallel grippers on floor pedestals.", answers: ["interested", "interested", "declined"] },
  { slug: "portion-food", title: "Portion food into meal trays", line: "Food plant assembly room. Fixed arm with a portioning scoop.", answers: [] },
  { slug: "sort-parcels", title: "Feed parcels onto a sorting belt, label up", line: "Parcel sorter induction. Humanoid on two legs.", answers: ["interested", "needs_something"] },
  { slug: "cafe-cups", title: "Fill cups from a tap dispenser", line: "Café counter. Wheeled humanoid with two hands.", answers: ["declined", "needs_something"] },
  { slug: "datacentre-cables", title: "Move a fibre patch cord to another port", line: "Data hall cold aisle. Wheeled humanoid.", answers: [] },
  { slug: "greenhouse-tomatoes", title: "Pick ripe tomato trusses", line: "Tomato glasshouse. Arm on a pipe-rail trolley.", answers: ["needs_something", "declined"], seconds: 10.5 },
];

const bySlug = (slugs: readonly string[]) => slugs.map(slug => EXAMPLE_CLIPS.find(c => c.slug === slug)!);
export const HOME_CLIPS: readonly ExampleClip[] = bySlug(["pack-orders", "fold-towels", "palletize", "portion-food", "move-totes", "sort-parcels"]);
export const JOBS_CLIPS: readonly ExampleClip[] = bySlug(["pharmacy", "grocery-restock", "hospital-carts", "cafe-cups", "datacentre-cables", "greenhouse-tomatoes"]);
