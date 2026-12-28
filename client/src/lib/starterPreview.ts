import { warehouseStarter, type TabStarter } from "./jobExamples";
import type { OfferJobType } from "./offerKinds";

// Preview content stays on the result page. The question identifies a physical limit without promising a capability.
const previews = {
  pick: {
    kind: "pick_and_place", poster: "pick-shelves", heading: "Pick boxes from shelves",
    question: "When labels look alike, can the arm pick the right box from the back row without moving its neighbors?",
  },
  sort: {
    kind: "sorting", poster: "sort-parcels", heading: "Feed parcels onto a sorter",
    question: "When two mailers stick together, can the robot separate them and place just one on the moving belt?",
  },
  pharmacy: {
    kind: "pick_and_place", poster: "pharmacy", heading: "Pick pharmacy orders",
    question: "Can the robot distinguish similar boxes when one label faces the back of the shelf?",
  },
  "machine-tending": {
    kind: "machine_tending", poster: null, heading: "Load and unload a CNC machine",
    question: "Can the arm seat each part in the fixture and detect when a part sits crooked?",
  },
  "hospital-carts": {
    kind: "transport", poster: "hospital-carts", heading: "Move hospital supply carts",
    question: "Which doors or elevators on the route would still need a person to help?",
  },
  "grocery-restock": {
    kind: "pick_and_place", poster: "grocery-restock", heading: "Restock grocery shelves",
    question: "Can the arm fit each item into its shelf space without knocking over the next row?",
  },
  "hotel-rooms": {
    kind: "other", poster: null, heading: "Reset a hotel room",
    question: "Moving towels and making a bed are different jobs. Can the robot stretch a fitted sheet over the last corner without pulling another loose?",
  },
  "trailer-loading": {
    kind: "other", poster: null, heading: "Load parcels into a trailer",
    question: "When parcel sizes change, can the robot place the next box without shifting the stack below it?",
  },
} satisfies Record<TabStarter | "pick" | "sort", { kind: OfferJobType; poster: string | null; heading: string; question: string }>;

export function starterPreview(words: string, tab?: TabStarter) {
  const key = tab ?? warehouseStarter(words)?.key;
  return key ? previews[key] : undefined;
}
