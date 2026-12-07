/**
 * Lane E, part 3: what part 2's single client address could not show: the same answer for every address (each request
 * from its own address), source tags on an application, the new-job email's sign-in link used twice, a new set-up link
 * sent a second later, two presses of "Send my offer" and the mails they make, the brief's own custom answer with the brief on.
 */
import { test, expect, request as pwRequest } from "@playwright/test";
import { ORIGIN, csrf, companyIdOf, decide, firestoreDoc, outbox, outboxTo, staff } from "../helpers/journey";
import { approvedCompany, companyPilotPress, offerBody, qaCompany, saveOffer, type QaCompany } from "./qa-e-helpers";
import { postJob, proveFromEmail } from "./qa-i-lib";
import { note, save } from "./qa-k-cross-lib";

test.describe.configure({ mode: "serial", timeout: 600_000 });
const stamp = String(Date.now());
const letters = (v: string) => v.replace(/\d/g, d => "abcdefghij"[Number(d)]);
const tag = letters(stamp).slice(-5);
const out: Record<string, any> = {};
let ipn = 0;
const ip = () => `10.12.${Math.floor(++ipn / 200)}.${(ipn % 200) + 5}`;
const rec = (k: string, v: unknown) => { out[k] = v; note("qa-k3", { k, v }); save("results-k3.json", out); };

