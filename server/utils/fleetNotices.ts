import { createHash, randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import type { CameraReport } from "../../client/src/lib/fleetCamera";
import type { WatchReport } from "../../client/src/lib/stationWatch";
import { posterEmailKey } from "./sitePoster";
import { POSTER_LISTS_COLLECTION } from "./posterJobsToken";
import { appOrigin } from "./appOrigin";
import { STATION_SILENT_DUE_FIELD } from "./dueSweep";
import type { OutboxEntry } from "./captureOutbox";

/** What a camera report and a watch report share: the station, who opted in, and the emails that go to them. */
export const STATIONS = "siteFleetStations";
type Recipient = { email: string; version: string; role: "viewer" | "technician" | "owner"; since: number };
export type CameraNotice = "incident" | "access" | "review" | "complete";
export type WatchNotice = "trouble" | "release" | "clear" | "quiet" | "back";
/** An open incident people must be emailed about. `word`: they know of it, and now a person must say that work may count again. */
export type Owed = { id: string; word: boolean };
/** Which watch email is the newest, and what people have still to be told. The rules are in `fleetWatchMail.ts`. */
export type WatchMail = {
  /** The newest email, which takes the place of any that has not gone. */
  group: string | null;
  event: WatchNotice | null;
  at: number;
  /** What it tells first. */
  tells: Owed[];
  /** Whether it may still have to go to somebody. */
  going: boolean;
  /** What no email tells yet, because there was no room for one. */
  owed: Owed[];
  /** The emails that went out since everybody was last told that it is over, oldest first. */
  reached: { group: string; event: WatchNotice }[];
  /** Since when the website has counted the station as silent. */
  quiet: number | null;
  /** When the emails under the hourly limit were queued. */
  hour: number[];
  /** Each danger an email named lately, and when. */
  dangers: { id: string; at: number }[];
};
export type Station = {
  posterKey?: string;
  secretHash?: string;
  camera?: CameraReport | null;
  alertGroup?: string;
  alertEvent?: CameraNotice;
  watch?: WatchReport | null;
  watchMail?: WatchMail | null;
  subscribers?: Record<string, Recipient> | null;
  /** When /live last came, in seconds. */
  received?: number | null;
  [STATION_SILENT_DUE_FIELD]?: number | null;
};

export const FRESH_MS = 900000;
/** When the station last said anything at all: a watch, camera or live report. */
export const lastHeard = ({ watch, camera, received }: Station) =>
  Math.max(watch?.at ?? 0, camera?.at ?? 0, (received ?? 0) * 1000);
const noticeKey = (group: string | null | undefined, version: string) => "fleet:" + group + ":" + version;

/** The end of every Fleet email. */
export function fleetEmail(subject: string, paragraphs: string[]) {
  return {
    subject,
    body: [
      ...paragraphs.filter(Boolean),
      "Sign in to Fleet:\n" + appOrigin() + "/sign-in?fleet=1",
      "Manage equipment emails under Alerts in Fleet. Use your local emergency procedures for urgent hazards.",
    ].join("\n\n"),
  };
}

/** One email to each person who opted in, or to those `to` picks, written in the transaction that changes the station.
 * Returns their group. */
export async function queueNotices(
  tx: FirebaseFirestore.Transaction,
  id: string,
  station: Station,
  kind: "fleet_camera" | "fleet_watch",
  words: (site: boolean) => { subject: string; body: string },
  to: (version: string) => boolean = () => true,
) {
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const group = randomUUID();
  for (const { version, email, role } of Object.values(station.subscribers ?? {})) {
    if (!to(version)) continue;
    const entry = buildOutboxEntry({
      idempotencyKey: noticeKey(group, version),
      requestId: "fleet-" + id,
      kind,
      to: email,
      ...words(role === "viewer"),
    });
    tx.create(db!.collection(CAPTURE_OUTBOX_COLLECTION).doc(entry.idempotencyKey), entry);
  }
  return group;
}

/** What became of one email, for each person who opted in. `cancelled`: what the row keeps if it is taken back unsent. */
export async function noticeRows(tx: FirebaseFirestore.Transaction, station: Station, group: string) {
  const { CAPTURE_OUTBOX_COLLECTION, clearedIntroductionDetails } = await import("./captureOutbox");
  return Promise.all(
    Object.values(station.subscribers ?? {}).map(async ({ version }) => {
      const ref = db!.collection(CAPTURE_OUTBOX_COLLECTION).doc(noticeKey(group, version));
      const row = (await tx.get(ref)).data() as OutboxEntry | undefined;
      return { version, ref, status: row?.status, cancelled: row && { status: "cancelled", ...clearedIntroductionDetails(row) } };
    }),
  );
}

function cameraNoticeCurrent(entry: OutboxEntry, { camera, alertGroup, alertEvent }: Station, version: string) {
  return (
    !!camera &&
    Date.now() - camera.at <= FRESH_MS &&
    entry.idempotencyKey === noticeKey(alertGroup, version) &&
    (alertEvent !== "access" || camera.step === "access")
  );
}

// A watch report that makes the newest email untrue takes it back (`fleetWatch.ts`), so here only its age is left to check, and
// whether a silent station has said anything else since.
function watchNoticeCurrent(entry: OutboxEntry, station: Station, version: string) {
  const { watch, watchMail: mail } = station;
  if (!watch || !mail || entry.idempotencyKey !== noticeKey(mail.group, version)) return false;
  if (mail.event === "quiet") return mail.quiet !== null && lastHeard(station) < mail.quiet && !!watch.until && watch.until > Date.now();
  return Date.now() - watch.at <= FRESH_MS;
}

/** Signing out everywhere also ends the emails a person had turned on before it. */
export function alertsEnded(access: { revokedBeforeIso?: unknown } | undefined, since: number) {
  const revoked = Date.parse(String(access?.revokedBeforeIso ?? ""));
  return Number.isFinite(revoked) && since <= revoked;
}

// Revocations, reconnections, new incidents and opt-outs supersede unsent alerts.
export async function fleetNoticeCurrent(entry: OutboxEntry, tx: FirebaseFirestore.Transaction) {
  if (entry.kind !== "fleet_camera" && entry.kind !== "fleet_watch") return true;
  const id = /^fleet-([a-f0-9]{64})$/.exec(entry.requestId)?.[1];
  const key = posterEmailKey(entry.to);
  if (!db || !id || !key) return false;
  const station = (await tx.get(db.collection(STATIONS).doc(id))).data() as Station | undefined;
  const sub = station?.subscribers?.[key];
  if (!station?.secretHash || !sub || sub.email !== entry.to) return false;
  if (!(entry.kind === "fleet_camera" ? cameraNoticeCurrent : watchNoticeCurrent)(entry, station, sub.version)) return false;
  if (key !== station.posterKey) {
    const grantId = createHash("sha256")
      .update(id + ":" + key)
      .digest("hex");
    const grant = (await tx.get(db.collection("fleetMembers").doc(grantId))).data();
    if (
      !grant ||
      grant.id !== id ||
      grant.member !== key ||
      grant.posterKey !== station.posterKey ||
      grant.role !== sub.role
    )
      return false;
  }
  return !alertsEnded((await tx.get(db.collection(POSTER_LISTS_COLLECTION).doc(key))).data(), sub.since);
}
