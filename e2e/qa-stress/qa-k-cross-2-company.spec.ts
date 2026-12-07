/**
 * Lane E (pre-outreach test 2026-12-07), part 2: what can go wrong for a deployment company, and CSRF and token misuse on
 * the routes added since 2026-12-03 (offers with robot cards, "Send a new link", the invitation and sign-in links,
 * the brief's answers, source tags). Observations go to the evidence folder (`qa-k2.jsonl` and named files); the
 * findings are asserted in the last tests (`test.fail` where the product is wrong).
 */
import { test, expect, request as pwRequest } from "@playwright/test";
import { AUTH_EMULATOR, ORIGIN, csrf, companyIdOf, decide, firestoreDoc, jobRecord, outbox, outboxTo, signIn, account, staff } from "../helpers/journey";
import { approvedCompany, companyAnswer, companyJob, companyPilotPress, offerBody, qaCompany, readOffer, saveOffer, siteOffers, siteStatus, until, type QaCompany } from "./qa-e-helpers";
import { mintJobToken, payloadOf, postJob, proveFromEmail, forgedTokensFor } from "./qa-i-lib";
import { KEVID, leaksOf, note, save, siteMarkers } from "./qa-k-cross-lib";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";
import crypto from "node:crypto";

test.describe.configure({ mode: "serial", timeout: 900_000 });

const stamp = String(Date.now());
const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
const tag = letters(stamp).slice(-5);
const results: Record<string, any> = {};
const co: Record<string, QaCompany> = {};
const record = (name: string, value: unknown) => { results[name] = value; note("qa-k2", { name, value }); };
let site: { requestId: string; token: string; email: string; ip: string } ;
const AUTO_SEND = async (request: any) => { const r = await request.post(`${ORIGIN}/api/reliability/auto-send`); expect(r.ok()).toBe(true); };

async function put(request: any, path: string, token: string | null, data: unknown, ip: string, withCsrf = true) {
  const headers: Record<string, string> = { "X-Forwarded-For": ip, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(withCsrf ? await csrf(request) : {}) };
  const r = await request.put(`${ORIGIN}${path}`, { headers, data });
  return { status: r.status(), text: await r.text() };
}
async function call(request: any, method: "get" | "post", path: string, token: string | null, ip: string, data?: unknown, withCsrf = true) {
  const headers: Record<string, string> = { "X-Forwarded-For": ip, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(method === "post" && withCsrf ? await csrf(request) : {}) };
  const r = method === "get" ? await request.get(`${ORIGIN}${path}`, { headers }) : await request.post(`${ORIGIN}${path}`, { headers, data: data ?? {} });
  return { status: r.status(), text: await r.text(), bytes: await r.body().catch(() => Buffer.alloc(0)) };
}
const company = (word: string, index: number): QaCompany => { const c = qaCompany(word, stamp); c.ip = `10.11.${50 + index}.${20 + index}`; return c; };

test("setup: a listed job, approved companies, one in every other state", async ({ request }) => {
  const ip = "10.11.40.10";
  const email = `site-k-20-${tag}@example.test`;
  const posted = await postJob(request, { email, ip, task: "Bring carts of clean linens from the laundry to each hospital floor.", place: "Austin, TX" });
  expect(posted.status, JSON.stringify(posted.body)).toBeLessThan(300);
  site = { requestId: posted.requestId, token: posted.token!, email, ip };
  await proveFromEmail(request, posted.requestId);
  await AUTO_SEND(request);
  for (const [i, word] of ["elm", "fir", "dill"].entries()) { co[word] = company(word, i); await approvedCompany(request, co[word]); }
  const offer = (kinds: string[], extra: Record<string, unknown> = {}) => offerBody({ kinds, ...extra } as never);
  expect((await saveOffer(request, co.elm, { kinds: ["transport"] })).status).toBe(200);
  expect((await saveOffer(request, co.dill, { kinds: ["cleaning"], states: ["OH"] })).status).toBe(200);
  void offer;
  // A company waiting, one declined, one approved without the Terms, a technology partner
  for (const [i, state] of (["applied", "declined", "noterms", "tech"] as const).entries()) {
    const c = company(`g${state}`, 10 + i); co[state] = c;
    const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": c.ip },
      data: { name: c.contact, email: c.email, company: c.name, website: c.website, ...(state === "tech" ? { partnerRole: "technology" } : {}) } });
    expect(applied.status(), await applied.text()).toBe(202);
    if (state === "declined") await decide(request, c.email, "declined");
    if (state === "noterms" || state === "tech") await decide(request, c.email, "approved");
    c.token = await (async () => { await account(request, c.email, c.password); return signIn(request, c.email, c.password); })();
  }
});

