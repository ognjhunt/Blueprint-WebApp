import { taskListingSchema, listingConsentVersion } from "../utils/taskListingDetails";
import { CURRENT_UPDATE_PREFERENCES_VERSION, updatePreferencesInputSchema } from "../../client/src/types/updatePreferences";
import { buildUpdatePreferences, savedUpdatePreferences, bindVerifiedPreferenceAccount, effectiveUpdatePreferences } from "../utils/updatePreferences";
import { jobPreferencesInputSchema, savedJobPreferences } from "../../client/src/lib/jobPreferences";
import { stationSaveSchema } from "../../client/src/lib/companyStation";
import { companyStation } from "../utils/companyStation";
import { JOB_PREFERENCES_ASK_CLOSED_FIELD, JOB_PREFERENCES_FIELD } from "../utils/jobPreferences";
import { logger } from "../logger";
import { loggedRequestPath } from "../utils/blueprintWorkLogPrivacy";
import {
  Router,
  type Request,
  type Response,
  type NextFunction,
} from "express";
import { z } from "zod";
import { RECORDING_RIGHTS_STATEMENT_VERSIONS } from "../../client/src/lib/recordingRightsStatement";
import { TASK_CONFIRMATION_VERSIONS } from "../../client/src/lib/taskConfirmationStatement";
import { DESCRIPTION_AUTHORITY_VERSIONS } from "../../client/src/lib/siteSubmissionAuthority";
import { allowedArrivalSource } from "../../client/src/lib/arrivalSource";
import {
  buildLegalAcceptanceRecord,
  TERMS_VERSION,
  PRIVACY_VERSION,
  isCurrentLegalAcceptance,
  acceptedVersionsAreCurrent,
  shownVersionsCount,
  START_FORM_VERSIONS_BEFORE_SENT,
} from "../../client/src/lib/legalAcceptance";
import admin, { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { decryptInboundRequestForAdmin } from "../utils/field-encryption";
import { jobThumbnailOwnerUrl } from "../utils/jobThumbnailTicket";
import { taskThumbnailUrl, thumbnailSourceOf } from "../utils/teamJobAccess";
import { givenSitePlace } from "../utils/sitePlace";
import { submitInboundRequest } from "./inbound-request";
import { verifySiteClaimToken } from "../utils/request-review-auth";
import { object, text, iso } from "../utils/workspace-projection";
import { projectWebsiteCaptureRights } from "../utils/websiteCaptureRights";
import type { InboundRequestStored } from "../types/inbound-request";

import { deploymentCatalogWithDigest } from "../../client/src/lib/deploymentEmbodimentSupport";
import { captureUploadUrlFor } from "../utils/captureUploadToken";
import { accessRecordId, ensureApprovedTeamForAccount, getAccessRecordForEmail } from "../utils/robotTeamEarlyAccess";
import { recordCompanyTermsAcceptance, serverAcceptanceMarker } from "../utils/companyTerms";
import { emailOpenJobsToCompany } from "../utils/jobAutoSend";
import { accountHasAdmission } from "../utils/accountInvitations";
import { resolveAccessContext } from "../utils/access-control";
import { projectWebsiteCaptureWithdrawal, recordWebsiteCaptureWithdrawal } from "../utils/websiteCaptureWithdrawal";
import { JOB_DESCRIPTION_MAX_LENGTH, JOB_DESCRIPTION_TOO_LONG, jobDescriptionWords } from "../../client/src/lib/jobDescriptionLimit";
import { ROBOT_KINDS } from "../../client/src/lib/companyProfiles";
import { parseJobDates } from "../../client/src/lib/jobDates";
import { parseJobNumbers } from "../../client/src/lib/jobNumbers";
import { verificationEmailRouter } from "./verification-email";

const router = Router();
const id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9_-]+$/);
const short = z.string().trim().min(1).max(160);
const handle =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch((error) => {
      if (error instanceof z.ZodError)
        return res
          .status(400)
          .json({ error: error.issues.map((item) => item.message).join(" ") });
      const status = typeof error?.status === "number" ? error.status : 500;
      // This answers in place of the app's error handler, so the cause is logged here.
      if (status >= 500)
        logger.error({ err: error, path: loggedRequestPath(req.originalUrl), requestId: res.locals.requestId }, "Workspace request failed");
      return res.status(status).json({
        error:
          status < 500
            ? error.message
            : "We could not do that just now. Please try again.",
        ...(status < 500 && typeof error?.code === "string"
          ? { code: error.code }
          : {}),
      });
    });
  };
function refuse(status: number, message: string, code?: string): never {
  throw Object.assign(new Error(message), { status, code });
}
function identity(res: Response) {
  return res.locals.workspaceIdentity as {
    uid: string;
    email: string;
    verified: boolean;
    role: "site_operator" | "robot_team";
    user: Record<string, any>;
    /** A deployment company's approved name; empty for a site, or when its record was not read. */
    companyName: string;
  };
}
function requireRole(res: Response, role: "site_operator" | "robot_team") {
  if (identity(res).role !== role)
    refuse(
      403,
      `This needs a ${role === "site_operator" ? "site" : "deployment company"} account.`,
    );
}