test("enumeration, source tags, links", async ({ request }) => {
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`);
  const approved = qaCompany("pine", stamp); approved.ip = ip(); await approvedCompany(request, approved);
  const declined = qaCompany("oak", stamp); declined.ip = ip();
  const waiting = qaCompany("ash", stamp); waiting.ip = ip();
  const sendApply = async (c: QaCompany, extra: Record<string, unknown> = {}, from = ip()) => request.post(`${ORIGIN}/api/robot-team-access/apply`, {
    headers: { ...await csrf(request), "X-Forwarded-For": from }, data: { name: c.contact, email: c.email, company: c.name, website: c.website, ...extra } });
  expect((await sendApply(declined)).status()).toBe(202); await decide(request, declined.email, "declined");
  expect((await sendApply(waiting)).status()).toBe(202);
  const answers: Record<string, string[]> = {};
  for (const [name, email] of [["approved", approved.email], ["declined", declined.email], ["waiting", waiting.email], ["unknown", `nobody-${tag}@elsewhere.example.test`]] as const) {
    const rows: string[] = [];
    for (const path of ["sign-in-link", "invitation", "email-link"]) {
      const r = await request.post(`${ORIGIN}/api/robot-team-access/${path}`, { headers: { ...await csrf(request), "X-Forwarded-For": ip() }, data: { email } });
      rows.push(`${path}: ${r.status()} ${await r.text()}`);
    }
    const a = await sendApply({ ...approved, email, name: "X Y", company: approved.name, website: approved.website }, {}, ip());
    rows.push(`apply: ${a.status()} ${(await a.text()).slice(0, 100)}`);
    answers[name] = rows;
  }
  save("enumeration.json", answers);
  rec("enumerationEqual", ["sign-in-link", "invitation", "email-link"].map((_, i) => new Set(Object.values(answers).map(rows => rows[i])).size === 1));
  rec("applyAnswers", Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v[3]])));
  // Source tags on an application
  const tags = qaCompany("tag", stamp); tags.ip = ip();
  const tagged = await sendApply(tags, { arrivalSource: { ref: "<script>x</script>Dana.Reyes@Example.com " + "x".repeat(300), utmSource: "ok", referrerHost: "evil.example.test", utm_medium: "m", extra: { a: 1 }, name: "Dana" } });
  const stored: any = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(tags.email)}`);
  rec("appliedWithTags", { status: tagged.status(), stored: stored?.arrivalSource ?? null, keys: Object.keys(stored ?? {}).filter(k => /arrival|source/i.test(k)) });
  // A job, the new-job mail to pine, its link twice
  const site = await postJob(request, { email: `site-k-30-${tag}@example.test`, ip: ip(), task: "Bring carts of clean linens from the laundry to each hospital floor." });
  await proveFromEmail(request, site.requestId);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  const rows = await outboxTo(request, approved.email);
  const mail = rows.find(r => r.kind === "robot_team_new_task");
  save("new-task-mail-body.txt", mail ? mail.body : JSON.stringify(rows.map(r => r.kind)));
  const link = mail ? /https?:\/\/\S+/.exec(mail.body.split("\n").find(l => /sign|link|open/i.test(l) && /http/.test(l)) ?? mail.body)?.[0] : undefined;
  rec("newTaskMail", { found: !!mail, bodyHasJobWords: mail ? /linens|hospital|carts/i.test(mail.body) : null, linkShape: link?.replace(/[A-Za-z0-9_-]{20,}/g, "<tok>") });
  const token = link ? new URL(link.replace(/[).,]+$/, "")).searchParams.get("link") ?? new URL(link).searchParams.get("signin") : null;
  if (token) {
    const holder = await pwRequest.newContext();
    const redeem = async () => holder.post(`${ORIGIN}/api/robot-team-access/sign-in-link/redeem`, { headers: { ...await csrf(holder), "X-Forwarded-For": ip() }, data: { link: token } });
    const a = await redeem(); const b = await redeem();
    rec("jobMailLinkRedeemTwice", [a.status(), b.status(), (await b.text()).slice(0, 100)]);
  } else rec("jobMailLinkRedeemTwice", "link param not found");
  // Two presses of Send my offer: mails to the site
  const offer = await saveOffer(request, approved, { kinds: ["transport"] });
  rec("offerSaved", offer.status);
  const [s1, s2] = await Promise.all([companyPilotPress(request, approved, site.requestId, "offer"), companyPilotPress(request, approved, site.requestId, "offer")]);
  const third = await companyPilotPress(request, approved, site.requestId, "offer");
  const mails = (await outbox(request, site.requestId)).map(r => r.kind);
  rec("sendOfferTwice", { s1: s1.body, s2: s2.body, third: third.body, kinds: mails });
  // New link a second apart
  const w = await (async () => { const c = qaCompany("elder", stamp); c.ip = ip(); await sendApply(c); await decide(request, c.email, "approved"); return c; })();
  const admin = await staff(request);
  await new Promise(r => setTimeout(r, 2200));
  const nl = await request.post(`${ORIGIN}/api/admin/robot-team-access/${companyIdOf(w.email)}/new-link`, { headers: { ...await csrf(request), Authorization: `Bearer ${admin}` }, data: {} });
  const mrows = (await outboxTo(request, w.email)).filter(r => r.kind === "robot_team_access_approved");
  const toks = mrows.map(r => decodeURIComponent(/invitation=([^\s"<>]+)/.exec(r.body)?.[1] ?? ""));
  const holder = await pwRequest.newContext();
  const insp = async (t: string) => (await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: { ...await csrf(holder), "X-Forwarded-For": ip() }, data: { invitation: t } })).status();
  rec("newLink", { status: nl.status(), mails: mrows.length, distinctTokens: new Set(toks).size, inspectEach: await Promise.all(toks.map(insp)), to: mrows.map(r => r.to) });
  // The brief's own question answered with bad codes, brief on
  const site2 = await postJob(request, { email: `site-k-31-${tag}@example.test`, ip: ip(), task: "Bring carts of clean linens from the laundry to each hospital floor." });
  await new Promise(r => setTimeout(r, 4000));
  const qs = await request.get(`${ORIGIN}/api/job-facts/${encodeURIComponent(site2.token!)}/questions`);
  const q = await qs.json().catch(() => ({}));
  save("brief-questions-shape.json", q);
  const custom = (q.questions ?? []).find((x: any) => x.kind === "custom");
  const bad = async (data: unknown) => (await request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(site2.token!)}`, { headers: await csrf(request), data })).status();
  rec("customAnswers", custom ? { pastChoices: await bad({ custom: custom.id, code: 99, version: q.version }), negative: await bad({ custom: custom.id, code: -1, version: q.version }),
    stringCode: await bad({ custom: custom.id, code: "<b>", version: q.version }), oldVersion: await bad({ custom: custom.id, code: 0, version: "old" }), noVersion: await bad({ custom: custom.id, code: 0 }),
    unknownId: await bad({ custom: "nope", code: 0, version: q.version }), good: await bad({ custom: custom.id, code: 0, version: q.version }) } : { noCustom: Object.keys(q) });
  expect(Object.keys(out).length).toBeGreaterThan(4);
});

test("a new set-up link: does the first one still work", async ({ request }) => {
  const c = qaCompany("willow", stamp); c.ip = ip();
  const a = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": c.ip }, data: { name: c.contact, email: c.email, company: c.name, website: c.website } });
  expect(a.status()).toBe(202);
  await new Promise(r => setTimeout(r, 3000));
  const before: any = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(c.email)}`);
  await decide(request, c.email, "approved");
  await new Promise(r => setTimeout(r, 3000));
  const after: any = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(c.email)}`);
  const tokensOf = async () => (await outboxTo(request, c.email)).filter(r => r.kind === "robot_team_access_approved").map(r => decodeURIComponent(/invitation=([^\s"<>]+)/.exec(r.body)?.[1] ?? ""));
  const holder = await pwRequest.newContext();
  const insp = async (t: string) => (await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: { ...await csrf(holder), "X-Forwarded-For": ip() }, data: { invitation: t } })).status();
  const first = await tokensOf();
  const firstStatus = await Promise.all(first.map(insp));
  await new Promise(r => setTimeout(r, 2200));
  const admin = await staff(request);
  await request.post(`${ORIGIN}/api/admin/robot-team-access/${companyIdOf(c.email)}/new-link`, { headers: { ...await csrf(request), Authorization: `Bearer ${admin}` }, data: {} });
  const both = await tokensOf();
  const afterRec: any = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(c.email)}`);
  rec("newLinkOrder", { statusBefore: before?.status, statusAfterDecide: after?.status, decidedAtAfterDecide: after?.decidedAtIso, decidedAtAfterNewLink: afterRec?.decidedAtIso, firstStatus, tokens: both.length,
    distinct: new Set(both).size, inspectAll: await Promise.all(both.map(insp)), autoCheck: Object.keys(after ?? {}).filter(k => /check|auto/i.test(k)) });
});
