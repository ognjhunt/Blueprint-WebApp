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
export const SEE_SAMPLE_JOB = "See a sample job";
/** The Find jobs page's tab and search title: its heading, so the short nav label is explained where it lands. */
export const PARTNERS_PAGE_NAME = "Find jobs for the robots you deploy";

/**
 * The Find jobs page's sample job (`SampleJob.tsx`). Stock footage (Mixkit, free license), never a site's job, and said
 * so where it starts. Its facts are only what the video shows; what a live job adds names features that exist.
 */
export const SAMPLE_JOB = {
  tag: "Sample job",
  notLive: "Stock footage, not a live job. No site posted it.",
  title: "Load parcels onto a hand truck",
  sentence: "Pick up each parcel and stack it on the hand truck.",
  done: "Every parcel is on the hand truck, stacked so none falls.",
  facts: ["Cardboard parcels in two sizes", "Stacked on a two-wheel hand truck, the larger parcel at the bottom", "Outdoors, on a paved path"],
  credit: "Video: Mixkit, free license. Sound removed, as on every job's video.",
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
