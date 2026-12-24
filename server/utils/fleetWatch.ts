import { createHash } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { isStationKind, kindTitle, siteKinds } from "../../client/src/lib/stationKinds";
import {
  checksSay,
  stepWords,
  worstFirst,
  type Incident,
  type WatchReport,
  type WatchView,
} from "../../client/src/lib/stationWatch";
import { STATION_SILENT_DUE_FIELD } from "./dueSweep";
import {
  fleetEmail,
  FRESH_MS,
  lastHeard,
  queueNotices,
  STATIONS,
  type Station,
  type WatchNotice,
} from "./fleetNotices";
import {
  besideCamera,
  fateOf,
  mailOf,
  news,
  noMail,
  queued,
  settle,
  stands,
  still,
  urgentOf,
  whoMustHear,
  worth,
} from "./fleetWatchMail";

/** A station that says nothing for this long while its shift is on counts as silent. */
export const SILENT_AFTER_MS = 20 * 60_000;

// Fixed words, counts and times only: an id is kept as a digest and an unknown kind as "unknown".
function kept(station: string, p: WatchReport): WatchReport {
  const digest = (id: string) =>
    createHash("sha256")
      .update(station + ":" + id)
      .digest("hex")
      .slice(0, 32);
  return {
    ...p,
    incidents: p.incidents.map((i) => ({ ...i, id: digest(i.id), kind: isStationKind(i.kind) ? i.kind : "unknown" })),
  };
}

const named = (i: Incident, site: boolean) => !site || i.level === "danger" || siteKinds.has(i.kind);
const titleFor = (i: Incident, site: boolean) => (named(i, site) ? kindTitle(i.kind) : "Equipment issue under review");

/** What the page gets. A site never gets a kind it cannot act on, the cameras or the checks. */
export function watchView(p: WatchReport, site: boolean, quiet: boolean): WatchView {
  const { at, until, state, held, cameras, round } = p;
  const view: WatchView = {
    at,
    until,
    state,
    held,
    quiet,
    incidents: worstFirst(p.incidents).map((i) => ({
      title: titleFor(i, site),
      level: i.level,
      opened: i.opened,
      step: i.step,
      held: i.held,
      ...(!site ? { again: i.again } : named(i, site) ? { onSite: true as const } : {}),
    })),
  };
  if (!site) view.detail = { cameras, round };
  else if (checksSay(p)) view.checks = checksSay(p);
  return view;
}

const when = (at: number) => new Date(at).toUTCString();
const levelWords = { danger: "Danger", now: "Now", today: "Today" };
const emergency = "Follow your local emergency procedures first.";

/** What each email says of what is open: every urgent one, worst first, and in a site's words for a site. */
function openTrouble(p: WatchReport, site: boolean) {
  const urgent = worstFirst(urgentOf(p));
  const lines = urgent.slice(0, 6).map((i) => {
    const known = named(i, site);
    const facts = [
      levelWords[i.level] + " · " + titleFor(i, site),
      "Since " + when(i.opened),
      // A site is not told that nobody has what only its operator can put right.
      (known || i.step !== "open") && stepWords[i.step],
      site && known && "This needs somebody on site",
      i.held && "Work finished since then is held",
    ];
    return "- " + facts.filter(Boolean).join(". ") + ".";
  });
  if (urgent.length > lines.length) lines.push("- " + (urgent.length - lines.length) + " more in Fleet.");
  return {
    urgent,
    danger: urgent.some((i) => i.level === "danger" && i.step !== "release"),
    list: lines.join("\n"),
    operator: site && urgent.some((i) => !named(i, site)) ? "Your operator has the details and the timing." : "",
  };
}

function quietMessage(p: WatchReport, heard: number, site: boolean) {
  const { danger, list, operator } = openTrouble(p, site);
  return fleetEmail("Your station has gone quiet · Is anybody there?", [
    danger ? "The last report showed danger. " + emergency : "",
    "No report since " + when(heard) + ", although a shift was on.",
    "Station may be off, offline or unplugged. The robot may still be running. Is anybody there?",
    "Look from outside the robot’s space. Do not count on Station to notice trouble until it reports again.",
    list && "In the last report, " + when(p.at) + ":\n" + list,
    operator,
  ]);
}

/** `wasQuiet`: the last thing people heard is that the station had gone quiet. */
function message(event: Exclude<WatchNotice, "quiet">, p: WatchReport, wasQuiet: boolean, site: boolean) {
  const { urgent, danger, list, operator } = openTrouble(p, site);
  const smaller = p.incidents.length - urgent.length;
  const back = "Your station is reporting again";
  const subject =
    danger && event !== "back"
      ? site
        ? "Danger reported at your robot station"
        : "Danger · Check your station now"
      : {
          trouble: !site
            ? "Urgent · Check your station"
            : urgent.some((i) => named(i, true))
              ? "Your robot station needs your help"
              : "Equipment issue under review",
          release: "A person must say that work may count again",
          clear: wasQuiet ? back : "Nothing urgent is open at your station",
          back,
        }[event];
  return fleetEmail(subject, [
    danger ? emergency : "",
    wasQuiet ? "Station went quiet and is reporting again. The last report came at " + when(p.at) + "." : "",
    urgent.some((i) => i.step === "release")
      ? "Station has proved a fix. A person at the station must say that work may count again. Until then the work it covers is held."
      : "",
    list,
    urgent.length
      ? site
        ? operator
        : "Follow the site response plan. Confirm access before travelling."
      : "The last report showed nothing urgent" +
        (smaller ? ", and " + smaller + " smaller " + (smaller === 1 ? "thing" : "things") + " to look at today" : "") +
        ". This does not say that it is safe to reach in or to restart. The people on site decide that.",
    p.held ? "Finished units waiting for a person: " + p.held.toLocaleString("en-US") + "." : "",
  ]);
}

