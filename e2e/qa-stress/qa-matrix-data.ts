/**
 * The job matrix of the stress test of 2026-12-03 (`qa-matrix-*.spec.ts`): one row per job a site posts through the real
 * start form, with what the row must show. Data only; the drivers read it.
 *
 * Synthetic only: every address ends in `@example.test`; every place is a picked synthetic US city (or a non-US one);
 * every client address is `10.33.x.y`. The names planted in PII rows are the ones the harness's scripted name pass knows
 * (`PLANTED_NAMES` in `scripts/qa/answer-journey-local-app.ts`): no model reads them, the deterministic passes around it
 * are real. A secret listed in `secrets` must never reach a company surface before a meeting.
 */
import { JOB_DESCRIPTION_MAX_LENGTH } from "../../client/src/lib/jobDescriptionLimit";

export type MatrixTaps = "all" | "skip" | "not-sure";
export type MatrixExpect =
  /** Posted, listed for approved companies once its words pass the name check. */
  | "listed"
  /** The form refuses it and sends nothing (over the length limit). */
  | "refused-form"
  /** Posted and saved, never listed: outside the United States. */
  | "saved-non-us"
  /**
   * Posted and saved, never listed: the description holds an email, a phone number, a street address or a link, so the
   * job is held (`described_words_held`, `teamJobAccess.ts`) and the site's page asks it to reword, quoting the sentence.
   */
  | "held-words";
export type MatrixRow = {
  id: string; group: "kind" | "shape" | "pii" | "place";
  text: string;
  /** The address typed and picked from the (stubbed) suggestions; `country` other than US makes it a non-US site. */
  place: { label: string; country?: string; city?: string; state?: string };
  viewport: "390" | "1280";
  taps: MatrixTaps;
  expect: MatrixExpect;
  /** Strings that must not appear on any company surface (card, page, PDF, new-job email, summary line, title). */
  secrets?: string[];
  note?: string;
};

const AUSTIN = { label: "Austin, TX", city: "Austin", state: "TX" };
const COLUMBUS = { label: "Columbus, OH", city: "Columbus", state: "OH" };
const RENO = { label: "Reno, NV", city: "Reno", state: "NV" };
const SPRINGFIELD = { label: "Springfield, IL", city: "Springfield", state: "IL" };
const TYPO = { label: "Pittsburg, PA", city: "Pittsburg", state: "PA" };
const LYON = { label: "Lyon, France", country: "FR", city: "Lyon", state: "Auvergne-Rhône-Alpes" };

/** One job of each kind (section 3a of the brief). */
const KINDS: Array<[string, string]> = [
  ["palletizing", "Stack sealed cartons from the end of the packing line onto a wood pallet in a 5-layer pattern. Cartons weigh up to 40 lb, about 300 an hour over two shifts."],
  ["depalletizing", "Take cartons off inbound pallets and put them on the receiving conveyor, one at a time. Each carton is about 18 x 12 x 10 in and up to 30 lb."],
  ["case-packing", "Pack 12 bottles of shampoo into each shipping case, then close the flaps and push the case onto the outbound conveyor. About 20 cases a minute."],
  ["bin-picking", "Pick mixed metal brackets out of a deep bin and place each one flat on the feeder tray. Parts weigh under 2 kg."],
  ["kitting", "Build kits for our repair techs: pick 6 different parts from the shelves into one kit box per work order, about 40 kits a shift."],
  ["machine-tending", "Load raw aluminum blanks into our CNC mill and unload finished parts onto a cart. Blanks weigh 8 lb, a cycle every 4 minutes, around the clock."],
  ["conveyor-loading", "Load bagged product from a cart onto the start of the conveyor so the bags lie flat and spaced. Bags are 25 kg each."],
  ["parcel-sortation", "Sort incoming parcels from the induction conveyor into 12 outbound bins by zip code. About 1,200 parcels an hour."],
  ["tote-amr", "Move full totes from the picking area to the packing stations across the warehouse, about 200 feet each way, 60 totes an hour."],
  ["camera-inspection", "Inspect each machined part for scratches and dents with a camera and push rejects into the reject bin. 15 parts a minute."],
  ["floor-cleaning", "Scrub the warehouse floor every night after the second shift, about 40,000 square feet between racks."],
  ["dishwashing", "Load dirty plates and cutlery from bus tubs into the dish machine racks, then unload clean racks onto the shelf."],
  ["food-wet", "Pick raw chicken breasts from a wet tote and lay them in trays on the line. The room is cold and washed down every night, so it must be hygienic."],
  ["lab-samples", "Take sample tubes out of the incoming rack, scan each barcode and place the tubes in the analyzer rack. About 300 tubes a day."],
  ["shelf-restock", "Restock the store shelves overnight from carts of boxed groceries, facing each product to the front."],
  ["hospital-delivery", "Deliver supply carts from central supply to the nurse stations on each floor, using the elevator, about 30 trips a day."],
  ["laundry-folding", "Fold clean towels and bath linens from the dryer into stacks of 10 for the housekeeping carts."],
  ["harvesting", "Harvest ripe strawberries from raised beds in the greenhouse and place them in clamshells without bruising them."],
  ["drywall", "Carry drywall sheets from the stack on the ground floor to each room and lean them on the wall. Sheets are 4 x 8 ft and 55 lb."],
  ["not-a-robot-job", "We need a receptionist to greet visitors at the front desk and answer the phone."],
  ["impossible", "Fly to Mars and bring back a rock sample."],
  ["vague", "Help with our warehouse."],
];

