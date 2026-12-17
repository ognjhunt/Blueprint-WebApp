import type { Scenario } from "./job-advice-cases";

// A separate set of everyday requests, including positive and negative evidence
// controls. Keep the expected answers out of the request and the product.
export const validation: Scenario[] = [
  { id: "print-finishing", kind: "packing_kitting", alternateKinds: ["other"], goal: "staffing", siteState: "OH",
    words: "We run a small print shop outside Columbus, Ohio. Every afternoon, someone takes stacks of finished flyers off the cutter, counts them into bundles of 50, and puts a paper band around each bundle. It takes about three hours a day. We’d like to free that person up to help with shipping. Some of the paper is glossy and sticks together, so the count has to be right. Could a robot help with this?",
    expected: { related: false }, focus: "Accurate counting despite sticking and fastening bundles. Shipping is the reassignment." },
  { id: "hotel-linens", kind: "laundry_folding", goal: null, siteState: "AZ",
    words: "At our Arizona inn we need something to fold clean towels and linens for the rooms. We wash them separately.",
    expected: { related: true }, focus: "Fold the clean linens. Washing happens elsewhere." },
  { id: "bench-parts", kind: "sorting", goal: "quality", siteState: null,
    words: "We sort used drill bits by diameter. The size stamped on the shank rubs off. We need fewer mistakes, so set anything unreadable aside for a machinist.",
    expected: { related: false, split: true }, focus: "Size identification and routing illegible markings to a person." },
  { id: "simple-bags", kind: "packing_kitting", goal: null, siteState: "UT",
    words: "In our Utah warehouse we put one item at a time into a plastic bag. Can a robot do just that part?",
    expected: { related: true }, focus: "Item into bag only. Do not add other operations." },
  { id: "studio-glaze", kind: "other", alternateKinds: ["pick_and_place"], goal: "quality", siteState: "ME",
    words: "We make mugs in Maine. Could a robot dip each mug in glaze, turn it upside down to drain and put it back on the rack? We want to reduce blemishes. Keep the unglazed foot completely dry.",
    expected: { related: false }, focus: "Control dipping depth and drainage. A generic pick does not establish this." },
  { id: "canteen", kind: "food_portioning", goal: "output", siteState: null,
    words: "At lunch we ladle soup into bowls. We serve 120 bowls per hour and need 180 bowls per hour. The chunks of potato should be spread evenly.",
    expected: { perHour: 120, targetPace: 180 }, focus: "Sustained servings with similar quantities of solids in each bowl." },
];
