import { Router, Request, Response } from "express";
import { simulationOn } from "../../client/src/lib/simulationRequest";
import { FIRST_LOOK_WHEN_READY, HOW_SEO_DESCRIPTION, PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, QUESTIONS_SEO_DESCRIPTION, REQUEST_ACCESS, ROBOT_TEAM_SEO_DESCRIPTION, SITE_ACTION, START_SEO_DESCRIPTION } from "../../client/src/lib/publicCopy";
import { POSTING_OPEN } from "../../client/src/lib/client-env";
import { captureGroundedPublicCopy } from "../../client/src/lib/captureGroundedLanguage";
import { COMPANY } from "../../client/src/data/company";

const router = Router();

// The words an agent needs for the public pages, and only those (launch copy, 2026-11-20: Pipeline's internal vocabulary
// is not public).
const definitions = POSTING_OPEN ? [
  {
    term: "Fullshift",
    definition: captureGroundedPublicCopy.productSummary,
  },
  {
    term: "Site sign-up",
    definition:
      "Sign-up is open for sites: anyone at a site in the United States can post a job with an email, a description of the job and where it is; approved companies see it once the site opens the link we email. A video is optional. Deployment companies request access, and Fullshift approves each company before it sees jobs. Any work is agreed between the site and the company.",
  },
  {
    term: "Job packet",
    definition:
      `Fullshift's one service for a site. The job packet gives the site's description of one recurring job and what counts as done when known. ${FIRST_LOOK_WHEN_READY} It includes the site's answers, any video the site added without sound, and a simulation when a deployment company asks for one on a job with a video. Fullshift sends it automatically to the deployment companies it has approved.`,
  },
] : [
  { term: "Fullshift", definition: captureGroundedPublicCopy.productSummary },
  { term: "Site sign-up", definition: "Businesses in the United States can check one job without an account and request a private Fullshift review. A request never posts the job." },
];

// The public pages, in the words the pages themselves use (client/src/lib/publicCopy.ts).
const pages = [
  {
    path: "/",
    title: "Home",
    description:
      captureGroundedPublicCopy.seoDescription,
  },
  { path: "/how-it-works", title: "How it works", description: HOW_SEO_DESCRIPTION },
  {
    path: "/questions",
    title: "Questions",
    description:
      `${QUESTIONS_SEO_DESCRIPTION} Free for everyone. Nothing is charged today.`,
  },
  { path: "/post", title: SITE_ACTION, description: START_SEO_DESCRIPTION },
  { path: "/contact/robot-team", title: REQUEST_ACCESS, description: ROBOT_TEAM_SEO_DESCRIPTION },
  { path: "/jobs", title: PARTNERS_PAGE_NAME, description: PARTNERS_SEO_DESCRIPTION },
  {
    path: "/privacy",
    title: "Privacy",
    // The legal pages' own descriptions (`Privacy.tsx`, `Terms.tsx`).
    description: `How ${COMPANY.registeredName} collects, uses and protects information on tryblueprint.io and in the Fullshift service.`,
  },
  {
    path: "/terms",
    title: "Terms",
    description: `The terms for using Fullshift, from ${COMPANY.registeredName}.`,
  },
];

const queryThemes = POSTING_OPEN ? [
  "could a robot do this job",
  "robot deployment companies",
  "automate a repetitive job with a robot",
  "find work your robots can do",
  "simulation of a site for robot deployment",
] : [
  "could a robot handle this task",
  "buying your first AI robot",
  "robot task accuracy and good units per hour",
  "robot cost compared with avoidable labor",
  "robot equipment payback and managed operation",
];

const privateOrNoindex = [
  "/product",
  "/readiness",
  "/readiness-pack",
  "/world-models",
  "/world-models/*",
  "/site-worlds",
  "/site-worlds/*",
  "/agents",
  "/sample-deliverables",
  "/launch-map",
  "/updates",
  "/careers",
  "/help",
  "/help/*",
  "/city/*",
  "/admin/*",
  "/dashboard",
  "/onboarding",
  "/settings",
  "/requests/*",
  "/claim/*",
  "/app/results/*",
  "/ops/*",
  "/internal/*",
  "/portal",
  "/sign-in",
  "/login",
  "/forgot-password",
  "/signup*",
  "/off-waitlist-signup",
  "/capture-app",
  "/capture-upload/*",
  "/world-models/*/start",
  "/world-models/*/workspace",
];

router.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    summary: captureGroundedPublicCopy.productSummary,
    definitions: simulationOn() ? definitions : definitions.map(entry => ({ ...entry, definition: entry.definition.replace(
      ", any video the site added without sound, and a simulation when a deployment company asks for one on a job with a video.",
      " and any video the site added without sound.") })),
    pages: POSTING_OPEN ? pages : pages
      .filter(page => page.path !== "/contact/robot-team")
      .map(page => page.path === "/jobs" ? { ...page, title: "Earlier job posts",
        description: "Public summaries of earlier posts. A new private check never appears here." } : page),
    queryThemes: simulationOn() ? queryThemes : queryThemes.filter(theme => !theme.startsWith("simulation")),
    privateOrNoindex,
    safety: captureGroundedPublicCopy.apiSafety,
    machineReadableFiles: {
      llms: "/llms.txt",
      llmsFull: "/llms-full.txt",
      sitemap: "/sitemap.xml",
      robots: "/robots.txt",
    },
  });
});

export default router;
