import { POSTING_OPEN } from "./client-env";
import { simulationOn } from "./simulationRequest";
import { EVERYDAY_ANSWERS, FIRST_LOOK_WHEN_READY, HOME_SEO_DESCRIPTION } from "./publicCopy";

/** What Fullshift does while posting is off. `client/public/llms.txt` says the same. */
export const CHECK_SUMMARY = "A site in the United States describes one repetitive job and checks privately whether a robot could do it. "
  + "Checking needs no account or email, and companies cannot see a check. The answer draws on published examples of similar work; "
  + "it is not a test at the site and never certifies performance or safety. A site can ask for a private email when a company could help. "
  + "Fullshift is exploring a service where a business buys or finances a robot and Fullshift sets it up, monitors its work and coordinates repairs. "
  + "Sharing equipment preferences and interest in a trial is optional. It does not book a trial or authorize a purchase. "
  + "Sites cannot post a job yet. Companies that deploy robots can request access, and Fullshift approves each one. The job check is free.";

export const captureGroundedPublicCopy = {
  // Read where it is used: simulation is switched off (owner, 2026-12-24), and a test can turn it on.
  get productSummary() {
    const simulation = simulationOn();
    return !POSTING_OPEN ? CHECK_SUMMARY :
    `Fullshift turns a site's description of one recurring job into a job packet. A site posts with an email, a description of the job as detailed as it likes and where the job is, and answers a few quick questions; a video is optional. The packet holds the site's own description of the job, its answers and what counts as done when known. ${FIRST_LOOK_WHEN_READY} We use published specifications and a cited track record. The packet includes any video the site adds, without sound.${simulation ? " A simulation of the site is built when a deployment company asks for one on a job with a video." : ""} Fullshift sends each job automatically to the deployment companies it has approved. A company can publish a deployment offer, and a site whose job fits it on paper can ask for it. A site sees each company's name and website with its answer, and its own name, address and contact details go to a company only when the site accepts that company. A company can choose ${EVERYDAY_ANSWERS}. Any work is agreed between the site and the company. Free for everyone. Nothing is charged today.${simulation
      ? " Fullshift runs no robot software in the simulation; a company can test the downloaded simulation in its own tools. A simulation is a bounded estimate; it is not physical proof and never certifies physical performance or safety."
      : " The first look is a bounded estimate; it is not physical proof and never certifies physical performance or safety."}`;
  },
  seoDescription: HOME_SEO_DESCRIPTION,
  publicLaunchReadyBoundary:
    "Public pages can stay polished and present-tense while live availability, rights, payment, provider execution, package access, and fulfillment remain confirmed per site/request.",
  requestBoundary:
    "A request records the workflow, deployment question, claims, thresholds, evidence, timing, restrictions, and robot candidates when applicable. It does not grant payment, rights clearance, provider execution, raw site-model access, physical access, fulfillment, or deployment approval.",
  catalogBoundary:
    "Catalog copy can help buyers compare sample, planned, and access-reviewed listings, but operational truth stays with capture provenance, rights/privacy records, package artifacts, runtime evidence, and request review.",
  apiSafety:
    "This endpoint returns public summaries only.",
};

