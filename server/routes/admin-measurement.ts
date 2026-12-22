import { Router } from "express";
import { readMeasurementWindow } from "../utils/measurement";
import { buildMeasurementReport } from "../utils/measurementReport";

export const adminMeasurementRouter = Router();

adminMeasurementRouter.get("/", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const days = req.query.days ?? "7";
  if (Object.keys(req.query).some(key => key !== "days") || (days !== "1" && days !== "7" && days !== "30")) {
    return res.status(400).json({ error: "Choose 1, 7 or 30 days." });
  }
  try {
    const now = Date.now();
    const windowDays = days === "1" ? 1 : days === "7" ? 7 : 30;
    const window = await readMeasurementWindow(windowDays, now);
    return res.json(buildMeasurementReport({ ...window, days: windowDays, now }));
  } catch {
    return res.status(503).json({ error: "Website measurement is unavailable. Try again." });
  }
});
