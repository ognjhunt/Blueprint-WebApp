/**
 * What is publicly known today about AI robots doing each kind of job at a customer's site (owner, 2026-12-06: "a first
 * look for every job"). Static and sourced: no model call, no database, nothing written. The site's own job page shows it
 * for a described job whose kind is known (`JobKindToday.tsx`); it stays with the site. No company page, job packet, PDF
 * summary or Pipeline payload carries it.
 *
 * Built only from `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06): groups A and B first, then C.
 * Group D (model makers), group E (near the line, kept for contrast) and the dropped companies never count.
 *
 * - `at_sites_today`: at least one company on the list says on its own website (status "Confirmed", not "Confirmed
 *   (offer)") that its robots do this kind of job at customer sites. A company that only offers a job, or only lists a
 *   kind of place, does not count.
 * - `reported`: the only support is a press report or a company's claim made somewhere other than a working site.
 * - `none_found`: the list has nothing for this kind.
 *
 * Each example's `line` is plain, quoting the list where the list quotes the company; `source` is the address the list
 * records for it. `client/tests/data/jobKindToday.test.ts` checks every example against the list.
 */
import type { OfferJobType } from "../lib/pilotOffers";

export type JobKindTodayState = "at_sites_today" | "reported" | "none_found";
export type JobKindTodayBasis = "own_site" | "press_report";

export interface JobKindTodayExample {
  /** Rights-cleared local media, pinned to the reviewed company report and depicted action. */
  video?: { activity: import("../lib/jobAdvice").WorkflowStep["activity"]; caption: string;
    path: `/job-examples/${string}.mp4`; poster: `/job-examples/${string}`; captions: `/job-examples/${string}.vtt` };
  /** The company's name as the list writes it. */
  company: string;
  /** The list's group the company is in (A, B or C only). */
  group: "A" | "B" | "C";
  /** Reviewed short form shared by the job review and the result page. */
  summary?: string;
  /** One plain line of what the company says. */
  line: string;
  /** The company's own source address, as the list records it. */
  source: string;
  /** Said on the company's own website, or only in a press report or the company's claim elsewhere. */
  basis: JobKindTodayBasis;
  /** When the list was checked (ISO date). */
  checked: string;
}

export interface JobKindTodayEntry { state: JobKindTodayState; examples: readonly JobKindTodayExample[] }

/** Every kind of job an offer names except "Other", which is no one kind: nothing is shown for it. */
export type JobKindTodayKind = Exclude<OfferJobType, "other">;

/** The day the list was checked. */
export const JOB_KIND_TODAY_CHECKED = "2026-12-06";
/** The list every example comes from. */
export const JOB_KIND_TODAY_LIST = "docs/reference/ai-robot-deployment-companies.md";
/** At most this many examples per kind. */
export const JOB_KIND_TODAY_EXAMPLES_MAX = 3;

const CHECKED = JOB_KIND_TODAY_CHECKED;

const TUTOR_LINE_TAIL = "for \"businesses from family-owned manufacturers to Fortune 50 3PLs\".";
const STANDARD_BOTS_TAIL = "on \"hundreds of factory floors\".";
const ULTRA_LINE = "A two-arm station for packing, sorting and kitting, \"powering warehouses across the US, 365 days a year\".";
const DYNA_SITES = "\"Already working on sites like yours\".";

