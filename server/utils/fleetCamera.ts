import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { cameraStage, cameraCauses, type CameraReport, type CameraView } from "../../client/src/lib/fleetCamera";
import { fleetEmail, queueNotices, STATIONS, type CameraNotice, type Station } from "./fleetNotices";

export function fleetCameraView(p: CameraReport, site: boolean) {
  const { at, observed, opened, state, confirmed, step, causes, views, attempt } = p;
  const camera: CameraView = { at, observed, opened, state, confirmed, stage: cameraStage(step) };
  if (!site) camera.detail = { step, causes, views, attempt };
  return camera;
}

function change(prev: CameraReport | undefined, next: CameraReport): CameraNotice | undefined {
  const stage = cameraStage(next.step);
  if (stage === "pending") return;
  const fresh = prev?.opened !== next.opened;
  if (stage === "clear") return next.opened && prev && (fresh || prev.step !== "clear") ? "complete" : undefined;
  if (stage === "reconcile") return fresh || prev?.step !== next.step ? "review" : undefined;
  if (stage === "access" && (fresh || prev?.step !== next.step || prev?.attempt !== next.attempt)) return "access";
  if (
    fresh ||
    prev?.attempt !== next.attempt ||
    !prev?.causes.length ||
    next.causes.some((c) => !prev.causes.includes(c))
  )
    return "incident";
}

function message(event: CameraNotice, p: CameraReport, site: boolean) {
  const opened = new Date(p.opened!).toUTCString();
  const subject = {
    incident: site ? "Equipment issue under review" : "Urgent · Check your station",
    access: site ? "Site access requested" : "Site access pending",
    review: "Affected orders need review",
    complete: "Station review complete",
  }[event];
  const detail = {
    incident: site
      ? "Affected work is held for review. Check with your operator for timing."
      : (p.views.length ? "Camera view affected · " + p.views.join(", ") + ". " : "") +
        p.causes.map((c) => cameraCauses[c]).join(". ") +
        ". Follow the site response plan. Confirm access before travelling.",
    access: site
      ? "Coordinate entry and any required escort with the operator. Record permission at the station."
      : "Wait for the facility to confirm entry and escort arrangements before visiting.",
    review: "The equipment reported running after authorization. Affected orders are still held for review.",
    complete: "The station recorded completion of the review. Check Fleet for the latest equipment status.",
  }[event];
  return fleetEmail(subject, [detail, "Incident opened " + opened + "."]);
}

// The state and every delivery intent commit together. Device retries see the new state.
export async function saveCamera(id: string, secretHash: string, p: CameraReport) {
  if (!db) return 503;
  const ref = db.collection(STATIONS).doc(id);
  return db.runTransaction(async (tx) => {
    const station = (await tx.get(ref)).data() as Station | undefined;
    if (station?.secretHash !== secretHash) return 401;
    const prev = station.camera ?? undefined;
    if (prev && p.at <= prev.at) return 204;
    if (prev?.opened) {
      if (!p.opened || p.opened < prev.opened) return 409;
      if (p.opened === prev.opened) {
        if (prev.step === "clear" && p.step !== "clear") return 409;
        if (prev.step === "reconcile" && !["reconcile", "clear"].includes(p.step)) return 409;
        if (
          prev.causes.length &&
          !p.causes.length &&
          (!p.observed || p.observed <= p.opened || p.step === "pending")
        )
          return 409;
        if (p.causes.length && p.attempt < prev.attempt) return 409;
      }
    }
    const event = change(prev, p);
    if (!event) {
      tx.update(ref, { camera: p });
      return 204;
    }
    const group = await queueNotices(tx, id, station, "fleet_camera", (site) => message(event, p, site));
    tx.update(ref, { camera: p, alertGroup: group, alertEvent: event });
    return 204;
  });
}
