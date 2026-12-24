import { staffRef, currentSubmissions } from "./staffResearch";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { compare, pageText, readPage, signalLines, snapshotOf, sourcesToWatch, type FetchLike, type WatchSource } from "../../scripts/research/watch-core";
import { observations, type Signal, type Finding } from "../../client/src/lib/researchDesk";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";

const day = 86_400_000;
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);
const key = (line: string) => createHash("sha256").update(line).digest("hex");
// Only static URLs. No input from the waitlist, page contents or staff directs a server fetch.
export function researchSources(): WatchSource[] {
  // These sites redirect to www. Fetch only the exact public pages we reviewed.
  const sources = sourcesToWatch().map(s => s.url === "https://agilityrobotics.com/"
    ? { ...s, url: "https://www.agilityrobotics.com/" } : s);
  return [...sources, { url: "https://www.avatarrobotics.com/", company: "Avatar Robotics",
    kinds: ["pick_and_place", "packing_kitting", "sorting", "transport"] }];
}

export type Watch = {
  week?: string; checked: number; failures: string[]; first: number;
  snapshots: Record<string, string[]>; signals: Signal[]; lease?: string; until?: number;
};
const empty = (): Watch => ({ checked: 0, failures: [], first: 0, snapshots: {}, signals: [] });
const ref = (db: FirebaseFirestore.Firestore) => db.collection("capabilityResearch").doc("weekly");
export async function readWatch(db: FirebaseFirestore.Firestore, tx?: FirebaseFirestore.Transaction): Promise<Watch> {
  return (await (tx ? tx.get(ref(db)) : ref(db).get())).data() as Watch ?? empty();
}

export async function readResearch(db: FirebaseFirestore.Firestore, now: number, tx?: FirebaseFirestore.Transaction): Promise<Watch> {
  const state = await readWatch(db, tx);
  const inbox = staffRef(db);
  const submitted = currentSubmissions((await (tx ? tx.get(inbox) : inbox.get())).data(), now);
  return { ...state, signals: [...submitted, ...state.signals] };
}

export function weekOf(now: number) {
  const shifted = new Date(now - 7 * 3600000);
  return iso(+shifted - ((shifted.getUTCDay() + 6) % 7) * day);
}
export function challenge(quote: string) {
  const tests = ["Does the robot adapt to variation? Check for prearranged items and human assistance."];
  if (/up to|peak|as many|maximum/i.test(quote)) tests.push("Peak only. Ask for sustained good output including retries.");
  if (!/shift|hours? of|continuous/i.test(quote)) tests.push("No run length here. Check a full shift.");
  if (!/miss|fail|error|reject|exception/i.test(quote)) tests.push("Check failures, damaged items and human interventions.");
  if (/announc|coming|target|plan|expect|will |prototype/i.test(quote)) tests.push("Forward-looking claim. Require a dated demonstration.");
  tests.push("Confirm the date, task and service area separately. A demo alone cannot establish availability.");
  return tests;
}
const actionLine = /\b(?:demonstrat\w*|demo|deployment|pilot|trial|robot\w*|gripp\w*|picking|packing|palletiz\w*|sorting|folding|unloading|autonomous)\b/i;

// A failed or blank read never overwrites the last good baseline. A disappearance
// or unreadable page suspends its findings until the source can be checked again.
export async function scan(previous: Watch, now: number, get: FetchLike, sources = researchSources()): Promise<Watch> {
  const result = { ...empty(), week: weekOf(now) };
  for (const source of sources) {
    const { url, company, kinds } = source;
    const slot = key(url);
    const page = await readPage(url, (address, options) => {
      if (address !== url) throw new Error("Redirect outside the source list");
      return get(url, options);
    }, 12000);
    const content = page.ok ? pageText(page.html) : "";
    const lines = [...new Set([...content.split("\n").filter(line => actionLine.test(line)).map(line => line.slice(0, 300)),
      ...signalLines(content)])].slice(0, 140);
    const before = previous.snapshots[slot];
    const recent = previous.signals.filter(s => s.url === url && Date.parse(s.seen) > now - 90 * day);
    if (!lines.length) {
      result.failures.push(url);
      if (before) result.snapshots[slot] = before;
      result.signals.push(...recent);
      continue;
    }
    result.checked++;
    result.snapshots[slot] = snapshotOf(lines).lines;
    const delta = compare(before && { lines: before }, lines);
    if (delta.first) result.first++;
    const retained = recent.filter(s => lines.includes(s.quote) && (!s.kind || kinds.some(k => k === s.kind)));
    const candidates = delta.added.filter(line => actionLine.test(line))
      .sort((a, b) => Number(/\d/.test(b)) - Number(/\d/.test(a))).slice(0, 6)
      .map(quote => ({ id: key(url + "\n" + quote), url, company, kinds, quote, seen: iso(now), challenges: challenge(quote) }));
    result.signals.push(...candidates, ...retained);
  }
  return result;
}

