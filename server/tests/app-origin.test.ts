// @vitest-environment node
/**
 * G-7 (stress test lane G, owner 2026-11-30): every link the server generates reads the app's origin one way
 * (`appOrigin`): VITE_PUBLIC_APP_URL first (DEPLOYMENT.md: the canonical public origin for generated links), then
 * APP_URL, then `BRAND.origin` (the address the site calls its own). Before, the approval, open-jobs and sign-in-link emails, Find jobs' apply link,
 * the ops links and the site's claim link read APP_URL only (or first), so with both set to different origins one reader
 * got links on two. The emails themselves are read in `email-kinds-audit.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BRAND } from "../../client/src/data/brand";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const CANONICAL = "https://www.lane-g.example";
const OTHER = "https://other-origin.lane-g.example";

describe("the app's origin in every generated link (G-7)", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", `${CANONICAL}/`);
    vi.stubEnv("APP_URL", OTHER);
    vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "lane-g-fixture-secret-never-production");
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("reads VITE_PUBLIC_APP_URL first, then APP_URL, then the default, with no trailing slash", async () => {
    const { appOrigin } = await import("../utils/appOrigin");
    expect(appOrigin()).toBe(CANONICAL);
    vi.stubEnv("VITE_PUBLIC_APP_URL", " ");
    expect(appOrigin()).toBe(OTHER);
    vi.stubEnv("APP_URL", "");
    expect(appOrigin()).toBe(BRAND.origin);
    expect(appOrigin()).toBe("https://tryblueprint.io");
  });

  it("puts every link builder on the one origin", async () => {
    const [{ EARLY_ACCESS_REQUIRED }, { appBaseUrl }, { evaluationResultWebsiteUrl }, { posterJobsUrlFor }, { captureUploadUrlFor },
      { companyJobUrl }, { findJobsEmailUrl }] = await Promise.all([import("../utils/robotTeamEarlyAccess"),
      import("../utils/intakeOpsNotice"), import("../utils/evaluationReadyRunContract"), import("../utils/posterJobsToken"),
      import("../utils/captureUploadToken"), import("../utils/jobCompanies"), import("../utils/jobAutoSend")]);
    for (const url of [EARLY_ACCESS_REQUIRED.apply, `${appBaseUrl()}/admin/jobs`, evaluationResultWebsiteUrl("record-1"),
      posterJobsUrlFor(`e1-${"a".repeat(64)}`), captureUploadUrlFor("job-1"), companyJobUrl("job-1"),
      findJobsEmailUrl({ id: "a".repeat(64), email: "team@example.test", revision: "2026-11-02T00:00:00.000Z" })])
      expect(new URL(url).origin, url).toBe(CANONICAL);
  });
});
