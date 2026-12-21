import { createHash, randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { shiftReport, type FleetReport } from "../../client/src/lib/fleet";
import { verifyPosterJobsToken } from "../utils/posterJobsToken";

const router = Router();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const collection = "siteFleetStations";
const failure = { error: "Fleet unavailable. Try again shortly." };
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("add"), name: z.string().trim().min(1).max(160) }).strict(),
  z.object({ action: z.literal("disconnect"), id: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
]);

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
});

// Pair once. A browser gets a ten-minute code, only the station receives the upload credential.
router.post("/pair", rateLimit({ windowMs: 60_000, limit: 20 }), async (req, res) => {
  const code = /^Bearer ([0-9A-F]{16})$/.exec(req.get("Authorization") ?? "")?.[1];
  if (!code) return res.sendStatus(401);
  if (!db) return res.sendStatus(503);
  try {
    const matches = await db.collection(collection).where("pairHash", "==", hash(code)).limit(1).get();
    if (matches.empty) return res.sendStatus(401);
    const ref = db.collection(collection).doc(matches.docs[0].id);
    const secret = randomBytes(32).toString("base64url");
    const paired = await db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (!current || current.pairHash !== hash(code) || !(current.expires > Date.now())) return false;
      tx.update(ref, { secretHash: hash(secret), pairHash: null, expires: null });
      return true;
    });
    if (!paired) return res.sendStatus(401);
    return res.json({ token: ref.id + "." + secret });
  } catch { return res.sendStatus(503); }
});

const heartbeat = z.object({
  state: z.enum(["running", "idle", "fault", "calibration", "unknown"]),
  current: shiftReport.nullable(),
}).strict();

// A station can replace only its own summaries. Its secret never opens the owner's view.
router.post(["/shifts", "/live"], async (req, res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token) return res.sendStatus(401);
  const parsed = (req.path === "/live" ? heartbeat : shiftReport).safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  if (!db) return res.sendStatus(503);
  try {
    const ref = db.collection(collection).doc(token[1]);
    const report = parsed.data;
    const key = (r: FleetReport) => r.day + r.hours;
    const ok = await db.runTransaction(async tx => {
      const station = (await tx.get(ref)).data();
      if (!station || station.secretHash !== hash(token[2])) return false;
      if ("state" in report) {
        tx.update(ref, { live: report, received: Date.now() / 1000 });
        return true;
      }
      const previous: FleetReport[] = station.reports;
      const reports = [report, ...previous.filter(r => key(r) !== key(report))]
        .sort((a, b) => key(b).localeCompare(key(a))).slice(0, 30);
      if (JSON.stringify(previous) !== JSON.stringify(reports)) tx.update(ref, { reports });
      return true;
    });
    return res.sendStatus(ok ? 204 : 401);
  } catch { return res.sendStatus(503); }
});

// The same private email link as Your jobs. Never accept a site ID from the browser.
router.post("/stations", async (req, res) => {
  try {
    const owner = await verifyPosterJobsToken((req.get("Authorization") ?? "").replace(/^Bearer /, ""));
    if (!owner || !db) return res.sendStatus(403);
    const stations = db.collection(collection);
    const { posterKey } = owner;
    if (req.body?.action === "list") {
      const result = await stations.where("posterKey", "==", posterKey).get();
      return res.json({ now: Date.now() / 1000, stations: result.docs.map(doc => {
        const { name, reports, secretHash, live, received, expires } = doc.data();
        return { id: doc.id, name, reports, connected: Boolean(secretHash), live: live ?? null, received: received ?? null, pairing: expires > Date.now() };
      }) });
    }
    const parsed = action.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const data = parsed.data;
    if (data.action === "add") {
      const id = hash(posterKey + "\n" + data.name.toLowerCase());
      const code = randomBytes(8).toString("hex").toUpperCase();
      const ref = stations.doc(id);
      const added = await db.runTransaction(async tx => {
        const existing = (await tx.get(ref)).data();
        if (existing && (existing.posterKey !== posterKey || existing.secretHash)) return false;
        tx.set(ref, { posterKey, name: data.name, reports: existing?.reports ?? [], secretHash: null, pairHash: hash(code), expires: Date.now() + 600_000 });
        return true;
      });
      if (!added) return res.sendStatus(409);
      return res.json({ code });
    }
    const ref = stations.doc(data.id);
    const removed = await db.runTransaction(async tx => {
      if ((await tx.get(ref)).data()?.posterKey !== posterKey) return false;
      tx.update(ref, { secretHash: null, pairHash: null, expires: null, live: null, received: null });
      return true;
    });
    return res.sendStatus(removed ? 204 : 404);
  } catch { return res.status(503).json(failure); }
});

export default router;
