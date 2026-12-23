import { timingSafeEqual } from "node:crypto";
import type { Request } from "express";
import { dailyCapSubjectKey } from "./dailyCapSubjectKey";

export const STAFF_QA_COOKIE = "fs_staff_qa";
export const STAFF_QA_LIFETIME = 30 * 60_000;

// A signed deadline marks this browser as staff QA. It contains no staff or visitor identifier.
export function staffQaCookie(until: number) {
  return until + "." + dailyCapSubjectKey("staff_measurement_qa", String(until));
}

export function isStaffQa(req: Request, now = Date.now()): boolean {
  const raw = /(?:^|;\s*)fs_staff_qa=(\d{13}\.[a-f0-9]{40})(?:;|$)/.exec(req.get("cookie") ?? "")?.[1];
  if (!raw) return false;
  const until = Number(raw.split(".")[0]);
  if (until <= now || until > now + STAFF_QA_LIFETIME) return false;
  try { return timingSafeEqual(Buffer.from(raw), Buffer.from(staffQaCookie(until))); }
  catch { return false; }
}
