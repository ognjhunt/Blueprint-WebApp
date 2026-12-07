/**
 * The public pages' words, in one place, bare bones (owner direction 2026-11-11: "a 10 year old should be able to
 * understand what everything is"). The home page, How it works, Questions, index.html, llms.txt, the agent page list
 * (`server/routes/site-content.ts`) and the structured data all read or repeat these, so one edit here keeps them in
 * step.
 *
 * The frame is the owner's (2026-11-12; 2026-11-29): a site posts a job by describing it, and a video is optional;
 * Blueprint turns it into a job packet (the site's sentence for the job and its answers, a first look on paper at which
 * robots could fit, any video the site adds, and a simulation of the site, built when a deployment company asks for one
 * on a job with a video: owner, 2026-11-28). Sharing is
 * the service (owner, 2026-11-12): a job posted under the current statement is shared, with any video without sound and
 * any simulation, with the deployment companies Blueprint approves; a site's name, address and
 * contact details go to a company only through an introduction the site asks for. No price is stated anywhere: "Free
 * for sites" and "Nothing is charged today" are the only money sentences.
 */

import { COMPANY_RESPONSE_LABELS as ANSWER } from "./companyResponses";

export const HOME_TITLE = "Post a job for robots.";
/**
 * The sub-line (2026-12-06 redesign): who the page is for and what happens, in one sentence. "AI robots" is the owner's
 * focus of 2026-12-06 (`docs/reference/ai-robot-deployment-companies.md`); Blueprint tests no robot, it lists the job.
 */
export const HOME_SUB_LINE = "Describe one repetitive job. Companies that deploy AI robots can tell you if they would take it.";

/**
 * The answers the company form offers (`CompanyJob.tsx`), said the same way on every public page, built from the form's
 * own labels so they cannot drift (launch copy, 2026-11-20). The form offers no tested answer (owner, 2026-11-25), so no
 * page names one. No page says Blueprint tests anything: Blueprint runs no company's robot software.
 */
export const EVERYDAY_ANSWERS = `${ANSWER.interested}, ${ANSWER.declined} or ${ANSWER.needs_something}`;
/**
 * The answer a site accepts, said as the site reads it: "applied" is the company's "Apply" (owner, 2026-11-23: a
 * company applies, the site sees its applicants and accepts). A stored "Tested it: can do", which no company can give
 * now, is accepted the same way, and its own page says so beside it.
 */
export const INTRODUCIBLE_ANSWERS = "applied";

/** The one name for a site's action, on every button, link and title (2026-12-06 redesign; it was "Start a job"). */
export const POST_JOB = "Post a job";
/** The posting form's address, as links, the sitemap and the canonical tag show it. `/contact/site-operator` renders the
 * same form, so every link already sent (with its `?job=`, `ref` and `utm_*`) keeps working. */
export const POST_PATH = "/post";
/** The Questions page's address; `/beta` renders the same page. */
export const QUESTIONS_PATH = "/questions";
export const FIRST_LOOK_WHEN_READY = "We add a first look at which robots could fit when we have enough detail.";
export const FREE_FOR_SITES = "Free for sites.";
/** Under the home page's buttons (owner, 2026-12-05: free for both sides; no price is stated anywhere). */
export const FREE_FOR_BOTH = "Free for sites and for deployment companies. No account needed to post.";
export const FOR_DEPLOYMENT_COMPANIES = "For deployment companies";
/** The header link and page for deployment companies (owner, 2026-11-20): one page, a sample job, the application. */
export const FIND_JOBS = "Find jobs";
/**
 * What the job packet does for a deployment company (owner, 2026-11-30: "Know if the visit is worth it"): it tells the company
 * whether a site visit is worth making, and the visit confirms. Company-facing words only; what a site reads is unchanged.
 */
export const VISIT_WORTH_IT_LINE = "Know from the job packet whether a site visit is worth it; the visit confirms.";
export const FIND_JOBS_PATH = "/jobs";
export const PARTNERS_TITLE = "Find jobs for the robots you deploy.";
/** Find jobs' three cards (2026-12-06 redesign), each what a company gets, as the code has it. */
export const FIND_JOBS_BENEFITS = [
  { key: "real", icon: "words", title: "Real jobs, described by the site",
    line: "Each job is in the site's own words, with its answers and its city and state. Some have a video." },
  { key: "visit", icon: "visit", title: "Know before you visit",
    line: "Read the job packet before you decide to make a site visit. The visit confirms what it says." },
  { key: "meet", icon: "free", title: "Meet when both agree",
    line: "Apply to a job. When the site agrees to meet, we email you each other's details." },
] as const;
export const SEE_SAMPLE_JOB = "See sample jobs";
/** The Find jobs page's tab and search title: its heading, so the short nav label is explained where it lands. */
export const PARTNERS_PAGE_NAME = "Find jobs for the robots you deploy";

