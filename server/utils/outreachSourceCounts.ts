/**
 * The counts by source tag for the owner's outreach page (`/admin/outreach`): applications, approved companies and site
 * jobs, each by `ref` / `utm_*` / referring host, as `scripts/ops/outreach-counts.ts` prints them (`sourceCounts`,
 * `goalCounts.ts`). Read-only. Only the source fields are read; the answer holds tags and counts, never a name, an email,
 * an address or anyone's words.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { sourceCounts, type SourceCounts } from "./goalCounts";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";
import { INTERNAL_TEST_COMPANY_FIELD } from "./internalTestCompany";
import { INTERNAL_TEST_FIELD } from "./internalTestJob";

export async function readOutreachSourceCounts(): Promise<SourceCounts | null> {
  if (!db) return null;
  const [access, jobs] = await Promise.all([
    db.collection(ROBOT_TEAM_ACCESS_COLLECTION).select("source", "status", "arrivalSource", "partnerRole", INTERNAL_TEST_COMPANY_FIELD).get(),
    // Only site jobs are counted (`sourceCounts`), so only they are read: the automatic single-field index serves it.
    db.collection("inboundRequests").where("request.buyerType", "==", "site_operator")
      .select("context.arrivalSource", "request.buyerType", INTERNAL_TEST_FIELD).get(),
  ]);
  return sourceCounts({ access: access.docs.map(doc => doc.data()), siteJobs: jobs.docs.map(doc => doc.data()) });
}