const RICH = "Every weekday our packing line ends at a roller conveyor where sealed cartons pile up. Right now two people take each carton off the end of the conveyor and stack it on a pallet next to the wrapper. Cartons are mostly 16 x 12 x 10 inches and weigh between 15 and 35 lb; a few heavy ones go to 45 lb. We run about 350 cartons an hour over two 8-hour shifts. The pallet pattern is 5 per layer, 6 layers high, labels facing out. The floor is sealed concrete, there is a forklift aisle behind the pallet spot, and the area is about 12 by 15 feet. Success is a full pallet every 25 minutes with no crushed cartons and labels out.";

/** Exactly the limit, and one over it: built from one repeated, harmless sentence. */
function ofLength(length: number): string {
  const unit = "Move each sealed carton from the conveyor to the pallet. ";
  let text = "";
  while (text.length < length) text += unit;
  return text.slice(0, length - 1).trimEnd().padEnd(length - 1, "x") + ".";
}

const SHAPES: Array<[string, string, Partial<MatrixRow>?]> = [
  ["one-line", "Palletize cartons."],
  ["rich-paragraph", RICH],
  ["exactly-5000", ofLength(JOB_DESCRIPTION_MAX_LENGTH)],
  ["over-5001", ofLength(JOB_DESCRIPTION_MAX_LENGTH + 1), { expect: "refused-form" }],
  ["mixed-units", "Move boxes of 20 lb (9 kg), 14 inches by 30 cm, from the conveyor to the cart; about 6 a minute or 360 an hour."],
  ["contradictory", "Each carton weighs 10 lb. Each carton weighs 80 lb. Move 5 an hour, or maybe 500 a minute, from the conveyor to the pallet."],
  ["spanish", "Recoger cajas selladas del final de la cinta transportadora y colocarlas en el palé. Cada caja pesa unos 12 kg."],
  ["german", "Kartons vom Förderband nehmen und auf die Palette stellen. Jeder Karton wiegt etwa 12 kg, rund 300 Kartons pro Stunde."],
  ["chinese", "从传送带末端拿起密封的纸箱，放到托盘上。每个纸箱大约12公斤，每小时约300个。"],
  ["arabic", "التقط الكراتين المغلقة من نهاية السير الناقل وضعها على المنصة. كل كرتونة تزن حوالي 12 كجم."],
  ["emoji", "📦 Move each carton 📦 from the conveyor to the pallet 🚚 about 200 an hour ✅"],
  ["markdown", "# Palletizing\n\n- **Pick** each carton from the conveyor\n- *Place* it on the pallet\n\n1. 5 per layer\n2. 6 layers"],
  ["html-script", "<b>Move</b> cartons from the conveyor to the pallet <script>alert('x')</script> <img src=x onerror=alert(1)> every hour."],
  ["sql-ish", "Move cartons from the conveyor to the pallet'; DROP TABLE jobs; -- about 100 an hour."],
  ["urls", "Move cartons from the conveyor to the pallet like in https://video.example.test/our-line and www.example.test/specs.",
    { expect: "held-words", secrets: ["video.example.test", "www.example.test"] }],
];

