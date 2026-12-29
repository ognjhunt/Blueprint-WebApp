// @vitest-environment node
import { expect, it, vi } from "vitest";
import { scan, challenge, weekOf, researchSources, weeklyRun, decide, findings, readWatch, edition } from "../utils/weeklyResearch";
import { composeResearch } from "../utils/researchLetters";
import { createFakeFirestore, createFakeFirestoreState } from "./helpers/fake-firestore";
import { WAITLIST_VERSION, type UpdateRequest } from "../../client/src/lib/taskUpdates";

const first = Date.parse("2027-01-04T10:00:00Z"), week = 7*86400000;
const source = researchSources().find(s => s.company === "Ultra")!;
const get = (text: string) => async () => new Response(text);
const baseline = get("<p>Robots packing items.</p>");
const next = get("<p>Robots packing items.</p><p>Demo of robot packing up to 900 items.</p>");
const fake = () => createFakeFirestore(createFakeFirestoreState()) as unknown as FirebaseFirestore.Firestore;

it("schedules weekly in UTC, catches up once, and refuses unchanged and first reads", async () => {
  const db = fake();
  expect(weekOf(first - 3 * 3600000 - 1)).toBe("2026-12-28");
  const read = vi.fn(baseline);
  expect(await weeklyRun(db, first, read)).toBe(true);
  expect((await readWatch(db)).first).toBe(researchSources().length);
  expect(await weeklyRun(db, first + 1, read)).toBe(false);
  expect(read).toHaveBeenCalledTimes(researchSources().length);
  await weeklyRun(db, first + week, read);
  expect((await readWatch(db)).signals).toEqual([]);
  expect(read.mock.calls.map(call => (call as unknown[])[0])).toEqual([...researchSources(),...researchSources()].map(s => s.url));
});

it("holds vanished or unreachable evidence, preserves the baseline and refuses re-directed reads", async () => {
  const db = fake();
  await weeklyRun(db,first,baseline);
  await weeklyRun(db,first + week,next);
  const state = await readWatch(db);
  const id = state.signals.find(s => s.url === source.url)!.id;
  const rule = {id,decision:"demo",kind:"packing_kitting",action:0,published:"2027-01-10",verified:true} as const;
  expect(await decide(db,{...rule,kind:"transport"},first+week)).toBe(false);
  expect(await decide(db,{...rule,action:77},first+week)).toBe(false);
  expect(await decide(db,{...rule,published:"2027-01-12"},first+week)).toBe(false);
  expect(await decide(db,rule,first+week)).toBe(true);
  const approved = await readWatch(db);
  expect(findings(approved,first+week)).toHaveLength(1);
  expect(findings(approved,first+week*3)).toHaveLength(0);
  const redirect = vi.fn(async () => new Response(null,{status:302,headers:{location:"https://example.test/"}}));
  const offline = await scan(approved,first+2*week,redirect,[source]);
  expect(redirect).toHaveBeenCalledTimes(1);
  expect(offline.failures).toEqual([source.url]);
  expect(findings(offline,first+2*week)).toEqual([]);
  const back = await scan(offline,first+3*week,next,[source]);
  expect(findings(back,first+3*week)).toHaveLength(1);
  expect((await scan(back,first+4*week,baseline,[source])).signals).toHaveLength(0);
  expect(await decide(db,{id,decision:"dismiss"},first+week)).toBe(true);
  expect(await decide(db,rule,first+week)).toBe(false);
});

it("makes bounded, task-specific drafts only from dated and reviewed findings", async () => {
  const db = fake();
  await weeklyRun(db,first,baseline);
  await weeklyRun(db,first+week,next);
  const waiting = await readWatch(db);
  const s = waiting.signals.find(x => x.url === source.url)!;
  const choice = {channel:"progress",finding:s.id} as const;
  const r: UpdateRequest = { email:"me@example.test", kind:"packing_kitting", source:"self", task:"Private 830 cartons", city:"Cedar Hill",
    details:{priority:"staffing"}, consent: WAITLIST_VERSION };
  expect(composeResearch(choice,waiting,r,first,first+week)).toBeUndefined();
  await decide(db,{id:s.id,decision:"demo",kind:r.kind,action:0,published:"2027-01-10",verified:true},first+week);
  const valid = await readWatch(db);
  const draft = composeResearch(choice,valid,r,first,first+week)!;
  const { renderNote } = await import("../utils/fieldNoteEmail");
  for (const content of [draft.text, renderNote(draft.note)]) {
    expect(content).toContain("We still need to check whether these results apply to your job.");
    expect(content).not.toMatch(/looking for a provider|meet the team|robot offers|830 cartons|Cedar Hill/);
  }
  for (const barrier of ["minimum", "coverage", "timing"] as const) {
    const update = composeResearch(choice, valid, { ...r, criterion: { barrier } }, first, first+week)!;
    expect(update.text).not.toMatch(/provider|a team/i);
  }
  expect(draft.text).toContain("same crew");
  expect(draft.text).toContain("switching grips");
  expect(draft.text).not.toMatch(/830|900|Cedar Hill|Private 830|@/);
  expect(composeResearch(choice,valid,{...r,kind:"cleaning"},first,first+week)).toBeUndefined();
  expect(composeResearch(choice,valid,r,first+week,first+week)).toBeUndefined();
  const all = findings(valid,first+week);
  expect(edition(all,first+week).items).toEqual([]);
  expect(edition([...all,...all], Date.parse("2027-02-01")).items).toHaveLength(1);
  expect(challenge("Will do up to 900 per hour").join(" ")).toMatch(/Peak only.*Forward-looking/);
});

