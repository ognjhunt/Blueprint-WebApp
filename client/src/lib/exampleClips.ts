/**
 * Computer-made example clips (muted, 73:45) and where they go (owner, 2026-12-10: the clips in the
 * hero card, six here and seven on /jobs, the packing clip on both): the home page's hero card shows `HOME_CLIPS`, the six kinds of its "Start from an
 * example" tiles, in that order; Find jobs shows `JOBS_CLIPS` in a section of its own. The files are `client/public/example-clips/`
 * (1022x630, 30 fps web copies, encoded by `scripts/media/encode-example-clips.sh`) with a poster each in `example-clip-posters/`.
 * Every job, site and answer is made up; the page says so. The home card's example answers carry the tags a site sees on
 * its job page today (owner, 2026-12-10): "Sent its offer", "Confirmed your request", "Applied", "Need more details".
 */
import type { CompanyResponseState } from "./companyResponses";
import type { EstimateNumbers } from "./jobEstimate";
import type { OfferJobType, PilotOfferTerms } from "./pilotOffers";
import type { RobotKind } from "./robotKinds";

/** One example company answer. Its tag is what the site's job page shows for it today (`siteResponseTag`): "Sent its offer" (`sentOffer`), "Confirmed your request" (`introductionPath: "asked"`), "Applied", "Need more details", "Not a fit". */
export type ExampleAnswer = { state: CompanyResponseState; sentOffer?: boolean; introductionPath?: "asked" | "sent" | "auto" };
const answer = (state: CompanyResponseState, extra: Omit<ExampleAnswer, "state"> = {}): ExampleAnswer => ({ state, ...extra });
const SENT_OFFER = answer("interested", { sentOffer: true });
const CONFIRMED = answer("interested", { introductionPath: "asked" });
const APPLIED = answer("interested");
const MORE = answer("needs_something");
const NOT_A_FIT = answer("declined");

export type ExampleClip = { slug: string; title: string; line: string; answers: ExampleAnswer[]; seconds?: number; checks?: readonly string[] };

/** How long a clip runs, unless it says otherwise (`seconds`). */
export const EXAMPLE_CLIP_SECONDS = 8;
/** How long a Find jobs example stays up before the next. The home card moves on when its clip ends, and after this long if the video never plays. */
export const EXAMPLE_CLIP_SHOWN_SECONDS = 11;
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
  { slug: "pack-orders", title: "Pack orders into cartons", line: "Two arms pack an order. One takes a bottle from the supply box and hands it to the other, which lays it in the carton.", answers: [SENT_OFFER, APPLIED, MORE] },
  { slug: "palletize", title: "Stack cases on a pallet", line: "An arm lifts sealed cases from the end of the line and stacks them on a pallet.", answers: [CONFIRMED, APPLIED, MORE] },
  { slug: "move-totes", title: "Move totes onto a conveyor", line: "A mobile robot with two arms lifts totes off a roller table and sets them on a conveyor belt.", answers: [APPLIED, MORE] },
  { slug: "pharmacy", title: "Pick a medicine box for a pickup order", line: "A mobile robot with two arms takes a boxed medicine from the shelf, scans it and puts it in the order tray.", answers: [] },
  { slug: "grocery-restock", title: "Restock the dairy shelves overnight", line: "A mobile robot with two arms fills the gaps on a dairy shelf from a crate.", answers: [MORE, NOT_A_FIT] },
  { slug: "hospital-carts", title: "Move a supply cart into its bay", line: "A mobile robot with two arms pushes a loaded supply cart into its marked bay.", answers: [APPLIED] },
  { slug: "fold-towels", title: "Fold towels and linens", line: "Two arms fold a clean towel at a commercial laundry station.", answers: [SENT_OFFER, APPLIED] },
  { slug: "portion-food", title: "Portion food into meal trays", line: "An arm scoops food from a pan and fills trays on a belt.", answers: [] },
  { slug: "sort-parcels", title: "Feed parcels onto a sorter", line: "Two arms take mixed parcels from a pile and lay them on the sorter belt.", answers: [SENT_OFFER, MORE] },
  { slug: "cafe-cups", title: "Fill cups from a tap dispenser", line: "Two arms work one tap. One holds the cup, the other pulls the handle.", answers: [NOT_A_FIT, MORE] },
  { slug: "datacentre-cables", title: "Move a fibre patch cord to another port", line: "Data hall cold aisle. Wheeled humanoid.", seconds: 11, answers: [] },
  { slug: "greenhouse-tomatoes", title: "Pick ripe tomato trusses", line: "A mobile robot with two arms cuts ripe trusses and lays them in a crate.", answers: [MORE, NOT_A_FIT] },
];

const bySlug = (slugs: readonly string[]) => slugs.map(slug => EXAMPLE_CLIPS.find(c => c.slug === slug)!);
export const HOME_CLIPS: readonly ExampleClip[] = bySlug(["pack-orders", "fold-towels", "palletize", "portion-food", "move-totes", "sort-parcels"]);
export const JOBS_CLIPS: readonly ExampleClip[] = bySlug(["pack-orders", "pharmacy", "grocery-restock", "hospital-carts", "cafe-cups", "datacentre-cables", "greenhouse-tomatoes"]);


