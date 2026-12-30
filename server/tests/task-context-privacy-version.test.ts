// @vitest-environment node
/**
 * The Privacy Policy version the job's site accepted rides in the task context the Pipeline reads (owner, 2026-12-16):
 * the Pipeline sends a job's footage to SpAItial only under a version that names it. The field is sealed inside
 * `context_digest`, and absent when the version is unknown, or older than the first one that could name SpAItial, so
 * the context of every job under an earlier version, and every digest bound to it, stays byte for byte what it was.
 */
import { describe, expect, it, vi } from "vitest";
import { CONTACT_PRIVACY_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION } from "../../client/src/lib/legalAcceptance";
import * as F from "./helpers/taskContextIdentityFixtures";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
// 2026-12-16.1 is the version the owner's draft will publish; the service does not know it yet.
vi.mock("../utils/siteConsentStatements", async importOriginal => {
  const original = await importOriginal<typeof import("../utils/siteConsentStatements")>();
  return { ...original, websiteJobPrivacyPolicyVersion: (record: Record<string, any>) =>
    record.privacy_version_at_submission === "2026-12-16.1" ? "2026-12-16.1" : original.websiteJobPrivacyPolicyVersion(record) };
});

const { projectWebsiteTaskContext, taskContextSiteIdentity, TASK_CONTEXT_IDENTITY_FIELD, TASK_CONTEXT_PRIVACY_VERSION_FROM } =
  await import("../utils/websiteTaskContext");
const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
const rights = projectWebsiteCaptureRights(F.RIGHTS_RECORD);
const NEW_JOB = { ...F.IDENTITY_RECORD, [TASK_CONTEXT_IDENTITY_FIELD]: true };
const project = async (record: Record<string, any>) =>
  projectWebsiteTaskContext(F.PLAIN_BRIEF, rights, { siteIdentity: await taskContextSiteIdentity(record) });
/** The projection of the fixtures' plain brief before this field existed (`task-context-site-identity.test.ts`). */
const BEFORE_PLAIN_DIGEST = "sha256:c18461dc98336de516230533b650b32ba33e0af7c634c927f4217b45c882ea7c";

describe("privacy_policy_version in the task context", () => {
  it("names the version the job's site accepted, and seals it in the digest", async () => {
    const context = await project({ ...NEW_JOB, privacy_version_at_submission: "2026-12-16.1" });
    expect(context.privacy_policy_version).toBe("2026-12-16.1");
    expect(context.context_digest).not.toBe(BEFORE_PLAIN_DIGEST);
    // Everything else is the context without it, exactly; another version is another digest.
    const { privacy_policy_version: _v, context_digest: _d, ...rest } = context;
    const { context_digest: _o, ...without } = await project(NEW_JOB);
    expect(rest).toEqual(without);
    expect((await project({ ...NEW_JOB, privacy_version_at_submission: "2026-12-16.1" })).context_digest).toBe(context.context_digest);
  });

  it("leaves a job under a version that does not name SpAItial byte for byte as it was: no field, the same digest", async () => {
    for (const record of [NEW_JOB, { ...NEW_JOB, privacy_version_at_submission: "2026-12-15.1" },
      { ...NEW_JOB, privacy_version_at_submission: US_MEASUREMENT_PRIVACY_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: REGISTERED_NAME_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: VISIT_LOCATION_PRIVACY_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: POSTED_VIDEO_PRIVACY_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: PERSONAL_LINKS_PRIVACY_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: CONTACT_PRIVACY_VERSION },
      { ...NEW_JOB, privacy_version_at_submission: "2026-11-12.2" }]) {
      const context = await project(record);
      expect(context).not.toHaveProperty("privacy_policy_version");
      expect(context.context_digest).toBe(BEFORE_PLAIN_DIGEST);
    }
    expect(TASK_CONTEXT_PRIVACY_VERSION_FROM).toBe("2026-12-16");
  });

  it("is absent when the version is unknown: not a string, malformed, or not one this service knows", async () => {
    for (const value of [undefined, null, 5, "", "later", "2027-01-01.1", "2027-01-02.99"]) {
      const context = await project({ ...NEW_JOB, privacy_version_at_submission: value });
      expect(context, String(value)).not.toHaveProperty("privacy_policy_version");
      expect(context.context_digest).toBe(BEFORE_PLAIN_DIGEST);
    }
  });

  it("is not sent for a job created before the identity rule, whose context stays as typed", async () => {
    const context = await project({ ...F.IDENTITY_RECORD, privacy_version_at_submission: "2026-12-16.1" });
    expect(context).not.toHaveProperty("privacy_policy_version");
    expect(context.context_digest).toBe(BEFORE_PLAIN_DIGEST);
  });
});
