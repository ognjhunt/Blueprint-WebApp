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
  /** An official video through YouTube's own player, loaded only on the visitor's press; the thumbnail is oEmbed's, or YouTube's own still of the video where oEmbed's shows no work. */
  | { kind: "youtube"; id: string; title: string; thumbnail: string; channel: string; note?: string; fit?: "contain" }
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
 * real world examples of successful deployments"; refreshed the same day: "some of the samples are kinda outdated").
 * Six, the newest strong ones from a sweep of the companies on `docs/reference/ai-robot-deployment-companies.md`, each
 * written from the company's own page or its official YouTube video and its description, and only from sentences there
 * (Ultra Robotics video 2026-08-03; Chef Robotics' Project Open Hand video 2026-07-21; Figure AI 2026-06-30; Tutor
 * Intelligence video 2026-07-13; Humanoid page 2026-04-16; ROBOTERA video 2026-11-17). Every meta line carries the month
 * and year. No price, saving or staffing figure. A portrait video's thumbnail is shown whole (`fit: "contain"`). Where a
 * sample would show fewer than three confirmed facts it is dropped, not filled from another company.
 */
export const SAMPLE_JOBS: readonly SampleJobEntry[] = [
  {
    tab: "Pack orders",
    title: "Pack orders on the morning shift",
    notLive: "Not a live job. Written from a video Ultra Robotics published in August 2026 of its robot at a warehouse in Pennsylvania. Ultra is not connected with Blueprint.",
    visual: { kind: "youtube", id: "9BQX2Pwf7XE", title: "Fast packing, unique workflows  | OP1", thumbnail: "https://i.ytimg.com/vi/9BQX2Pwf7XE/hqdefault.jpg", channel: "Ultra Robotics", fit: "contain" },
    sentence: "We pack customer orders on the morning shift. The work keeps coming. The robot has to fit the process and equipment we already run.",
    done: "Orders on this workflow are packed: one robot did 224 in one hour and 1,000 in a day.",
    facts: ["Pennsylvania", "224 orders in one hour, between 8 and 9 AM", "1,000 orders in a day, two weeks earlier"],
    storyLine: "Ultra's video has no story page; it is the source.",
    storyLink: "Watch it on YouTube",
    storyUrl: "https://www.youtube.com/watch?v=9BQX2Pwf7XE",
    credit: "Source: Ultra Robotics, \"Fast packing, unique workflows | OP1\", August 2026 (the customer is not named).",
  },
  {
    tab: "Portion meals",
    title: "Portion ingredients for medically tailored meals",
    notLive: "Not a live job. Written from a customer story Chef Robotics published about its robots at a meal-making nonprofit in San Francisco, California (video, July 2026). Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "36YDoSRzEBo", title: "How Project Open Hand Makes Medically Tailored Meals with Chef’s AI-Enabled Robots", thumbnail: "https://i.ytimg.com/vi/36YDoSRzEBo/hqdefault.jpg", channel: "Chef Robotics" },
    sentence: "We make medically tailored meals for older adults, up to 4,550 servings across seven meals a week. Each day we handle two ingredients, picked from a rotation of 70. Switching to the next ingredient has to be quick.",
    done: "Every serving gets its ingredient, and we can switch to the next ingredient in less than five minutes.",
    facts: ["San Francisco, California", "Up to 4,550 servings across seven meals a week", "Two ingredients a day from a rotation of 70"],
    storyLine: "Chef's story covers two robots on one production line.",
    storyLink: "Read it on Chef Robotics' site",
    storyUrl: "https://chefrobotics.ai/case-studies/project-open-hand",
    credit: "Source: Chef Robotics, Project Open Hand, \"How Project Open Hand Makes Medically Tailored Meals With Chef's AI-Enabled Robots\" (page undated; video July 2026).",
  },
  {
    tab: "Sequence parts",
    title: "Sequence parts for the assembly line",
    notLive: "Not a live job. Written from a story Figure AI published in June 2026 about the first demonstration of its robot on a logistics workflow at a car plant in Spartanburg, South Carolina. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "tv90GFM9RAo", title: "F.03 at BMW", thumbnail: "https://i.ytimg.com/vi/tv90GFM9RAo/maxres2.jpg", channel: "Figure" },
    sentence: "Parts have to be sequenced for the assembly line. Carts, bins and parts do not arrive in exactly the same position every time. Thin-walled parts are picked one at a time, and a heavy cart on caster wheels has to be pulled.",
    done: "Each part is placed in the correct slot, wherever it arrives, and the cart is pulled on.",
    facts: ["Spartanburg, South Carolina", "Hall 52, an assembly and logistics hall", "Thin-walled parts picked and placed; a heavy cart pulled"],
    storyLine: "Figure's story calls it the first demonstration of this workflow at the plant.",
    storyLink: "Watch it on Figure AI's site",
    storyUrl: "https://figure.ai/news/f-03-at-bmw",
    credit: "Source: Figure AI, BMW Group Plant Spartanburg, \"F.03 Arrives at BMW\", June 30, 2026.",
  },
  {
    tab: "Palletize cases",
    title: "Palletize cases at the end of a line",
    notLive: "Not a live job. Written from a customer story Tutor Intelligence published about its robot at a packaging and fulfillment site in Dallas, Texas (video, July 2026). Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "xoQNAxOvy5Q", title: "Productive From Day One | Tutor Intelligence × Productiv Case Study", thumbnail: "https://i.ytimg.com/vi/xoQNAxOvy5Q/hqdefault.jpg", channel: "Tutor Intelligence" },
    sentence: "We run kitting, contract packaging and custom fulfillment for packaged-food brands. Four lines feed two bays, about 120 cases an hour in total. The lines run at a fixed speed, so palletizing must keep pace or the whole line backs up.",
    done: "Every case is stacked on its pallet in the retailer's pattern, at the pace of the lines.",
    facts: ["Dallas, Texas", "About 120 cases an hour, four lines, two bays", "Retailer-specific pallet patterns"],
    storyLine: "Tutor's page describes the robot at the end of the line.",
    storyLink: "Watch it on Tutor Intelligence's site",
    storyUrl: "https://tutorintelligence.com/palletizing",
    credit: "Source: Tutor Intelligence, Productiv, its palletizing page (undated) and case-study video (July 2026).",
  },
  {
    tab: "Move totes",
    title: "Move totes from a stack to a conveyor",
    notLive: "Not a live job. Written from a customer story Humanoid published in April 2026 about its robot at an electronics factory in Erlangen, Germany, in a two-week on-site deployment. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "3FIXjy2GWTg", title: "Humanoid x Siemens | Testing Humanoid Robots in Industrial Logistics", thumbnail: "https://i.ytimg.com/vi/3FIXjy2GWTg/hqdefault.jpg", channel: "Humanoid" },
    sentence: "We move totes in our logistics process. Totes are destacked and placed onto a conveyor, in a live production environment. A robot has to pick, carry and place them for our operators.",
    done: "Totes go from the stack to the conveyor, 60 an hour, for more than 8 hours, with picks and places succeeding more than 9 times in 10.",
    facts: ["Erlangen, Germany", "60 tote moves an hour", "Uptime of more than 8 hours"],
    storyLine: "Humanoid's page reports that all target performance metrics were met.",
    storyLink: "Watch it on Humanoid's site",
    storyUrl: "https://thehumanoid.ai/siemens-and-humanoid-bring-physical-ai-to-the-factory-floor-deploying-humanoids-in-industrial-operations-with-nvidia/",
    credit: "Source: Humanoid, Siemens Electronics Factory, \"Siemens and Humanoid bring Physical AI to the factory floor: deploying humanoids in industrial operations with NVIDIA\", 16 April 2026.",
  },
  {
    tab: "Feed the sorter",
    title: "Put parcels onto a sorting line",
    notLive: "Not a live job. Written from a video ROBOTERA published in November 2026 about its robots at postal hubs in Guangdong, China. Neither company is connected with Blueprint.",
    visual: { kind: "youtube", id: "DVXPjs64Ucw", title: "ROBOTERA Expands Humanoid Robot Deployment Across China Post's Guangdong Network", thumbnail: "https://i.ytimg.com/vi/DVXPjs64Ucw/hqdefault.jpg", channel: "ROBOTERA", fit: "contain" },
    sentence: "We run postal hubs in 8 cities. Parcels must be put onto the sorting line, at the pace of an experienced worker.",
    done: "Parcels go onto the sorting line at over 1,500 an hour on average, as an experienced worker would.",
    facts: ["Guangdong, China", "11 postal hubs in 8 cities", "Over 1,500 parcels an hour on average"],
    storyLine: "ROBOTERA's video description is the source; its own site is an empty page.",
    storyLink: "Watch it on YouTube",
    storyUrl: "https://www.youtube.com/watch?v=DVXPjs64Ucw",
    credit: "Source: ROBOTERA, China Post, \"ROBOTERA Expands Humanoid Robot Deployment Across China Post's Guangdong Network\", video description, November 2026.",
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
