/**
 * The public pages' words, in one place, bare bones (owner direction 2026-11-11: "a 10 year old should be able to
 * understand what everything is"). The home page, How it works, Questions, index.html, llms.txt, the agent page list
 * (`server/routes/site-content.ts`) and the structured data all read or repeat these, so one edit here keeps them in
 * step.
 *
 * The frame is the owner's (2026-11-12; 2026-11-29): a site posts a job by describing it, and a video is optional;
 * Fullshift turns it into a job packet (the site's sentence for the job and its answers, a first look on paper at which
 * robots could fit, any video the site adds, and a simulation of the site, built when a deployment company asks for one
 * on a job with a video: owner, 2026-11-28). Sharing is
 * the service (owner, 2026-11-12): a job posted under the current statement is shared, with any video without sound and
 * any simulation, with the deployment companies Fullshift approves; a site's name, address and
 * contact details go to a company only through an introduction the site asks for. No price is stated anywhere: "Free
 * for sites" and "Nothing is charged today" are the only money sentences.
 */

import { POSTING_OPEN } from "./client-env";
import { COMPANY_RESPONSE_LABELS as ANSWER } from "./companyResponses";

// Owner, 2026-12-17: the site audit's "Could a robot help with this task?" was tried and the owner chose the original title
// (and its button, "Check my job"); the audit's line under it, which says what the check shows, stays.
export const HOME_TITLE = "Could a robot do your job?";
export const HOME_SUB_LINE = "Describe the repetitive work at your business. See what companies have tried, what still needs testing and whether anyone offers it here.";

/**
 * The answers the company form offers (`CompanyJob.tsx`), said the same way on every public page, built from the form's
 * own labels so they cannot drift (launch copy, 2026-11-20). The form offers no tested answer (owner, 2026-11-25), so no
 * page names one. No page says Fullshift tests anything: Fullshift runs no company's robot software.
 */
export const EVERYDAY_ANSWERS = `${ANSWER.interested}, ${ANSWER.declined} or ${ANSWER.needs_something}`;
/**
 * The answer a site accepts, said as the site reads it: "applied" is the company's "Apply" (owner, 2026-11-23: a
 * company applies, the site sees its applicants and accepts). A stored "Tested it: can do", which no company can give
 * now, is accepted the same way, and its own page says so beside it.
 */
export const INTRODUCIBLE_ANSWERS = "applied";

export const POST_JOB = "Post a job";
export const CHECK_JOB = "Check my job";
/** The one name for a site's action, on every button and link: the check while posting is off (`POSTING_OPEN`). */
export const SITE_ACTION = POSTING_OPEN ? POST_JOB : CHECK_JOB;
/** The posting form's address, as links, the sitemap and the canonical tag show it. `/contact/site-operator` renders the
 * same form, so every link already sent (with its `?job=`, `ref` and `utm_*`) keeps working. */
export const POST_PATH = "/post";
/** The Questions page's address; `/beta` renders the same page. */
export const QUESTIONS_PATH = "/questions";
export const FIRST_LOOK_WHEN_READY = "We add a first look at which robots could fit when we have enough detail.";
/** To a site that comes for an account while posting is off: an account is only for a job already posted. */
export const NO_ACCOUNT_TO_CHECK = "You don’t need an account to check a job.";
export const FREE_FOR_EVERYONE = "Free for everyone.";
/** Under the home page's buttons (owner, 2026-12-05: free for both sides; no price is stated anywhere). */
// Owner, 2026-12-16: the estimate comes before any email (`SiteCaptureStart`), so the line says so. 2026-12-17 (site audit):
// the check is private; a job is posted only by its own later press ("Post my job") and nothing is posted by checking.
export const FREE_FOR_BOTH = `Free. No email needed to check.${POSTING_OPEN ? " Nothing gets posted." : ""}`;
/** The header link and page for deployment companies (owner, 2026-11-20): one page, example jobs, the application. */
export const FIND_JOBS = "Find jobs";
/**
 * The signed-out header, phone menu and footer name the two public pages for robot companies by who they are for (site
 * audit, 2026-12-17): the list of companies and the page for companies that deploy robots. A signed-in company's own job
 * library keeps "Find jobs" (`FIND_JOBS`).
 */
