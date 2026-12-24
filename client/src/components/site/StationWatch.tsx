import { CircleAlert, CircleCheck, Clock3 } from "lucide-react";
import { holdUnfinished, robotState, type Need, type Reported } from "@/lib/stationNeed";
import { stationTime as time, stepWords, watchHeld, watchStale, type WatchView } from "@/lib/stationWatch";
import { FleetAlerts } from "./FleetAlerts";

const levelNames = { danger: "Danger", now: "Now", today: "Today" };
const stateNames: Record<string, string> = {
  running: "Running",
  paused: "Paused",
  "by hand": "By hand",
  idle: "Idle",
  fault: "Fault",
  calibration: "Alignment check",
  unknown: "Not known",
};
const viewNames = { overhead: "Overhead", side: "Side", wrist: "Wrist", other: "Other" };

function facts(i: WatchView["incidents"][number], viewer: boolean) {
  return [
    "Since " + time(i.opened),
    // A viewer is not told that nobody has what only the operator can put right.
    (!viewer || i.onSite || i.step !== "open") && stepWords[i.step],
    i.onSite && "This needs somebody on site",
    i.held && "Units finished since then wait for a check",
    !!i.again && "Came back " + (i.again === 1 ? "once" : i.again + " times"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function whyUnavailable(p: WatchView, off: boolean, lost: boolean) {
  if (!lost && p.quiet)
    return "No report although a shift was on. Station may be off, offline or unplugged. The robot may still be running. Is anybody there?";
  if (off)
    return "Station may simply be switched off. Nobody can say from here whether anything is wrong.";
  return "Check the connection and confirm equipment status locally.";
}

export function StationWatch({
  station,
  watch: p,
  need,
  enabled,
  now,
  lost,
  busy,
  change,
}: {
  station: Reported & { name: string };
  watch: WatchView;
  need: Need;
  enabled: boolean;
  now: number;
  lost: boolean;
  busy: boolean;
  change: (email?: string) => void;
}) {
  const { name, oldHold } = station;
  const { incidents, detail } = p;
  const stale = lost || watchStale(p, now);
  const danger = incidents[0]?.level === "danger";
  const tone = lost ? (danger ? "hold" : "waiting") : need.tone;
  const Icon = tone === "quiet" ? CircleCheck : stale && !danger ? Clock3 : CircleAlert;
  const units = p.held === 1 ? "unit" : "units";
  return (
    <section className="camera-card" aria-label={name} data-tone={tone}>
      <div className="camera-top">
        <div className="camera-caption">
          <Icon size={18} aria-hidden />
          {name}
        </div>
        <span>{(stale ? "Last report · " : "Updated ") + time(p.at)}</span>
      </div>
      <div>
        <h2>
          <span className="sr-only">{name}: </span>
          {lost ? "Status unavailable" : need.title}
        </h2>
        {danger && (
          <p className="camera-cause">
            {stale && "The last report showed danger. "}Follow your local emergency procedures first.
          </p>
        )}
        {stale && <p>{whyUnavailable(p, !lost && need.status === "Not in a shift", lost)}</p>}
        {stale && (!!incidents.length || watchHeld(p)) && (
          <p className="watch-note watch-before">In the last report, {time(p.at)}</p>
        )}
        {!!incidents.length && (
          <ol className="watch-list" aria-label={stale ? "What was wrong" : "What is wrong"}>
            {incidents.map((i, n) => (
              <li key={n} data-level={i.level}>
                <b>{levelNames[i.level]}</b>
                <div>
                  <strong>{i.title}</strong>
                  <span>{facts(i, !detail)}</span>
                </div>
              </li>
            ))}
          </ol>
        )}
        {stale && !!p.held && (
          <p className="watch-note">
            <strong>{p.held.toLocaleString()}</strong> finished {units} waiting for a person
          </p>
        )}
        {!detail && (p.checks === "trouble" || incidents.some((i) => !i.onSite)) && (
          <p className="watch-note">Your operator has the details and the timing.</p>
        )}
        {oldHold && (
          <p className="watch-note">
            The last camera report, from {time(oldHold)}, showed a hold.
            {holdUnfinished(station, now) &&
              " No later report says that the review is over, so the shift totals are left out."}
          </p>
        )}
      </div>
      {!stale && (
        <div className="camera-facts">
          <div>
            <strong>{p.held === null ? "Not known" : p.held.toLocaleString()}</strong> finished {units} waiting for a person
          </div>
          <div>
            <strong>{stateNames[robotState(station, now)]}</strong> robot
          </div>
          {detail && (
            <div className="watch-check">
              {detail.round ? (
                <>
                  <strong>
                    {detail.round.passed} passed · {detail.round.failed} failed · {detail.round.unknown} not known
                  </strong>{" "}
                  last check · {time(detail.round.at)}
                </>
              ) : (
                <>
                  <strong>Not known</strong> last check
                </>
              )}
            </div>
          )}
        </div>
      )}
      {!stale && !!detail?.cameras.length && (
        <ul className="watch-cameras" aria-label="Cameras">
          {detail.cameras.map((c, n, all) => {
            const alike = all.filter((o) => o.view === c.view).length > 1;
            const nth = all.slice(0, n + 1).filter((o) => o.view === c.view).length;
            return (
              <li key={n} data-state={c.state}>
                {viewNames[c.view]} camera{alike && " " + nth} <strong>{c.state}</strong>
              </li>
            );
          })}
        </ul>
      )}
      <div className="camera-bottom">
        <FleetAlerts name={name} enabled={enabled} busy={busy} change={change}>
          Get an email when something is wrong, when a person must decide, when it is over, and when Station goes
          quiet during a shift. Email may be delayed. Keep your local alarm plan in place.
        </FleetAlerts>
        <span>{detail ? "Operator view" : "Site view"}</span>
      </div>
    </section>
  );
}
