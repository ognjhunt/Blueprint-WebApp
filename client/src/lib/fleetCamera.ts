import { z } from "zod";

export const cameraSteps = {
  visit: "Arrange an on-site visit",
  assess: "Assess the fault",
  access: "Wait for site access",
  fixed: "Record the repair",
  observe: "Collect fresh camera views",
  inspection: "Complete a qualified inspection",
  assessment: "Reassess the workstation",
  configuration: "Check equipment settings",
  calibration: "Verify new calibration measurements",
  visibility: "Check visibility",
  continuity: "Check recording continuity",
  safety: "Complete local safety checks",
  regression: "Validate the new policy",
  pilot: "Repeat deployment testing",
  test: "Complete a controlled test",
  quality: "Verify output quality",
  acceptance: "Renew site acceptance",
  authorize: "Obtain local restart authorization",
  running: "Wait for equipment confirmation",
  reconcile: "Review affected orders",
  pending: "Collect the first readings",
  clear: "Camera review complete",
};
export const cameraCauses = {
  configuration: "Configuration changed",
  connection: "Missing or unreliable readings",
  obstruction: "View impaired",
  alignment: "Alignment outside limits",
  calibration: "Calibration check failed",
  replacement: "Camera changed",
  equipment: "Equipment needs inspection",
  collision: "Check for a collision",
  policy: "Software or policy changed",
  layout: "Workstation changed",
};
const keys = <T extends Record<string, string>>(obj: T) =>
  z.enum(Object.keys(obj) as [keyof T & string, ...(keyof T & string)[]]);
const time = z.number().int().positive().max(8640000000000000);
export const cameraReport = z
  .object({
    at: time,
    opened: time.nullable(),
    observed: time.nullable(),
    state: z.enum(["paused", "testing", "running", "unknown"]),
    step: keys(cameraSteps),
    attempt: z.number().int().min(0).max(1e6),
    confirmed: z.number().int().min(0).max(1e9).nullable(),
    causes: z.array(keys(cameraCauses)).max(10),
    views: z.array(z.enum(["overhead", "wrist", "side"])).max(3),
  })
  .strict()
  .refine((p) => {
    const fault = !["reconcile", "pending", "clear"].includes(p.step);
    return (
      (p.opened ?? 0) <= p.at &&
      (p.observed ?? 0) <= p.at &&
      (p.observed !== null || p.state === "unknown") &&
      new Set(p.causes).size === p.causes.length &&
      new Set(p.views).size === p.views.length &&
      (fault
        ? p.opened !== null && p.causes.length > 0
        : !p.causes.length &&
          !p.views.length &&
          !p.attempt &&
          p.confirmed === null &&
          (p.step === "pending" || (p.observed !== null && (p.step !== "reconcile" || p.opened !== null))))
    );
  });
export type CameraReport = z.infer<typeof cameraReport>;
export function cameraStage(step: CameraReport["step"]) {
  switch (step) {
    case "access":
    case "reconcile":
    case "pending":
    case "clear":
      return step;
    case "visit":
    case "assess":
      return "response";
    case "fixed":
      return "repair";
    case "running":
      return "restart";
    default:
      return "verification";
  }
}
export type CameraView = Pick<CameraReport, "at" | "observed" | "opened" | "state" | "confirmed"> & {
  stage: ReturnType<typeof cameraStage>;
  detail?: Pick<CameraReport, "step" | "causes" | "views" | "attempt">;
};
export function cameraHeld(camera?: Pick<CameraView, "stage"> | null) {
  return !!camera && !["clear", "pending"].includes(camera.stage);
}
