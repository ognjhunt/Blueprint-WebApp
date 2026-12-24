/**
 * Which email a watch report is worth. There is one newest email at a time. What it was to tell stays owed until an email
 * that tells it has gone, so trouble is told late when there is no room or no way through, and never forgotten.
 */
import { cameraHeld, cameraStage } from "../../client/src/lib/fleetCamera";
import { levelRank, type WatchReport } from "../../client/src/lib/stationWatch";
import { noticeRows, type Owed, type Station, type WatchMail, type WatchNotice } from "./fleetNotices";

const HOUR_MS = 60 * 60_000;
const EMAILS_AN_HOUR = 4;
/** After an email that names a danger, how long the same danger, or the word that it is over, waits for the next one. */
const DANGER_AGAIN_MS = 15 * 60_000;
/** A camera report older than this says nothing about now, as on the page. */
const CAMERA_NEW_MS = 3 * 60_000;
const WAITING = ["pending", "claimed", "dispatching"];
const GOT = ["sent", "dispatching", "unknown"];

export const noMail: WatchMail = {
  group: null,
  event: null,
  at: 0,
  tells: [],
  going: false,
  owed: [],
  reached: [],
  quiet: null,
  hour: [],
  dangers: [],
};

/** Null when nobody has turned alerts on. */
export const mailOf = ({ subscribers, watchMail }: Station): WatchMail | null =>
  Object.keys(subscribers ?? {}).length ? { ...noMail, ...watchMail } : null;

export const urgentOf = (p: WatchReport) => p.incidents.filter((i) => i.level !== "today");

/** What of this is still open and urgent, each incident once. A word is owed only while it is asked for. */
export function still(list: Owed[], p: WatchReport): Owed[] {
  const steps = new Map(urgentOf(p).map((i) => [i.id, i.step]));
  const left = new Map<string, boolean>();
  for (const { id, word } of list)
    if (steps.has(id) && (!word || steps.get(id) === "release")) left.set(id, word && left.get(id) !== false);
  return [...left].map(([id, word]) => ({ id, word }));
}

/** What this report says that the last one did not. */
export function news(prev: WatchReport | undefined, p: WatchReport): Owed[] {
  const before = new Map(prev?.incidents.map((i) => [i.id, i]));
  return urgentOf(p).flatMap(({ id, level, again, step }): Owed[] => {
    const old = before.get(id);
    if (!old || levelRank(level) < levelRank(old.level) || again > old.again) return [{ id, word: false }];
    return step === "release" && old.step !== "release" ? [{ id, word: true }] : [];
  });
}

/** One camera event comes as a camera report, which has emails of its own (`fleetCamera.ts`), and as a `camera_review`
 * incident. While the newest camera report shows a hold, its emails tell of it and this one does not. An incident that began
 * after that report waits for the next one, which comes within a minute. A danger never waits. */
export function besideCamera({ camera }: Station, p: WatchReport, now: number) {
  const recent = camera && now - camera.at < CAMERA_NEW_MS ? camera : null;
  const held = !!recent && cameraHeld({ stage: cameraStage(recent.step) });
  const theirs = new Set(
    p.incidents
      .filter((i) => recent && i.kind === "camera_review" && i.level !== "danger" && (held || recent.at < i.opened))
      .map((i) => i.id),
  );
  return {
    /** What a watch email may go out for. */
    ours: ({ id }: Owed) => !theirs.has(id),
    /** What is still owed. That a person must say that work may count again is asked once the camera review is over. */
    left: (list: Owed[]) => still(list, p).filter(({ id, word }) => word || !held || !theirs.has(id)),
  };
}

const of = (list: Owed[], p: WatchReport) => p.incidents.filter((i) => list.some((o) => o.id === i.id));
const alertFor = (list: Owed[], p: WatchReport): "release" | "trouble" =>
  of(list, p).every((i) => i.step === "release") ? "release" : "trouble";

