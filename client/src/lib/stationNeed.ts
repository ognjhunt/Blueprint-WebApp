import { cameraHeld, type CameraView } from "./fleetCamera";
import { checksSay, watchHeld, watchOff, watchStale, type WatchView } from "./stationWatch";

/** What a station needs of somebody. Its card, its row, its place in the list and the count all say this one thing. */
export type Need = {
  /** The place in the list: the higher, the sooner. */
  rank: number;
  /** The card's colour. Only "quiet" is green, and only when nothing at all is known to be wrong. */
  tone: "hold" | "waiting" | "off" | "quiet";
  /** The card's heading. */
  title: string;
  /** The row's words: how the station is, and what somebody should do. Empty: nothing. */
  status: string;
  todo: string;
};
export type Reported = {
  active: boolean;
  pairing?: boolean;
  role?: string;
  watch?: WatchView;
  camera?: CameraView;
  /** When the last camera report came, if it is old, shows a hold and stands beside a watch report. */
  oldHold?: number;
  live: {
    state: string;
    current: {
      pending: number;
      coverage?: { missing: number; unexpected: number; unresolved: number } | null;
      checks: Record<string, boolean> | null;
    } | null;
  } | null;
  received: number | null;
};

const states: Record<string, string> = {
  running: "Running",
  paused: "Paused",
  "by hand": "By hand",
  idle: "Idle",
  fault: "Fault",
  calibration: "Check calibration",
  unknown: "Reporting",
};
const liveIsOld = (r: Reported, now: number) => r.received == null || now - r.received >= 180;

/** What the robot is doing, from fresh reports only. A fault in the live report wins, and a watch report that does not
 * know leaves it to the live one. */
export function robotState(r: Reported, now: number) {
  const live = !r.live || liveIsOld(r, now) ? "unknown" : r.live.state;
  if (live === "fault" || live === "calibration") return live;
  return r.watch && !watchStale(r.watch, now) && r.watch.state !== "unknown" ? r.watch.state : live;
}

/** A hold that no later camera report cleared still counts for a day, whatever the watch report says. After that the
 * station most likely stopped sending camera reports, and the watch report decides. */
export const holdUnfinished = ({ oldHold }: Pick<Reported, "oldHold">, now: number) =>
  oldHold !== undefined && now * 1000 - oldHold < 86400000;

/** Fresh trouble, but totals that stopped coming: they must not pass for the numbers of now. */
export const totalsOld = (r: Reported, now: number) =>
  !!r.watch && !watchStale(r.watch, now) && !!r.live?.current && liveIsOld(r, now);

function whoHasIt({ incidents, detail }: WatchView) {
  // A viewer is asked only for what the site is told by name.
  const urgent = incidents.filter((i) => i.level !== "today" && (detail || i.onSite));
  if (!urgent.length) return "Your operator has the details";
  const free = urgent.filter((i) => i.step === "open").length;
  if (free) return free === urgent.length ? "Nobody has it yet" : `${free} of ${urgent.length} ${free === 1 ? "has" : "have"} nobody`;
  return urgent.some((i) => i.step === "release") ? "A person must decide" : "Somebody has it";
}

