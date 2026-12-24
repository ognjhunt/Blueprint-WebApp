import { Router } from "express";
import { z } from "zod";
import { requireExecutionRole } from "../middleware/requireAdminRole";
import { DAY, parseWindow } from "../../client/src/lib/reportWindow";
import { billSchema, entrySchema, readAdEntries, readBills, readUsage, saveAdEntry, saveBill } from "../utils/campaignCosts";
import { readMeasurementRange, readMeasurementWindow } from "../utils/measurement";
import { readFacilities } from "../utils/facilityAttribution";
import { buildMeasurementReport } from "../utils/measurementReport";

import { STAFF_QA_COOKIE, STAFF_QA_LIFETIME, staffQaCookie } from "../utils/staffQa";

export const adminMeasurementRouter = Router();

const input = z.strictObject({ from: z.string(), until: z.string(), zone: z.enum(["UTC", "America/Chicago"]) });
const badRange = { error: "Choose a completed range in the last 30 days. Use UTC for ambiguous clock changes." };

adminMeasurementRouter.post("/qa", requireExecutionRole, (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!user?.email_verified || user.localRouteProof) return res.sendStatus(403);
  const input = z.strictObject({ enabled: z.boolean() }).safeParse(req.body);
  if (!input.success) return res.sendStatus(400);
  const options = { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" };
  if (!input.data.enabled) {
    res.clearCookie(STAFF_QA_COOKIE, options);
    return res.json({ ok: true, enabled: false, until: null });
  }
  const until = Date.now() + STAFF_QA_LIFETIME;
  try {
    res.cookie(STAFF_QA_COOKIE, staffQaCookie(until), { ...options, expires: new Date(until) });
    return res.json({ ok: true, enabled: true, until });
  } catch { return res.status(503).json({ error: "Staff QA unavailable." }); }
});

adminMeasurementRouter.post("/costs", requireExecutionRole, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!user?.email_verified || user.localRouteProof) return res.sendStatus(403);
  const parsed = z.strictObject({ range: input, entry: entrySchema }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the ad results." });
  const range = parseWindow(parsed.data.range, Date.now());
  if (!range) return res.status(400).json(badRange);
  try {
    const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
    if (!dbAdmin) throw new Error();
    const saved = await saveAdEntry(dbAdmin, range, parsed.data.entry);
    return saved ? res.json({ ok: true }) : res.status(409).json({ error: "Entry changed. Reload before saving." });
  } catch { return res.status(503).json({ error: "Could not save ad results." }); }
});

adminMeasurementRouter.post("/bills", requireExecutionRole, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = res.locals.firebaseUser;
  if (!user?.email_verified || user.localRouteProof) return res.sendStatus(403);
  const parsed = z.strictObject({ bill: billSchema }).safeParse(req.body);
  if (!parsed.success || parsed.data.bill.month > new Date().toISOString().slice(0, 7)) return res.status(400).json({ error: "Check the month and amounts." });
  try {
    const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
    if (!dbAdmin) throw new Error();
    return await saveBill(dbAdmin, parsed.data.bill) ? res.json({ ok: true }) : res.status(409).json({ error: "Bills changed. Reload before saving." });
  } catch { return res.status(503).json({ error: "Could not save the bills." }); }
});

adminMeasurementRouter.get("/", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  if (req.query.from !== undefined) {
    const parsed = input.safeParse(req.query);
    const now = Date.now();
    const range = parsed.success && parseWindow(parsed.data, now);
    if (!range) return res.status(400).json(badRange);
    try {
      const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
      const [window, costs, usage, bills] = await Promise.all([
        readMeasurementRange(range.start, range.end),
        dbAdmin ? readAdEntries(dbAdmin, range).catch(() => null) : null,
        dbAdmin ? readUsage(dbAdmin, range).catch(() => null) : null,
        dbAdmin ? readBills(dbAdmin, range).catch(() => null) : null,
      ]);
      const facilities = dbAdmin ? await readFacilities(dbAdmin, window, range, now).catch(() => null) : null;
      return res.json({ ...buildMeasurementReport({ ...window, range, days: 1, now, results: costs?.entries }), costs, usage, bills, facilities });
    } catch { return res.status(503).json({ error: "Website measurement is unavailable. Try again." }); }
  }
  const days = req.query.days ?? "7";
  if (Object.keys(req.query).some(key => key !== "days") || (days !== "1" && days !== "7" && days !== "30")) {
    return res.status(400).json({ error: "Choose 1, 7 or 30 days." });
  }
  try {
    const now = Date.now();
    const windowDays = days === "1" ? 1 : days === "7" ? 7 : 30;
    const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
    // The same days as the visits: whole UTC days, up to now.
    const span = { start: (Math.floor(now / DAY) - windowDays + 1) * DAY, end: now };
    const [window, usage, bills] = await Promise.all([
      readMeasurementWindow(windowDays, now),
      dbAdmin ? readUsage(dbAdmin, span, false).catch(() => null) : null,
      dbAdmin ? readBills(dbAdmin, span).catch(() => null) : null,
    ]);
    return res.json({ ...buildMeasurementReport({ ...window, days: windowDays, now }), usage, bills });
  } catch {
    return res.status(503).json({ error: "Website measurement is unavailable. Try again." });
  }
});