// Setup inspection is available to every authenticated account, including legacy
// operations/capture accounts. It only changes customer profile fields; existing
// roles, claims, rights, assignments and records are never inferred or replaced.
const accountSetupSchema = z
  .object({
    workspaceType: z.enum(["site_operator", "robot_team"]),
    name: short,
    organization: short,
    acceptedTerms: z.boolean().optional(),
    // The versions the form showed: recorded exactly when they still count as current, refused otherwise.
    termsVersion: z.string().max(40).optional(),
    privacyVersion: z.string().max(40).optional(),
    optionalUpdates: z.boolean().optional(),
    siteClaimToken: z.string().min(1).max(4000).optional(),
  })
  .strict();
function currentTermsAccepted(user: Record<string, any>) {
  const accepted = object(user.termsAcceptance);
  // A recorded decision takes precedence over flattened compatibility fields.
  if (typeof accepted.accepted_terms === "boolean")
    return accepted.accepted_terms && acceptedVersionsAreCurrent(accepted.terms_version, accepted.privacy_version);
  return user.acceptedTerms === true && acceptedVersionsAreCurrent(user.termsVersion, user.privacyVersion);
}
// A profile with a workspace type or a legacy role is never set up as a site
// by the start form; any other signed-in account is, when it submits.
const typedProfile = (user: Record<string, any> | undefined) =>
  Boolean(user?.buyerType || user?.role || (Array.isArray(user?.roles) && user.roles.length));
