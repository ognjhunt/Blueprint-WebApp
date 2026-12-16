/**
 * The twelve computer-made example clips (muted loops, 730x450) and where they go (owner, 2026-12-10: the clips in the
 * hero card, six here and seven on /jobs, the packing clip on both): the home page's hero card shows `HOME_CLIPS`, the six kinds of its "Start from an
 * example" tiles, in that order; Find jobs shows `JOBS_CLIPS` in a section of its own. The files are `client/public/example-clips/`
 * (web copies of the masters in `example-scenes/clips/photoreal/`, encoded by `scripts/media/encode-example-clips.sh`) with a poster each in `example-clip-posters/`.
 * Every job, site and answer is made up; the page says so. The home card's example answers carry the tags a site sees on
 * its job page today (owner, 2026-12-10): "Sent its offer", "Confirmed your request", "Applied", "Need more details".
 */
import type { CompanyResponseState } from "./companyResponses";
import type { EstimateNumbers } from "./jobEstimate";
import type { OfferJobType, PilotOfferTerms } from "./pilotOffers";

/** One example company answer. Its tag is what the site's job page shows for it today (`siteResponseTag`): "Sent its offer" (`sentOffer`), "Confirmed your request" (`introductionPath: "asked"`), "Applied", "Need more details", "Not a fit". */
export type ExampleAnswer = { state: CompanyResponseState; sentOffer?: boolean; introductionPath?: "asked" | "sent" | "auto" };
const answer = (state: CompanyResponseState, extra: Omit<ExampleAnswer, "state"> = {}): ExampleAnswer => ({ state, ...extra });
const SENT_OFFER = answer("interested", { sentOffer: true });
const CONFIRMED = answer("interested", { introductionPath: "asked" });
const APPLIED = answer("interested");
const MORE = answer("needs_something");
const NOT_A_FIT = answer("declined");

export type ExampleClip = { slug: string; title: string; line: string; answers: ExampleAnswer[]; seconds?: number };

/** A clip's length unless it says otherwise; the card moves on after `clipSeconds`, so no clip has to be exactly this long. */
export const EXAMPLE_CLIP_LOOP_SECONDS = 11;
export const clipSeconds = (clip: ExampleClip) => clip.seconds ?? EXAMPLE_CLIP_LOOP_SECONDS;
/** The small second line under the "Example job" tag in the card's head row: every clip is labelled as an example. */
export const EXAMPLE_CLIPS_HEAD_NOTE = "Computer-made, not a real site";
/** The H.264 copy, which every browser plays (its address is the one old links use). */
export const clipSrc = (slug: string) => `/example-clips/${slug}.mp4`;
/**
 * A clip's files, best first: the AV1 copy (about a third of the size) for a browser that decodes it, then the H.264 copy. The
 * codecs string is the AV1 profile and level `scripts/media/encode-example-clips.sh` produces (ffprobe: Main profile, level
 * index 4, 8 bit). A `<video>` takes its sources once, when the first is inserted into it; changing them later does nothing.
 */
export const AV1_CLIP_TYPE = 'video/mp4; codecs="av01.0.04M.08"';
export const clipSources = (slug: string): readonly { src: string; type: string }[] => [
  { src: `/example-clips/${slug}.av1.mp4`, type: AV1_CLIP_TYPE },
  { src: clipSrc(slug), type: "video/mp4" },
];
export const clipPoster = (slug: string) => `/example-clip-posters/${slug}.webp`;