export const JOB_KIND_TODAY: Readonly<Record<JobKindTodayKind, JobKindTodayEntry>> = {
  pick_and_place: { state: "at_sites_today", examples: [
    { company: "Tutor Intelligence", group: "A", summary: "reports picking cases and individual items with mobile arms.", line: `Mobile arms for case picking and each picking, ${TUTOR_LINE_TAIL}`,
      source: "https://tutorintelligence.com/", basis: "own_site", checked: CHECKED },
  ] },
  palletizing: { state: "at_sites_today", examples: [
    { company: "Tutor Intelligence", group: "A", summary: "reports stacking and unloading pallets with mobile arms.", line: `Mobile arms for palletizing and depalletizing, ${TUTOR_LINE_TAIL}`,
      source: "https://tutorintelligence.com/", basis: "own_site", checked: CHECKED },
    { company: "Standard Bots", group: "A", line: `An arm taught by demonstration, for palletizing among other jobs, ${STANDARD_BOTS_TAIL}`,
      source: "https://standardbots.com/", basis: "own_site", checked: CHECKED },
  ] },
  machine_tending: { state: "at_sites_today", examples: [
    { company: "Standard Bots", group: "A", summary: "reports using robot arms to tend machines.", line: `An arm taught by demonstration, for machine tending among other jobs, ${STANDARD_BOTS_TAIL}`,
      source: "https://standardbots.com/", basis: "own_site", checked: CHECKED },
  ] },
  transport: { state: "at_sites_today", examples: [
    { company: "Collaborative Robotics (Cobot)", group: "A",
      summary: "reports moving carts and materials in hospitals, factories and logistics facilities.", line: "A wheeled robot with arms that moves carts and materials: \"Already working in hospitals, manufacturing floors, and logistics facilities\".",
      source: "https://www.co.bot/proxie", basis: "own_site", checked: CHECKED },
    { company: "Agility Robotics", group: "C",
      line: "Digit, a legged humanoid, moves totes and boxes, with \"65,000 hours of real production experience\".",
      source: "agilityrobotics.com", basis: "own_site", checked: CHECKED },
  ] },
  // Trailer unloading appears on the list only in group E (Pickle Robot), which never counts; Dexterity loads trailers.
  unloading: { state: "none_found", examples: [] },
  cleaning: { state: "at_sites_today", examples: [
    { company: "Dyna Robotics", group: "A", summary: "reports using a wheeled robot for hotel housekeeping.", line: `Hotel room housekeeping between guests: ${DYNA_SITES}`,
      source: "https://www.dyna.co/", basis: "own_site", checked: CHECKED },
  ] },
  // Dyna's table row also names laundry folding, but its own-site notes do not: left out.
  laundry_folding: { state: "at_sites_today", examples: [
    { company: "Weave Robotics", group: "A", summary: "reports folding towels and linens at customer sites.",
      line: "A folding robot for towels, linens and garments: \"Businesses across California already run Isaac 0 every day and night\".",
      source: "https://www.weaverobotics.com/business", basis: "own_site", checked: CHECKED },
  ] },
  sorting: { state: "at_sites_today", examples: [
    { company: "Ultra", group: "A", line: ULTRA_LINE, summary: "says its warehouse robots sort items using two arms.", source: "https://ultra.tech/", basis: "own_site", checked: CHECKED },
  ] },
  packing_kitting: { state: "at_sites_today", examples: [
    { company: "Ultra", group: "A", line: ULTRA_LINE, summary: "reports packing items into plastic bags.", source: "https://ultra.tech/", basis: "own_site", checked: CHECKED },
    { company: "Dyna Robotics", group: "A", line: `A wheeled two-arm robot for packing: ${DYNA_SITES}`,
      source: "https://www.dyna.co/", basis: "own_site", checked: CHECKED },
    { company: "Robot.com", group: "A", line: "A wheeled humanoid working live as a packer at a golf course.",
      source: "https://www.robot.com/r-noid", basis: "own_site", checked: CHECKED },
  ] },
  food_portioning: { state: "at_sites_today", examples: [
    { company: "Chef Robotics", group: "A",
      summary: "reports using robot arms to portion food on meal lines.", line: "Food-placing arms on meal lines: \"Deployed at more than a dozen customer facilities across the US, Canada, and Europe.\"",
      source: "https://www.chefrobotics.ai/", basis: "own_site", checked: CHECKED },
    { company: "Dyna Robotics", group: "A", line: `Food portioning and serving: ${DYNA_SITES}`,
      source: "https://www.dyna.co/", basis: "own_site", checked: CHECKED },
  ] },
};

/** The entry for a job's kind, or null when the kind is unknown or "Other": then nothing is shown. */
export function jobKindTodayOf(kind: OfferJobType | null | undefined): JobKindTodayEntry | null {
  if (!kind || kind === "other") return null;
  return JOB_KIND_TODAY[kind] ?? null;
}
