/**
 * The approved companies, as the pages read them: one read of `robotTeamAccess where status == approved`, shared by every
 * page view for a minute (`sharedRead.ts`; efficiency audit 2026-12-02, E2). The site's job page asks on every read
 * whether any approved company may see jobs yet (`anyCompanyMaySeeJobs`); read each time, that grows with every company
 * approved. This process reads them again at once when it records an application, a decision or a company's Terms.
 *
 * Only for what a page or an email's words show. The automatic send, an introduction, a company's own access to a job
 * and anything that bills read the company's record themselves, fresh.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { ROBOT_TEAM_ACCESS_COLLECTION, type RobotTeamAccessRecord } from "./robotTeamEarlyAccess";
import { sharedRead } from "./sharedRead";

/** How long one read of the approved companies is kept: a page shows a change made in another process within it. */
export const APPROVED_COMPANIES_KEPT_MS = 60_000;

export type ApprovedCompanyRow = { readonly id: string; readonly data: Readonly<RobotTeamAccessRecord> };

const approved = sharedRead<readonly ApprovedCompanyRow[]>(async () => {
  if (!db) return [];
  const snapshot = await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).where("status", "==", "approved").get();
  return snapshot.docs.map(doc => ({ id: doc.id, data: (doc.data() ?? {}) as RobotTeamAccessRecord }));
}, APPROVED_COMPANIES_KEPT_MS);

/** Every approved company's row, as read at most a minute ago. Never change a row: every reader shares them. */
export function approvedCompanyRows(nowMs?: number): Promise<readonly ApprovedCompanyRow[]> {
  return approved.get(nowMs);
}

/** A company's application, decision or Terms changed here: the next page reads the approved companies again. */
export function forgetApprovedCompanies(): void {
  approved.forget();
}