function accountProjection(
  user: Record<string, any>,
  auth: Record<string, any>,
) {
  const roles = [
    ...(Array.isArray(user.roles) ? user.roles : []),
    ...(Array.isArray(auth.roles) ? auth.roles : []),
  ];
  return {
    workspaceType: ["site_operator", "robot_team"].includes(user.buyerType)
      ? user.buyerType
      : null,
    profile: {
      name: text(user.name || user.displayName || auth.name),
      organization: text(
        user.company || user.organizationName || user.organization,
      ),
      email: text(auth.email),
    },
    termsRequired: !currentTermsAccepted(user),
    access: {
      operations:
        auth.admin === true ||
        auth.ops === true ||
        user.admin === true ||
        user.ops === true ||
        ["admin", "ops"].includes(user.role) ||
        roles.some((role) => ["admin", "ops"].includes(role)),
    },
  };
}
router.use("/verification-email", verificationEmailRouter(async (requestId, uid, email) => {
  const { record } = await readRequest(requestId);
  const owner = text(record.account_owner_uid);
  return object(record.request).buyerType === "site_operator" && (!owner || owner === uid)
    && text(object(record.contact).email).toLowerCase() === email;
}));
router.use(
  handle(async (_req, res, next) => {
    const auth = object(res.locals.firebaseUser);
    if (!text(auth.uid)) refuse(401, "Sign in to continue.");
    if (!db) refuse(503, "We could not load your account. Please try again.");
    const snapshot = await db!.collection("users").doc(auth.uid).get();
    res.locals.workspaceAccount = { auth, user: object(snapshot.data()) };
    next();
  }),
);
router.get(
  "/setup",
  handle(async (_req, res) => {
    const { user, auth } = res.locals.workspaceAccount;
    const owned = user.buyerType === "site_operator"
      ? await db!.collection("inboundRequests").where("account_owner_uid", "==", auth.uid).limit(1).get()
      : null;
    return res.json({ ...accountProjection(user, auth), siteIntakeRequired: !owned?.docs.length, siteSetupAvailable: !typedProfile(user) });
  }),
);
// Internal integration planning, never the customer runnable configuration registry.
router.get("/deployment-embodiments", handle(async (_req, res) => {
  if (!(await resolveAccessContext(res)).isOps) refuse(403, "Robot integration planning is managed by Fullshift.");
  res.set("Cache-Control", "no-store");
  return res.json(await deploymentCatalogWithDigest());
}));
router.post(
  "/setup",
  handle(async (req, res) => {
    const input = accountSetupSchema.parse(req.body);
    const { auth } = res.locals.workspaceAccount;
    const staff = await resolveAccessContext(res);
    if (input.workspaceType === "robot_team" && !staff.isOps && !await accountHasAdmission(text(auth.email).toLowerCase(), "robot_team"))
      refuse(403, "Apply first. Once we approve your company, we email you a link to set up your account.", "account_invitation_required");
    // Existing owners can edit settings without recovering an old link. This
    // proof comes from server-owned jobs, never a client-writable profile.
    const existingSite = input.workspaceType === "site_operator" && !staff.isOps && !input.siteClaimToken
      ? (await db!.collection("inboundRequests").where("account_owner_uid", "==", auth.uid).limit(1).get()).docs[0]?.id
      : null;
    const profileRef = db!.collection("users").doc(auth.uid);
    await db!.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(profileRef),
        user = object(snapshot.data());
      let siteIntake: Record<string, any> | null = null;
      let siteIntakeId: string | null = null;
      if (input.workspaceType === "site_operator" && !staff.isOps) {
        const claim = input.siteClaimToken ? verifySiteClaimToken(input.siteClaimToken) : existingSite ? { requestId: existingSite } : null;
        if (!claim) refuse(403, "Show us your site and job first, then create your account from the saved job.", "site_intake_required");
        const source = await transaction.get(db!.collection("inboundRequests").doc(claim.requestId));
        if (!source.exists) refuse(403, "This job link is no longer available. Start with your site and job.", "site_intake_required");
        siteIntake = await decodeWorkspaceRequest(source.data() as InboundRequestStored);
        siteIntakeId = claim.requestId;
        if (object(siteIntake.request).buyerType !== "site_operator") refuse(403, "Start with your site and job.", "site_intake_required");
        if (siteIntake.account_owner_uid !== auth.uid && (!text(auth.email) || text(object(siteIntake.contact).email).toLowerCase() !== text(auth.email).toLowerCase()))
          refuse(403, "Use the email address you submitted with this job.", "claim_email_mismatch");
        if (text(siteIntake.account_owner_uid) && siteIntake.account_owner_uid !== auth.uid)
          refuse(409, "This job is already saved to another account.", "site_already_claimed");
      }
      const needsTerms = !currentTermsAccepted(user);
      const intakeTermsApply = Boolean(auth.email_verified === true && siteIntake && isCurrentLegalAcceptance(siteIntake.terms_acceptance));
      const sentVersions = input.termsVersion !== undefined || input.privacyVersion !== undefined;
      const shown = sentVersions ? shownVersionsCount(input.termsVersion, input.privacyVersion) : null;
      if (sentVersions && !shown)
        refuse(400, "The Terms or Privacy Policy changed while this page was open. Reload the page to see the current versions.",
          "workspace_terms_versions_not_current");
      // Old unverified claim clients used true for prior-intake reuse. On that
      // path, creating a new record requires the displayed document versions.
      const acceptsDisplayedTerms = input.acceptedTerms === true && (auth.email_verified === true
        || (!siteIntake && !input.siteClaimToken)
        || Boolean(shown));
      if (needsTerms && !intakeTermsApply && !acceptsDisplayedTerms)
        refuse(
          400,
          "Accept the Terms and Privacy Policy to set up your account.",
          "workspace_terms_required",
        );
      const now = admin.firestore.FieldValue.serverTimestamp();
      const termsAcceptance = needsTerms
        ? intakeTermsApply ? siteIntake!.terms_acceptance : buildLegalAcceptanceRecord({ acceptedAt: now, shown })
        : null;
      const reuseSiteDetails = Boolean(siteIntake && input.siteClaimToken && !user.workspaceSetupCompletedAt);
      const submittedName = [siteIntake?.contact?.firstName, siteIntake?.contact?.lastName]
        .filter(value => typeof value === "string" && value.trim() && !["there", "—"].includes(value.trim().toLowerCase()))
        .join(" ").trim().slice(0, 160);
      const submittedOrganization = text(siteIntake?.contact?.company || siteIntake?.request?.siteName || siteIntake?.request?.siteLocation).trim().slice(0, 160);
      const patch = {
        name: reuseSiteDetails && submittedName ? submittedName : input.name,
        organizationName: reuseSiteDetails && submittedOrganization ? submittedOrganization : input.organization,
        company: reuseSiteDetails && submittedOrganization ? submittedOrganization : input.organization,
        buyerType: input.workspaceType,
        workspaceSetupCompletedAt: now,
        ...(!user.updatePreferences && input.optionalUpdates !== undefined ? { updatePreferences: buildUpdatePreferences({ newsletter: input.optionalUpdates, newJobAlerts: true }, "signup") } : {}),
        ...(!snapshot.exists
          ? { uid: auth.uid, email: text(auth.email), createdDate: now }
          : {}),
        ...(termsAcceptance
          ? {
              acceptedTerms: true,
              termsVersion: termsAcceptance.terms_version,
              privacyVersion: termsAcceptance.privacy_version,
              termsAcceptance,
              ...(intakeTermsApply ? { termsAcceptanceSource: { kind: "site_capture_intake", requestId: siteIntakeId } } : {}),
              // Only the server writes an acceptance; its mark says so (`companyTerms.ts`).
              termsAcceptanceByServer: serverAcceptanceMarker(termsAcceptance, intakeTermsApply ? "site_capture_intake" : "workspace_setup"),
            }
          : {}),
      };
      if (snapshot.exists) transaction.update(profileRef, patch);
      else transaction.set(profileRef, patch);
    });
    if (auth.email_verified === true && auth.email) await bindVerifiedPreferenceAccount(auth.uid, auth.email);
    // An approved robot team lands in its workspace with its team bound.
    const teamId = input.workspaceType === "robot_team" && auth.email_verified === true && text(auth.email)
      ? await ensureApprovedTeamForAccount({ uid: auth.uid, email: text(auth.email).toLowerCase(), verified: true })
        .catch((error) => { logger.warn({ error }, "Could not bind the approved account to its team at setup"); return null; })
      : null;
    // The sign-up page's one tick is the company's agreement too (owner, 2026-11-23), so a company that just signed up
    // is not asked a second time before its first job. Only for the versions the page showed, on a verified account
    // whose approved access record is its own; best effort, as the prompt on the job page still asks if this fails.
    const shownAtSetup = input.termsVersion !== undefined || input.privacyVersion !== undefined
      ? shownVersionsCount(input.termsVersion, input.privacyVersion) : null;
    if (input.workspaceType === "robot_team" && input.acceptedTerms === true && shownAtSetup && auth.email_verified === true && text(auth.email)) {
      const email = text(auth.email).toLowerCase();
      await recordCompanyTermsAcceptance({ uid: auth.uid, email }, accessRecordId(email), shownAtSetup)
        .then(recorded => recorded ? emailOpenJobsToCompany(accessRecordId(email)).catch(() => false) : false)
        .catch((error) => { logger.warn({ error }, "Could not record the company's Terms at setup"); return false; });
    }
    return res.json({ ok: true, workspaceType: input.workspaceType, ...(teamId ? { teamId } : {}) });
  }),
);
// The start form creates a site's account with its first job, so the job is
// owned from the start and its video goes with the form (owner decision
// 2026-10-22). That job is the "site and job first" `/setup` asks for, so an
// account that has not chosen a workspace type yet becomes a site workspace
// here, accepting the Terms the form shows. A profile that already has a type
// or a legacy role is left untouched, and one from ordinary sign-up keeps the
// answers it has.
router.post(
  "/capture-start",
  handle(async (req, res, next) => {
    const { user, auth } = res.locals.workspaceAccount;
    if (typedProfile(user) || req.body?.acceptedTerms !== true) return next();
    // What the form showed; a form that sends no versions was opened before forms sent them. Versions that no longer
    // count are refused by the intake that follows, before anything is recorded here.
    const sent = typeof req.body?.termsVersion === "string" || typeof req.body?.privacyVersion === "string";
    const shown = sent ? shownVersionsCount(req.body.termsVersion, req.body.privacyVersion) : START_FORM_VERSIONS_BEFORE_SENT;
    if (!shown) return next();
    const organization = text(req.body?.company).trim().slice(0, 160) || "My site";
    const now = admin.firestore.FieldValue.serverTimestamp();
    const profile = {
      uid: auth.uid,
      email: text(auth.email),
      createdDate: now,
      name: text(auth.email).split("@")[0] || "Site operator",
      organizationName: organization,
      company: organization,
      buyerType: "site_operator",
      workspaceSetupCompletedAt: now,
      acceptedTerms: true,
      termsVersion: shown.terms_version,
      privacyVersion: shown.privacy_version,
      termsAcceptance: buildLegalAcceptanceRecord({ acceptedAt: now, shown }),
      termsAcceptanceByServer: serverAcceptanceMarker(shown, "site_start_form"),
    };
    const profileRef = db!.collection("users").doc(auth.uid);
    const siteSetup = new Set(["buyerType", "workspaceSetupCompletedAt", "acceptedTerms", "termsVersion", "privacyVersion", "termsAcceptance",
      "termsAcceptanceByServer"]);
    await db!.runTransaction(async (transaction) => {
      const current = (await transaction.get(profileRef)).data();
      // A type chosen since the read above is someone else's setup; keep it.
      if (typedProfile(current)) return;
      transaction.set(profileRef, Object.fromEntries(Object.entries(profile)
        .filter(([key]) => siteSetup.has(key) || current?.[key] === undefined)), { merge: true });
    });
    res.locals.workspaceAccount = { auth, user: object((await profileRef.get()).data()) };
    next();
  }),
);
router.use(
  handle(async (_req, res, next) => {
    const { user, auth } = res.locals.workspaceAccount;
    if (!["site_operator", "robot_team"].includes(user.buyerType))
      refuse(
        403,
        "Choose an account type to get started.",
        "workspace_setup_required",
      );
    // A company's access record, read once: it settles admission and holds the name sites see. Left unread here on a
    // failure, so the admission check reads it again and fails as it did.
    const access = user.buyerType === "robot_team"
      ? await getAccessRecordForEmail(text(auth.email).toLowerCase()).catch(() => undefined) : undefined;
    if (user.buyerType === "robot_team" && !(await resolveAccessContext(res)).isOps && !await accountHasAdmission(text(auth.email).toLowerCase(), "robot_team", access))
      refuse(403, "Only approved deployment companies can use this account. Write to hello@fullshift.us if you think this is wrong.", "account_invitation_required");
    res.locals.workspaceIdentity = {
      companyName: access?.status === "approved" ? text(access.company).trim().slice(0, 160) : "",
      uid: auth.uid,
      email: text(auth.email).toLowerCase(),
      verified: auth.email_verified === true,
      role: user.buyerType,
      user,
    };
    next();
  }),
);

