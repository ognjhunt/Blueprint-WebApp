import { createHmac, randomBytes } from "node:crypto";
import { Router, json, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { ingestMeasurement } from "../utils/measurement";

export const measurementRouter = Router();

// Short-lived per-process rate buckets never contain an IP address or enter measurement storage.
const rateKey = randomBytes(32);
// Room for one flush of twenty events.
const parseMeasurement = json({ limit: "16kb", inflate: false });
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