/**
 * One sample job on the Find jobs page (`SampleJob.tsx`): a real deployment an AI-robot deployment company shows on its
 * own website, worded the way a site would post the job. Never a site's job on Blueprint, and said so where each starts.
 */
export type SampleVisual =
  /** An official video through YouTube's own player, loaded only on the visitor's press; the thumbnail is oEmbed's. */
  | { kind: "youtube"; id: string; title: string; thumbnail: string; channel: string; note?: string }
  /** An openly licensed image kept in `public/samples/`, its license record in `public/licenses/sample-jobs/`. Never a company's own photo. */
  | { kind: "image"; src: string; alt: string; credit: string; licenseUrl: string };

export type SampleJobEntry = {
  /** The tab's short label. */
  tab: string;
  title: string;
  /** "Not a live job ... Neither company is connected with Blueprint": nobody reads an endorsement into it. */
  notLive: string;
  /** The job in the site's words: the place's city and state at most, never the site's, a person's or the robot's name. */
  sentence: string;
  done: string;
  facts: readonly string[];
  /** The sample's official video (owner, 2026-12-07: "the job NEEDS visuals of some kind"), shown first, as a live job with a
   * video leads with it. Its `note` says honestly what it is when it is not this very deployment. */
  visual: SampleVisual;
  /** One line above the link out; says "video" only where the page itself shows one. */
  storyLine: string;
  /** "Read it on <company>'s site": a link out to the company's own page. We host and embed none of its video or images. */
  storyLink: string;
  storyUrl: string;
  /** The company, the customer, the page's title and its date; the only place the site is named. */
  credit: string;
};

/**
 * The Find jobs page's samples (owner, 2026-12-07: "a few options that we show, and then you can click through, just
 * real world examples of successful deployments"). Five, strongest video first, each written from the company's own page and
 * only from sentences on it (Dyna Robotics 10.14.25; Tutor Intelligence's palletizing page and Productiv case study,
 * undated; Chef Robotics' Cafe Spice study, undated; Agility Robotics 2025-11-20; Figure AI 2025-11-19). No price,
 * saving or staffing figure, and no result the page gives only as a target. Where a sample would show fewer than three
 * confirmed facts it is dropped, not filled from another company.
 */
