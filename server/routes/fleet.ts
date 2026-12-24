import { createHash, randomBytes, randomUUID } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { fleetReport, shiftReport, type FleetReport } from "../../client/src/lib/fleet";
import { cameraReport } from "../../client/src/lib/fleetCamera";
import { watchReport } from "../../client/src/lib/stationWatch";
import { fleetCameraView, saveCamera } from "../utils/fleetCamera";
import { lastHeard, saveWatch, watchView } from "../utils/fleetWatch";
import { alertsEnded, STATIONS, type Station } from "../utils/fleetNotices";
import { STATION_SILENT_DUE_FIELD } from "../utils/dueSweep";
import { POSTER_LISTS_COLLECTION, verifyPosterJobsToken } from "../utils/posterJobsToken";

import { posterEmailKey } from "../utils/sitePoster";
import { JOB_KEYS, pressShift } from "../utils/deploymentShifts";

const router = Router();
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const collection = STATIONS;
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
router.post(["/pair","/job-pair"], rateLimit({ windowMs: 60_000, limit: 20 }), async (req, res) => {
  const code = /^Bearer ([0-9A-F]{16})$/.exec(req.get("Authorization") ?? "")?.[1];
  if (!code) return res.sendStatus(401);
  if (!db) return res.sendStatus(503);
  try {
    const table = req.path === "/job-pair" ? JOB_KEYS : collection;
    const matches = await db.collection(table).where("pairHash", "==", hash(code)).limit(1).get();
    if (matches.empty) return res.sendStatus(401);
    const ref = db.collection(table).doc(matches.docs[0].id);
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

// Read-only monitoring. A job token or an emailed link cannot post to this endpoint.
router.post("/camera", rateLimit({windowMs:60_000,limit:300}), async (req,res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token) return res.sendStatus(401);
  const p = cameraReport.safeParse(req.body);
  if (!p.success || Date.now()-p.data.at > 180000 || p.data.at>Date.now()+30000) return res.sendStatus(400);
  try { return res.sendStatus(await saveCamera(token[1],hash(token[2]),p.data)); }
  catch { return res.sendStatus(503); }
});

// Any trouble at the station, about once a minute. The same token, the same clock limits and the same answers as /camera.
router.post("/watch", rateLimit({windowMs:60_000,limit:300}), async (req,res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token) return res.sendStatus(401);
  const p = watchReport.safeParse(req.body);
  if (!p.success || Date.now()-p.data.at > 180000 || p.data.at>Date.now()+30000) return res.sendStatus(400);
  try { return res.sendStatus(await saveWatch(token[1],hash(token[2]),p.data)); }
  catch { return res.sendStatus(503); }
});

// Closed, reconciled shifts only. Never accept a price, payee, permission change or decision from a device.
router.post("/submit", rateLimit({windowMs:60000,limit:100}), async (req,res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token || !db) return res.sendStatus(401);
  const r = shiftReport.safeParse(req.body);
  if (!r.success) return res.sendStatus(400);
  const {coverage:c, operations, pending, minutes, day} = r.data;
  if (!c?.assigned || c.missing || c.unresolved || c.unexpected || pending || minutes > 1440) return res.sendStatus(400);
  try {
    const id = token[1], secretHash = hash(token[2]);
    const key = (await db.collection(JOB_KEYS).doc(id).get()).data();
    if (!key || key.secretHash !== secretHash) return res.sendStatus(401);
    const result = await pressShift({requestId:key.requestId, companyId:key.companyId, side:"company"},
      {action:"report", termsVersion:key.termsVersion, revision:0, date:day, shift:key.shift,
        facts:{minutes, accepted:c.accepted, rejects:c.rejected, proof:"both_records",
          ...(operations ? {interventions:operations.intervention, downtimeMinutes:Math.floor(operations.seconds/60)}:{})}},
      undefined, {id, secretHash});
    return res.sendStatus(result.ok ? 204 : 409);
  } catch { return res.sendStatus(503); }
});

const heartbeat = z.object({
  state: z.enum(["running", "idle", "fault", "calibration", "unknown"]),
  current: fleetReport.nullable(),
}).strict();

