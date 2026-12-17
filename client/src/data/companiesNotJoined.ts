/**
 * Companies that say on their own websites that they take a kind of job, but have not joined Fullshift. The public
 * company list shows them in a second section, "Not on Fullshift yet" (owner, 2026-12-16: companies that have not joined
 * are listed on the company list, marked as not joined, from the checked reference list, each with its source and date).
 * Naming outside companies on a public page was the owner's call; the owner made it for this section on 2026-12-16.
 *
 * Where every value comes from: `docs/reference/ai-robot-deployment-companies.md` (checked 2026-12-06), and nothing else.
 * - `name`, `kinds`, `says`, `website` and `checked` are derived below from `JOB_KIND_TODAY` (`jobKindToday.ts`), using
 *   only its examples said on the company's own website (basis "own_site"), so the two files cannot drift apart.
 * - `robot`, `robotKind`, `terms` and `rate` are a small hand table, each value taken from that company's row (Robot form,
 *   Terms (published)) or its "Details and sources" paragraph in the list. `rate` is set only where the list quotes a
 *   rate the company publishes on its own site; its numbers are the list's, kept as numbers (never written with a
 *   currency sign here), and the page formats them. `terms` holds no money amount.
 *
 * A company's rate is shown only to a person who has described a job of a kind the company takes (owner, 2026-12-16).
 * It is the company's own published terms, not a quote; Fullshift does not check them.
 *
 * A company that joins Fullshift must be taken out of this file BY HAND (from `JOB_KIND_TODAY`'s derivation below, by
 * adding it to `JOINED`, or from the list). Nothing links an outside company's name here to an approved account.
 * `client/tests/data/companiesNotJoined.test.ts` checks every company and figure against the list.
 */
import type { OfferJobType } from "../lib/pilotOffers";
import type { RobotKind } from "../lib/robotKinds";
import { JOB_KIND_TODAY, JOB_KIND_TODAY_CHECKED, jobKindTodayOf, type JobKindTodayKind } from "./jobKindToday";
import { claimKeyOf } from "../lib/claimListing";

export interface NotJoinedRate {
  low: number;
  high: number;
  unit: "hour" | "month";
  /** The fewest hours a month the company asks for, where it says so. */
  minHoursAMonth?: number;
  /** A one-time set-up amount, where the company publishes one. */
  setUp?: number;
}

export interface NotJoinedCompany {
  /** Exactly as the list writes it. */
  name: string;
  /** The company's own https address, as the list records it for its first kind of job. */
  website: string;
  /** Every kind of job for which `JOB_KIND_TODAY` has an example from this company's own website. */
  kinds: readonly JobKindTodayKind[];
  /** The list's "Robot form", in plain words. */
  robot: string;
  /** Only when the form maps cleanly onto one robot kind. */
  robotKind?: RobotKind;
  /** One plain line of what the company says it does (the `JOB_KIND_TODAY` line for its first kind). */
  says: string;
  /** The company's own-site line for each kind it has one for, so a list filtered to a kind shows that kind's line. */
  saysByKind: Readonly<Partial<Record<JobKindTodayKind, string>>>;
  /** The list's published terms, in plain words, with no money amount. */
  terms: string;
  /** Only where the list quotes a rate the company itself publishes; numbers exactly as the list has them. */
  rate?: NotJoinedRate;
  /** When the list was checked (ISO date). */
  checked: string;
}

/** The day the list was checked. */
export const COMPANIES_NOT_JOINED_CHECKED = JOB_KIND_TODAY_CHECKED;

const NOT_PUBLISHED = "Rate not published.";