test("every company URL and API, from a visitor and from each company that may not see jobs", async ({ request }) => {
  const id = site.requestId;
  const sentence = ["linens", "hospital floor", "carts of clean"];
  const body = offerBody({ kinds: ["transport"] });
  const states: Array<[string, QaCompany | null]> = [["signed_out", null], ["applied", co.applied], ["declined", co.declined], ["noterms", co.noterms], ["tech", co.tech], ["control_approved", co.elm]];
  const calls = (c: QaCompany | null) => [
    ["GET", "/api/site-worlds/pilot-offer"], ["GET", "/api/site-worlds/pilot-offer/mark"], ["PUT", "/api/site-worlds/pilot-offer", body],
    ["GET", "/api/site-worlds/tasks"], ["GET", `/api/site-worlds/tasks/${id}`], ["GET", `/api/site-worlds/jobs/${id}`], ["GET", `/api/site-worlds/jobs/${id}/summary.pdf`],
    ["POST", `/api/site-worlds/jobs/${id}/pilot-request`, { decision: "offer", statementVersion: "x" }], ["POST", `/api/site-worlds/tasks/${id}/interest`, { state: "interested", inputs: "x", statementVersion: "x" }],
    ["POST", `/api/site-worlds/jobs/${id}/video-ask`, {}], ["POST", `/api/site-worlds/jobs/${id}/simulation-request`, {}], ["GET", "/api/robot-team-access/me"],
    ["GET", `/api/site-worlds/tasks/${id}/thumbnail`], ["GET", "/api/workspace/deployment-embodiments"],
  ] as Array<[string, string, unknown?]>;
  const table: Record<string, any> = {};
  for (const [name, c] of states) {
    const token = c?.token ?? null; const ip = c?.ip ?? "10.11.45.99";
    const rows: Record<string, any> = {};
    for (const [method, path, data] of calls(c)) {
      const r = method === "PUT" ? await put(request, path, token, data, ip) : method === "GET" ? await call(request, "get", path, token, ip) : await call(request, "post", path, token, ip, data);
      rows[`${method} ${path.replace(id, ":job")}`] = { status: r.status, jobWordsLeaked: sentence.filter(w => r.text.toLowerCase().includes(w)), len: r.text.length, head: r.text.slice(0, 120) };
    }
    table[name] = rows;
  }
  save("company-url-matrix.json", table);
  // Nothing may have been saved by the PUT from a company that may not publish
  const saved: Record<string, any> = {};
  for (const word of ["applied", "declined", "noterms", "tech"]) saved[word] = await firestoreDoc(request, `pilotOffers/${companyIdOf(co[word].email)}`).then(d => !!d).catch(() => "err");
  record("matrixSavedOffers", saved);
  record("matrix", Object.fromEntries(Object.entries(table).map(([s, rows]) => [s, Object.fromEntries(Object.entries(rows as any).map(([k, v]: any) => [k, `${v.status}${v.jobWordsLeaked.length ? " LEAK:" + v.jobWordsLeaked : ""}`]))])));
});

