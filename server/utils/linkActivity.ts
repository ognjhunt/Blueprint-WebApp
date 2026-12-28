// The steps of a private outreach link, kept on the link's own record (`privateJobEmailLinks`), and the staff's list of
// them (owner, 2026-12-28). Never in website analytics, a vendor, a URL or a log, and nothing typed is received.
import type { Request } from "express";
import { FieldPath } from "firebase-admin/firestore";
import { z } from "zod";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { LINK_STEPS, linkActivityOn, type LinkRow, type LinkTimes } from "../../client/src/lib/linkActivityContract";
import { jobCheckLifetime, jobLinkCollection, linkDetails, linkKey } from "./jobEmailLinks";
import { internalReason, measurementEnabled, permitsMeasurement } from "./measurement";
import { isStaffNetwork } from "./staffBrowser";
import { isStaffQa } from "./staffQa";
import { originOf } from "./visitOrigin";

const PAGE = 50;
const report = z.strictObject({ link: z.string().regex(/^[a-f0-9]{48}$/), step: z.enum(LINK_STEPS) });
const links = () => {
  if (!dbAdmin) throw new Error("Link storage unavailable");
  return dbAdmin.collection(jobLinkCollection);
};

export async function recordLinkStep(req: Request): Promise<"ignored" | "invalid" | "accepted"> {
  const parsed = report.safeParse(req.body);
  if (!parsed.success) return "invalid";
  // Not for a visitor who turned analytics off, before the policy says so, or for machines. A hosting network can carry
  // a person, so it is kept and marked.
  if (!permitsMeasurement(req) || !linkActivityOn()) return "ignored";
  const origin = originOf(req);
  if (origin && origin !== "cloud_network") return "ignored";
  // Our own visits are kept apart, so staff can test a link and it never counts as the recipient.
  const ours = internalReason(req, isStaffQa(req), await isStaffNetwork(req));
  const { link, step } = parsed.data;
  const ref = links().doc(linkKey(link));
  const now = Date.now();
  await dbAdmin!.runTransaction(async transaction => {
    const data = (await transaction.get(ref)).data();
    // Never creates a record, and never touches an expired one.
    if (!data || !(data.createdAt > now - jobCheckLifetime)) return;
    const times = (kept: LinkTimes) => ({ [step]: kept[step] ?? now, opened: kept.opened ?? now, lastAt: now });
    transaction.update(ref, ours ? { ours: { ...data.ours, ...times(data.ours ?? {}) } } : {
      ...times(data),
      ...(origin ? data.opened ? {} : { cloudOpen: true } : data.cloudOpen ? { cloudOpen: false } : {}),
    });
  });
  return "accepted";
}

type Cursor = { id: string; createdAt: number };

// Staff only (the route checks). Recipients are decrypted here and sealed fields never leave.
export async function listLinks(cursor?: Cursor) {
  let query = links().where("createdAt", ">", Date.now() - jobCheckLifetime).orderBy("createdAt", "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (cursor) query = query.startAfter(cursor.createdAt, cursor.id);
  const { docs } = await query.limit(PAGE + 1).get();
  const rows: LinkRow[] = await Promise.all(docs.slice(0, PAGE).map(async doc => {
    const data = doc.data();
    // One unreadable row is still listed, without its recipient.
    const details = await linkDetails(doc.id, data.sealed).catch(() => ({}));
    const times = Object.fromEntries([...LINK_STEPS, "lastAt" as const].flatMap(key => data[key] ? [[key, data[key]]] : []));
    return { id: doc.id, ...details, createdAt: data.createdAt, ...times, ...(data.cloudOpen ? { cloudOpen: true } : {}),
      ...(data.ours ? { ours: data.ours as LinkTimes } : {}) };
  }));
  const last = rows[PAGE - 1];
  return { rows, next: docs.length > PAGE ? { id: last.id, createdAt: last.createdAt } : null,
    on: measurementEnabled() && linkActivityOn() };
}

// The link's record only. A check it led to stays, and no longer says who it came from.
export async function deleteLink(id: string) {
  if (!/^[a-f0-9]{64}$/.test(id)) return false;
  const ref = links().doc(id);
  if (!(await ref.get()).exists) return false;
  await ref.delete();
  return true;
}
