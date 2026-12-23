import type { OfferJobType } from "./pilotOffers";

// The copy comes from a reviewed vocabulary. Neither scraped text nor a private
// job description is ever interpolated into an outbound message.
export const observations = {
  packing_kitting: [
    ["packing mixed orders", "place different items in the same carton", "switching grips between products can slow down a packing line", "Can it finish a mixed order, including fill and paperwork, at a steady pace?"],
    ["choosing a box", "select a carton for a group of products", "the right box depends on the whole order", "How often does someone have to repack an order?"],
  ],
  pick_and_place: [
    ["picking bagged items", "lift a flexible bag from a shelf and place it in a tote", "soft packaging changes shape when the gripper closes", "How often does the robot need a second grip or help from a person?"],
    ["picking varied items", "pick different products from the same bin", "items can block one another inside a bin", "Can it reach items at the bottom without slowing down?"],
  ],
  palletizing: [
    ["stacking mixed cases", "stack cases of different sizes on a pallet", "each new case can change where the next one should go", "Will the cases stay in place when a forklift moves the full pallet?"],
    ["handling uneven cases", "adjust its grip on a dented carton", "a damaged corner can interrupt the entire line", "How often does a person need to clear a rejected case?"],
  ],
  transport: [["moving loaded totes", "transfer a tote between stations", "the handoff can take as long as the trip", "How does it handle a blocked aisle or a full station?"]],
  sorting: [["sorting parcels", "separate parcels and feed them onto a sorter", "overlapping parcels can create double feeds", "How many missorts occur over a full shift?"]],
  machine_tending: [["loading a machine", "orient a part before loading a fixture", "a poorly seated part can stop a cycle", "How does it detect a misaligned part?"]],
  unloading: [["unloading cartons", "remove individual cases from a mixed load", "the next usable grip changes as the load comes apart", "Can it clear the final row safely?"]],
  cleaning: [["cleaning around obstacles", "adapt a cleaning path around furniture", "rooms often change between visits", "What areas still need a manual pass?"]],
  laundry_folding: [["folding towels", "straighten and fold a loose towel", "finding the edges can take longer than the fold", "Can it separate tangled towels and keep a consistent fold?"]],
  food_portioning: [["portioning food", "adjust a portion as the product changes shape", "uneven pieces can change the weight of each serving", "How often do portions need a manual correction?"]],
  other: [],
} satisfies Record<OfferJobType, string[][]>;

export const researchOrigins = ["Codex", "Claude Code", "Staff"] as const;
export type Signal = {
  origin?: typeof researchOrigins[number];
  id: string; company: string; url: string; quote: string; seen: string; kinds: OfferJobType[];
  challenges: string[]; decision?: "dismiss" | "demo" | "trial"; kind?: OfferJobType;
  action?: number; published?: string; reviewed?: string;
};
export type Finding = Signal & { decision: "demo" | "trial"; kind: OfferJobType; action: number; published: string; reviewed: string };
export type DispatchChoice = { channel: "progress"; finding: string } | { channel: "roundup"; month: string };
export const steps = ["requested", "accepted", "introduced", "pilot", "deployed"] as const;
export type Milestone = typeof steps[number];
export const stageLabels = {
  requested: "Meeting requested", accepted: "Provider interested", introduced: "Agreed to meet",
  pilot: "On-site trial started", deployed: "Deployed",
};
export type ResearchDeskData = {
  week?: string; checked: number; failures: string[]; first: number; signals: Signal[];
  groups: { kind: OfferJobType; requests: number; qualified: number; opted: number; sources: number; barriers: string[] }[];
  drafts: { id: string; label: string; reason: string; choice: DispatchChoice; context?: string }[];
  metrics: Record<Milestone | "returns" | "progress" | "roundup" | "facilities" | "matches", number>;
  cases: { id: string; reference: string; company: string; stage: Milestone; version: string; task: string }[];
  month: string; issue: string[]; delivery: "off" | "sandbox" | "live";
};
