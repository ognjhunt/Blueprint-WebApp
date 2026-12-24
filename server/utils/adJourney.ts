import { assetTag, placementTag, revisionTag } from "../../client/src/lib/paidSource";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import type { AdJourney, DeliveryGroup } from "../../client/src/types/measurementReport";

/** Feed once per likely human session. Server timestamps can arrive out of order
 * across endpoints, so only report observed steps, never infer abandonment. */
export function adJourneySummary() {
  const byAd = new Map<string, AdJourney>();
  const durations = new Map<string, number[]>();
  const byLink = new Map<string, DeliveryGroup>();
  const largest = <T extends { sessions: number }>(groups: Map<string, T>, limit: number) =>
    [...groups.values()].sort((a, b) => b.sessions - a.sessions).slice(0, limit);
  return {
    add(ad: string, source: string, session: MeasurementEvent[], seen: Set<string>) {
      const tags = session[0].tags;
      const placement = placementTag(tags?.placement) ?? "Unknown";
      const asset = tags?.asset && assetTag.test(tags.asset) ? tags.asset : "Unknown";
      const revision = tags?.revision && revisionTag.test(tags.revision) ? tags.revision : "Unknown";
      const key = JSON.stringify([ad, source, revision, placement, asset]);
      const delivery = byLink.get(key) ?? { ad, source, revision, placement, asset, sessions: 0, checks: 0, waitlistJoined: 0, verified: 0 };
      delivery.sessions++;
      if (seen.has("check_completed")) delivery.checks++;
      if (seen.has("waitlist_joined")) delivery.waitlistJoined++;
      if (seen.has("email_verified")) delivery.verified++;
      byLink.set(key, delivery);
      const row = byAd.get(ad) ?? {
        ad, sessions: 0, viewed: 0, typed: 0, typedWithoutClick: 0, previews: 0, clicked: 0, started: 0,
        completed: 0, failed: 0, repeated: 0, visible: 0, offered: 0, emailStarted: 0, requested: 0, codeStarted: 0,
        retried: 0, codeFailed: 0, waitlistOffered: 0, waitlistJoined: 0, verified: 0, requestedWithoutVerification: 0,
      };
      row.sessions++;
      if (seen.has("page_view")) row.viewed++;
      if (seen.has("job_typing")) {
        row.typed++;
        if (!seen.has("check_clicked")) row.typedWithoutClick++;
      }
      if (seen.has("example_preview")) row.previews++;
      if (seen.has("check_clicked")) row.clicked++;
      if (seen.has("check_started")) row.started++;
      if (session.filter(event => event.name === "check_started").length > 1) row.repeated++;
      if (seen.has("check_completed")) row.completed++;
      if (seen.has("check_failed")) row.failed++;
      if (seen.has("result_visible")) row.visible++;
      // Arrival times on our server are a proxy for the wait. Require one
      // unambiguous attempt and ignore locally generated and preview results.
      if (!seen.has("example_preview") && !seen.has("check_local") && !seen.has("check_failed") &&
          session.filter(e => e.name === "check_clicked").length === 1 &&
          session.filter(e => e.name === "check_started").length === 1) {
        const clicked = session.find(e => e.name === "check_clicked");
        const completed = session.find(e => e.name === "check_completed");
        const visible = session.find(e => e.name === "result_visible");
        if (clicked && completed && visible && clicked.at <= completed.at && completed.at <= visible.at) {
          const waits = durations.get(ad) ?? [];
          waits.push(visible.at - clicked.at);
          durations.set(ad, waits);
        }
      }
      if (seen.has("signup_shown")) row.offered++;
      if (seen.has("waitlist_shown")) row.waitlistOffered++;
      if (seen.has("waitlist_joined")) row.waitlistJoined++;
      // The old and new forms share the typing event. A partial visit without
      // a form view can still count as historical unless the waitlist was joined.
      if (seen.has("email_started") && (seen.has("signup_shown") ||
          !seen.has("waitlist_shown") && !seen.has("waitlist_joined"))) row.emailStarted++;
      if (seen.has("email_requested")) {
        row.requested++;
        if (!seen.has("email_verified")) row.requestedWithoutVerification++;
      }
      if (seen.has("verification_started")) row.codeStarted++;
      if (seen.has("verification_retry")) row.retried++;
      if (seen.has("verification_failed")) row.codeFailed++;
      if (seen.has("email_verified")) row.verified++;
      byAd.set(ad, row);
    },
    result() {
      for (const [ad, waits] of durations) {
        waits.sort((a, b) => a - b);
        byAd.get(ad)!.timing = { samples: waits.length, medianMs: waits[Math.ceil(waits.length * 0.5) - 1],
          p95Ms: waits[Math.ceil(waits.length * 0.95) - 1] };
      }
      return { ads: largest(byAd, 50), links: largest(byLink, 150), limited: byAd.size > 50 || byLink.size > 150 };
    },
  };
}
