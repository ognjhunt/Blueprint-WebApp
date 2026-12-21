import { createHmac, randomBytes } from "node:crypto";
import { Router, json, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { ingestMeasurement, readMeasurementWindow } from "../utils/measurement";
import { buildMeasurementReport } from "../utils/measurementReport";

export const measurementRouter = Router();
export const adminMeasurementRouter = Router();

// Short-lived per-process rate buckets never contain an IP address or enter measurement storage.
const rateKey = randomBytes(32);
const parseMeasurement = json({ limit: "2kb", inflate: false });
export const measurementRequestGuard: RequestHandler[] = [
  rateLimit({
    windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false,
    keyGenerator: req => createHmac("sha256", rateKey).update(clientIpRateLimitKey(req)).digest("hex"),
  }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!req.is("application/json") || Object.keys(req.query).length) return res.sendStatus(400);
    // body-parser errors can contain the submitted bytes. Never pass them to generic logging.
    parseMeasurement(req, res, error => error ? res.sendStatus(error.status === 413 ? 413 : 400) : next());
  },
];

measurementRouter.post("/", async (req, res) => {
  try {
    const result = await ingestMeasurement(req);
    return res.sendStatus(result === "invalid" ? 400 : 204);
  } catch {
    return res.sendStatus(503);
  }
});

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
