import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import type { FacilityCounts } from "../../client/src/types/measurementReport";
import { opportunityDecision, type SavedDecision } from "../../client/src/lib/opportunityReview";
import { eligibleReviewAd, isQaEvent, REVIEW_PERMISSION } from "../../client/src/lib/paidSource";
import { DAY, type ReportWindow } from "../../client/src/lib/reportWindow";
import { UPDATE_VERSION } from "../../client/src/lib/taskUpdates";
import { dailyCapSubjectKey } from "./durableDailyCaps";

type Review = { internalTest?: boolean; status: string; version: string; firstVerifiedAt: number; qualification?: SavedDecision | null };
type Window = { events: readonly MeasurementEvent[]; truncated: boolean };

// Count first verification events by first observed ad, excluding test sessions.
// Only a separate explicit permission makes the verification eligible for review.
function eligible(events: readonly MeasurementEvent[], range: ReportWindow, purpose: "review" | "signup") {
  const first = new Map<string, string | undefined>();
  const excluded = new Set<string>();
  const candidates = new Map<string, { ad: string; at: number }>();
  for (const e of events.filter(e => e.analytics && e.visitor && e.session && e.at >= range.start &&
      e.at < range.end).sort((a, b) => a.at - b.at)) {
    const key = JSON.stringify([e.visitor, e.session]);
    if (isQaEvent(e)) excluded.add(key);
    if (!first.has(key)) first.set(key, eligibleReviewAd(e.tags));
  }
  for (const e of events) {
    if (!e.analytics || e.name !== "email_verified" || (purpose === "review" && e.reviewPermission !== REVIEW_PERMISSION) ||
        e.at < range.start || e.at >= range.end) continue;
    const key = JSON.stringify([e.visitor, e.session]);
    const ad = first.get(key);
    if (ad && !excluded.has(key) && eligibleReviewAd(e.tags) === ad) candidates.set(e.id, { ad, at: e.at });
  }
  return candidates;
}

// Aggregates only. No private request lookup for signup attribution.
export function verifiedByAd(sample: Window, range: ReportWindow) {
  if (sample.truncated) return null;
  const counts = new Map<string, number>();
  for (const { ad } of eligible(sample.events, range, "signup").values())
    counts.set(ad, (counts.get(ad) ?? 0) + 1);
  return counts;
}

// No persistent crosswalk. Read only the projection below, never decrypt
// answers. The existing server-keyed event ID establishes identity. The
// first verification instant prevents reuse after deletion and re-signup.
export async function readFacilities(db: FirebaseFirestore.Firestore, sample: Window, range: ReportWindow, now: number) {
  if (sample.truncated || range.start < now - 30 * DAY || range.end > now) return null;
  const candidates = eligible(sample.events, range, "review");
  if (!candidates.size) return [];
  const snapshot = await db.collection("privateTaskUpdates")
    .where("firstVerifiedAt", ">=", range.start).where("firstVerifiedAt", "<", range.end)
    .select("status", "version", "firstVerifiedAt", "internalTest", "qualification").limit(10001).get();
  if (snapshot.size > 10000) return null;
  const rows = new Map<string, FacilityCounts>();
  const winners = new Map<string, { ad: string; at: number; arm: boolean }>();
  for (const doc of snapshot.docs) {
    const hit = candidates.get(dailyCapSubjectKey("measurement-email_verified", doc.id));
    if (!hit) continue;
    const review = doc.data() as Review;
    if (review.internalTest || review.status !== "verified" || review.version !== UPDATE_VERSION || review.firstVerifiedAt !== hit.at) continue;
    const row = rows.get(hit.ad) ?? { ad: hit.ad, linked: 0, pending: 0, qualified: 0, arms: 0 };
    rows.set(hit.ad, row);
    const { reviewedAt: _time, ...decision } = review.qualification ?? {} as Partial<SavedDecision>;
    const parsed = opportunityDecision.safeParse(decision);
    if (parsed.success && parsed.data.reason === "test") continue;
    row.linked++;
    if (!parsed.success || parsed.data.stage === "unreviewed") { row.pending++; continue; }
    const { stage, facility, mechanism } = parsed.data;
    if (!facility || (stage !== "qualified" && stage !== "ready")) continue;
    const prior = winners.get(facility);
    const arm = mechanism === "arm" || mechanism === "mobile";
    if (!prior || hit.at < prior.at || (hit.at === prior.at && (hit.ad < prior.ad || (hit.ad === prior.ad && arm))))
      winners.set(facility, { ...hit, arm });
  }
  for (const hit of winners.values()) {
    const row = rows.get(hit.ad)!;
    row.qualified++;
    if (hit.arm) row.arms++;
  }
  return [...rows.values()].filter(row => row.linked > 0).sort((a, b) => a.ad.localeCompare(b.ad));
}
