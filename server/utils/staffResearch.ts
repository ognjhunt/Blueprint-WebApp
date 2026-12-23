import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { parse } from "tldts";
import { z } from "zod";
import { containsContactDetails } from "../../client/src/lib/contactRedaction";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { observations, researchOrigins, type Signal } from "../../client/src/lib/researchDesk";

const maxAge = 90 * 86400000;

// Never fetch submissions or include them in the crawler's URL list. Only
// public primary links can be shown to staff or copied to reviewed letters.
function publicLink(raw: string): string | undefined {
  if (!/^https:\/\//i.test(raw) || /[\s\\<>@"'\p{Cc}\p{Cf}]/u.test(raw)) return;
  try {
    const u = new URL(raw);
    const host = parse(u.hostname);
    if (!host.isIcann || !host.domain || isIP(u.hostname) || u.hostname.includes("xn--")
      || u.port || u.username || u.password || u.hash || /(^|\.)example\.(org|net|com)$/.test(u.hostname)) return;
    const path = decodeURIComponent(u.pathname);
    if (/[?@#\\%<>\p{Cc}\p{Cf}]/u.test(path) || /\b(?:unsubscribe|reset|login|sign-in|invite|token|redirect)\b/i.test(path)) return;
    // Drop campaign/share tags. Reject private, signed or redirect parameters.
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_\w+|si|fbclid|gclid|feature)$/i.test(key)) u.searchParams.delete(key);
    }
    if (["youtu.be","youtube.com","www.youtube.com","m.youtube.com"].includes(u.hostname)) {
      const video = u.hostname === "youtu.be" ? u.pathname.slice(1) :
        u.pathname === "/watch" ? u.searchParams.get("v") : u.pathname.match(/^\/(?:shorts|live)\/([\w-]+)$/)?.[1];
      if (!video || !/^[\w-]{11}$/.test(video)) return;
      return "https://www.youtube.com/watch?v=" + video;
    }
    if (u.search || u.href.length > 500) return;
    return u.href;
  } catch { return; }
}
const plain = (min: number, max: number) => z.string().trim().min(min).max(max)
  .refine(s => !/[<>@\p{Cc}\p{Cf}]/u.test(s) && !/https?:|www\./i.test(s) && !containsContactDetails(s));
export const importSchema = z.strictObject({
  origin: z.enum(researchOrigins),
  rows: z.array(z.strictObject({
    company: plain(2,80).refine(name => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &.'’()+,-]*$/u.test(name) && !/\w\.\w{2,}\b/.test(name)),
    url: z.string().trim().max(800).transform((url,ctx)=>{
      const clean = publicLink(url);
      if (!clean) {ctx.addIssue({code:"custom",message:"Use a direct public HTTPS link."}); return z.NEVER;}
      return clean;
    }),
    kind: z.enum(PILOT_OFFER_JOB_TYPES).refine(k => observations[k].length > 0),
    published: z.string().date(),
    summary: z.string().max(1000).transform(s => s.replace(/[\n\r\t]+/g," ")).pipe(plain(12,500)),
  })).min(1).max(20),
});

// Keep imports separate from the weekly lease and snapshots. A concurrent scan
// cannot erase staff work. Bound the inbox and keep the original source immutable.
export const staffRef = (db: FirebaseFirestore.Firestore) => db.collection("capabilityResearch").doc("submitted");
export function currentSubmissions(data: FirebaseFirestore.DocumentData | undefined, now: number): Signal[] {
  return (data?.signals ?? []).filter((s:Signal) => s.origin && s.published && Date.parse(s.published) >= now-maxAge);
}
export async function submitResearch(db: FirebaseFirestore.Firestore, input:z.infer<typeof importSchema>, now:number, challenges:(line:string)=>string[]) {
  const seen = new Date(now).toISOString().slice(0,10);
  if (input.rows.some(r=>r.published > seen || Date.parse(r.published) < now-maxAge)) return {error:"date"} as const;
  return db.runTransaction(async tx=>{
    const ref = staffRef(db);
    const signals = currentSubmissions((await tx.get(ref)).data(),now);
    const ids = new Set(signals.map(s=>s.id));
    const added:string[]=[];
    for (const row of input.rows) {
      const id = createHash("sha256").update(JSON.stringify(["submitted", row.url, row.kind])).digest("hex");
      if (ids.has(id)) continue;
      ids.add(id);
      added.push(id);
      signals.unshift({ id, origin:input.origin, company:row.company, url:row.url, kinds:[row.kind],
        published:row.published, seen, quote:row.summary, challenges:challenges(row.summary) });
    }
    if (signals.length > 150) return {error:"full"} as const;
    if (added.length) tx.set(ref,{signals});
    return {added:added.length, duplicates:input.rows.length-added.length};
  });
}