async function decodeWorkspaceRequest(value: InboundRequestStored) {
  const record = (await decryptInboundRequestForAdmin(
    value,
  )) as unknown as Record<string, any>;
  // The recording grant is stored in plaintext, and the admin decrypt view
  // rebuilds `request` without it. Without it, every job read here looks as
  // if its site never granted recording, and `teamJobAccess` (which the job
  // library evaluates on the stored record) would answer differently here.
  const stored = object(object(value).request);
  if ("consent_attestation" in stored)
    record.request = { ...object(record.request), consent_attestation: stored.consent_attestation };
  return record;
}
async function readRequest(requestId: string) {
  id.parse(requestId);
  const snap = await db!.collection("inboundRequests").doc(requestId).get();
  if (!snap.exists) refuse(404, "Job not found.");
  return {
    ref: snap.ref,
    revision: snap.updateTime
      ? `${snap.updateTime.seconds}:${snap.updateTime.nanoseconds}`
      : null,
    record: await decodeWorkspaceRequest(snap.data() as InboundRequestStored),
  };
}
async function ownedTask(requestId: string, res: Response) {
  const item = await readRequest(requestId),
    caller = identity(res);
  const owner = text(item.record.account_owner_uid);
  const legacy =
    !owner &&
    caller.role === "site_operator" &&
    caller.verified &&
    caller.user.structuredIntakeRequestId === requestId &&
    text(object(item.record.contact).email).toLowerCase() === caller.email;
  if (
    !caller.verified ||
    object(item.record.request).buyerType !== "site_operator" ||
    (owner !== caller.uid && !legacy)
  )
    refuse(404, "Job not found.");
  return item;
}
async function listOwnedRequests(res: Response) {
  const caller = identity(res);
  const snapshot = await db!
    .collection("inboundRequests")
    .where("account_owner_uid", "==", caller.uid)
    .limit(100)
    .get();
  const records = await Promise.all(
    snapshot.docs.map(async (doc) => ({
      id: doc.id,
      record: await decodeWorkspaceRequest(doc.data() as InboundRequestStored),
    })),
  );
  const legacyId = text(caller.user.structuredIntakeRequestId);
  if (
    caller.role === "site_operator" &&
    legacyId &&
    !records.some((item) => item.id === legacyId)
  ) {
    try {
      const item = await ownedTask(legacyId, res);
      records.push({ id: legacyId, record: item.record });
    } catch (error) {
      if ((error as any).status !== 404) throw error;
    }
  }
  return records.sort((a, b) =>
    (iso(b.record.createdAt) || "").localeCompare(
      iso(a.record.createdAt) || "",
    ),
  );
}
/** What the server writes in a job's statement when none was given (`encryptInboundRequestForStorage`). */
const NO_STATEMENT_PLACEHOLDERS = new Set(["task statement pending", "legacy submission requires manual scoping"]);
const given = (value: unknown) => {
  const words = text(value).replace(/\s+/g, " ").trim();
  return words && !NO_STATEMENT_PLACEHOLDERS.has(words.toLowerCase()) ? words : "";
};
/**
 * The row's title: the site's own statement, else the first words of its own description, else "" (the page then says
 * "Untitled job, posted <date>" from `createdAt`). A job posted with a video only, or an older intake record, has no
 * statement; the stored placeholder is never shown. Nothing is made up.
 */