function watchNeed(r: Reported, watch: WatchView, now: number): Need {
  const { incidents, detail, held, quiet } = watch;
  const need = (rank: number, tone: Need["tone"], title: string, status: string, todo: string): Need => ({ rank, tone, title, status, todo });
  const worst = incidents[0]?.level;
  const state = robotState(r, now);
  const status = states[state];
  // The page passes a camera report on only while it is new. An old hold comes as `oldHold`.
  const unfinished = holdUnfinished(r, now) && need(4, "waiting", "Camera review not finished", "Review hold", "Check camera review");
  const onHold = cameraHeld(r.camera) && need(4, "waiting", "Equipment is on hold for a camera review", "Review hold", "Camera review");
  if (watchStale(watch, now)) {
    const none = "Status unavailable";
    if (worst === "danger") return need(9, "hold", none, none, "Danger in the last report");
    if (quiet) return need(8, "waiting", none, "Gone quiet", "Is anybody there?");
    if (state === "fault") return need(6, "hold", "The robot reports a fault", status, "Check controller");
    const before = worst === "now" ? "Trouble in the last report" : "";
    if (onHold && !before) return onHold;
    // Another report still comes, whatever it says of the robot, so Station is on, and only the trouble reports stopped.
    const on = !!onHold || !liveIsOld(r, now);
    if (on || !watchOff(watch, now)) return need(before ? 7 : 5, "waiting", none, none, before || "Check connection");
    const todo = before || (watchHeld(watch) ? "Check held units" : unfinished ? unfinished.todo : worst ? "Look at it today" : "");
    return need(before ? 4 : todo ? 1 : 0, todo ? "waiting" : "off", "No shift is on", "Not in a shift", todo);
  }
  if (worst === "danger") return need(10, "hold", "Danger reported", "Danger", whoHasIt(watch));
  if (worst === "now") return need(7, "hold", "Something is wrong", "Trouble", whoHasIt(watch));
  if (state === "fault") return need(6, "hold", "The robot reports a fault", status, "Check controller");
  if (state === "calibration") return need(5, "waiting", "The robot needs an alignment check", status, "Check alignment");
  if (onHold) return onHold;
  if (unfinished) return unfinished;
  if (watchHeld(watch)) {
    const units = !held ? "Finished units need" : held === 1 ? "1 finished unit needs" : held.toLocaleString() + " finished units need";
    return need(3, "waiting", units + " a check", "Review hold", "Check held units");
  }
  const cameras = detail?.cameras ?? [];
  const bad = cameras.filter((c) => c.state === "trouble").length;
  if (bad) return need(2, "waiting", bad === 1 ? "A camera is in trouble" : bad + " cameras are in trouble", status, "Check cameras");
  const failed = detail?.round?.failed;
  if (failed) return need(2, "waiting", failed === 1 ? "1 check failed" : failed.toLocaleString() + " checks failed", status, "Look at the last check");
  // A viewer gets no cameras and no checks, only the word that something is wrong with them.
  const checks = detail ? checksSay(detail) : watch.checks;
  if (checks === "trouble") return need(2, "waiting", "Equipment issue under review", status, "Your operator has the details");
  if (worst) return need(1, "waiting", "Nothing urgent, but look today", status, "Look at it today");
  if (state === "unknown" || checks === "unknown")
    return need(0, "waiting", "No trouble reported, but not all is known", status, "");
  return need(0, "quiet", "Nothing wrong reported", status, "");
}

/** For the card. */
export function stationNeed(r: Reported, now: number): Need {
  const say = (status: string, todo = "", rank = 0, title = status): Need => ({
    rank,
    // Only a new camera report with nothing on hold gets past the camera's lines below without a word.
    tone: r.camera && !todo ? "quiet" : "waiting",
    title,
    status,
    todo,
  });
  if (r.pairing) return say("Waiting for code");
  if (!r.active) return say("Disconnected");
  if (r.watch) return watchNeed(r, r.watch, now);
  if (r.camera && now * 1000 - r.camera.at >= 180000) return say("Check camera feed", "Check connection", 5, "Camera status unavailable");
  if (cameraHeld(r.camera)) return say("Review hold", "Camera review", 4, "Equipment is on hold for a camera review");
  if (r.camera?.stage === "pending") return say("Awaiting checks", "Camera review", 2, "Waiting for camera readings");
  if (r.received == null) return say("Awaiting report");
  if (r.role === "local" && now - r.received >= 90) return say("Saved report");
  if (liveIsOld(r, now)) return say("Offline", "Check connection", 5);
  const state = r.live?.state ?? "";
  if (state === "fault") return say("Fault", "Check controller", 6);
  if (state === "calibration") return say("Check calibration", "Check alignment", 5);
  return say(r.role === "local" && state === "unknown" ? "Unknown" : states[state] ?? "Unknown");
}

/** For the row, which has the shift's totals too. */
export function rowNeed(r: Reported, now: number): Need {
  const need = stationNeed(r, now);
  if (need.todo || !r.active || r.pairing) return need;
  const totals = r.live?.current;
  const c = totals?.coverage;
  const todo = totalsOld(r, now)
    ? "Totals are old"
    : c?.missing || c?.unexpected || c?.unresolved
      ? "Review orders"
      : totals?.pending
        ? "Review attempts"
        : totals?.checks && Object.values(totals.checks).some((ok) => !ok)
          ? "Review setup"
          : "";
  return todo ? { ...need, rank: 0.5, todo } : need;
}