export const ROBOT_COMPANIES_LABEL = "Robot companies";
export const FOR_ROBOT_PROVIDERS_LABEL = "For robot providers";
/**
 * What the job packet does for a deployment company (owner, 2026-11-30: "Know if the visit is worth it"): it tells the company
 * whether a site visit is worth making, and the visit confirms. Company-facing words only; what a site reads is unchanged.
 * Site audit, 2026-12-17: plainer words, the same promise.
 */
export const VISIT_WORTH_IT_LINE = "Review the job before deciding whether to visit.";
export const FIND_JOBS_PATH = "/jobs";
export const PARTNERS_TITLE = "Find work your robots can do.";
export const SEE_EXAMPLE_JOBS = "See example jobs";
export const PARTNERS_LEAD = "See what businesses need before you make a site visit.";
export const PARTNERS_SMALL_PRINT = "Free for robot providers. We verify that your company deploys robots.";
/** The Find jobs page's tab and search title: its heading, so the short nav label is explained where it lands. */
export const PARTNERS_PAGE_NAME = "Find work your robots can do";

/** Fictional examples only. The estimate and work area come from the same job as the clip. */
export type SampleJobEntry = {
  slug: string; tab: string; title: string; sentence: string; done: string;
  setting: string;
  volume: string;
  unit: string;
  hours: string;
  people: string;
  start: string;
  approval: string;
  area: readonly [string, string][];
  checks: readonly [string, string];
  question: string;
};
export const SAMPLE_JOBS: readonly SampleJobEntry[] = [
  {
    slug: "pack-orders", tab: "Order packing", title: "Pack orders into cartons",
    sentence: "We pack personal care orders at the packing station in our fulfilment centre in Texas. Each order comes down the conveyor in a tote. The items go into a carton, the carton is sealed, and the shipping label goes on before it goes back on the conveyor.",
    done: "Every order has the right items, is sealed, and has the right shipping label on it.",
    setting: "Fulfilment centre · Texas · Packing line",
    volume: "180",
    unit: "orders an hour",
    hours: "40–80",
    people: "2",
    start: "Within 3 months",
    approval: "Approved",
    area: [["Weight", "Up to 3 lb"], ["Items per order", "1–4"], ["Equipment", "Conveyor and label printer"], ["Similar work", "4 more at other sites"]],
    checks: ["Can the robot reach the tote and carton without crossing the conveyor?", "Can the existing printer confirm each label before the carton leaves?"],
    question: "How often do orders need a different carton size?",
  },
  {
    slug: "pharmacy", tab: "Pharmacy pickups", title: "Pick a medicine box for a pickup order",
    sentence: "We make up pickup orders in the back room of our pharmacy. Each order is one or a few boxed medicines from the shelf bays, some of them on the top shelf. Each box goes into the customer's open paper bag on the packing bench.",
    done: "The right box is in the right bag, and nothing else on the shelf is knocked out of place.",
    setting: "Pharmacy · Back room · Pickup orders",
    volume: "40",
    unit: "orders an hour",
    hours: "40–80",
    people: "1",
    start: "This year",
    approval: "Planned",
    area: [["Weight", "Under 1 lb"], ["Boxes per order", "1–3"], ["Top shelf", "About 2 m high"], ["Similar work", "12 more at other sites"]],
    checks: ["Is there enough turning room between shelf bays?", "Can the gripper reach the top shelf without disturbing nearby boxes?"],
    question: "How does the pharmacist verify each box before handoff?",
  },
  {
    slug: "grocery-restock", tab: "Night restock", title: "Restock the dairy shelves overnight",
    sentence: "Our dairy case is restocked at night while the store is closed. Yogurt pots come in crates on a dolly. Each gap on the shelves is filled with the right product and pulled to the front.",
    done: "Every gap in the case is filled before the store opens, each pot at the front of its own slot.",
    setting: "Grocery store · Dairy aisle · Overnight",
    volume: "250",
    unit: "pots an hour",
    hours: "20–40",
    people: "2",
    start: "As soon as possible",
    approval: "Approved",
    area: [["Weight", "Up to 2 lb"], ["Crates a night", "About 60"], ["Supply", "Crates on a dolly"], ["Similar work", "30 more at other sites"]],
    checks: ["Can the robot work beside the dolly without blocking the aisle?", "Can the camera read shelf labels under night lighting?"],
    question: "How many product changes happen in a typical crate?",
  },
  {
    slug: "hospital-carts", tab: "Supply carts", title: "Move a supply cart into its bay",
    sentence: "Full supply carts are left on a staging spot outside our supply room. Each one has to be pushed along the service corridor into its marked bay, and then the next one fetched.",
    done: "Each cart stands inside its marked bay, straight and clear of the corridor, and the staging spot is free for the next one.",
    setting: "Hospital · Service corridor · Supply room",
    volume: "6",
    unit: "carts an hour",
    hours: "20–40",
    people: "1",
    start: "Within 3 months",
    approval: "Planned",
    area: [["Heaviest loaded item", "Up to 400 lb"], ["People near the work", "Staff pass by"], ["Cart type", "Wire cart with a handle"], ["Similar work", "3 more at other sites"]],
    checks: ["Is there space to stop safely when staff pass by?", "Can the robot detect the edges of each marked bay?"],
    question: "How much force does a loaded cart need to start moving?",
  },
  {
    slug: "cafe-cups", tab: "Café drinks", title: "Fill cups from a tap dispenser",
    sentence: "Behind our café counter, drinks are poured from a tap tower. A cup is taken from the dispenser, filled under the tap and set on the hand-off spot for the customer.",
    done: "Each cup is filled to the line without spilling and is waiting on the hand-off spot.",
    setting: "Café · Drinks counter · On demand",
    volume: "Up to 90",
    unit: "drinks an hour",
    hours: "40–80",
    people: "1",
    start: "This year",
    approval: "Not yet",
    area: [["Weight", "About 1 lb, full"], ["Cup sizes", "2"], ["People near the work", "Customers or the public"], ["Equipment", "Tap tower and cup dispenser"], ["Similar work", "Just this workstation"]],
    checks: ["Is there room to move a full cup past the staff?", "Can the gripper use the existing dispenser for both cup sizes?"],
    question: "How many drinks come in during the busiest ten minutes?",
  },
  {
    slug: "datacentre-cables", tab: "Patch cords", title: "Move a fibre patch cord to another port",
    sentence: "In our data hall, fibre patch cords have to be moved from one switch port to another as change requests come in. The cord is unplugged, carried to the new port and plugged in without disturbing the cords around it.",
    done: "The cord is seated in the new port with its latch clicked, and no other cord in the bundle has moved.",
    setting: "Data hall · Cold aisle · On request",
    volume: "About 150",
    unit: "moves a week",
    hours: "10–20",
    people: "2",
    start: "Within 3 months",
    approval: "Approved",
    area: [["Ports per switch", "48"], ["Distance between ports", "About 40 cm"], ["Recording", "Keep faces and screens out"], ["Similar work", "6 more here and at other sites"]],
    checks: ["Is there enough space to work between racks without blocking the aisle?", "Can the camera read each port label through the surrounding cords?"],
    question: "How many moves happen at once, and who verifies the new connection?",
  },
  {
    slug: "greenhouse-tomatoes", tab: "Tomato harvest", title: "Pick ripe tomato trusses",
    sentence: "In our high-wire tomato glasshouse, ripe trusses are cut from the plants along the heating-pipe rails. Each truss is cut at its stem and laid in the crate on the trolley, and the trolley moves on to the next plant.",
    done: "Each ripe truss is cut whole with its stem and laid in the crate undamaged, and the plants are left as they were.",
    setting: "Glasshouse · High-wire rows · Harvest",
    volume: "120",
    unit: "trusses an hour",
    hours: "More than 80",
    people: "4 to 10",
    start: "This year",
    approval: "Planned",
    area: [["Weight", "Up to 2 lb"], ["Row length", "About 100 m"], ["Transport", "Pipe-rail trolley"], ["Similar work", "2 more at other sites"]],
    checks: ["Can the robot ride the same heating-pipe rails as the trolley?", "Can the camera identify ripe fruit in the heat and humidity?"],
    question: "How much variation in ripeness is acceptable on one truss?",
  },
];