export function listedJobTitle(request: Record<string, any>): string {
  const own = given(request.taskStatement) || given(request.taskDescription);
  return own.length > 400 ? `${own.slice(0, 400).replace(/\s+\S*$/, "")}…` : own;
}
/**
 * One row of the account's "Your jobs" list. The list only links each job to
 * its job page, which says where the job stands; it shows nothing more but a picture:
 * the job's own video frame (or the render of its simulation) when it has one and the video stands, loaded with the
 * account's own ticket. This list is the site's own account, so its own footage is fine to show it.
 */
function listedJob(requestId: string, record: Record<string, any>, uid: string) {
  const request = object(record.request);
  const withdrawn = projectWebsiteCaptureRights(record).consent_revoked;
  const address = withdrawn ? null : taskThumbnailUrl(requestId, record);
  const picture = address ? jobThumbnailOwnerUrl(requestId, uid, address) : null;
  return {
    id: requestId,
    title: listedJobTitle(request),
    siteName: text(request.siteName) || "Your site",
    // An older job posted with no place was stored with a placeholder: no place is shown for it (A-19).
    location: givenSitePlace(text(request.siteLocation)),
    archived: object(record.workspace_task).archived === true,
    recordingPermissionWithdrawn: withdrawn,
    createdAt: iso(record.createdAt),
    ...(picture ? { thumbnailUrl: picture, thumbnailSource: thumbnailSourceOf(record) } : {}),
  };
}
router.get(
  "/",
  handle(async (_req, res) => {
    const caller = identity(res),
      requests = await listOwnedRequests(res);
    const tasks = (caller.verified ? requests : [])
      .filter((item) => object(item.record.request).buyerType === "site_operator")
      .map((item) => listedJob(item.id, item.record, caller.uid));
    const profile = {
      name: text(caller.user.name || caller.user.displayName),
      organization:
        caller.companyName || text(
          caller.user.company ||
            caller.user.organizationName ||
            caller.user.organization,
        ) || text(caller.user.name),
      email: caller.email,
      updatePreferences: effectiveUpdatePreferences(savedUpdatePreferences(caller.user.updatePreferences)),
      // A deployment company's own job preferences (`jobPreferences.ts`): read only by its own account, here for Settings.
      ...(caller.role === "robot_team" ? { jobPreferences: savedJobPreferences(caller.user[JOB_PREFERENCES_FIELD]) } : {}),
    };
    return res.json({ role: caller.role, profile, tasks });
  }),
);

function intakeIdentity(res: Response) {
  const caller = identity(res),
    fullName = text(caller.user.name || caller.user.displayName)
      .trim()
      .split(/\s+/);
  return {
    firstName: fullName[0] || "Account",
    lastName: fullName.slice(1).join(" ") || "Owner",
    company:
      text(
        caller.user.company ||
          caller.user.organizationName ||
          caller.user.organization,
      ) ||
      text(caller.user.name) ||
      "Account organization",
    email: caller.email,
    roleTitle: caller.role === "site_operator" ? "Site operator" : "Robot team",
    buyerType: caller.role,
    accountSignup: false,
    budgetBucket: "Undecided/Unsure",
    requestedLanes: [],
    context: { sourcePageUrl: "/app", utm: {} },
  };
}
/**
 * Attach a site to the signed-in account, with the claim token as proof.
 *
 * This is the identity moment the funnel otherwise lacks: intake, filming,
 * upload and the brief are all account-free by design, and the operator's
 * first contact runs on signed links. When the scene is real, the operator is
 * invited to claim it — verify the email, and the site attaches to their
 * workspace (`account_owner_uid`, the same ownership every task route reads).
 * The token proves custody of the invitation email; the signature check is
 * what stops a forwarded link from being a transfer of ownership, and a
 * claimed site refuses a second claimant outright.
 */