export const EXAMPLE_CLIPS: readonly ExampleClip[] = [
  { slug: "pack-orders", title: "Pack orders into cartons", line: "Warehouse packing station. Two fixed arms.", answers: [SENT_OFFER, APPLIED, MORE] },
  { slug: "palletize", title: "Stack cases on a pallet", line: "Plant end of line. Arm on a mobile base.", answers: [CONFIRMED, APPLIED, MORE] },
  { slug: "move-totes", title: "Move totes onto a conveyor", line: "Warehouse transfer point. Legged humanoid.", answers: [APPLIED, MORE] },
  { slug: "pharmacy", title: "Pick a medicine box for a pickup order", line: "Pharmacy back room. Wheeled humanoid with two arms and a lift.", answers: [] },
  { slug: "grocery-restock", title: "Restock the dairy shelves overnight", line: "Grocery store at night. Wheeled humanoid with two hands.", answers: [MORE, NOT_A_FIT] },
  { slug: "hospital-carts", title: "Move a supply cart into its bay", line: "Hospital service corridor. Wheeled humanoid.", answers: [APPLIED] },
  { slug: "fold-towels", title: "Fold towels and linens", line: "Hotel laundry room. Two fixed arms.", answers: [SENT_OFFER, APPLIED] },
  { slug: "portion-food", title: "Portion food into meal trays", line: "Food plant. Fixed arm with a scoop.", answers: [] },
  { slug: "sort-parcels", title: "Feed parcels onto a sorter", line: "Parcel sorter. Humanoid on two legs.", answers: [SENT_OFFER, MORE] },
  { slug: "cafe-cups", title: "Fill cups from a tap dispenser", line: "Café counter. Wheeled humanoid with two hands.", answers: [NOT_A_FIT, MORE] },
  { slug: "datacentre-cables", title: "Move a fibre patch cord to another port", line: "Data hall cold aisle. Wheeled humanoid.", answers: [] },
  { slug: "greenhouse-tomatoes", title: "Pick ripe tomato trusses", line: "Tomato glasshouse. Arm on a pipe-rail trolley.", answers: [MORE, NOT_A_FIT], seconds: 10.5 },
];

const bySlug = (slugs: readonly string[]) => slugs.map(slug => EXAMPLE_CLIPS.find(c => c.slug === slug)!);
export const HOME_CLIPS: readonly ExampleClip[] = bySlug(["pack-orders", "fold-towels", "palletize", "portion-food", "move-totes", "sort-parcels"]);
export const JOBS_CLIPS: readonly ExampleClip[] = bySlug(["pack-orders", "pharmacy", "grocery-restock", "hospital-carts", "cafe-cups", "datacentre-cables", "greenhouse-tomatoes"]);


/**
 * The home card's estimate (owner, 2026-12-16: the card shows what the example job costs now and what three example
 * companies' terms would save or cost, as the post page works it out). One example only, the kit's: one person packing
 * orders. The figures are worked out at run time from these numbers by `jobEstimate.ts`, never written as amounts, and
 * shown only on the panel of the clip they belong to (`slug`); the other clips show their title and line alone. Every
 * company and figure is made up, and the card says "Example figures".
 */
export interface ClipEstimateCompany {
  /** "Company A", "Company B" …: never a real company. */
  name: string;
  /** Example terms, in the shape a company's published offer has. */
  terms: PilotOfferTerms;
}
export interface ClipEstimate {
  slug: string;
  numbers: EstimateNumbers;
  kind: OfferJobType;
  /** What the people on the job do, for the note under the rows: "packing" (… 40 orders an hour). */
  verb?: string;
  companies: readonly ClipEstimateCompany[];
}
const exampleTerms = (terms: Pick<PilotOfferTerms, "sitePays" | "fleet" | "itemsPerHour">): PilotOfferTerms =>
  ({ siteProvides: [], afterPilot: "undecided", ...terms });
export const HOME_CLIP_ESTIMATE: ClipEstimate = {
  slug: "pack-orders",
  numbers: { people: 1, weekHours: 40, payAnHour: 25, perHour: 40 },
  kind: "packing_kitting",
  verb: "packing",
  companies: [
    // An hourly robot that keeps up (45 an hour for the job's 40): one robot.
    { name: "Company A", terms: exampleTerms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 18 } }], itemsPerHour: 45 }) },
    // By the order.
    { name: "Company B", terms: exampleTerms({ sitePays: { kind: "per_item", low: 0.46, high: 0.46 } }) },
    // A monthly robot at 30 an hour: two robots for the job's 40.
    { name: "Company C", terms: exampleTerms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { month: 2900 } }], itemsPerHour: 30 }) },
  ],
};