/**
 * The home card's estimates (owner, 2026-12-16: the card shows what the example job costs now and what three example
 * companies' terms would save or cost, as the post page works it out; then "Build the figures" for all six examples).
 * One estimate per home clip, in `HOME_CLIPS` order, each for one person doing that clip's job. The figures are worked out
 * at run time from these numbers by `jobEstimate.ts`, never written as amounts, and each is shown on the panel of the
 * clip it belongs to (`slug`). Every company and figure is made up, and the card says "Example figures".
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
const hourly = (kind: RobotKind, hour: number, itemsPerHour: number) =>
  exampleTerms({ sitePays: { kind: "by_robot" }, fleet: [{ kind, rates: { hour } }], itemsPerHour });
const monthly = (kind: RobotKind, month: number, itemsPerHour: number) =>
  exampleTerms({ sitePays: { kind: "by_robot" }, fleet: [{ kind, rates: { month } }], itemsPerHour });
const perItem = (price: number) => exampleTerms({ sitePays: { kind: "per_item", low: price, high: price } });
const companies = (a: PilotOfferTerms, b: PilotOfferTerms, c: PilotOfferTerms): readonly ClipEstimateCompany[] =>
  [{ name: "Company A", terms: a }, { name: "Company B", terms: b }, { name: "Company C", terms: c }];

/*
 * Where the figures come from (2026-12-16):
 * - Pay an hour: the post page's starting pay for each kind (`EXAMPLE_PAY_BY_KIND` in jobEstimate.ts; a test checks
 *   they match).
 * - Hours a week: an estimate, not sourced (two 40-hour shifts; laundry seven 8-hour days).
 * - Hand pace: packing 40 (published figures range 20 to 60); folding 100 (80 to 120, weakly sourced); cases 250 (a
 *   material-handling dealer's "rough estimate" of 180 to 360); portions 900 (a robot company's statement of 15 to 20
 *   trays a minute per worker); tote trips 120 (an estimate, nothing published); parcels 1,200 (a conveyor maker's
 *   1,000 to 1,300 per operator).
 * - Hourly and monthly rates are real published prices, each from one company: $14 and $18 an hour is one company's
 *   price list for palletizing and picking, borrowed for packing and folding where nobody publishes a price; $12 and
 *   $16 an hour is a kitchen-robot company's published price; $2,500 a month is one company's published "starting at"
 *   price for humanoids; $8,500 a month was reported from a securities filing.
 * - Per-item prices: nobody publishes one; set 20 to 47 percent under the hand cost per item, following one company's
 *   statement of "10–50% below your cost per pick".
 * - Robot paces behind "2 robots": a folding robot at 60 percent of a person's pace and a humanoid moving 66 totes an
 *   hour are published claims; the packing robot at half pace and the parcel robot at 900 an hour are estimates.
 * - Set-up charges (published ones are $10,000 and $25,000) are not in the card.
 */
export const HOME_CLIP_ESTIMATES: readonly ClipEstimate[] = [
  { slug: "pack-orders", kind: "packing_kitting", verb: "packing",
    numbers: { people: 1, weekHours: 80, payAnHour: 17, perHour: 40 },
    companies: companies(hourly("arm", 14, 40), perItem(0.34), hourly("arm", 18, 20)) },
  { slug: "fold-towels", kind: "laundry_folding", verb: "folding",
    numbers: { people: 1, weekHours: 56, payAnHour: 17, perHour: 100 },
    companies: companies(hourly("arm", 14, 60), perItem(0.13), hourly("arm", 18, 60)) },
  { slug: "palletize", kind: "palletizing", verb: "stacking",
    numbers: { people: 1, weekHours: 80, payAnHour: 19, perHour: 250 },
    companies: companies(hourly("mobile_arm", 14, 300), perItem(0.06), hourly("mobile_arm", 18, 300)) },
  { slug: "portion-food", kind: "food_portioning", verb: "making",
    numbers: { people: 1, weekHours: 80, payAnHour: 17, perHour: 900 },
    companies: companies(hourly("arm", 12, 900), perItem(0.01), hourly("arm", 16, 900)) },
  { slug: "move-totes", kind: "transport", verb: "making",
    numbers: { people: 1, weekHours: 80, payAnHour: 19, perHour: 120 },
    companies: companies(monthly("humanoid", 2500, 66), perItem(0.12), monthly("humanoid", 8500, 66)) },
  { slug: "sort-parcels", kind: "sorting", verb: "feeding",
    numbers: { people: 1, weekHours: 80, payAnHour: 18, perHour: 1200 },
    companies: companies(monthly("humanoid", 2500, 1200), perItem(0.01), monthly("humanoid", 8500, 900)) },
];