export const SAMPLE_JOBS: readonly SampleJobEntry[] = [
  {
    tab: "Palletize cases",
    title: "Palletize cases at the end of a line",
    notLive: "Not a live job. Written from a customer story Tutor Intelligence published about its robot at a packaging and fulfillment site in Dallas, Texas. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "xoQNAxOvy5Q", title: "Productive From Day One | Tutor Intelligence × Productiv Case Study", thumbnail: "https://i.ytimg.com/vi/xoQNAxOvy5Q/hqdefault.jpg", channel: "Tutor Intelligence" },
    sentence: "We run kitting, contract packaging and custom fulfillment for packaged-food brands. Four lines feed two bays, about 120 cases an hour in total. The lines run at a fixed speed, so palletizing must keep pace or the whole line backs up.",
    done: "Every case is stacked on its pallet in the retailer's pattern, at the pace of the lines.",
    facts: ["Dallas, Texas", "About 120 cases an hour, four lines, two bays", "Retailer-specific pallet patterns"],
    storyLine: "Tutor's page describes the robot at the end of the line.",
    storyLink: "Watch it on Tutor Intelligence's site",
    storyUrl: "https://tutorintelligence.com/palletizing",
    credit: "Source: Tutor Intelligence, its palletizing page and Productiv case study (no date shown).",
  },
  {
    tab: "Portion curries",
    title: "Portion curries into two-compartment trays",
    notLive: "Not a live job. Written from a customer story Chef Robotics published about its robots at a food producer in New York. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "7Cvdbz61JNM", title: "How Cafe Spice Boosted Output by 2-3x With Chef Robotics", thumbnail: "https://i.ytimg.com/vi/7Cvdbz61JNM/hqdefault.jpg", channel: "Chef Robotics" },
    sentence: "We make 12 different curry entrées. Workers fill our two-compartment trays to the top to meet the target weight. The trays travel on a conveyor line.",
    done: "Every tray is filled to the target weight as it passes on the conveyor.",
    facts: ["New York", "Up to 30 trays a minute on average, up from 10 to 15", "Changeovers in under 10 minutes"],
    storyLine: "Chef's study covers the two-week deployment.",
    storyLink: "Watch it on Chef Robotics' site",
    storyUrl: "https://www.chefrobotics.ai/case-studies/cafe-spice",
    credit: "Source: Chef Robotics, Cafe Spice case study, \"Cafe Spice\" (no date shown).",
  },
  {
    tab: "Move totes",
    title: "Move totes in a warehouse",
    notLive: "Not a live job. Written from a customer story Agility Robotics published about its robot at a logistics facility in Flowery Branch, Georgia. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "AJpTpUqjgrY", title: "Digit's First Day of Work at GXO", thumbnail: "https://i.ytimg.com/vi/AJpTpUqjgrY/hqdefault.jpg", channel: "Agility", note: "It is from Digit's first day at GXO, in 2024." },
    sentence: "We move totes around our floor. Items are picked on and off a mobile robot to a conveyor. Totes are also stacked onto a different floor location.",
    done: "Every tote gets from the mobile robot to the conveyor, or to its stack on the floor.",
    facts: ["Flowery Branch, Georgia", "Over 100,000 totes moved", "Items picked on and off a mobile robot to a conveyor"],
    storyLine: "Agility's article reports the totes moved so far.",
    storyLink: "Watch it on Agility Robotics' site",
    storyUrl: "https://www.agilityrobotics.com/content/digit-moves-over-100k-totes",
    credit: "Source: Agility Robotics, GXO, \"Digit Moves Over 100,000 Totes in Commercial Deployment\", November 2025.",
  },
  {
    tab: "Load parts",
    title: "Load sheet-metal parts onto a fixture",
    notLive: "Not a live job. Written from a customer story Figure AI published about its robot at a car plant in Spartanburg, South Carolina. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "WoXCHr1IaTM", title: "BMW Deployment Update", thumbnail: "https://i.ytimg.com/vi/WoXCHr1IaTM/hqdefault.jpg", channel: "Figure" },
    sentence: "Sheet-metal parts come in racks or bins. Each one goes onto a welding fixture, three parts in a cycle. Industrial robots then weld the parts and feed them into the main line.",
    done: "All three parts are on the fixture, within 5 millimeters, inside the 37-second load time of an 84-second cycle.",
    facts: ["Spartanburg, South Carolina", "84-second cycle, 37 seconds to load", "Shifts of 10 hours, Monday to Friday"],
    storyLine: "Figure's article reports an 11 month deployment.",
    storyLink: "Watch it on Figure AI's site",
    storyUrl: "https://www.figure.ai/news/production-at-bmw",
    credit: "Source: Figure AI, BMW Group Plant Spartanburg, \"F.02 Contributed to the Production of 30,000 Cars at BMW\", November 2025.",
  },
  {
    tab: "Fold towels",
    title: "Fold towels from finished laundry loads",
    notLive: "Not a live job. Written from a customer story Dyna Robotics published about its robot at a laundromat in Sacramento, California. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "pU_jC2SwaSA", title: "Dyna Robotics in Action, Real-World Use Cases You Need to See", thumbnail: "https://i.ytimg.com/vi/pU_jC2SwaSA/hqdefault.jpg", channel: "Dyna Robotics, Inc.", note: "It shows Dyna's robots at work, not this laundromat, whose own timelapse is on Dyna's page." },
    sentence: "We are a full-service laundromat. Gyms, yoga studios and medical offices send us towels, often 300 to 500 in an order. Finished loads need folding and stacking.",
    done: "Every towel in the order is folded to our standard and stacked, ready to pack within 24 hours.",
    facts: ["Sacramento, California", "Orders of 300 to 500 towels", "Over 1,600 lb of laundry a week", "Attendants hand over each finished load"],
    storyLine: "Dyna's story has a timelapse of the robot folding in the store.",
    storyLink: "Watch it on Dyna Robotics' site",
    storyUrl: "https://www.dyna.co/news/monster-laundry",
    credit: "Source: Dyna Robotics, \"Customer Testimonial: Monster Laundry\", October 2025.",
  },
];

/** What every sample shares (`SampleJob.tsx`): the heading, and the right column, which is the same for every sample. */
export const SAMPLE_JOB = {
  tag: "Sample jobs",
  lead: "Real deployments by companies that put robots to work, written up the way a site would post them.",
  liveAlso: [
    "The site's answers to a few questions about the job, such as the heaviest item and the peak rate.",
    // Built when a company asks (owner, 2026-11-28), on a job with a video. Whether the job's object is in it is said on
    // the job's own page, where it applies (owner, 2026-12-01: no "super depth on how something works").
    "A simulation of the site, when you ask for one on a job with a video, to open in your own tools.",
  ],
  introduction: "The site sees your company's name and website when you answer. You see no site name, address or contact details until the site accepts you. Then we email you both each other's details.",
  cta: "Apply to see jobs",
} as const;

