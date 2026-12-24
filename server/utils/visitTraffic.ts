import { adFlights, isQaEvent, metaSources, paidSource } from "../../client/src/lib/paidSource";
import type { MeasurementEvent, VisitOrigin } from "../../client/src/lib/measurementContract";
import type { AdEntry, AutomatedReason, PaidVisits, ReasonCount, TrafficSummary } from "../../client/src/types/measurementReport";

const RUSH_SESSIONS = 10;
const RUSH_WINDOW = 30 * 60_000;
// What a page does on its own. Anything else is the visitor doing something.
const PASSIVE = new Set<MeasurementEvent["name"]>(["page_view", "active_time"]);
const SENDER: VisitOrigin[] = ["declared_bot", "automation", "meta_network"];

/** The Meta ad a session's link names, if it names one. */
export function metaAd(tags: MeasurementEvent["tags"]) {
  return tags?.ad && /^[0-9]{1,32}$/.test(tags.ad) && metaSources.includes(tags.source ?? "") ? tags.ad : undefined;
}
const acted = (session: MeasurementEvent[]) => session.some(e => !PASSIVE.has(e.name));
const activeMs = (session: MeasurementEvent[]) => session.reduce((sum, e) =>
  sum + (e.name === "active_time" && Number.isFinite(e.activeMs) ? Math.max(0, e.activeMs!) : 0), 0);

/** Sessions that arrived in a sudden rush from one source and placement, whichever ad, and did nothing. */
function rushed(sessions: MeasurementEvent[][]) {
  const groups = new Map<string, MeasurementEvent[][]>();
  for (const session of sessions) {
    const { tags } = session[0];
    if (!metaAd(tags)) continue;
    const key = JSON.stringify([tags!.source, tags!.placement]);
    const group = groups.get(key);
    if (group) group.push(session); else groups.set(key, [session]);
  }
  const found = new Set<MeasurementEvent[]>();
  for (const group of groups.values()) {
    group.sort((a, b) => a[0].at - b[0].at);
    const idle = group.map(session => !acted(session));
    const empty = group.map((session, i) => idle[i] && activeMs(session) < 1000);
    let start = 0, emptyCount = 0, marked = 0;
    // Judged each time the half hour gains or loses an arrival, so it makes no difference who came first.
    const judge = (end: number) => {
      if (end - start < RUSH_SESSIONS || emptyCount * 2 < end - start) return;
      for (let i = Math.max(marked, start); i < end; i++) if (idle[i]) found.add(group[i]);
      marked = end;
    };
    const leave = (end: number) => {
      if (empty[start++]) emptyCount--;
      judge(end);
    };
    group.forEach((session, i) => {
      while (session[0].at - group[start][0].at >= RUSH_WINDOW) leave(i);
      if (empty[i]) emptyCount++;
      judge(i + 1);
    });
    while (start < group.length) leave(group.length);
  }
  return found;
}

/** What one visit says about its sender, before looking at who else came. */
const senderReason = (session: MeasurementEvent[]): AutomatedReason | undefined =>
  session.find(e => e.origin && SENDER.includes(e.origin))?.origin
    ?? (!acted(session) && session.some(e => e.origin === "cloud_network") ? "cloud_network" : undefined);

function reasons<T extends string>(list: T[]): ReasonCount<T>[] {
  const counts = new Map<T, number>();
  for (const reason of list) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].map(([reason, sessions]) => ({ reason, sessions })).sort((a, b) => b.sessions - a.sessions);
}

/** Every session is exactly one of ours, suspected automated, or likely human. */
export function sortTraffic(sessions: Iterable<MeasurementEvent[]>): { human: MeasurementEvent[][]; traffic: TrafficSummary } {
  const ours: MeasurementEvent[][] = [], theirs: MeasurementEvent[][] = [];
  for (const session of sessions) (session.some(isQaEvent) ? ours : theirs).push(session);
  const known = new Map(theirs.map(session => [session, senderReason(session)]));
  // Only visits with no other explanation can make a rush: Meta checking an ad must not count against people who came then.
  const rush = rushed(theirs.filter(session => !known.get(session)));
  const human: MeasurementEvent[][] = [], automated: AutomatedReason[] = [];
  let adTagged = 0;
  for (const session of theirs) {
    const reason = known.get(session) ?? (rush.has(session) ? "burst" : undefined);
    if (!reason) { human.push(session); continue; }
    automated.push(reason);
    if (metaAd(session[0].tags)) adTagged++;
  }
  const internal = ours.map(session => session.find(e => e.internalReason)?.internalReason ?? "staff_test");
  return { human, traffic: { human: human.length,
    internal: { sessions: ours.length, reasons: reasons(internal) },
    automated: { sessions: automated.length, reasons: reasons(automated), adTagged } } };
}

const central = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
// Newer ICU data puts a narrow space before AM and PM.
const clock = (at: number) => central.format(at).replace(/\s/g, " ");

/** A tag in a link proves nothing: a visit is paid only as far as Meta's own count for that ad and period says. */
export function paidVisits(human: MeasurementEvent[][], results: readonly AdEntry[] = []): PaidVisits {
  const ads = new Map<string, { tagged: number; inFlight: number }>();
  for (const session of human) {
    const { tags, at } = session[0];
    const ad = metaAd(tags);
    if (!ad || !paidSource(tags!.source, tags!.medium)) continue;
    const row = ads.get(ad) ?? { tagged: 0, inFlight: 0 };
    row.tagged++;
    if (adFlights.some(flight => flight.ads.includes(ad) && at >= flight.from && at < flight.until)) row.inFlight++;
    ads.set(ad, row);
  }
  const flight = adFlights[adFlights.length - 1];
  return {
    schedule: flight ? { from: flight.from, until: flight.until, label: `${clock(flight.from)} to ${clock(flight.until)} Central time` } : null,
    rows: [...ads].map(([ad, { tagged, inFlight }]) => {
      const entry = results.find(row => row.ad === ad);
      const count = entry?.outbound ?? entry?.landings;
      const confirmed = Math.min(tagged, count ?? 0);
      const waitingForMeta = count === undefined ? inFlight : 0;
      return { ad, tagged, confirmed, waitingForMeta, notConfirmed: tagged - confirmed - waitingForMeta };
    }).sort((a, b) => b.tagged - a.tagged).slice(0, 50),
  };
}