/** Each company's row in the list, by name. */
const FROM_THE_LIST: Readonly<Record<string, Pick<NotJoinedCompany, "robot" | "robotKind" | "terms" | "rate">>> = {
  // "$14–18 per robot-hour; per-pick 10–50% below site cost; 80 h/month minimum; $8K refundable deposit; $10K
  // implementation; month to month; purchase option".
  "Tutor Intelligence": {
    robot: "A mobile single arm (Cassie) and a mobile picker (Sonny)", robotKind: "mobile_arm",
    terms: "By the robot-hour, or by the pick. At least 80 hours a month. A refundable deposit and a flat set-up charge. Month to month, and the robot can be bought.",
    rate: { low: 14, high: 18, unit: "hour", minHoursAMonth: 80, setUp: 10000 },
  },
  "Dyna Robotics": { robot: "A wheeled two-arm robot (Taku)", robotKind: "mobile_arm", terms: NOT_PUBLISHED },
  // "Try it out for 3 months"; price not on site.
  "Ultra": { robot: "A two-arm workstation that stays in place (OP1)", robotKind: "arm", terms: `${NOT_PUBLISHED} A 3-month trial.` },
  "Weave Robotics": { robot: "A laundry-folding machine that stays in place (Isaac 0)", terms: NOT_PUBLISHED },
  // "For a flat yearly fee" covering hardware, software, service, monitoring; amount not stated.
  "Chef Robotics": {
    robot: "Food-placing arms set along conveyor lines", robotKind: "arm",
    terms: `${NOT_PUBLISHED} Robots as a service, one flat yearly rate covering hardware, software, service and monitoring.`,
  },
  // "For product and pricing contact us".
  "Collaborative Robotics (Cobot)": { robot: "A wheeled robot with two arms (Proxie)", robotKind: "mobile_arm", terms: NOT_PUBLISHED },
  "Standard Bots": { robot: "A fixed industrial arm taught by demonstration", robotKind: "arm", terms: NOT_PUBLISHED },
  // The list: "Not on site" (a figure from a filing is not on the company's own site, so no rate here).
  "Agility Robotics": { robot: "A legged humanoid (Digit)", robotKind: "humanoid", terms: NOT_PUBLISHED },
  // Robot-as-a-Service; price not stated.
  "Robot.com": { robot: "A wheeled humanoid (R-noid)", robotKind: "humanoid_wheeled", terms: `${NOT_PUBLISHED} Robot as a service.` },
};

/**
 * Companies that have joined Fullshift, by the list's name: they are left out here. Empty on 2026-12-16. Add a name by
 * hand when that company joins.
 */
const JOINED: readonly string[] = [];

/** The list records Agility Robotics' address as a bare domain; it is shown as an https address. */
const httpsAddress = (source: string) => (/^https:\/\//.test(source) ? source : `https://${source}`);

function derived(): NotJoinedCompany[] {
  const byName = new Map<string, NotJoinedCompany>();
  for (const [kind, entry] of Object.entries(JOB_KIND_TODAY) as Array<[JobKindTodayKind, (typeof JOB_KIND_TODAY)[JobKindTodayKind]]>) {
    for (const example of entry.examples) {
      if (example.basis !== "own_site" || JOINED.includes(example.company)) continue;
      const fromList = FROM_THE_LIST[example.company];
      if (!fromList) continue; // a company with no row in the hand table is not shown; the test names it
      const known = byName.get(example.company);
      if (known) {
        if (!known.kinds.includes(kind)) byName.set(example.company, { ...known, kinds: [...known.kinds, kind],
          saysByKind: { ...known.saysByKind, [kind]: example.line } });
        continue;
      }
      byName.set(example.company, {
        name: example.company, website: httpsAddress(example.source), kinds: [kind], says: example.line,
        saysByKind: { [kind]: example.line }, checked: example.checked, ...fromList,
      });
    }
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

/** Every company not on Fullshift yet, alphabetical by name. */
export const COMPANIES_NOT_JOINED: readonly NotJoinedCompany[] = derived();

/** The companies not on Fullshift yet that take this kind of job (alphabetical); all of them when no kind is known. */
export function notJoinedForKind(kind: OfferJobType | null): readonly NotJoinedCompany[] {
  if (kind === null) return COMPANIES_NOT_JOINED;
  if (kind === "other") return [];
  return COMPANIES_NOT_JOINED.filter(company => company.kinds.includes(kind));
}

/** A listing by its claim key (`claimListing.ts`): the key from its name, unique across the list (a test checks). */
export function notJoinedByClaimKey(key: string | null): NotJoinedCompany | null {
  if (!key) return null;
  return COMPANIES_NOT_JOINED.find(company => claimKeyOf(company.name) === key) ?? null;
}

// The public directory is the authority for which outside sources may be named here.
// The private job page retains its separate count-only rule.
export function relatedExample(kind: OfferJobType | null) {
  const entry = jobKindTodayOf(kind);
  const example = entry?.state === "at_sites_today" && entry.examples.find(item =>
    item.basis === "own_site" && notJoinedForKind(kind).some(company => company.name === item.company));
  const checked = example ? example.checked : JOB_KIND_TODAY_CHECKED;
  const age = Date.now() - Date.parse(checked);
  const current = age >= 0 && age <= 180 * 86400000;
  return { example, checked, current };
}