router.post(
  "/claim",
  handle(async (req, res) => {
    const caller = identity(res);
    if (!caller.verified)
      refuse(403, "Verify your email first, then try again.", "claim_email_unverified");
    const token = text(String(object(req.body).token ?? ""));
    const payload = verifySiteClaimToken(token);
    if (!payload)
      refuse(400, "This link has expired. Press Save to my account on your job page for a new one.", "claim_token_invalid");

    const item = await readRequest(payload.requestId);
    if (object(item.record.request).buyerType !== "site_operator")
      refuse(404, "Site not found.");
    const profileRef = db!.collection("users").doc(caller.uid);
    await db!.runTransaction(async (transaction) => {
      const [siteSnapshot, profileSnapshot] = await Promise.all([
        transaction.get(item.ref), transaction.get(profileRef),
      ]);
      const site = await decodeWorkspaceRequest(siteSnapshot.data() as InboundRequestStored);
      const user = object(profileSnapshot.data());
      const owner = text(site.account_owner_uid);
      if (owner && owner !== caller.uid)
        refuse(409, "This job is already saved to another account.", "site_already_claimed");
      const operatorEmail = text(object(site.contact).email).toLowerCase();
      if (!operatorEmail || operatorEmail !== caller.email)
        refuse(403, "Sign in with the email you used for this job.", "claim_email_mismatch");
      const sourceTerms = site.terms_acceptance;
      const needsTerms = !currentTermsAccepted(user);
      const intakeTermsApply = isCurrentLegalAcceptance(sourceTerms);
      if (needsTerms && !intakeTermsApply && object(req.body).acceptedTerms !== true)
        refuse(400, "Accept the Terms and Privacy Policy to save this job.", "workspace_terms_required");
      const now = admin.firestore.FieldValue.serverTimestamp();
      const termsAcceptance = needsTerms
        ? intakeTermsApply ? sourceTerms : buildLegalAcceptanceRecord({ acceptedAt: now })
        : null;
      transaction.update(item.ref, {
        account_owner_uid: caller.uid,
        claimed_at: now,
        claimed_at_iso: new Date().toISOString(),
      });
      const profilePatch = {
        ...(caller.role === "site_operator" ? { finishedOnboarding: true, onboardingStep: "completed" } : {}),
        ...(!text(user.structuredIntakeRequestId)
          ? { structuredIntakeRequestId: payload.requestId } : {}),
        ...(termsAcceptance ? {
          acceptedTerms: true,
          termsVersion: termsAcceptance.terms_version,
          privacyVersion: termsAcceptance.privacy_version,
          termsAcceptance,
          termsAcceptanceSource: intakeTermsApply
            ? { kind: "site_capture_intake", requestId: payload.requestId }
            : { kind: "site_claim", requestId: payload.requestId },
          termsAcceptanceByServer: serverAcceptanceMarker(termsAcceptance, intakeTermsApply ? "site_capture_intake" : "site_claim"),
        } : {}),
      };
      if (Object.keys(profilePatch).length > 0) transaction.update(profileRef, profilePatch);
    });
    // A claim proves a described job's poster (`describedJob.posterProven`): a job listed by it goes to the approved
    // companies now, as at the first emailed-link proof, not at the sweep's next turn. Fire and forget; never throws.
    void import("../utils/jobAutoSend").then(({ sendJobToCompaniesIfListed }) => sendJobToCompaniesIfListed(payload.requestId))
      .catch(() => undefined);
    return res.json({ ok: true, requestId: payload.requestId });
  }),
);
/**
 * A fresh private link to the task page, for its signed-in owner.
 *
 * The emailed link expires after seven days; the account is the durable way
 * back. The task page is where the brief is reviewed or edited, footage is
 * added, and the scene is opened, so the workspace hands out a new link on
 * demand rather than sending the owner to find an old email.
 */
router.post(
  "/tasks/:taskId/task-link",
  handle(async (req, res) => {
    await ownedTask(req.params.taskId, res);
    return res.json({ url: captureUploadUrlFor(req.params.taskId, "owner") });
  }),
);