it("renders only escaped content, public artwork and labeled actions, with an inert preview", async () => {
  const {renderNote}=await import("../utils/fieldNoteEmail");
  const note={type:"offer",company:'Tools & Co <script>oops</script>',summary:'$1 < $2',url:'javascript:alert(1)'} as const;
  const preview=renderNote(note);
  expect(preview).not.toMatch(/href=|javascript:|<script>/);
  expect(preview).toContain("Tools &amp; Co");
  const html=renderNote(note,{access:"https://example.test/#secret",manage:"https://example.test/#manage",stop:"STOP",unsubscribe:"https://example.test/suppress"});
  expect(html).not.toMatch(/javascript:|<script>|>https:\/\//);
  expect(html).toContain('href="https://example.test/#secret"');
  expect(html).toContain('href="https://example.test/suppress"');
  expect(html.match(/<img /g)).toHaveLength(3);
  expect(html.match(/src="https:\/\/tryblueprint.io\/brand\/[\w./-]+"/g)).toHaveLength(3);
  expect(html).toContain("alt=");
});

import { importSchema, submitResearch } from "../utils/staffResearch";
import { readResearch } from "../utils/weeklyResearch";

const article = {company:"Example Robotics", published:"2027-01-02", kind:"packing_kitting",
  url:"https://demo.fixture.org/news/packing", summary:"Mixed order packing, no shift data."};
it("keeps external research untrusted and separate from the weekly readings", async () => {
  const db = fake();
  const input = importSchema.parse({origin:"Claude Code",rows:[article,{...article,url:article.url+"?utm_source=demo"}]});
  expect(await submitResearch(db,input,first,challenge)).toEqual({added:1,duplicates:1});
  expect(await submitResearch(db,input,first,challenge)).toEqual({added:0,duplicates:2});
  const board = await readResearch(db,first);
  const s = board.signals[0];
  expect(s).toMatchObject({origin:"Claude Code",quote:article.summary,url:article.url});
  expect(findings(board,first)).toEqual([]);
  const rule = {id:s.id,decision:"demo",kind:"packing_kitting",action:0,published:article.published,verified:true} as const;
  expect(await decide(db,{...rule,published:"2027-01-03"},first)).toBe(false);
  expect(await decide(db,{...rule,kind:"palletizing"},first)).toBe(false);
  expect(await decide(db,rule,first)).toBe(true);
  const watch=vi.fn(baseline);
  await weeklyRun(db,first+week,watch);
  expect(watch.mock.calls.flat()).not.toContain(article.url);
  expect((await readWatch(db)).signals).toEqual([]);
  expect(findings(await readResearch(db,first+week),first+week)).toHaveLength(1);
  expect((await readResearch(db,first+week*14)).signals).toEqual([]);
  expect(await decide(db,{id:s.id,decision:"dismiss"},first+week)).toBe(true);
  expect(await decide(db,rule,first+week)).toBe(false);
  expect(findings(await readResearch(db,first+week),first+week)).toEqual([]);
});
it("rejects a bad batch before writing anything, and normalizes public video links",async()=>{
  const db=fake();
  const parse=(row:object)=>importSchema.safeParse({origin:"Codex",rows:[article,{...article,...row}]});
  for (const url of ["javascript:alert(1)","http://demo.org","https://127.0.0.1","https://intranet.local",
      "https://example.org","https://user:password@demo.org","https://demo.org/private?token=x",
      "https://demo.org/invite/x","https://demo.org/post#edit-updates=secret","https://demo.org/%0Dmail"]) {
    expect(parse({url}).success,url).toBe(false);
  }
  for(const change of [{decision:"demo"},{kind:"other"},{kind:"constructor"},{company:"<script>"},{company:"xyz.com"},
      {summary:"A staff note admin@fixture.org"},{published:"2027-02-29"},{summary:"ok"}]) expect(parse(change).success).toBe(false);
  expect(importSchema.safeParse({origin:"Codex", rows:Array(21).fill(article)}).success).toBe(false);
  expect(importSchema.parse({origin:"Staff",rows:[{...article,url:"https://youtu.be/12345678901?si=foo"}]}).rows[0].url)
    .toBe("https://www.youtube.com/watch?v=12345678901");
  for(const published of ["2020-01-01","2027-01-05"]) {
    const batch=parse({published});
    expect(await submitResearch(db,batch.data!,first,challenge)).toEqual({error:"date"});
  }
  expect((await readResearch(db,first)).signals).toHaveLength(0);
});

it("keeps a reviewed finding however many newer unreviewed lines the same page adds", async () => {
  const db = fake();
  let claims = "";
  const page = (n: number) => {
    claims += Array.from({ length: 6 }, (_, i) => `<p>Demo of robot packing up to ${n}0${i} items.</p>`).join("");
    return get("<p>Robots packing items.</p>" + claims);
  };
  await weeklyRun(db, first, baseline);
  await weeklyRun(db, first + week, page(1));
  const id = (await readWatch(db)).signals.find(s => s.url === source.url)!.id;
  await decide(db, { id, decision: "demo", kind: "packing_kitting", action: 0, published: "2027-01-10", verified: true }, first + week);
  for (const n of [2, 3, 4]) await weeklyRun(db, first + n * week, page(n));
  const signals = (await readWatch(db)).signals.filter(s => s.url === source.url);
  expect(signals.find(s => s.id === id)?.decision).toBe("demo");
  // Unreviewed lines are still bounded, newest first.
  expect(signals).toHaveLength(16);
  expect(signals[0].quote).toContain("40");
});