/**
 * The name of a deployment company's first step, wherever it is offered (site audit, 2026-12-17: one name for one action;
 * it was "Get access to jobs" on the company pages until then): Find jobs' call to action and step, the access page's
 * title, the sign-in and job-gate links.
 */
export const REQUEST_ACCESS = "Request access";

export const SAMPLE_JOB = {
  tag: "Example jobs",
  lead: "These are made up to show what you can learn from a job packet.",
  preferencesTitle: "Hear about the jobs you want.",
  preferences: "Once approved, choose the kinds of work and states you cover, your minimum weekly hours and the heaviest item you can handle. Only you and Fullshift see these preferences.",
} as const;

// Describe and post (owner, 2026-11-29: "remove all outdated rules"): a sentence and a few taps post a job, and approved
// companies see it as soon as it is posted (owner, 2026-12-02: no trip to the inbox first); a video is optional,
// added any time ("Add a video any time", the small aside). No time is claimed.
// The home page shows three steps for each side. Every fact is what the
// code does: three fields and no account (`SiteCaptureStart`), city and state only (`teamJobAccess.ts`), the site's
// press before any contact detail (`requestIntroduction`), four fields (`PartnerApplication`), approval once and the
// Terms before the first job (`companyCheck.ts`, `companyTerms.ts`), the three answers (`companyResponses.ts`).
// The site's three take Bench's words (2026-12-11), each still what the code does: a company answers Apply, Need more
// details (its question) or sends its offer; the details go out by email when both agree (`requestIntroduction`).
// Owner, 2026-12-15: less detail here, so the step does not spell out the place; the form beside the address field
// still says what companies see. "Add a video any time." follows step 1 (`HOW_VIDEO_ASIDE`).
export type HowStep = { key: string; title: string; fact?: string; line: string };
// Owner, 2026-12-16 (the approved mockup): describe, estimate, browse. Each is what the post page does: no account and no
// email to describe and estimate (`SiteCaptureStart`), the pay stays in the browser (`describedJob.ts`), and the
// companies whose published offer takes the kind, each with its own terms and what they come to (`jobOffers.ts`).
export const HOW_STEPS: readonly HowStep[] = [
  { key: "describe", title: "Describe your job", line: "Your own words. No account, no email." },
  { key: "estimate", title: "See what’s possible and what it could cost",
    line: "See examples of similar work. Add your hours and pay to check what it would take to break even. Companies don’t see your pay." },
  POSTING_OPEN ? { key: "companies", title: "Find a company or get notified",
    line: "Compare available offers or ask for a private email when a company could help. Nothing is posted without your approval." }
    : { key: "companies", title: "Hear when a company could help", line: "Ask for a private email. Companies never see your request." },
] as const;
export const HOW_COMPANY_STEPS: readonly HowStep[] = [
  { key: "apply", title: REQUEST_ACCESS, fact: "Four fields.", line: "Your name, work email, company and website." },
  { key: "approved", title: "We verify your company", fact: "Once.",
    line: "We check that your company deploys robots. Then you can see every job." },
  { key: "answer", title: "Respond to a job", fact: `${ANSWER.interested}, ${ANSWER.declined} or ${ANSWER.needs_something}.`,
    line: `${VISIT_WORTH_IT_LINE} You meet only when the site agrees, and meeting commits neither side to hire or deploy.` },
] as const;