// Create a new capture owned by the authenticated account. Email verification
// remains necessary to claim someone else's existing submission; a new draft
// derives its ownership from Firebase identity, never submitted account fields.
router.post(
  "/capture-start",
  handle(async (req, res) => {
    requireRole(res, "site_operator");
    const input = z.object({
      requestId: id,
      siteLocation: z.string().trim().max(300).default(""),
      // The picked place's structured parts, as the start form sends them (`siteLocationParts`), or a US address typed when
      // no provider could answer for it ("typed", owner 2026-12-02; read again by the intake, `typedPlaceMetadata`); any
      // other key is dropped.
      siteLocationMetadata: z.object({
        source: z.enum(["google_places", "photon", "typed"]),
        city: z.string().trim().max(100).optional(),
        state: z.string().trim().max(100).optional(),
        country: z.string().trim().regex(/^[A-Za-z]{2}$/).optional(),
      }).optional(),
      // The one limit's sentence, as the public route says it (stress test A-17), not zod's own words; a sentence with no
      // letter in it is no sentence, as the start form and the intake treat it (A-13).
      taskStatement: z.string().trim().max(JOB_DESCRIPTION_MAX_LENGTH, JOB_DESCRIPTION_TOO_LONG).default("").transform(jobDescriptionWords),
      siteTaskSpec: z.object({
        jobFrequency: z.string().trim().max(120).optional(),
        purchaseReadiness: z.enum(["exploring", "planning", "ready_for_proposals", "unsure"]).optional(),
      }).strict().optional(),
      publicTaskListing: z.object({ consent: z.literal(true), statementVersion: z.literal(listingConsentVersion), details: taskListingSchema }).strict().optional(),
      captureMode: z.enum(["self_capture", "site_visit"]),
      captureRegion: z.enum(["us", "non_us"]),
      hasExistingFootage: z.boolean(),
      filmerContact: z.string().email().max(320).optional(),
      consentAttestation: z.object({ granted: z.literal(true), statementVersion: z.enum(RECORDING_RIGHTS_STATEMENT_VERSIONS) }).nullable().optional(),
      descriptionOnly: z.boolean().optional(),
      acceptedTerms: z.boolean().optional(),
      // The versions the form showed beside its line (recorded exactly by the intake; see inbound-request.ts).
      termsVersion: z.string().max(40).optional(),
      privacyVersion: z.string().max(40).optional(),
      descriptionAuthority: z.object({ granted: z.literal(true), statementVersion: z.enum(DESCRIPTION_AUTHORITY_VERSIONS) }).optional(),
      // The start form's one box (2026-11-07); the intake records it as the brief's confirmation.
      taskConfirmation: z.object({ granted: z.literal(true), statementVersion: z.enum(TASK_CONFIRMATION_VERSIONS) }).optional(),
      successCriteria: z.object({ successDefinition: z.string().trim().max(1000) }).strict().optional(),
      // The kinds of robot the site wants (owner, 2026-12-01; `robotPreference.ts`), checked as an offer's robot kinds are:
      // a closed list, each kind once; anything else is refused. The intake below checks it again and stores it.
      robotKinds: z.array(z.enum(ROBOT_KINDS)).max(ROBOT_KINDS.length).refine(kinds => new Set(kinds).size === kinds.length).optional(),
      // The job's optional dates (owner, 2026-12-08; `jobDates.ts`): YYYY-MM-DD each, the end not before the start. The intake
      // below checks them again and stores them.
      jobDates: z.object({ start: z.string().optional(), end: z.string().optional() }).strict()
        .refine(dates => parseJobDates(dates).ok).optional(),
      // The estimate's numbers the site changed (owner, 2026-12-16; `jobNumbers.ts`), never the pay: anything else is
      // refused. The intake below checks them again and stores them.
      jobNumbers: z.unknown().refine(value => parseJobNumbers(value).ok).optional(),
      claudeAuthoringConsent: z.object({ granted: z.literal(true),
        statementVersion: z.literal("2026-09-24.v1") }).optional(),
      solAgentsApiConsent: z.object({ granted: z.literal(true),
        statementVersion: z.literal("2026-09-24.v1") }).optional(),
      honeypot: z.string().optional(),
      // The start form's context: only where the site arrived from is read (`arrivalSource.ts`), cleaned below; the page
      // address it also sends is not kept for a signed-in site's job, which records "/app".
      context: z.object({ arrivalSource: z.unknown().optional() }).optional(),
    }).refine(input => input.captureMode !== "site_visit" || Boolean(input.siteLocation), {
      path: ["siteLocation"], message: "Add the street address for a Fullshift filming visit.",
    }).refine(input => Boolean(input.taskStatement)
      || (input.captureMode === "self_capture" && input.descriptionOnly !== true
        && input.consentAttestation?.granted === true)
      || (input.descriptionOnly === true && input.acceptedTerms === true
        && input.descriptionAuthority?.granted === true), {
      path: ["taskStatement"], message: "Confirm permission to prepare your recording, then upload or film the work.",
    }).parse(req.body);
    res.locals.workspaceIntake = {
      account_owner_uid: identity(res).uid,
      // A described job is listed only behind a real address (`describedJob.posterProven`): this account's email was
      // verified when it posted. An unverified account opens the emailed link like anyone else.
      ...(identity(res).verified ? { poster_account_verified: true } : {}),
      workspace_task: { archived: false, paused: false },
    };
    const { context, ...answers } = input;
    const identityFields = intakeIdentity(res);
    req.body = {
      ...identityFields, ...answers,
      context: { ...identityFields.context, arrivalSource: allowedArrivalSource(context?.arrivalSource) },
      siteName: input.siteLocation,
      taskDescription: input.taskStatement,
      siteTaskGates: {}, siteTaskSpec: input.siteTaskSpec ?? {},
    };
    return submitInboundRequest(req, res);
  }),
);
router.get("/station", handle(async (_req, res) => {
  res.set("Cache-Control", "private, no-store");
  return res.json(await companyStation(identity(res)));
}));
router.put("/station", handle(async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const input = stationSaveSchema.safeParse(req.body);
  if (!input.success) refuse(400, "Check your robot model and software versions. Leave out identifiers and connection details.");
  return res.json(await companyStation(identity(res), input.data));
}));