// Describe and post (owner, 2026-11-29: "remove all outdated rules"): a sentence and a few taps post a job, and approved
// companies see it as soon as it is posted (owner, 2026-12-02: no trip to the inbox first); a video is optional,
// added any time ("Add a video any time", the small aside). No time is claimed.
// The 2026-12-06 redesign: each side's three steps, each with one short fact under its title. Every fact is what the
// code does: three fields and no account (`SiteCaptureStart`), city and state only (`teamJobAccess.ts`), the site's
// press before any contact detail (`requestIntroduction`), four fields (`PartnerApplication`), approval once and the
// Terms before the first job (`companyCheck.ts`, `companyTerms.ts`), the three answers (`companyResponses.ts`).
export type HowStep = { key: string; title: string; fact: string; line: string };
export const HOW_STEPS: readonly HowStep[] = [
  { key: "describe", title: "Describe the job", fact: "Three fields. No account.", line: "Your own words, the address and an email." },
  { key: "companies", title: "Approved companies look", fact: "City and state only.",
    line: "They see the job and your answers. Not your name, street address or contact details." },
  { key: "meet", title: "Choose who to meet", fact: "Your press decides.", line: "When you both agree to meet, we email you each other's details." },
] as const;
export const HOW_COMPANY_STEPS: readonly HowStep[] = [
  { key: "apply", title: "Apply", fact: "Four fields.", line: "Your name, work email, company and website." },
  { key: "approved", title: "Get approved", fact: "Once.",
    line: "We check that your company deploys robots. Once you accept the Terms, you see every listed job." },
  { key: "answer", title: "Answer jobs", fact: `${ANSWER.interested}, ${ANSWER.declined} or ${ANSWER.needs_something}.`,
    line: "Use the job packet to decide if a site visit is worth making. You meet when the site agrees." },
] as const;
export const HOW_FOR_SITES = "For sites";
export const HOW_FOR_COMPANIES = "For deployment companies";

/** The home page's three cards (2026-12-06 redesign): privacy, approval and cost, each as the code has it. */
export const TRUST_CARDS = [
  { key: "private", icon: "lock", title: "Your identity stays private",
    line: "Companies see your city and state. Your name, address and contact details are shared only when you choose to meet." },
  { key: "approved", icon: "badge", title: "Every company is approved",
    line: "A company sees jobs only after Blueprint approves it and it accepts the Terms." },
  { key: "free", icon: "free", title: "Free for both sides",
    line: "Posting a job, answering it and agreeing to meet cost nothing." },
] as const;
/** The second action beside "Post a job" on the home page: the company's way in. */
export const I_DEPLOY_ROBOTS = "I deploy robots";
export const HOME_CLOSING_TITLE = "Have a job that repeats, or robots to deploy?";
/** The small aside under the steps: a video is optional (owner, 2026-11-29). */
export const HOW_VIDEO_ASIDE = "Add a video any time.";

/** The Questions page's "Jobs" row: Blueprint takes every job (owner, 2026-11-17), so the line says what kind of job to post. */
export const JOBS_THAT_FIT = "Any job someone does over and over, like moving boxes, loading a cart or sorting items.";

export const HOME_SEO_TITLE = `Blueprint | ${HOME_TITLE}`;
export const HOME_SEO_DESCRIPTION = `${HOME_SUB_LINE} See responses and choose who to meet. ${FREE_FOR_SITES}`;

/**
 * The home page's moving example card: what a site sees on its job page once companies answer. Everything on it is
 * invented and marked "Example"; the answer labels and aliases come from `companyResponses.ts`, as the site sees them.
 */
export const EXAMPLE_TAG = "Example job";
export const HOW_SEO_DESCRIPTION = `Describe one job that repeats. We share it with approved deployment companies. You see their responses and choose who to meet. ${FREE_FOR_SITES}`;
export const QUESTIONS_SEO_DESCRIPTION = "What Blueprint costs a site, what deployment companies see, how they respond, what stays private, and who we are.";
export const START_SEO_DESCRIPTION = "Describe what repeats in your own words, answer a few taps, and post it. A video is optional. Free for sites.";
export const PARTNERS_SEO_DESCRIPTION = "For robot deployment companies: apply to see real jobs that sites want robots to do, described by the site, some with a video. When you and a site agree to meet, we email you each other's contact details.";
export const ROBOT_TEAM_SEO_DESCRIPTION = "Approved robot deployment companies can see jobs, ask for a video and respond.";