const silentDue = (heard: number, until: number | null) =>
  until !== null && heard + SILENT_AFTER_MS < until ? heard + SILENT_AFTER_MS : null;

type Waiting = Awaited<ReturnType<typeof fateOf>>["waiting"];
// What replaces an email takes it out of the queue, so that it holds up nobody else's, and out of its row go the address and
// the words, as from every cancelled row. One that is being sent stays.
const takeBack = (tx: FirebaseFirestore.Transaction, waiting: Waiting) =>
  waiting.forEach(({ ref, status, cancelled }) => status === "pending" && tx.update(ref, cancelled!));

// The report, the time by which the next one must come and every delivery intent commit together.
export async function saveWatch(id: string, secretHash: string, report: WatchReport) {
  if (!db) return 503;
  const ref = db.collection(STATIONS).doc(id);
  const p = kept(id, report);
  return db.runTransaction(async (tx) => {
    const station = (await tx.get(ref)).data() as Station | undefined;
    if (station?.secretHash !== secretHash) return 401;
    const prev = station.watch ?? undefined;
    if (prev && p.at <= prev.at) return 204;
    tx.update(ref, {
      watchMail: await nextMail(tx, id, station, p),
      watch: p,
      [STATION_SILENT_DUE_FIELD]: silentDue(p.at, p.until),
    });
    return 204;
  });
}

/** Queues the email this report is worth, if any, and says what the station's mail is after it. */
async function nextMail(tx: FirebaseFirestore.Transaction, id: string, station: Station, p: WatchReport) {
  const prev = station.watch ?? undefined;
  const now = Date.now();
  const mail = mailOf(station);
  if (!mail) return noMail;
  const fate = await fateOf(tx, station, mail);
  const { ours, left } = besideCamera(station, p, now);
  const fresh = news(prev, p);
  const past = settle(mail, fate, !!prev && now - prev.at > FRESH_MS);
  const next = { ...past, owed: left([...past.owed, ...fresh]), quiet: null };
  const send = worth(p, { ...next, owed: next.owed.filter(ours) }, now);
  if (fate.waiting.length && stands({ ...mail, tells: mail.tells.filter(ours) }, p) && !(fresh.some(ours) && send))
    return { ...mail, tells: still(mail.tells, p), owed: left([...mail.owed, ...fresh]), quiet: null };
  const wasQuiet = past.reached.at(-1)?.event === "quiet";
  const ends = send?.event === "clear" || send?.event === "back" ? await whoMustHear(tx, station, send.event, past.reached) : null;
  takeBack(tx, fate.waiting);
  if (!send) return fate.waiting.length ? { ...next, group: null } : next;
  // Whoever had to hear it has left, so there is nothing to call off.
  if (ends && !ends.size) return { ...next, group: null, reached: send.event === "clear" ? [] : next.reached.filter((one) => one.event !== "quiet") };
  const group = await queueNotices(
    tx,
    id,
    station,
    "fleet_watch",
    (site) => message(send.event, p, wasQuiet, site),
    ends ? (version) => ends.has(version) : undefined,
  );
  return queued(next, p, { group, ...send }, now);
}

/** Marks one silent station once and tells the people who opted in. Read again here: it may have reported, ended its
 * shift or been disconnected since the sweep read it. A quiet station is looked at again until its shift ends: a camera or
 * live report brings it back without a word to this file, and the silence after that is a new one. */
export async function markQuiet(id: string, now: number) {
  if (!db) return false;
  const ref = db.collection(STATIONS).doc(id);
  return db.runTransaction(async (tx) => {
    const station = (await tx.get(ref)).data() as Station | undefined;
    const due = station?.[STATION_SILENT_DUE_FIELD];
    if (!station || typeof due !== "number" || due > now) return false;
    const { watch, secretHash } = station;
    const heard = lastHeard(station);
    // Not silent at all: only its watch reports have stopped, and the page says so.
    const later = secretHash && watch?.until && watch.until > now && heard + SILENT_AFTER_MS > now;
    if (!secretHash || !watch?.until || watch.until <= now || later) {
      tx.update(ref, { [STATION_SILENT_DUE_FIELD]: later ? silentDue(heard, watch!.until) : null });
      return false;
    }
    const said = station.watchMail?.quiet;
    if (said && heard < said) {
      tx.update(ref, { [STATION_SILENT_DUE_FIELD]: silentDue(now, watch.until) });
      return false;
    }
    const mail = mailOf(station);
    let next = noMail;
    if (mail) {
      const fate = await fateOf(tx, station, mail);
      takeBack(tx, fate.waiting);
      const group = await queueNotices(tx, id, station, "fleet_watch", (site) => quietMessage(watch, heard, site));
      next = queued(settle(mail, fate, now - watch.at > FRESH_MS), watch, { group, event: "quiet", limited: false }, now);
    }
    tx.update(ref, { watchMail: { ...next, quiet: now }, [STATION_SILENT_DUE_FIELD]: silentDue(now, watch.until) });
    return true;
  });
}