test("a fourth offer, offers out of order, two people racing the same offer, a company with an offer that fits no job", async ({ request }) => {
  const fir = co.fir;
  const idx = async (i: number, kinds: string[]) => (await saveOffer(request, fir, { ...offerBody({ kinds: kinds as never }), offerIndex: i } as never, true));
  const third = await idx(3, ["cleaning"]);
  const first = await idx(1, ["transport"]);
  const second = await idx(2, ["palletizing"]);
  const thirdAgain = await idx(3, ["cleaning"]);
  const fourth = await idx(4, ["sorting"]);
  const zero = await saveOffer(request, fir, { ...offerBody({ kinds: ["sorting"] }), offerIndex: 0 } as never, true);
  record("offerIndex", { thirdBeforeSecond: [third.status, third.body?.error], first: first.status, second: second.status, thirdAfter: thirdAgain.status, fourth: [fourth.status, fourth.body?.error], zero: zero.status });
  // Two sessions of one account, the same new offer index at once
  const [a, b] = await Promise.all([saveOffer(request, co.elm, { ...offerBody({ kinds: ["sorting"] }), offerIndex: 2 } as never, true),
    saveOffer(request, co.elm, { ...offerBody({ kinds: ["packing_kitting"] }), offerIndex: 2 } as never, true)]);
  const elmList = await readOffer(request, co.elm);
  record("racedOffer2", { a: a.status, b: b.status, offers: elmList.body?.offers?.map((o: any) => [o.index, o.kinds]) });
  // Rates: out-of-bound and odd values
  const odd = async (sitePays: unknown, fleet?: unknown) => {
    const body: any = offerBody({ kinds: ["transport"] }); body.terms.sitePays = sitePays; if (fleet) body.terms.fleet = fleet;
    return (await saveOffer(request, co.elm, body, true)).status;
  };
  record("rateBounds", {
    negative: await odd({ kind: "per_item", low: -1, high: 5 }), huge: await odd({ kind: "monthly", low: 1, high: 99999999 }), nan: await odd({ kind: "once", low: 1, high: 2, setUp: -5 }),
    byRobotNoFleet: await odd({ kind: "by_robot" }), fleetNoRate: await odd({ kind: "by_robot" }, [{ kind: "mobile_arm" }]),
    fleetXss: await odd({ kind: "by_robot" }, [{ name: "<script>alert(1)</script>", kind: "mobile_arm", rates: { hour: 50 } }]),
    fleetPhone: await odd({ kind: "by_robot" }, [{ name: "Call 415 555 0199", kind: "mobile_arm", rates: { hour: 50 } }]),
    fleetEmail: await odd({ kind: "by_robot" }, [{ name: "x", maker: co.elm.email, kind: "mobile_arm", rates: { hour: 50 } }]),
    fleetContactPerson: await odd({ kind: "by_robot" }, [{ name: co.elm.contact, kind: "mobile_arm", rates: { hour: 50 } }]),
    fleetUrl: await odd({ kind: "by_robot" }, [{ name: "see elm-robotics.example.test/book", kind: "mobile_arm", rates: { hour: 50 } }]),
    fleetSeven: await odd({ kind: "by_robot" }, Array.from({ length: 12 }, (_, i) => ({ name: `R${i}`, kind: "mobile_arm", rates: { hour: 10 + i } })) ),
  });
  // Restore a plain offer for elm
  await saveOffer(request, co.elm, { kinds: ["transport"] });
  // The job's page: does an offer that fits no job show; may its company still send it?
  const dillOffers = (await siteOffers({ context: { request }, token: site.token } as never).catch(() => null));
  void dillOffers;
  const status = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/status`);
  const st = await status.json();
  const names = (st.companyStatus?.pilotOffers?.offers ?? []).map((o: any) => o.company.name);
  const send = await companyPilotPress(request, co.dill, site.requestId, "offer");
  const confirmNoAsk = await companyPilotPress(request, co.elm, site.requestId, "confirm");
  record("fitsNoJob", { siteSeesDill: names.includes(co.dill.name), siteSees: names, dillSend: [send.status, send.body], elmConfirmWithoutAsk: [confirmNoAsk.status, confirmNoAsk.body] });
  // A forged offer reference
  const forged = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/pilot-requests`, { headers: await csrf(request),
    data: { offerRef: `p-${crypto.randomBytes(16).toString("hex")}`, statementVersion: st.companyStatus?.pilotOffers?.introductionStatementVersion } });
  record("forgedOfferRef", [forged.status(), (await forged.text()).slice(0, 200)]);
});