// A station can replace only its own summaries. Its secret never opens the owner's view.
router.post(["/shifts", "/live"], async (req, res) => {
  const token = /^Bearer ([a-f0-9]{64})\.([A-Za-z0-9_-]{43})$/.exec(req.get("Authorization") ?? "");
  if (!token) return res.sendStatus(401);
  const parsed = (req.path === "/live" ? heartbeat : fleetReport).safeParse(req.body);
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

// What a connected station last said about trouble. A viewer gets the site's reduced version.
function present(data: Station, key: string, access: object | undefined, site: boolean) {
  const { secretHash, camera, watch, watchMail, subscribers } = data;
  if (!secretHash || !(camera || watch)) return {};
  const quiet = !!watchMail?.quiet && lastHeard(data) < watchMail.quiet, on = subscribers?.[key];
  return { ...(camera ? {camera:fleetCameraView(camera,site)} : {}), ...(watch ? {watch:watchView(watch,site,quiet)} : {}),
    alerts:!!on && !alertsEnded(access,on.since) };
}

// The same private email link as Your jobs. Never accept a site ID from the browser.
router.post("/stations", async (req, res) => {
  try {
    const owner = await verifyPosterJobsToken((req.get("Authorization") ?? "").replace(/^Bearer /, ""));
    if (!owner || !db) return res.sendStatus(403);
    const stations = db.collection(collection);
    const { posterKey } = owner;
    if (req.body?.action === "alerts") {
      const input = z.object({ action:z.literal("alerts"), id:z.string().regex(/^[a-f0-9]{64}$/),
        email:z.string().trim().email().max(254).optional(), enabled:z.boolean() }).strict().safeParse(req.body);
      if (!input.success) return res.sendStatus(400);
      const {id,email,enabled}=input.data;
      if (enabled && (!email || posterEmailKey(email)!==posterKey)) return res.sendStatus(403);
      const ref=stations.doc(id), grant=db.collection("fleetMembers").doc(hash(id+":"+posterKey));
      const status=await db.runTransaction(async tx=>{
        const current=(await tx.get(ref)).data();
        if (!current?.secretHash || !(current.camera || current.watch)) return 403;
        let role="owner";
        if (current.posterKey!==posterKey) {
          const access=(await tx.get(grant)).data();
          if (access?.posterKey!==current.posterKey || access?.member!==posterKey ||
            !["technician","viewer"].includes(access.role)) return 403;
          role=access.role;
        }
        const subscribers={...current.subscribers};
        if (enabled) {
          if (!subscribers[posterKey] && Object.keys(subscribers).length>=40) return 409;
          const access=(await tx.get(db!.collection(POSTER_LISTS_COLLECTION).doc(posterKey))).data();
          if (subscribers[posterKey] && !alertsEnded(access,subscribers[posterKey].since)) return 204;
          subscribers[posterKey]={version:randomUUID(), email:email!.toLowerCase(), role, since:Date.now()};
        } else delete subscribers[posterKey];
        tx.set(ref,{...current,subscribers});
        return 204;
      });
      return res.sendStatus(status);
    }
    // Grants belong to a station. Only its owner can grant/revoke. Members use their own email link.
    if (req.body?.action === "access") {
      const input = z.object({action:z.literal("access"), id:z.string().regex(/^[a-f0-9]{64}$/),
        email:z.string().email().max(254), role:z.enum(["viewer","technician","remove"])}).strict().safeParse(req.body);
      if (!input.success) return res.sendStatus(400);
      const {id, email, role} = input.data;
      const member = posterEmailKey(email);
      if (!member || member === posterKey) return res.sendStatus(400);
      const ref = stations.doc(id), grant = db.collection("fleetMembers").doc(hash(id + ":" + member));
      const ok = await db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data();
        if (current?.posterKey !== posterKey) return false;
        if (current.subscribers?.[member] && current.subscribers[member].role !== role) {
          const subscribers={...current.subscribers};
          delete subscribers[member];
          tx.set(ref,{...current,subscribers});
        }
        if (current.codeFor === member && role !== "technician") tx.update(ref,{pairHash:null,expires:null,codeFor:null});
        if (role === "remove") tx.delete(grant);
        else tx.set(grant, {id, member, role, posterKey, email:email.trim().toLowerCase()});
        return true;
      });
      return res.sendStatus(ok ? 204 : 403);
    }
    if (req.body?.action === "list") {
      const result = await stations.where("posterKey", "==", posterKey).get();
      const members = db.collection("fleetMembers");
      const [mine, granted, access] = await Promise.all([members.where("posterKey","==",posterKey).get(),
        members.where("member","==",posterKey).get(), db.collection(POSTER_LISTS_COLLECTION).doc(posterKey).get()]);
      const shared = await Promise.all(granted.docs.map(async grant => {
        const {id, role, posterKey:ownerKey} = grant.data();
        const data = (await stations.doc(id).get()).data();
        if (!data || data.posterKey !== ownerKey) return null;
        const {name, reports, secretHash, live, received, expires} = data;
        return {...present(data,posterKey,access.data(),role!=="technician"), id, name, reports, role, connected:Boolean(secretHash), live:live??null, received:received??null, pairing:expires>Date.now()};
      }));
      return res.json({ now: Date.now() / 1000, members:mine.docs.map(doc => {
        const {id,email,role}=doc.data(); return {id,email,role};
      }), stations: [...shared.filter(Boolean), ...result.docs.map(doc => {
        const { name, reports, secretHash, live, received, expires } = doc.data();
        return { ...present(doc.data(),posterKey,access.data(),false), id: doc.id, name, reports, connected: Boolean(secretHash), live: live ?? null, received: received ?? null, pairing: expires > Date.now() };
      })] });
    }
    if (req.body?.action === "repair") {
      const id = req.body.id;
      if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) return res.sendStatus(400);
      const ref = stations.doc(id), grant = db.collection("fleetMembers").doc(hash(id + ":" + posterKey));
      const code = randomBytes(8).toString("hex").toUpperCase();
      const refused = await db.runTransaction(async tx => {
        const current = (await tx.get(ref)).data(), allowed = (await tx.get(grant)).data();
        if (!current || allowed?.role !== "technician" || current.posterKey !== allowed.posterKey) return 403;
        // Allowed, but someone connected it first: not the same answer as a refusal.
        if (current.secretHash) return 409;
        tx.update(ref,{codeFor:posterKey,pairHash:hash(code), expires:Date.now()+600000});
        return null;
      });
      return refused ? res.sendStatus(refused) : res.json({code});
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
      tx.update(ref, { secretHash: null, pairHash: null, expires: null, live: null, received: null, camera:null, subscribers:null, alertGroup:null, alertEvent:null,
        watch:null, watchMail:null, [STATION_SILENT_DUE_FIELD]:null });
      return true;
    });
    return res.sendStatus(removed ? 204 : 404);
  } catch { return res.status(503).json(failure); }
});

export default router;
