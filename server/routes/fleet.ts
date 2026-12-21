import { createHash, randomBytes } from "node:crypto";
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
  z.object({ action: z.literal("add"), name: z.string().trim().min(1).max(80) }).strict(),
  z.object({ action: z.literal("disconnect"), id: z.string().regex(/^[a-f0-9]{64}$/) }).strict(),
]);

router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");
  next();
});

// A station can replace only its own summaries. Its secret never opens the owner's view.
router.post("/shifts", async (req, res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token) return res.sendStatus(401);
  const parsed = shiftReport.safeParse(req.body);
  if (!parsed.success) return res.sendStatus(400);
  if (!db) return res.sendStatus(503);
  try {
    const ref = db.collection(collection).doc(token[1]);
    const report = parsed.data;
    const key = (r: FleetReport) => r.day + r.hours;
    const ok = await db.runTransaction(async tx => {
      const station = (await tx.get(ref)).data();
      if (!station || station.secretHash !== hash(token[2])) return false;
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
      return res.json({ stations: result.docs.map(doc => {
        const { name, reports, secretHash } = doc.data();
        return { id: doc.id, name, reports, connected: Boolean(secretHash) };
      }) });
    }
    const parsed = action.safeParse(req.body);
    if (!parsed.success) return res.sendStatus(400);
    const data = parsed.data;
    if (data.action === "add") {
      const id = hash(posterKey + "\n" + data.name.toLowerCase());
      const secret = randomBytes(32).toString("base64url");
      const ref = stations.doc(id);
      const added = await db.runTransaction(async tx => {
        const existing = (await tx.get(ref)).data();
        if (existing && (existing.posterKey !== posterKey || existing.secretHash)) return false;
        tx.set(ref, { posterKey, name: data.name, reports: existing?.reports ?? [], secretHash: hash(secret) });
        return true;
      });
      if (!added) return res.sendStatus(409);
      return res.json({ token: id + "." + secret });
    }
    const ref = stations.doc(data.id);
    const removed = await db.runTransaction(async tx => {
      if ((await tx.get(ref)).data()?.posterKey !== posterKey) return false;
      tx.update(ref, { secretHash: null });
      return true;
    });
    return res.sendStatus(removed ? 204 : 404);
  } catch { return res.status(503).json(failure); }
});

export default router;