router.patch("/update-preferences", handle(async (req, res) => {
  const caller = identity(res);
  if (!caller.verified) refuse(403, "Verify your email first, then save your email choices.");
  // An older open Settings page omits this field. Keep the precise wording it displayed.
  if (req.body?.shownVersion !== undefined && req.body.shownVersion !== CURRENT_UPDATE_PREFERENCES_VERSION) {
    refuse(400, "Reload Settings and check your email choices before saving.");
  }
  const shown = req.body?.shownVersion ?? "optional-updates-v3";
  const preferences = buildUpdatePreferences(updatePreferencesInputSchema.parse(req.body), "settings", shown);
  const userRef = db!.collection("users").doc(caller.uid);
  await db!.runTransaction(async tx => {
    const contactRef = db!.collection("robotTeamAccess").doc(accessRecordId(caller.email));
    const contact = await tx.get(contactRef);
    tx.update(userRef, { updatePreferences: preferences });
    if (contact.exists) tx.update(contactRef, { preferencesAccountUid: caller.uid, newJobAlertsOptIn: preferences.newJobAlerts });
  });
  return res.json({ ok: true });
}));
/**
 * A deployment company's job preferences (the "first yes" design, section 4, 2026-12-14), on its own account record beside
 * its email choices: saved from Find jobs' card (`from: "find_jobs"`) or from Settings, or cleared (`preferences: null`).
 * Saved from the card, they also choose "Only jobs that match my job preferences" for its new-job emails, keeping its
 * other email choices as Settings shows them; Settings leaves the email choice to the company. Any save or clear closes
 * the card for good.
 */
const jobPreferencesSaveSchema = z.object({ preferences: jobPreferencesInputSchema.nullable(), from: z.enum(["find_jobs", "settings"]) }).strict();
router.put("/job-preferences", handle(async (req, res) => {
  requireRole(res, "robot_team");
  const caller = identity(res);
  if (!caller.verified) refuse(403, "Verify your email first, then save your job preferences.");
  const input = jobPreferencesSaveSchema.parse(req.body);
  const atIso = new Date().toISOString();
  const userRef = db!.collection("users").doc(caller.uid);
  await db!.runTransaction(async tx => {
    const contactRef = db!.collection("robotTeamAccess").doc(accessRecordId(caller.email));
    const [user, contact] = [await tx.get(userRef), await tx.get(contactRef)];
    const stored = object(user.data());
    const emails = input.from === "find_jobs" && input.preferences
      ? buildUpdatePreferences({ ...(effectiveUpdatePreferences(savedUpdatePreferences(stored.updatePreferences))
        ?? { newsletter: false, newJobAlerts: true }), jobEmailJobs: "fits_preferences" }, "settings")
      : null;
    tx.update(userRef, { [JOB_PREFERENCES_FIELD]: input.preferences ? { ...input.preferences, updatedAtIso: atIso } : null,
      ...(typeof stored[JOB_PREFERENCES_ASK_CLOSED_FIELD] === "string" ? {} : { [JOB_PREFERENCES_ASK_CLOSED_FIELD]: atIso }),
      ...(emails ? { updatePreferences: emails } : {}) });
    // As a save in Settings binds it: the company's record reads this account's email choices from now on.
    if (emails && contact.exists) tx.update(contactRef, { preferencesAccountUid: caller.uid, newJobAlertsOptIn: emails.newJobAlerts });
  });
  return res.json({ ok: true, message: input.preferences ? "Job preferences saved." : "Job preferences cleared." });
}));
/** Skip on Find jobs' card: closes it for good, nothing else. */
router.post("/job-preferences/skip", handle(async (_req, res) => {
  requireRole(res, "robot_team");
  const userRef = db!.collection("users").doc(identity(res).uid);
  await db!.runTransaction(async tx => {
    const stored = object((await tx.get(userRef)).data());
    if (typeof stored[JOB_PREFERENCES_ASK_CLOSED_FIELD] !== "string")
      tx.update(userRef, { [JOB_PREFERENCES_ASK_CLOSED_FIELD]: new Date().toISOString() });
  });
  return res.json({ ok: true });
}));
router.patch(
  "/profile",
  handle(async (req, res) => {
    const input = z
      .object({ name: short, organization: short })
      .strict()
      .parse(req.body);
    const caller = identity(res);
    // A deployment company was approved under its name, and sites see that one: only staff change it.
    await db!
      .collection("users")
      .doc(caller.uid)
      .update({ name: input.name, ...(caller.role === "robot_team" ? {} : { company: input.organization }) });
    return res.json({ ok: true });
  }),
);
/** Owner-only withdrawal. The same effect backs the signed owner link; deletion
 * is reported only once the deletion worker's receipt confirms it. */
router.post("/tasks/:taskId/recording-consent/withdraw", handle(async (req, res) => {
  await ownedTask(req.params.taskId, res);
  const caller = identity(res);
  const { withdrawal } = await recordWebsiteCaptureWithdrawal({ requestId: req.params.taskId, requestedBy: caller.uid,
    authorize: record => {
      if (!record || record.account_owner_uid !== caller.uid) refuse(403, "Only the verified site owner can withdraw recording permission.");
    } });
  return res.status(202).json({ ok: true, receipt: withdrawal, withdrawal: projectWebsiteCaptureWithdrawal(withdrawal) });
}));
export default router;