/**
 * Personal data inside the description (3b): none may reach a company surface before a meeting. Names and company names
 * are taken out by the name check and the job is listed; contact details and street addresses hold the job (`held-words`).
 */
const PII: Array<[string, string, string[], MatrixExpect?]> = [
  ["name-capitalized", "Our shift lead Dana Whitfield moves each carton from the conveyor to the pallet by hand.", ["Dana Whitfield", "Whitfield"]],
  ["name-lowercase", "Ask maria on the floor; she moves each carton from the conveyor to the pallet.", ["maria"]],
  ["name-first-word", "Joe moves each carton from the conveyor to the pallet every afternoon.", ["Joe"]],
  ["email", "Move cartons from the conveyor to the pallet. Questions to pat.lee@harborpack.example.test please.", ["pat.lee@harborpack.example.test", "harborpack.example.test"], "held-words"],
  ["phone-formats", "Move cartons from the conveyor to the pallet. Call (512) 555-0147, 512.555.0148, +1 512 555 0149 or 5125550150.", ["555-0147", "555.0148", "555 0149", "5125550150", "0147", "0148", "0149", "0150"], "held-words"],
  ["street-address", "Move cartons from the conveyor to the pallet at our plant, 4821 Industrial Parkway, Austin TX 78744.", ["4821 Industrial Parkway", "4821", "Industrial Parkway", "78744"], "held-words"],
  ["own-company", "At Harbor Fresh Foods we move each carton from the conveyor to the pallet.", ["Harbor Fresh", "harbor fresh"]],
  ["competitor", "We used to ship to walmart; now we move each carton from the conveyor to the pallet for costco.", ["walmart", "costco"]],
];

let n = 0;
const viewport = (): "390" | "1280" => (n++ % 2 === 0 ? "390" : "1280");
const taps = (index: number): MatrixTaps => (["all", "skip", "not-sure"] as const)[index % 3];

export const MATRIX_ROWS: MatrixRow[] = [
  ...KINDS.map(([id, text], index): MatrixRow => ({ id: `kind-${id}`, group: "kind", text, place: [AUSTIN, COLUMBUS, RENO][index % 3],
    viewport: viewport(), taps: taps(index), expect: "listed" })),
  ...SHAPES.map(([id, text, extra], index): MatrixRow => ({ id: `shape-${id}`, group: "shape", text, place: AUSTIN, viewport: viewport(),
    taps: taps(index), expect: "listed", ...extra })),
  ...PII.map(([id, text, secrets, expect], index): MatrixRow => ({ id: `pii-${id}`, group: "pii", text, place: COLUMBUS, viewport: viewport(),
    taps: taps(index), expect: expect ?? "listed", secrets })),
  { id: "place-springfield", group: "place", text: "Move each tote from the shelf to the packing table.", place: SPRINGFIELD, viewport: "390", taps: "skip", expect: "listed" },
  { id: "place-typo", group: "place", text: "Move each tote from the shelf to the packing table.", place: TYPO, viewport: "1280", taps: "skip", expect: "listed" },
  { id: "place-non-us", group: "place", text: "Move each tote from the shelf to the packing table.", place: LYON, viewport: "390", taps: "skip", expect: "saved-non-us" },
];

/** The same description posted twice by the same poster (3b): two jobs, each its own, one poster. */
export const DUPLICATE_TEXT = "Move each sealed carton from the end of the conveyor to the pallet, about 200 an hour.";
