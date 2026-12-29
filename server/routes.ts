import companyMediaRouter from "./routes/company-media";
import jobFactsRouter from "./routes/job-facts";
import jobOutcomesRouter from "./routes/job-outcomes";
import siteVisitRouter from "./routes/site-visit";
import robotTeamAccessRouter from "./routes/robot-team-access";
import companyApplicationRouter from "./routes/company-application";
import accountInvitationsRouter from "./routes/account-invitations";
import accountDeletionRouter from "./routes/account-deletion";
import passwordResetRouter from "./routes/password-reset";
import adminRobotTeamAccessRouter from "./routes/admin-robot-team-access";
import type { Express } from "express";
import websiteAtlasPreviewDownloadsRouter from "./routes/website-atlas-preview-downloads";
import websiteAtlasPreviewViewsRouter from "./routes/website-atlas-preview-views";
import websiteDestinationPicturesRouter from "./routes/website-destination-pictures";
import workspaceRouter from "./routes/workspace";
import healthRouter from "./routes/health";
import errorsRouter from "./routes/errors";
import siteContentRouter from "./routes/site-content";
import locationAutocompleteRouter from "./routes/location-autocomplete";
import adminJobConsoleRouter from "./routes/admin-job-console";
import jobWorkflowRouter from "./routes/job-workflow";
import internalJobEvidenceRouter from "./routes/internal-job-evidence";
import emailPreferencesRouter from "./routes/email-preferences";
import inboundRequestRouter from "./routes/inbound-request";
import taskUpdatesRouter, { managedPermission, managedDemand } from "./routes/task-updates";
import jobAdviceRouter from "./routes/job-advice";
import jobDemoPreviewRouter from "./routes/job-demo-preview";
import adminRobotTeamsRouter from "./routes/admin-robot-teams";
import { resendWebhookHandler } from "./routes/resend-webhook";
import internalPipelineRouter from "./routes/internal-pipeline";
import internalCaptureTestbedsRouter from "./routes/internal-capture-testbeds";
import internalBetaPolicyScreeningRouter from "./routes/internal-beta-policy-screening";
import internalSceneExecutionWindowRouter from "./routes/internal-scene-execution-window";
import internalOwnerSuccessProposalRouter from "./routes/internal-owner-success-proposal";
import internalCaptureReconstructionRouter from "./routes/internal-capture-reconstruction";
import internalWebsitePreparationRouter from "./routes/internal-website-preparation";
import internalCaptureWorldsRouter from "./routes/internal-capture-worlds";
import internalTestJobsRouter from "./routes/internal-test-jobs";
import internalTestCompanyRouter from "./routes/internal-test-company";
import internalAccountSpendOverheadRouter from "./routes/internal-account-spend-overhead";
import selfCaptureUploadsRouter from "./routes/self-capture-uploads";
import siteTaskBriefRouter from "./routes/site-task-brief";
import yourJobsRouter from "./routes/your-jobs";
import fleetRouter from "./routes/fleet";
import siteClaimRouter from "./routes/site-claim";
import internalTaskEvaluationLaunchesRouter from "./routes/internal-task-evaluation-launches";
import siteWorldsRouter from "./routes/site-worlds";
import { companyPastDeploymentsRouter } from "./routes/past-deployments";
import publicLiveJobsRouter from "./routes/public-live-jobs";
import publicOpenNowRouter from "./routes/public-open-now";
import publicCompaniesRouter from "./routes/public-companies";
import publicJobOffersRouter from "./routes/public-job-offers";
import publicJobCheckVideoRouter from "./routes/public-job-check-video";
import verifyFirebaseToken from "./middleware/verifyFirebaseToken";
import { requireAdminRole } from "./middleware/requireAdminRole";
import { csrfCookieHandler, csrfProtection } from "./middleware/csrf";
import { requireAppCheck } from "./middleware/appCheck";
import internalTaskEvaluationLaunchSubmissionsRouter from "./routes/internal-task-evaluation-launch-submissions";
import { registerRetiredCapturerRoutes } from "./utils/retiredCapturerRoutes";

import { adminMeasurementRouter } from "./routes/admin-measurement";
import { measurementRouter } from "./routes/measurement";
import { linkActivityRouter } from "./routes/link-activity";

