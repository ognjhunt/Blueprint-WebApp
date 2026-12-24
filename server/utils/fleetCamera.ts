import { createHash, randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { cameraStage, cameraCauses, type CameraReport, type CameraView } from "../../client/src/lib/fleetCamera";
import { posterEmailKey } from "./sitePoster";
import { POSTER_LISTS_COLLECTION } from "./posterJobsToken";
import { appOrigin } from "./appOrigin";
import type { OutboxEntry } from "./captureOutbox";

export const STATIONS = "siteFleetStations";
type Recipient = { email: string; version: string; role: "viewer" | "technician" | "owner"; since: number };
type Notice = "incident" | "access" | "review" | "complete";
type Station = {
  posterKey?: string;
  secretHash?: string;
  camera?: CameraReport;
  alertGroup?: string;
  alertEvent?: Notice;
  subscribers?: Record<string, Recipient>;
};

export function fleetCameraFields(data: Station, key: string, site: boolean) {
  const p = data.camera;
  if (!data.secretHash || !p) return {};
  const { at, observed, opened, state, confirmed, step, causes, views, attempt } = p;
  const camera: CameraView = { at, observed, opened, state, confirmed, stage: cameraStage(step) };
  if (!site) camera.detail = { step, causes, views, attempt };
  return { camera, alerts: !!data.subscribers?.[key] };
}

function change(prev: CameraReport | undefined, next: CameraReport): Notice | undefined {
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

function message(event: Notice, p: CameraReport, site: boolean) {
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
  return {
    subject,
    body: [
      detail,
      "Incident opened " + opened + ".",
      "Sign in to Fleet:\n" + appOrigin() + "/sign-in?fleet=1",
      "Manage equipment emails under Alerts in Fleet. Use your local emergency procedures for urgent hazards.",
    ].join("\n\n"),
  };
}

// The state and every delivery intent commit together. Device retries see the new state.
export async function saveCamera(id: string, secretHash: string, p: CameraReport) {
  if (!db) return 503;
  const store = db;
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  return store.runTransaction(async (tx) => {
    const ref = store.collection(STATIONS).doc(id);
    const station = (await tx.get(ref)).data() as Station | undefined;
    if (station?.secretHash !== secretHash) return 401;
    const prev = station.camera;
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
    const group = randomUUID();
    tx.update(ref, { camera: p, alertGroup: group, alertEvent: event });
    for (const recipient of Object.values(station.subscribers ?? {})) {
      const { version, email, role } = recipient;
      const entry = buildOutboxEntry({
        idempotencyKey: "fleet:" + group + ":" + version,
        requestId: "fleet-" + id,
        kind: "fleet_camera",
        to: email,
        ...message(event, p, role === "viewer"),
      });
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(entry.idempotencyKey), entry);
    }
    return 204;
  });
}

// Revocations, reconnections, new incidents and opt-outs supersede unsent alerts.
export async function fleetNoticeCurrent(entry: OutboxEntry, tx: FirebaseFirestore.Transaction) {
  if (entry.kind !== "fleet_camera") return true;
  const id = /^fleet-([a-f0-9]{64})$/.exec(entry.requestId)?.[1];
  const key = posterEmailKey(entry.to);
  if (!db || !id || !key) return false;
  const station = (await tx.get(db.collection(STATIONS).doc(id))).data() as Station | undefined;
  const sub = station?.subscribers?.[key];
  if (
    !station?.secretHash ||
    !sub ||
    sub.email !== entry.to ||
    !station.camera ||
    Date.now() - station.camera.at > 900000 ||
    entry.idempotencyKey !== "fleet:" + station.alertGroup + ":" + sub.version ||
    (station.alertEvent === "access" && station.camera.step !== "access")
  )
    return false;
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
  const access = (await tx.get(db.collection(POSTER_LISTS_COLLECTION).doc(key))).data();
  const revoked = Date.parse(String(access?.revokedBeforeIso ?? ""));
  return !Number.isFinite(revoked) || sub.since > revoked;
}