test("two people at one company: a colleague on the same website is a second company; concurrent presses make one answer", async ({ request }) => {
  const colleague = company("elm", 30);
  colleague.email = `colleague@${new URL(co.elm.website).host}`; colleague.name = co.elm.name; colleague.website = co.elm.website; colleague.contact = "Casey Colleague";
  const applied = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": colleague.ip },
    data: { name: colleague.contact, email: colleague.email, company: colleague.name, website: colleague.website } });
  const rec = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(colleague.email)}`);
  await decide(request, colleague.email, "approved").catch(() => undefined);
  await account(request, colleague.email, colleague.password);
  colleague.token = await signIn(request, colleague.email, colleague.password);
  const accepted = await request.post(`${ORIGIN}/api/robot-team-access/accept-terms`, { headers: { ...await csrf(request), Authorization: `Bearer ${colleague.token}`, "X-Forwarded-For": colleague.ip },
    data: { acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION } });
  const colleagueOffer = await readOffer(request, colleague);
  const saved = await saveOffer(request, colleague, { kinds: ["transport"] });
  const st = await (await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(site.token)}/status`)).json();
  const names = (st.companyStatus?.pilotOffers?.offers ?? []).map((o: any) => `${o.company.name} | ${o.company.website}`);
  const publicList = await (await request.get(`${ORIGIN}/api/public/companies`)).json();
  record("colleague", { appliedStatus: applied.status(), distinctRecord: !!rec, acceptedTerms: accepted.status(), ownOfferSeen: colleagueOffer.body?.offer ?? null, savedOffer: saved.status,
    siteOffers: names, publicCardsNamedLikeElm: (publicList.companies ?? []).filter((c: any) => c.name === co.elm.name).length });
  co.colleague = colleague;
  // Concurrent: the same company presses Apply twice at once from two sessions
  const [x, y] = await Promise.all([companyAnswer(request, co.fir, site.requestId, "interested", "We do this daily."), companyAnswer(request, co.fir, site.requestId, "interested", "We do this daily.")]);
  const rows = await outbox(request, site.requestId);
  const answeredMails = rows.filter(r => /applied|answered|response/i.test(r.kind)).map(r => r.kind);
  record("doubleApply", { statuses: [x.status, y.status], mailsAboutAnswers: answeredMails.length, kinds: rows.map(r => r.kind) });
  // Two sessions press "Send my offer" at once
  const [s1, s2] = await Promise.all([companyPilotPress(request, co.elm, site.requestId, "offer"), companyPilotPress(request, co.elm, site.requestId, "offer")]);
  record("doubleSendOffer", { s1: [s1.status, s1.body], s2: [s2.status, s2.body] });
});

