import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { WAITLIST_VERSION } from "../../client/src/lib/taskUpdates";
import { DAY } from "../../client/src/lib/reportWindow";
import { dailyCapSubjectKey } from "./dailyCapSubjectKey";

const sessionKey = (e: Pick<MeasurementEvent, "visitor" | "session">) => JSON.stringify([e.visitor, e.session]);

// Staff can classify a check or review after the visit. Resolve only already-classified
// records using the exact server outcome document names. Reading the retained outcome
// also handles a report starting or ending mid-session. No crosswalk is written.
export async function applyStaffClassifications(db: FirebaseFirestore.Firestore, events: MeasurementEvent[], now = Date.now(), env = process.env) {
  if (!events.length) return events;
  const [checks, reviews, internalRequests] = await Promise.all([
    db.collection("privateJobChecks").where("internalTest", "==", true).select("startedAt").limit(10001).get(),
    db.collection("privateTaskUpdates").where("qualification.reason", "==", "test").select("firstVerifiedAt", "status", "version", "waitlistedAt").limit(10001).get(),
    db.collection("privateTaskUpdates").where("internalTest", "==", true).select("status", "version", "waitlistedAt").limit(10001).get(),
  ]);
  if ([checks, reviews, internalRequests].some(snapshot => snapshot.size > 10000)) throw new Error("Staff classification limit reached");
  const oldest = now - 30 * DAY;
  const ids: { name: string; id: string; at?: number }[] = [];
  for (const doc of checks.docs) {
    if (!(doc.data().startedAt >= oldest - DAY)) continue;
    for (const name of ["check_started", "check_completed", "check_failed"]) {
      ids.push({ name, id: dailyCapSubjectKey("measurement-" + name, doc.id, env) });
    }
  }
  for (const doc of reviews.docs) {
    const at = doc.data().firstVerifiedAt;
    if (at >= oldest) ids.push({ name: "email_verified", id: dailyCapSubjectKey("measurement-email_verified", doc.id, env), at });
  }
  const testWaitlists = new Map([...reviews.docs, ...internalRequests.docs].map(doc => [doc.id, doc.data()]));
  for (const [id, row] of testWaitlists) {
    if (row.status === "waitlisted" && row.version === WAITLIST_VERSION && row.waitlistedAt >= oldest)
      ids.push({ name: "waitlist_joined", id: dailyCapSubjectKey("measurement-waitlist_joined", id, env), at: row.waitlistedAt });
  }
  const sessions = new Set<string>();
  const outcomes = db.collection("websiteMeasurements");
  for (let i = 0; i < ids.length; i += 30) {
    const expected = new Map(ids.slice(i, i + 30).map(row => [row.id, row]));
    const matches = await outcomes.where("id", "in", [...expected.keys()])
      .select("id", "name", "analytics", "at", "session", "visitor").get();
    for (const doc of matches.docs) {
      const e = doc.data() as MeasurementEvent;
      const hit = expected.get(e.id);
      if (hit && doc.id === "outcome_" + hit.id && e.name === hit.name && e.analytics &&
          e.session && e.visitor && e.at >= oldest && e.at <= now &&
          (hit.at === undefined || e.at === hit.at)) sessions.add(sessionKey(e));
    }
  }
  return events.map(e => sessions.has(sessionKey(e)) ? { ...e, internalTest: true as const } : e);
}
