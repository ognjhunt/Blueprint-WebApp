import { CircleAlert, CircleCheck, Clock3, Video } from "lucide-react";
import { cameraCauses, cameraSteps, cameraHeld, type CameraView } from "@/lib/fleetCamera";
import { stationTime as time } from "@/lib/stationWatch";
import { FleetAlerts } from "./FleetAlerts";

const siteNext = {
  response: "Waiting for the operator to assess the issue.",
  access: "Coordinate entry and any required escort with your operator. Confirm permission at the station.",
  repair: "Waiting for the technician to record the repair.",
  verification: "The repair is recorded. The team is checking the equipment and the work.",
  restart: "Local authorization is recorded. Waiting for the equipment to report running.",
  reconcile: "The equipment reported running. Review the affected orders at the station.",
  pending: "Waiting for the first camera readings.",
  clear: "The last report showed no open camera review.",
};
const path = ["Response", "Repair", "Verification", "Restart", "Order review"];
const progress = {
  response: 0,
  access: 0,
  repair: 1,
  verification: 2,
  restart: 3,
  reconcile: 4,
  clear: 5,
  pending: 0,
};
const viewNames = { overhead: "Overhead", wrist: "Wrist", side: "Side" };

export function FleetCamera({
  name,
  camera: p,
  enabled,
  now,
  lost,
  busy,
  change,
}: {
  name: string;
  camera: CameraView;
  enabled: boolean;
  now: number;
  lost: boolean;
  busy: boolean;
  /** Left out when the station's own card already carries the alerts control. */
  change?: (email?: string) => void;
}) {
  const stale = lost || now * 1000 - p.at >= 180000;
  const held = cameraHeld(p);
  const { detail, stage } = p;
  const Icon = stale ? Clock3 : held ? CircleAlert : stage === "clear" ? CircleCheck : Video;
  const paused = p.state === "paused" && p.observed && now * 1000 - p.observed < 180000;
  const title = stale
    ? "Camera status unavailable"
    : stage === "reconcile"
      ? "Orders under review"
      : stage === "clear"
        ? "Camera checks current"
        : stage === "pending"
          ? "Waiting for readings"
          : stage === "access"
            ? "Site access requested"
            : stage === "restart"
              ? "Waiting for equipment"
              : stage === "verification"
                ? "Verification in progress"
                : paused
                  ? "Equipment reports a pause"
                  : "Equipment issue under review";
  const next =
    detail?.step === "calibration"
      ? "Waiting for fresh calibration measurements from the equipment."
      : detail && held && !["access", "restart", "reconcile"].includes(stage)
        ? cameraSteps[detail.step] +
          ". " +
          (detail.step === "visit"
            ? "Confirm entry and escort requirements with the site before travelling."
            : "Record the result in Station under the site’s procedures.")
        : siteNext[stage];
  return (
    <section className="camera-card" aria-label={name} data-tone={stale ? "waiting" : held ? "hold" : "quiet"}>
      <div className="camera-top">
        <div className="camera-caption">
          <Icon size={18} aria-hidden />
          {name}
        </div>
        <span>
          {stale
            ? "Last report · " + time(p.at)
            : held && p.opened
              ? "Opened " + time(p.opened)
              : "Updated " + time(p.at)}
        </span>
      </div>
      <div>
        <h2>
          <span className="sr-only">{name}: </span>
          {title}
        </h2>
        {stale ? (
          <p>
            Check the connection and confirm equipment status locally.
            {held ? " The last report showed a hold." : ""}
          </p>
        ) : (
          <>
            {detail && !!detail.causes.length && (
              <p className="camera-cause">
                {stage !== "response" && "Reported issue · "}
                {detail.views.length > 0 && detail.views.map((v) => viewNames[v] + " camera").join(", ") + " · "}
                {detail.causes.map((c) => cameraCauses[c]).join(" · ")}
              </p>
            )}
            {held && (
              <p className="camera-next">
                <strong>{stage === "access" && !detail ? "Site action" : "Next step"}</strong> {next}
              </p>
            )}
          </>
        )}
      </div>
      {held && !stale && (
        <>
          <ol className="camera-steps" aria-label="Recovery progress">
            {path.map((label, i) => (
              <li
                key={label}
                aria-current={progress[stage] === i ? "step" : undefined}
                data-past={i < progress[stage]}
              >
                {label}
              </li>
            ))}
          </ol>
          <div className="camera-facts">
            {p.confirmed !== null && (
              <div>
                <strong>{p.confirmed.toLocaleString()}</strong> accepted before hold
              </div>
            )}
            <div>
              <strong>On hold</strong> affected shift reports
            </div>
            <div>
              <strong>Per agreement</strong> downtime charges
            </div>
          </div>
        </>
      )}
      <div className="camera-bottom">
        {change && (
          <FleetAlerts name={name} enabled={enabled} busy={busy} change={change}>
            Get incident, access and recovery updates at your Fleet sign-in address. Email may be delayed. Keep
            your local alarm plan in place.
          </FleetAlerts>
        )}
        <span>{detail ? "Operator view" : "Site view"}</span>
      </div>
    </section>
  );
}