export function registerRoutes(app: Express) {
  // Capturer money and account routes are switched off (owner, 2026-11-11).
  registerRetiredCapturerRoutes(app);

  // Health check routes (no /api prefix for standard probe paths)
  app.use(healthRouter);

  app.use("/api/measurement", csrfProtection, measurementRouter);
  app.use("/api/link-activity", csrfProtection, linkActivityRouter);
  app.use("/api/admin/measurement", csrfProtection, verifyFirebaseToken, requireAdminRole, adminMeasurementRouter);
  // Public content summary for external tooling.
  app.use("/api/site-content", siteContentRouter);
  app.use("/api/location-autocomplete", locationAutocompleteRouter);
  // Founder job console: one row per site job with its loop stage. Read-only;
  // admin/ops role enforced inside the router.
  app.use("/api/admin/jobs", csrfProtection, verifyFirebaseToken, requireAdminRole, adminJobConsoleRouter);
  app.use("/api/job-workflow", csrfProtection, jobWorkflowRouter);
  app.use("/api/internal", internalJobEvidenceRouter);
  app.use("/api/account-deletion", csrfProtection, verifyFirebaseToken, accountDeletionRouter);
  app.use("/api/internal/pipeline", internalPipelineRouter);
  app.use("/api/internal/pipeline", internalCaptureTestbedsRouter);
  app.use("/api/internal/pipeline", internalBetaPolicyScreeningRouter);
  app.use("/api/internal/pipeline", internalSceneExecutionWindowRouter);
  app.use("/api/internal/pipeline", internalOwnerSuccessProposalRouter);
  app.use("/api/internal/pipeline", internalCaptureReconstructionRouter);
  app.use("/api/internal/pipeline", internalWebsitePreparationRouter);
  app.use("/api/internal/pipeline", internalCaptureWorldsRouter);
  // Internal test jobs (owner, 2026-11-15): signed Pipeline calls only; never shown to a company, nothing sent.
  app.use("/api/internal/pipeline", internalTestJobsRouter);
  // The internal test company (owner, 2026-11-25): signed Pipeline calls only; internal test jobs only.
  app.use("/api/internal/pipeline", internalTestCompanyRouter);
  // The WebApp's own agent runs for the account's month, as named overhead (owner, 2026-11-20): signed reads only.
  app.use("/api/internal/pipeline", internalAccountSpendOverheadRouter);
  app.use("/api/self-capture/uploads", selfCaptureUploadsRouter);
  // Same signed link as the camera, because it is the same person doing two
  // things about one submission.
  app.use("/api/site-task-brief", siteTaskBriefRouter);
  // A site's list of all its jobs, behind the sealed link emailed to its own address (owner, 2026-11-28).
  app.use("/api/your-jobs", yourJobsRouter);
  app.use("/api/fleet", fleetRouter);
  // The claim link's own read: what the operator would be claiming. The
  // attach is /api/workspace/claim, behind Firebase auth.
  app.use("/api/site-claim", siteClaimRouter);
  app.use("/api/internal/pipeline", internalTaskEvaluationLaunchesRouter);
  // The job's video for an approved deployment company (package E, E3): a ticket bound to the viewer, re-checked per range.
  app.use("/api/company-media", companyMediaRouter);
  // The site's quick answers (CSRF inside the router) and the outcome questions' signed links (the token is the credential).
  app.use("/api/job-facts", jobFactsRouter);
  app.use("/api/job-outcomes", jobOutcomesRouter);
  app.use("/api/site-visit", siteVisitRouter);
  // Robot-team early access: the public application, and the review queue.
  app.use("/api/robot-team-access", csrfProtection, robotTeamAccessRouter);
  // The owner's one-press decision from email and the applicant's status page (owner, 2026-12-02): the signed link is the
  // credential, as for the outcome questions, so its plain form posts carry no CSRF header.
  app.use("/api/company-application", companyApplicationRouter);
  app.use("/api/account-invitations", csrfProtection, accountInvitationsRouter);
  app.use("/api/password-reset", csrfProtection, passwordResetRouter);
  app.use(
    "/api/admin/robot-team-access",
    csrfProtection,
    verifyFirebaseToken,
    requireAdminRole,
    adminRobotTeamAccessRouter,
  );
  app.use("/api/site-worlds", siteWorldsRouter);
  // Past deployments a company adds, done outside Fullshift (owner, 2026-12-16).
  app.use("/api/past-deployments", companyPastDeploymentsRouter);
  // The live jobs anyone may see on /jobs: kind, country, day and whether the simulation is ready, nothing else.
  app.use("/api/public/live-jobs", publicLiveJobsRouter);
  app.use("/api/public/open-now", publicOpenNowRouter);
  // The deployment companies anyone may see (spec 10): only those listed under the offer statement that says so.
  app.use("/api/public/companies", publicCompaniesRouter);
  // A listed company's offer for a kind of job, once a person has described one (owner, 2026-12-16).
  app.use("/api/public/job-offers", publicJobOffersRouter);
  app.use("/api/public/job-check-video", publicJobCheckVideoRouter);
  app.use("/api/public/job-demo-preview", jobDemoPreviewRouter);
  app.use("/api/website-atlas-preview-downloads", websiteAtlasPreviewDownloadsRouter);
  app.use("/api/website-atlas-preview-views", websiteAtlasPreviewViewsRouter);
  app.use("/api/website-destination-pictures", websiteDestinationPicturesRouter);

  // API routes for Express
  app.get("/api/csrf", csrfCookieHandler);
  app.use("/api/errors", csrfProtection, errorsRouter);
  // Public endpoints (no Firebase auth required).
  app.post("/api/growth/webhooks/resend", resendWebhookHandler);
  app.use("/api/growth/email", emailPreferencesRouter);
  // Inbound request (lead pipeline) - public submission endpoint
  // App Check is staged by BLUEPRINT_APP_CHECK_MODE (off | monitor | enforce).
  app.use("/api/inbound-request", csrfProtection, requireAppCheck("inbound_intake"), inboundRequestRouter);
  app.post("/api/managed-permission", managedPermission);
  app.post("/api/managed-demand", managedDemand);
  app.use("/api/task-updates", csrfProtection, requireAppCheck("inbound_intake"), taskUpdatesRouter);
  app.use("/api/job-check", csrfProtection, requireAppCheck("inbound_intake"), jobAdviceRouter);
  // The robot-team registry and its review queue. Operator-only: accepting a
  // proposal is the one action that turns an inferred figure into a registry
  // value, and it records who did it.
  app.use(
    "/api/admin/robot-teams",
    csrfProtection,
    verifyFirebaseToken,
    requireAdminRole,
    adminRobotTeamsRouter,
  );
  app.use(
    "/api/internal/task-evaluation-launch-submissions",
    internalTaskEvaluationLaunchSubmissionsRouter,
  );
  app.use("/api/workspace", csrfProtection, verifyFirebaseToken, workspaceRouter);
}
