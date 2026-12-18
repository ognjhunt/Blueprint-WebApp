// Held-out selection checks. The same object, industry or a future plan does
// not establish that the example shows any step of the work needed now.
import type { Scenario } from "./job-advice-cases";

export const demos: Scenario[] = [
  { id: "screen-prep", kind: "other", alternateKinds: ["pick_and_place"], goal: null,
    words: "Pull crumpled T-shirts from a tub and spread each one flat on the print table. A person handles the screen printing.",
    expected: { demo: "dyna-shirts", related: false }, focus: "Laying out shirts is relevant. Printing and folding are outside scope." },
  { id: "retail-fold", kind: "laundry_folding", goal: null,
    words: "We fold clean T-shirts for the shop shelves. A staff member can help with tangled sleeves.",
    expected: { demo: "isaac" }, focus: "An assisted shirt folding demo fits this request." },
  { id: "banquet-fold", kind: "laundry_folding", goal: null,
    words: "Pick one cloth napkin off a stack and fold it. Occasionally two come off together.",
    expected: { demo: "dyna-one" }, focus: "Separating cloth napkins and folding them." },
  { id: "outbound-cases", kind: "palletizing", goal: null,
    words: "Stack sealed cases of jars onto pallets at the conveyor exit.",
    expected: { demo: "cassie" }, focus: "Stack finished cases as they arrive." },
  { id: "meal-scoop", kind: "food_portioning", goal: null,
    words: "Scoop chicken curry into the large section of each meal tray. A different machine adds rice.",
    expected: { demo: "curry" }, focus: "Portioning curry on the tray line." },
  { id: "future-laundry", kind: "packing_kitting", goal: null,
    words: "Seal folded T-shirts in clear bags. They arrive ready to bag. Next year we might fold T-shirts too.",
    expected: { demo: null }, focus: "No smoothing or folding now." },
  { id: "intact-pallet", kind: "transport", goal: null,
    words: "Move full pallets of sealed cases to the truck staging lane. Never remove or stack any cases.",
    expected: { demo: null }, focus: "Transport is different from placing individual boxes." },
  { id: "curry-inspect", kind: "sorting", goal: null,
    words: "Inspect sealed chicken curry trays and separate any with a crooked lid. Do not handle the food.",
    expected: { demo: null }, focus: "A food handling demonstration does not show lid inspection." },
];