/** What became of the newest email: who still waits for it, and whether anybody got it. */
export async function fateOf(tx: FirebaseFirestore.Transaction, station: Station, mail: WatchMail) {
  const rows = mail.going && mail.group ? await noticeRows(tx, station, mail.group) : [];
  return {
    waiting: rows.filter((row) => WAITING.includes(row.status!)),
    got: rows.some((row) => GOT.includes(row.status!)),
  };
}
type Fate = Awaited<ReturnType<typeof fateOf>>;

/** The mail with the newest email behind it. One that nobody got took no room. `missed`: no report came for so long that
 * delivery gave the email up. */
export function settle(mail: WatchMail, { waiting, got }: Fate, missed: boolean): WatchMail {
  const { group, event, at, tells, going, owed, reached, hour, dangers } = mail;
  if (!going || !group || !event) return mail;
  const over = !waiting.length && (got || !missed);
  return {
    ...mail,
    going: false,
    tells: [],
    owed: over ? owed : [...owed, ...tells],
    reached: over && event === "clear" ? [] : over || got ? [...reached, { group, event }].slice(-10) : reached,
    hour: got ? hour : hour.filter((then) => then !== at),
    dangers: got ? dangers : dangers.filter((d) => d.at !== at),
  };
}

/** Whether an email that still waits says what is true now. */
export function stands({ event, tells }: WatchMail, p: WatchReport) {
  if (event === "clear") return !urgentOf(p).length;
  if (event === "back") return urgentOf(p).length > 0;
  const left = still(tells, p);
  return left.length > 0 && event === alertFor(left, p);
}

/** The one email this is worth now, if any. `limited`: it takes one of the four an hour. A danger no email named lately
 * goes at once. Anything else waits for room, and what an email named as danger lately waits for its time too. */
export function worth(p: WatchReport, { owed, reached, hour, dangers }: WatchMail, now: number) {
  const room = hour.filter((at) => now - at < HOUR_MS).length < EMAILS_AN_HOUR;
  const lately = new Set(dangers.filter((d) => now - d.at < DANGER_AGAIN_MS).map((d) => d.id));
  const why = of(owed, p);
  const atOnce = why.some((i) => i.level === "danger" && !lately.has(i.id));
  if (atOnce || (room && why.some((i) => i.step === "release" || !lately.has(i.id))))
    return { event: alertFor(owed, p), limited: !atOnce };
  const calm = !urgentOf(p).length;
  if (reached.at(-1)?.event === "quiet") return { event: calm ? ("clear" as const) : ("back" as const), limited: false };
  if (calm && reached.length && room && !lately.size) return { event: "clear" as const, limited: true };
}

/** Who still has to hear that it is over, or that the station is back: whoever's last email said otherwise. */
export async function whoMustHear(
  tx: FirebaseFirestore.Transaction,
  station: Station,
  event: "clear" | "back",
  reached: WatchMail["reached"],
) {
  const last = new Map<string, WatchNotice>();
  for (const one of reached)
    for (const { version, status } of await noticeRows(tx, station, one.group))
      if (GOT.includes(status!)) last.set(version, one.event);
  return new Set([...last].filter(([, said]) => (event === "back" ? said === "quiet" : said !== "clear")).map(([version]) => version));
}

/** The mail once an email has been queued. It lists all that is urgent, so nothing else is owed. */
export function queued(
  mail: WatchMail,
  p: WatchReport,
  { group, event, limited }: { group: string; event: WatchNotice; limited: boolean },
  now: number,
): WatchMail {
  const named = urgentOf(p).filter((i) => i.level === "danger");
  return {
    ...mail,
    group,
    event,
    at: now,
    tells: still(mail.owed, p),
    going: true,
    owed: [],
    hour: [...mail.hour.filter((at) => now - at < HOUR_MS), ...(limited ? [now] : [])],
    dangers: [
      ...mail.dangers.filter((d) => now - d.at < DANGER_AGAIN_MS && !named.some((i) => i.id === d.id)),
      ...named.map(({ id }) => ({ id, at: now })),
    ].slice(-60),
  };
}
