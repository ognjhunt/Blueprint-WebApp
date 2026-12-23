import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { creativeNames } from "../../client/src/lib/campaignCosts";
import { opportunityDecision } from "../../client/src/lib/opportunityReview";
import { DAY, wallTime, type ReportWindow } from "../../client/src/lib/reportWindow";
import { UPDATE_VERSION, WAITLIST_VERSIONS } from "../../client/src/lib/taskUpdates";
import type { ActivityPeriod, JobActivity } from "../../client/src/types/jobActivity";
import { readFacilities, verifiedByAd, waitlistedByAd } from "./facilityAttribution";
import { checkAds } from "./jobCheckArchive";
import { readMeasurementRange } from "./measurement";

// Only read summary fields. A video supplement is a second assessment of the same submission.
export async function jobActivity(days: ActivityPeriod, includeAds: boolean, now = Date.now()): Promise<JobActivity> {
  if (!dbAdmin) throw new Error("Storage unavailable");
  const start = now - days * DAY;
  const [attempts, verifiedRequests, waitlistRequests] = await Promise.all([
    dbAdmin.collection("privateJobChecks").where("startedAt", ">=", start).where("startedAt", "<", now)
      .select("startedAt", "source", "internalTest").limit(10001).get(),
    dbAdmin.collection("privateTaskUpdates").where("verifiedAt", ">=", start).where("verifiedAt", "<", now)
      .select("status", "version", "verifiedAt", "firstVerifiedAt", "internalTest", "qualification").limit(10001).get(),
    dbAdmin.collection("privateTaskUpdates").where("waitlistedAt", ">=", start).where("waitlistedAt", "<", now)
      .select("status", "version", "waitlistedAt", "internalTest", "qualification").limit(10001).get(),
  ]);
  if ([attempts, verifiedRequests, waitlistRequests].some(snapshot => snapshot.size > 10000)) throw new Error("Activity range too large");
  const checks = attempts.docs.filter(doc => !doc.data().internalTest && doc.data().source !== "video")
    .map(doc => ({ id: doc.id, startedAt: doc.data().startedAt }));
  const sites = new Set<string>();
  function countRequests(rows: FirebaseFirestore.QueryDocumentSnapshot[], status: string, versions: readonly string[], time: (row: FirebaseFirestore.DocumentData) => number) {
    let count = 0;
    for (const doc of rows) {
      const row = doc.data();
      if (row.internalTest || row.status !== status || !versions.includes(row.version) ||
          time(row) < start || time(row) >= now || row.qualification?.reason === "test") continue;
      count++;
      const { reviewedAt: _time, ...decision } = row.qualification ?? {};
      const result = opportunityDecision.safeParse(decision);
      if (result.success && result.data.facility && ["qualified", "ready"].includes(result.data.stage))
        sites.add(result.data.facility);
    }
    return count;
  }
  const verified = countRequests(verifiedRequests.docs, "verified", [UPDATE_VERSION], row => row.firstVerifiedAt ?? row.verifiedAt);
  const waitlisted = countRequests(waitlistRequests.docs, "waitlisted", WAITLIST_VERSIONS, row => row.waitlistedAt);
  const totals = { checks: checks.length, verified, waitlisted, qualified: sites.size };
  if (!includeAds) return totals;

  // Count submissions, waitlist joins and first verifications, including several in one visit.
  // Facility totals require the additional review permission.
  const range: ReportWindow = { start, end: now, zone: "UTC", from: wallTime(start, "UTC"), until: wallTime(now, "UTC") };
  const [links, sample] = await Promise.all([
    checkAds(checks, now).catch(() => null),
    readMeasurementRange(start, now).catch(() => null),
  ]);
  if (!links) return { ...totals, ads: null };
  const counts = new Map<string, number>();
  for (const ad of links.values()) counts.set(ad, (counts.get(ad) ?? 0) + 1);
  const verifications = sample ? verifiedByAd(sample, range) : null;
  const joins = sample ? waitlistedByAd(sample, range) : null;
  const sitesByAd = sample ? await readFacilities(dbAdmin, sample, range, now).catch(() => null) : null;
  const ids = new Set([...Object.keys(creativeNames), ...counts.keys(), ...(verifications?.keys() ?? []), ...(joins?.keys() ?? []),
    ...(sitesByAd?.map(row => row.ad) ?? [])]);
  const ads = [...ids].map(ad => ({
    ad, checks: counts.get(ad) ?? 0,
    verified: verifications ? verifications.get(ad) ?? 0 : null,
    waitlisted: joins ? joins.get(ad) ?? 0 : null,
    qualified: sitesByAd ? sitesByAd.find(row => row.ad === ad)?.qualified ?? 0 : null,
  })).sort((a, b) => b.checks - a.checks);
  return { ...totals, ads };
}
