import { createHmac, randomBytes } from "node:crypto";
import { Router, json, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { clientIpRateLimitKey } from "../utils/clientIp";
import { recordLinkStep } from "../utils/linkActivity";

export const linkActivityRouter = Router();

// Short-lived per-process rate buckets never contain an IP address.
const rateKey = randomBytes(32);
const parseStep = json({ limit: "1kb", inflate: false });
export const linkActivityRequestGuard: RequestHandler[] = [
  rateLimit({
    windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
    keyGenerator: req => createHmac("sha256", rateKey).update(clientIpRateLimitKey(req)).digest("hex"),
  }),
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!req.is("application/json") || Object.keys(req.query).length) return res.sendStatus(400);
    // body-parser errors can contain the submitted bytes, here a private link. Never pass them to generic logging.
    parseStep(req, res, error => error ? res.sendStatus(error.status === 413 ? 413 : 400) : next());
  },
];

// The same answer whether or not the link exists.
linkActivityRouter.post("/", async (req, res) => {
  try {
    const result = await recordLinkStep(req);
    return res.sendStatus(result === "invalid" ? 400 : 204);
  } catch {
    return res.sendStatus(503);
  }
});
