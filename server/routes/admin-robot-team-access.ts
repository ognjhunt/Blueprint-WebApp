/**
 * Early-access review for robot teams. Admin/ops only.
 *
 * Approving grants the library to that verified email and sends one email
 * with the next step. Declining sends one fixed email saying the company can
 * apply again; a note written with a decline is shown on the company's own
 * application page (owner, 2026-12-02), never in the email. Inviting is the
 * outbound path: after a call, a person grants access to that email directly.
 * The same decisions can be made with one press from the owner's email
 * (`routes/company-application.ts`).
 */
import { Router, type Request, type Response } from "express";
import { z } from "zod";

import { logger } from "../logger";
import { requireAdminRole } from "../middleware/requireAdminRole";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { robotTeamAccountInvitation } from "../utils/accountInvitations";
import type { RobotTeamAccessRecord } from "../utils/robotTeamEarlyAccess";
import { autoApproveMinimumTasks } from "../utils/robotTeamAccessFit";
import {
  accessRecordId,
  decideAccessApplication,
  inviteRobotTeam,
  listAccessApplications,
} from "../utils/robotTeamEarlyAccess";
import { listTaskBrowseCards } from "../utils/taskBrowse";
import { appOrigin } from "../utils/appOrigin";
import { approvalLinkState, readApprovalEmailRows, sendFreshApprovalLink } from "../utils/approvedCompanyLinks";
import { isApprovedNotYetIn } from "../utils/goalCounts";

const router = Router();
router.use(requireAdminRole);

function operatorName(res: Response): string {
  const operator = res.locals.firebaseUser as { email?: string; uid?: string } | undefined;
  return operator?.email || operator?.uid || "operator";
}

/**
 * An approved company that has not got in yet carries `approvalLink`: when its emailed set-up link was made and when it
 * lapses (`approvedCompanyLinks.ts`). Unknown, not guessed, when the outbox holds no row for the current approval.
 */
async function withApprovalLinks(applications: Array<RobotTeamAccessRecord & { id: string }>) {
  const nowMs = Date.now();
  return Promise.all(applications.map(async application => {
    if (!isApprovedNotYetIn(application)) return application;
    const rows = await readApprovalEmailRows(application.id).catch(() => []);
    return { ...application, approvalLink: approvalLinkState(application, application.id, rows, nowMs) };
  }));
}

router.get("/", async (_req: Request, res: Response) => {
  try {
    const [listedApplications, listed] = await Promise.all([
      listAccessApplications(),
      listTaskBrowseCards().catch(() => null),
    ]);
    const applications = await withApprovalLinks(listedApplications);
    return res.json({
      applications,
      count: applications.length,
      library: {
        listedTaskCount: listed?.length ?? null,
        autoApproveMinimumTasks: autoApproveMinimumTasks(),
      },
    });
  } catch (error) {
    logger.error({ error }, "Could not list robot-team applications");
    return res.status(503).json({ error: "Applications are unavailable" });
  }
});

const decisionSchema = z
  .object({
    status: z.enum(["approved", "declined"]),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

router.post("/:id/decision", async (req: Request, res: Response) => {
  const parsed = decisionSchema.safeParse(req.body);
  const id = String(req.params.id || "");
  if (!parsed.success || !/^[a-f0-9]{64}$/.test(id)) {
    return res.status(400).json({ error: "Send status approved or declined for a known application." });
  }
  try {
    const result = await decideAccessApplication({
      id,
      status: parsed.data.status,
      note: parsed.data.note || null,
      decidedBy: operatorName(res),
      // The page asks for a decline's note as one for the company (`AdminRobotTeamAccess`); an approval's stays internal.
      noteForCompany: parsed.data.status === "declined",
    });
    if (!result) return res.status(404).json({ error: "Application not found" });
    return res.json({ application: { id, ...result.record }, emailed: result.notification.status === "sent",
      notificationStatus: result.notification.status, notification: result.notification });
  } catch (error) {
    logger.error({ error, id }, "Could not record a robot-team access decision");
    return res.status(503).json({ error: "The decision could not be saved" });
  }
});

const inviteSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email().max(320),
    company: z.string().trim().min(1).max(160),
    note: z.string().trim().max(2000).optional(),
  })
  .strict();