/**
 * The home page's three points (2026-12-06 redesign; Bench's words, 2026-12-11): privacy, approval and cost, each as the
 * code has it. The name, street address and contact details go out only with an introduction, which both sides agree to
 * (`requestIntroduction`); a company sees a job's packet only once approved and past the Terms (`companyCheck.ts`,
 * `companyTerms.ts`); nothing is charged and no account is asked to post (`SiteCaptureStart`).
 */
export const TRUST_CARDS = POSTING_OPEN ? [
  { key: "private", title: "Your identity stays private",
    line: "Your name and contact details go only to companies you agree to meet." },
  // Site audit, 2026-12-17: some companies shown on /companies come from outside research and have not joined, so the
  // card says who sees a posted job, not that every company shown is approved.
  { key: "approved", title: "Only approved companies see your job",
    line: "Only approved companies see your full posted job." },
  { key: "free", title: "Free for sites and for deployment companies.",
    line: "No account needed to post." },
] as const : [
  { key: "private", title: "Your check stays private", line: "Companies can’t see it." },
  { key: "approved", title: "You choose who to meet", line: "Your name and contact details go only to companies you agree to meet." },
  { key: "free", title: "Free for sites and for deployment companies.", line: "No account needed to check." },
] as const;
/** Beside "Describe the job" on the home page (Bench, 2026-12-11): jobs are shown to companies only from U.S. sites for now. */
export const HOME_US_ONLY = "U.S. sites only for now";
/** The second action beside "Post a job" on the home page: the company's way in. */
/** Preview of the home hero with a job box (`?hero=b` or `?hero=c`): its label and button (the placeholder types itself out, `useTypingPlaceholder`). */
export const HERO_BOX_LABEL = "What do you do, and what would you like to improve?";
export const HERO_BOX_CONTINUE = CHECK_JOB;
// Owner, 2026-12-17: Tab in the empty home box takes the example the placeholder shows. The hint shows the key, then the
// words ("Press" is read by a screen reader only); the status line is heard once after Tab fills the box.
export const HERO_TAB_HINT_PRESS = "Press";
export const HERO_TAB_HINT_KEY = "Tab";
export const HERO_TAB_HINT = "to use this example";
export const HERO_TAB_ADDED = "Example added. Press Tab again to move on.";
// Owner, 2026-12-17: "why is 'check my job' enabled with just placeholder text/without my own input?" A press with an empty
// box stays on the home page and says this under the box: naming Tab where its hint can show, the example buttons elsewhere.
export const HERO_EMPTY_PRESS_TAB = "Describe your job first, or press Tab to use the example.";
export const HERO_EMPTY_PRESS_PHONE = "Describe your job first, or pick an example below.";
/** Short titles for the hero box's example buttons (C1, C2), by example key. */
export const HERO_EXAMPLE_SHORT_TITLES: Record<string, string> = {
  pack: "Pack orders", fold: "Fold towels", palletize: "Stack cases", portion: "Portion food", totes: "Move totes", sort: "Sort items",
};
export const I_DEPLOY_ROBOTS = "I deploy robots";
export const HOME_CLOSING_TITLE = "Have a job that repeats, or robots to deploy?";
/** The small aside under the steps: a video is optional (owner, 2026-11-29). */
/** The home page's "How it works" switch (owner, 2026-12-10): the site's three steps or a deployment company's three. */
export const HOW_TAB_SITES = "For sites";
export const HOW_TAB_COMPANIES = "For deployment companies";
export const HOW_COMPANY_APPLY = REQUEST_ACCESS;
/** Where a company's access request sits on Find jobs (`Partners.tsx`, `id="partner-application"`). */
export const COMPANY_APPLICATION_PATH = "/jobs#partner-application";
export const HOW_VIDEO_ASIDE = "Add a video any time.";

