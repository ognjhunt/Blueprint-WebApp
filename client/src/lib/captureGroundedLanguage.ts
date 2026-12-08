import { EVERYDAY_ANSWERS, FIRST_LOOK_WHEN_READY, HOME_SEO_DESCRIPTION } from "./publicCopy";

export const captureGroundedPublicCopy = {
  productSummary:
    `Blueprint turns a site's description of one recurring job into a job packet. A site posts with an email, a description of the job as detailed as it likes and where the job is, and answers a few quick questions; a video is optional. The packet holds the site's own description of the job, its answers and what counts as done when known. ${FIRST_LOOK_WHEN_READY} We use published specifications and a cited track record. The packet includes any video the site adds, without sound. A simulation of the site is built when a deployment company asks for one on a job with a video. Blueprint sends each job automatically to the deployment companies it has approved. A company can publish a deployment offer, and a site whose job fits it on paper can ask for it. A site sees each company's name and website with its answer, and its own name, address and contact details go to a company only when the site accepts that company. A company can choose ${EVERYDAY_ANSWERS}. Any work is agreed between the site and the company. Free for everyone. Nothing is charged today. Blueprint runs no robot software in the simulation; a company can test the downloaded simulation in its own tools. A simulation is a bounded estimate; it is not physical proof and never certifies physical performance or safety.`,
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

export const captureGroundedRequiredSignals = [
  "raw capture evidence",
  "native timestamps and poses",
  "device metadata",
  "rights and privacy records",
  "provenance",
];

export const captureGroundedBlockedClaims = [
  "customer results",
  "rights clearance",
  "provider execution",
  "payment",
  "package access",
  "hosted fulfillment",
  "operational deployment verdict",
  "real-world accuracy",
  "guaranteed threshold performance",
  "city-live coverage",
];

export const captureGroundedTruthLabels = [
  "capture_grounded",
  "provider_derived",
  "generated",
  "sample_demo",
  "request_gated",
  "protected_robot_team",
  "legacy_commerce_read_only",
  "decision_or_abstention",
] as const;