/** After a call: grant access to that email and send the same email-bound link. */
router.post("/invites", async (req: Request, res: Response) => {
  const parsed = inviteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Send the team's name, work email and company." });
  }
  try {
    const { record, created, alreadyApproved, notification } = await inviteRobotTeam({
      ...parsed.data,
      note: parsed.data.note || null,
      invitedBy: operatorName(res),
    });
    const id = accessRecordId(record.email);
    return res.status(created ? 201 : 200).json({
      application: { id, ...record },
      alreadyApproved,
      emailed: notification.status === "sent",
      notificationStatus: notification.status,
      notification,
    });
  } catch (error) {
    logger.error({ error }, "Could not invite a robot team");
    return res.status(503).json({ error: "The invite could not be saved" });
  }
});

const ruleTrialSchema = z
  .object({
    emailDomain: z.string().trim().min(3).max(320).regex(/^(?:[^\s@]+@)?[a-z0-9.-]+\.[a-z]{2,}$/i),
    website: z.string().trim().min(4).max(2048),
  })
  .strict();

/**
 * Try the automatic rule once (outreach gap 1, 2026-11-27): on a work email domain and a website the owner types, each
 * step's result and reason, before the first real applicant meets it. Records no application, no approval and no email;
 * its one model call shows in `agentRuns` (kind company_website_check), so a run here proves the rule reaches the model in
 * production. It counts against its own cap of ten a day, never the applicants' (`tryCompanyRule`).
 */
router.post("/rule-trial", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const parsed = ruleTrialSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Type a work email domain and a website." });
  try {
    const { tryCompanyRule } = await import("../utils/companyCheck");
    const result = await tryCompanyRule(parsed.data);
    logger.info({ outcome: result.check.outcome, reasons: result.check.reasons }, "Owner tried the company rule");
    return res.json(result);
  } catch (error) {
    logger.error({ error }, "The company rule trial could not run");
    return res.status(503).json({ error: "The rule could not run just now. Try again shortly." });
  }
});

/**
 * "Send a new link" (audit, 2026-12-06): the approval email again, with a fresh set-up link, to an approved company that
 * has not got in yet. The send is recorded on its record with the time and who pressed it.
 */
router.post("/:id/new-link", async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store");
  const id = String(req.params.id || "");
  if (!/^[a-f0-9]{64}$/.test(id)) return res.status(400).json({ error: "Use a known application." });
  try {
    const result = await sendFreshApprovalLink({ id, actor: operatorName(res) });
    if (result.status === "not_found") return res.status(404).json({ error: "Application not found" });
    if (result.status === "not_waiting") return res.status(409).json({ error: "This company is not an approved company waiting to get in." });
    if (result.status === "already_queued") return res.json({ sent: false, alreadyQueued: true, notificationStatus: result.notification.status });
    return res.json({ sent: true, send: result.send, notificationStatus: result.notification.status });
  } catch (error) {
    logger.error({ error, id }, "Could not queue a new set-up link");
    return res.status(503).json({ error: "The new link could not be sent. Try again shortly." });
  }
});

/** Refresh an expired link without changing the person's admission decision. */
router.post("/:id/invitation", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const id = String(req.params.id || "");
  if (!db || !/^[a-f0-9]{64}$/.test(id)) return res.status(400).json({ error: "Use a known robot-team application." });
  try {
    const record = (await db.collection("robotTeamAccess").doc(id).get()).data() as RobotTeamAccessRecord | undefined;
    if (!record || record.status !== "approved") return res.status(403).json({ error: "Approve the team before issuing an invitation." });
    return res.json({ invitationUrl: `${appOrigin()}/signup/business?invitation=${encodeURIComponent(robotTeamAccountInvitation(record))}` });
  } catch { return res.status(503).json({ error: "Could not create the invitation link." }); }
});

export default router;