/** The Questions page's "Jobs" row: Fullshift takes every job (owner, 2026-11-17), so the line says what kind of job to post. */
export const JOBS_THAT_FIT = "Any job someone does over and over, like moving boxes, loading a cart or sorting items.";

export const HOME_SEO_TITLE = `Fullshift | ${HOME_TITLE}`;
// The description search engines read (site audit, 2026-12-17): the home page's promise, a private check, and what posting
// adds. `client/index.html` says the same.
export const HOME_SEO_DESCRIPTION = "Describe a repetitive job and check privately whether a robot could do it. "
  + `Ask for an email when a company could help. ${FREE_FOR_EVERYONE}`;

/**
 * The home page's moving example card: what a site sees on its job page once companies answer. Everything on it is
 * invented and marked "Example"; the answer labels and aliases come from `companyResponses.ts`, as the site sees them.
 */
export const EXAMPLE_TAG = "Example job";
export const HOW_SEO_DESCRIPTION = `Describe one job that repeats, check privately whether a robot could do it, and ask for an email when a company could help. ${FREE_FOR_EVERYONE}`;
export const QUESTIONS_SEO_DESCRIPTION = "How a job check works, what stays private, what Fullshift costs a site, and who we are.";
export const START_SEO_DESCRIPTION = "Describe what repeats in your own words and check privately whether a robot could do it. Free for everyone.";
export const PARTNERS_SEO_DESCRIPTION = "For robot deployment companies: request access to real jobs that sites want robots to do, described by the site, some with a video. When you and a site agree to meet, we email you each other's contact details.";
export const ROBOT_TEAM_SEO_DESCRIPTION = "Approved robot deployment companies can see jobs, ask for a video and respond.";