test("CSRF and token misuse on the new routes", async ({ request, playwright }) => {
  const bare = await pwRequest.newContext();
  const out: Record<string, any> = {};
  const elm = co.elm;
  // Company routes without CSRF (Bearer only), with a wrong one, and with a native-client header
  const body = offerBody({ kinds: ["transport"] });
  const noCsrf = await bare.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { Authorization: `Bearer ${elm.token}` }, data: body });
  const wrong = await bare.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { Authorization: `Bearer ${elm.token}`, "x-csrf-token": "0".repeat(64), Cookie: `csrf_token=${"1".repeat(64)}` }, data: body });
  const native = await bare.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { Authorization: `Bearer ${elm.token}`, "x-blueprint-native-client": "ios" }, data: body });
  const nativeNoBearer = await bare.put(`${ORIGIN}/api/site-worlds/pilot-offer`, { headers: { "x-blueprint-native-client": "ios" }, data: body });
  const pr = await bare.post(`${ORIGIN}/api/site-worlds/jobs/${site.requestId}/pilot-request`, { headers: { Authorization: `Bearer ${elm.token}` }, data: { decision: "offer", statementVersion: "x" } });
  out.companyCsrf = { putNoCsrf: noCsrf.status(), putWrong: wrong.status(), putNative: native.status(), putNativeNoBearer: nativeNoBearer.status(), pilotRequestNoCsrf: pr.status() };
  // The site's routes: with no CSRF pair, with the right token
  const t = site.token;
  const siteNoCsrf: Record<string, number> = {};
  for (const [p, d] of [[`/api/job-facts/${t}`, { key: "weight", code: "light" }], [`/api/job-facts/${t}/robot-kinds`, { robotKinds: [] }], [`/api/site-task-brief/${t}/introductions`, { alias: "A", statementVersion: "x" }],
    [`/api/site-task-brief/${t}/pilot-requests`, { offerRef: `p-${"a".repeat(32)}`, statementVersion: "x" }], [`/api/site-task-brief/${t}/follow-up`, { questionId: "success_target", answer: "x" }],
    [`/api/site-task-brief/${t}/task-statement`, { taskStatement: "x" }], [`/api/site-task-brief/${t}/confirm`, {}], [`/api/site-task-brief/${t}/items`, {}]] as Array<[string, unknown]>) {
    const r = await bare.post(`${ORIGIN}${p}`, { data: d as never }); siteNoCsrf[p.replace(t, ":token")] = r.status();
  }
  out.siteNoCsrf = siteNoCsrf;
  // Admin routes
  const admin = await staff(request);
  const waiting = company("wait", 20);
  const apply = async (c: QaCompany) => (await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": c.ip }, data: { name: c.contact, email: c.email, company: c.name, website: c.website } })).status();
  out.waitingApply = await apply(waiting);
  await decide(request, waiting.email, "approved");
  const id = companyIdOf(waiting.email);
  const newLink = async (path: string, token: string | null, withCsrf = true) => { const r = await (withCsrf ? request : bare).post(`${ORIGIN}${path}`, { headers: { ...(withCsrf ? await csrf(request) : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }, data: {} }); return [r.status(), (await r.text()).slice(0, 160)]; };
  out.newLink = {
    visitor: await newLink(`/api/admin/robot-team-access/${id}/new-link`, null), company: await newLink(`/api/admin/robot-team-access/${id}/new-link`, elm.token!),
    adminNoCsrf: await newLink(`/api/admin/robot-team-access/${id}/new-link`, admin, false), badId: await newLink(`/api/admin/robot-team-access/not-an-id/new-link`, admin),
    unknown: await newLink(`/api/admin/robot-team-access/${"0".repeat(64)}/new-link`, admin), pendingCompany: await newLink(`/api/admin/robot-team-access/${companyIdOf(co.applied.email)}/new-link`, admin),
    alreadyIn: await newLink(`/api/admin/robot-team-access/${companyIdOf(elm.email)}/new-link`, admin),
  };
  const [n1, n2] = await Promise.all([newLink(`/api/admin/robot-team-access/${id}/new-link`, admin), newLink(`/api/admin/robot-team-access/${id}/new-link`, admin)]);
  out.newLink.waitingDouble = [n1, n2];
  const rows = await outboxTo(request, waiting.email);
  out.waitingEmails = rows.map(r => ({ kind: r.kind, key: r.idempotencyKey.slice(0, 60), to: r.to }));
  const invitations = rows.map(r => /invitation=([^\s"<>]+)/.exec(r.body)?.[1]).filter(Boolean).map(v => decodeURIComponent(v!));
  out.invitationTokens = invitations.length;
  // The invitation: anyone holding it
  const holder = await pwRequest.newContext();
  const hdr = async () => ({ ...await csrf(holder), "X-Forwarded-For": "10.11.61.5" });
  const inspect = await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: await hdr(), data: { invitation: invitations[0] } });
  out.inspectByAnyone = { status: inspect.status(), body: await inspect.json().catch(() => null) };
  const payload = JSON.parse(Buffer.from(invitations[0]!.split(".")[0], "base64url").toString());
  const forgedEmail = `${Buffer.from(JSON.stringify({ ...payload, email: elm.email })).toString("base64url")}.${invitations[0]!.split(".")[1]}`;
  out.inspectForged = (await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: await hdr(), data: { invitation: forgedEmail } })).status();
  out.inspectNotAString = (await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: await hdr(), data: { invitation: { a: 1 } } })).status();
  const old = invitations[0]!; const fresh = invitations[invitations.length - 1]!;
  out.sameTokens = old === fresh;
  const noTermsRedeem = await holder.post(`${ORIGIN}/api/account-invitations/redeem`, { headers: await hdr(), data: { invitation: fresh, mode: "link" } });
  out.redeemWithoutTermsFlag = noTermsRedeem.status();
  const redeem = await holder.post(`${ORIGIN}/api/account-invitations/redeem`, { headers: await hdr(), data: { invitation: fresh, mode: "link", acceptedTerms: true } });
  const redeemBody = await redeem.json().catch(() => ({}));
  out.redeemByHolder = { status: redeem.status(), keys: Object.keys(redeemBody), signsIn: !!(redeemBody.customToken || redeemBody.token) };
  const redeem2 = await holder.post(`${ORIGIN}/api/account-invitations/redeem`, { headers: await hdr(), data: { invitation: old, mode: "link", acceptedTerms: true } });
  out.secondRedeem = [redeem2.status(), (await redeem2.text()).slice(0, 120)];
  // After a decline, an old invitation is dead
  await decide(request, waiting.email, "declined");
  const afterDecline = await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: await hdr(), data: { invitation: fresh } });
  out.inspectAfterDecline = afterDecline.status();
  // Re-approved: the earlier link
  await decide(request, waiting.email, "approved");
  const afterReapprove = await holder.post(`${ORIGIN}/api/account-invitations/inspect`, { headers: await hdr(), data: { invitation: old } });
  out.oldLinkAfterReapprove = afterReapprove.status();
  // Enumeration: the same answer for an approved, a declined, a waiting and an unknown address
  const answers: Record<string, string> = {};
  for (const [name, email] of [["approved", elm.email], ["declined", co.declined.email], ["waiting", co.applied.email], ["unknown", `nobody-${tag}@elsewhere.example.test`]] as const) {
    const r1 = await holder.post(`${ORIGIN}/api/robot-team-access/sign-in-link`, { headers: await hdr(), data: { email } });
    const r2 = await holder.post(`${ORIGIN}/api/robot-team-access/invitation`, { headers: await hdr(), data: { email } });
    const r3 = await holder.post(`${ORIGIN}/api/robot-team-access/email-link`, { headers: await hdr(), data: { email } });
    answers[name] = `${r1.status()} ${(await r1.text()).length} | ${r2.status()} ${(await r2.text()).length} | ${r3.status()} ${(await r3.text()).length}`;
  }
  out.enumeration = answers;
  const reapply = async (c: QaCompany) => { const r = await holder.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: await hdr(), data: { name: c.contact, email: c.email, company: c.name, website: c.website } }); return [r.status(), (await r.text()).slice(0, 80)]; };
  out.applyAgain = { approved: await reapply(elm), declined: await reapply(co.declined), waiting: await reapply(co.applied) };
  // Source tags on the application: junk, long, script, extra keys
  const tags = company("tags", 31);
  const tagged = await holder.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: await hdr(), data: { name: tags.contact, email: tags.email, company: tags.name, website: tags.website,
    arrivalSource: { ref: "<script>x</script>Dana.Reyes@Example.com " + "x".repeat(300), utmSource: "ok", referrerHost: "evil.example.test", utm_medium: "m", extra: { a: 1 }, name: "Dana" } } });
  const taggedRec: any = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(tags.email)}`);
  out.appliedWithTags = { status: tagged.status(), stored: taggedRec?.arrivalSource ?? null };
  save("company-csrf-links.json", out);
  record("csrfLinks", out);
  await bare.dispose(); await holder.dispose();
});

test("job link misuse on the brief's answers: a film link, an expired link, a spliced link, a company's token, another job's", async ({ request }) => {
  const other = await postJob(request, { email: `site-k-21-${tag}@example.test`, ip: "10.11.40.11" });
  const a = site, b = { requestId: other.requestId, token: other.token! };
  const forged = forgedTokensFor(a.token, b.requestId, b.token);
  const extra: Record<string, string> = {
    "film scope (own job)": mintJobToken(a.requestId, { scope: "film" }), "expired": mintJobToken(a.requestId, { exp: Math.floor(Date.now() / 1000) - 60 }),
    "company's Firebase token": co.elm.token!, "request_review kind": mintJobToken(a.requestId, { kind: "request_review" }),
  };
  const out: Record<string, any> = {};
  const before = JSON.stringify(await firestoreDoc(request, `inboundRequests/${b.requestId}`));
  for (const [name, token] of Object.entries({ ...forged, ...extra })) {
    const get = await request.get(`${ORIGIN}/api/job-facts/${encodeURIComponent(token)}/questions`);
    const post = await request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(token)}`, { headers: await csrf(request), data: { key: "weight", code: "light" } });
    const kinds = await request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(token)}/robot-kinds`, { headers: await csrf(request), data: { robotKinds: ["arm"] } });
    const intro = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/introductions`, { headers: await csrf(request), data: { alias: "A", statementVersion: "x" } });
    const pilot = await request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/pilot-requests`, { headers: await csrf(request), data: { offerRef: `p-${"a".repeat(32)}`, statementVersion: "x" } });
    const follow = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/follow-up`);
    const profile = await request.get(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/offer-profiles/p-${"a".repeat(32)}`);
    out[name] = [get.status(), post.status(), kinds.status(), intro.status(), pilot.status(), follow.status(), profile.status()];
  }
  const after = JSON.stringify(await firestoreDoc(request, `inboundRequests/${b.requestId}`));
  out._jobBRecordUnchanged = before === after;
  // The film link may answer nothing; the owner's own link may
  out._ownerControl = [(await request.get(`${ORIGIN}/api/job-facts/${encodeURIComponent(a.token)}/questions`)).status()];
  // The brief's custom answers: a code past the choices, a negative, a string, the wrong brief version
  const q = await (await request.get(`${ORIGIN}/api/job-facts/${encodeURIComponent(a.token)}/questions`)).json();
  const custom = (q.questions ?? []).find((x: any) => x.kind === "custom");
  const bad = async (data: unknown) => (await request.post(`${ORIGIN}/api/job-facts/${encodeURIComponent(a.token)}`, { headers: await csrf(request), data })).status();
  out._customBad = custom ? { pastChoices: await bad({ custom: custom.id, code: 99, version: q.version }), negative: await bad({ custom: custom.id, code: -1, version: q.version }),
    stringCode: await bad({ custom: custom.id, code: "<b>", version: q.version }), oldVersion: await bad({ custom: custom.id, code: 0, version: "old" }), noVersion: await bad({ custom: custom.id, code: 0 }),
    unknownId: await bad({ custom: "nope", code: 0, version: q.version }), hugeId: await bad({ custom: "x".repeat(5000), code: 0, version: q.version }) } : "no custom question (brief off in this run)";
  save("job-link-misuse.json", out);
  record("jobLinkMisuse", out);
  void payloadOf;
});

test("the company's emailed job link: a new-job sign-in link opened twice and by someone else; summary of the observations", async ({ request }) => {
  const rows = await outboxTo(request, co.elm.email);
  const jobMail = rows.find(r => /sign-in|capture|jobs\//i.test(r.body) && /job/i.test(r.kind));
  const token = jobMail ? /[?&](?:link|signin|token)=([^\s"<>&]+)/i.exec(jobMail.body)?.[1] : undefined;
  const bare = await pwRequest.newContext();
  const out: any = { mailKinds: rows.map(r => r.kind), found: !!token };
  if (token) {
    const redeem = async () => bare.post(`${ORIGIN}/api/robot-team-access/sign-in-link/redeem`, { headers: { ...await csrf(bare), "X-Forwarded-For": "10.11.62.7" }, data: { link: decodeURIComponent(token) } });
    const r1 = await redeem(); const r2 = await redeem();
    out.redeem = [r1.status(), r2.status(), (await r2.text()).slice(0, 120)];
  }
  record("jobMailLink", out);
  await bare.dispose();
  save("results-k2.json", results);
});
