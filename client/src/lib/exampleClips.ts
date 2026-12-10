/**
 * The twelve computer-made example clips (11-second muted loops, 730x450) used by the development-only preview of where
 * clips could go on the home page (`/dev/example-clips`). The files live in `example-scenes/clips/photoreal/` and are
 * served in development through the symlink `client/public/example-clips`; nothing here is copied into the build.
 * Every job, site and answer is made up; the page says so.
 */
import type { CompanyResponseState } from "./companyResponses";

export type ExampleClip = { slug: string; title: string; line: string; answers: CompanyResponseState[] };

export const EXAMPLE_CLIP_LOOP_SECONDS = 11;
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
  { slug: "greenhouse-tomatoes", title: "Pick ripe tomato trusses", line: "Tomato glasshouse. Arm on a pipe-rail trolley.", answers: ["needs_something", "declined"] },
];

/** The home page's six example tiles (`JOB_EXAMPLES` keys) and the clip each one shows in option B. */
export const TILE_CLIP_SLUGS: Readonly<Record<string, string>> = {
  pack: "pack-orders", fold: "fold-towels", palletize: "palletize", portion: "portion-food", totes: "move-totes", sort: "sort-parcels",
};