// Sixteen lines a page keeps the report small. Only unreviewed ones make room: a staff decision is never pushed out.
// New lines come first in a reading, so the oldest unreviewed ones go.
export function bounded(signals: Signal[]) {
  const room = new Map<string, number>();
  for (const s of signals) room.set(s.url, (room.get(s.url) ?? 16) - (s.decision ? 1 : 0));
  return signals.filter(s => {
    if (s.decision) return true;
    const left = room.get(s.url)!;
    room.set(s.url, left - 1);
    return left > 0;
  });
}

// Monday 07:00 UTC with catch-up after restart. An expired lease can be taken
// over. The single bounded report contains public facts only, never a job.
export async function weeklyRun(db: FirebaseFirestore.Firestore, now = Date.now(), get: FetchLike = fetch) {
  const lease = randomUUID();
  const previous = await db.runTransaction(async tx => {
    const state = await readWatch(db, tx);
    if (state.week === weekOf(now) || (state.until ?? 0) > now) return null;
    tx.set(ref(db), { ...state, lease, until: now + 15 * 60_000 });
    return state;
  });
  if (!previous) return false;
  const result = await scan(previous, now, get);
  return db.runTransaction(async tx => {
    const current = await readWatch(db, tx);
    if (current.lease !== lease) return false;
    // Keep concurrent staff decisions while the public pages were loading.
    result.signals = bounded(result.signals.map(s => current.signals.find(existing => existing.id === s.id) ?? s));
    tx.set(ref(db), result);
    return true;
  });
}

export const rulingSchema = z.discriminatedUnion("decision", [
  z.strictObject({ id: z.string().regex(/^[a-f0-9]{64}$/), decision: z.literal("dismiss") }),
  z.strictObject({ id: z.string().regex(/^[a-f0-9]{64}$/), decision: z.enum(["demo", "trial"]),
    kind: z.enum(PILOT_OFFER_JOB_TYPES), action: z.number().int().nonnegative(), published: z.string().date(), verified: z.literal(true) }),
]);
export async function decide(db: FirebaseFirestore.Firestore, input: z.infer<typeof rulingSchema>, now = Date.now()) {
  return db.runTransaction(async tx => {
    const state = await readWatch(db, tx);
    const scanned = state.signals.find(s => s.id === input.id);
    const submitted = scanned ? [] : currentSubmissions((await tx.get(staffRef(db))).data(), now);
    const signal = scanned ?? submitted.find(s => s.id === input.id);
    if (!signal || signal.decision === "dismiss") return false;
    if (input.decision === "dismiss") signal.decision = "dismiss";
    else {
      if (signal.decision || (signal.origin && signal.published !== input.published) || state.failures.includes(signal.url) || !signal.kinds.includes(input.kind)
        || !observations[input.kind][input.action] || input.published > signal.seen
        || Date.parse(input.published) < now - 90 * day) return false;
      Object.assign(signal, { decision: input.decision, published: input.published, kind: input.kind, action: input.action, reviewed: iso(now) });
    }
    if (scanned) tx.set(ref(db), state);
    else tx.set(staffRef(db), { signals: submitted });
    return true;
  });
}
export function findings(state: Watch, now: number) {
  return state.signals.filter((s): s is Finding => !!s.kind && s.action !== undefined && !!observations[s.kind][s.action]
    && (s.decision === "demo" || s.decision === "trial") && !!s.reviewed && !!s.published
    && Date.parse(s.published) >= now - 90 * day && s.published <= s.seen && !state.failures.includes(s.url)
    && (s.origin ? s.kinds.includes(s.kind) : !!state.week && Date.parse(state.week) > now - 10 * day
    && researchSources().some(source => source.url === s.url && source.company === s.company && source.kinds.some(k => k === s.kind))));
}
// Select up to three distinct prior-month reports. Never pad an issue with repeats.
export function edition(all: Finding[], now: number) {
  const month = iso(now).slice(0, 7);
  const previous = iso(Date.parse(month + "-01") - day).slice(0, 7);
  const items: Finding[] = [];
  for (const f of all.filter(s => s.reviewed.startsWith(previous)).sort((a, b) => b.published.localeCompare(a.published))) {
    if (items.length < 3 && !items.some(i => i.company === f.company || i.kind === f.kind)) items.push(f);
  }
  return { month, items };
}
