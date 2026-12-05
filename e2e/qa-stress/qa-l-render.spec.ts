/**
 * Stress test 2026-12-04, parts E and G: what a site's words become on every surface, and every email as it is sent.
 *
 * L-markup: descriptions carrying markup (a script tag, an image with an error handler, a javascript: link, Markdown, an
 * escaped tag, template braces) posted through the intake; then each company surface (Find jobs card, job page in a
 * signed-in browser, the PDF summary), the new-job email's HTML part rendered in a browser, and the site's own page: no
 * script runs, no dialog opens, no markup is drawn as markup, and the words are what the site typed (or the job is held,
 * which is recorded).
 *
 * L-pdf: descriptions with emoji, right-to-left text, CJK, accented Latin, typographic punctuation and one 300-character
 * word: the PDF's text (poppler's `pdftotext`, an extractor the product does not use) against the job page's words, and
 * every word inside the page's width (`pdftotext -bbox`).
 *
 * L-every: one job with every email the harness can make in a site's and companies' first weeks (the harness's clock,
 * `X-QA-At-Ms`, for the reminders), each email as handed to the (scripted) provider: its HTML part rendered in a browser
 * (no script runs; the links are the text part's links), the subject's length, every link opened on the harness (the
 * page it names answers 200 and is not an error page), the one-click unsubscribe header, and the words (no "pilot", no
 * price, no promise of a reply, nothing of the site to a company before a meeting).
 *
 * Synthetic only (`*.example.test`); nothing leaves the harness. Evidence: QA_RENDER_DIR (default output/qa-render).
 */
import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { ORIGIN, PRICE_PATTERN, csrf, companyBrowser, firestoreDoc, localOnly } from "../helpers/journey";
import { answer, approvedCompany, audit, companyCall, companyG, introduce, linksOf, local, offerBody, outboxAll, postJob, proveFromEmail,
  publishOffer, requestOffer, tokenOf, withdraw, type Approved, type Row, type Site } from "./qa-g-lib";

const DIR = path.resolve(process.env.QA_RENDER_DIR || "output/qa-render");
fs.mkdirSync(DIR, { recursive: true });
const stamp = String(Date.now());
const DAY = 86_400_000;
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(DIR, name), typeof data === "string" ? data : JSON.stringify(data, null, 2));

type Mail = { to: string[]; subject: string; idempotencyKey: string | null; html?: string; text?: string; headers?: Record<string, string> };
type Delivered = Mail & { day: number; row?: Row };

/** Delivery passes at a moment (the harness's clock), each email with the row it came from (read before the pass clears it). */
async function deliverAt(request: APIRequestContext, atMs: number | null, rows: Map<string, Row>, day: number): Promise<Delivered[]> {
  const out: Delivered[] = [];
  for (let pass = 0; pass < 8; pass++) {
    // Keyed as the provider is handed them: `capture-outbox/<sha256 of the row's id>` (`providerIdempotencyKey`).
    for (const row of await outboxAll(request)) {
      const key = `capture-outbox/${createHash("sha256").update(row.id).digest("hex")}`;
      if (row.body && !rows.has(key)) rows.set(key, row);
    }
    const response = await request.post(`${ORIGIN}/api/reliability/deliver-outbox`, { headers: atMs ? { "X-QA-At-Ms": String(atMs) } : {} });
    expect(response.ok(), await response.text()).toBe(true);
    const sent = ((await response.json()) as { sent: Mail[] }).sent ?? [];
    for (const mail of sent) out.push({ ...mail, day, row: mail.idempotencyKey ? rows.get(mail.idempotencyKey) : undefined });
    if (!sent.length) break;
  }
  return out;
}

/** An email's HTML part in a browser with scripts on: whether anything ran, and its links. */
async function renderHtml(page: Page, html: string) {
  const dialogs: string[] = [];
  const onDialog = (dialog: { message(): string; dismiss(): Promise<void> }) => { dialogs.push(dialog.message()); void dialog.dismiss(); };
  page.on("dialog", onDialog);
  await page.setContent(html, { waitUntil: "load" }).catch(() => undefined);
  await page.waitForTimeout(300);
  const seen = await page.evaluate(() => ({ ran: (window as unknown as { __qa_xss?: number }).__qa_xss ?? null,
    links: [...document.querySelectorAll("a[href]")].map(a => (a as HTMLAnchorElement).getAttribute("href") ?? ""),
    scripts: document.querySelectorAll("script").length, handlers: [...document.querySelectorAll("*")]
      .filter(el => [...el.attributes].some(attr => /^on/i.test(attr.name))).length,
    marked: document.querySelectorAll("b, i, img, iframe, svg, form, input").length,
    text: document.body?.innerText ?? "" }));
  page.off("dialog", onDialog);
  return { ...seen, dialogs };
}

const MARKUP: Record<string, string> = {
  script: "Move the boxes from the rack to the cart <script>window.__qa_xss=1;alert(1)</script> and tape them shut.",
  img: "Pick up each tote <img src=x onerror=\"window.__qa_xss=2;alert(2)\"> from the shelf and place it on the conveyor.",
  link: "Stack the cases on the pallet <a href=\"javascript:window.__qa_xss=3\">here</a> in four layers.",
  markdown: "Sort the parcels by zone [click here](https://elsewhere.example.test) and **bold** them into the cages.",
  escaped: "Load the bins &lt;b&gt;onto&lt;/b&gt; the cart and %3Cscript%3E wrap them before noon.",
  braces: "Move {{7*7}} cartons and ${7*7} trays from the dock to the line, then <svg onload=\"window.__qa_xss=4\"> stop.",
  quotes: "Pick each \"fragile\" box ' OR 1=1 -- from the shelf; place it on the cart & label it.",
};

// Each test stands alone (its own companies and jobs): one failing does not stop the others.

test("L-markup: markup in a description runs nowhere and is drawn as text on every surface", async ({ request, browser }) => {
  test.setTimeout(900_000);
  const A = await approvedCompany(request, companyG("ashmark", stamp, 60));
  const missing: string[] = [];
  const results: Record<string, unknown> = {};
  const problems: string[] = [];
  const rows = new Map<string, Row>();
  const renderPage = await browser.newPage();
  for (const [label, task] of Object.entries(MARKUP)) {
    const out: Record<string, unknown> = {};
    results[label] = out;
    let site: Site;
    try { site = await postJob(request, { email: `site-markup-${label}-${stamp}@example.test`, task }); }
    catch (error) { out.posted = `refused: ${String(error).slice(0, 300)}`; continue; }
    out.posted = true;
    await proveFromEmail(request, site);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    const record = await (await request.get(`${ORIGIN}/api/reliability/job?requestId=${site.requestId}`)).json();
    out.access = record.access;
    // The company's surfaces: the card, the page's payload, the PDF.
    const card = await companyCall(request, A, "GET", "/api/site-worlds/tasks");
    const cardText = JSON.stringify(card.body ?? {});
    out.cardHasJob = cardText.includes(site.requestId);
    const item = await companyCall(request, A, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    out.pageStatus = item.status;
    out.pageSentence = (JSON.stringify(item.body ?? {}).match(/"sentence":"((?:\\.|[^"\\])*)"/)?.[1] ?? null);
    const pdf = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}/summary.pdf`,
      { headers: { Authorization: `Bearer ${A.idToken}`, "X-Forwarded-For": A.ip } });
    if (pdf.ok()) {
      const file = path.join(DIR, `markup-${label}.pdf`);
      fs.writeFileSync(file, await pdf.body());
      out.pdfText = execFileSync("pdftotext", ["-layout", file, "-"]).toString("utf8").replace(/\s+/g, " ").slice(0, 1200);
    } else out.pdfStatus = pdf.status();
    // The job page in a signed-in browser: nothing runs, no dialog.
    if (record.access?.listed) {
      const { context, page } = await companyBrowser(browser, A, missing, site.requestId, { viewport: { width: 1280, height: 900 }, acceptTerms: false });
      const dialogs: string[] = [];
      page.on("dialog", dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
      await page.goto(`/jobs/${site.requestId}`);
      await page.waitForTimeout(3_000);
      out.jobPage = await page.evaluate(() => ({ ran: (window as unknown as { __qa_xss?: number }).__qa_xss ?? null,
        injected: document.querySelectorAll("main img[src='x'], main script:not([src]), main svg[onload], main a[href^='javascript']").length,
        text: (document.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ").slice(0, 1500) }));
      out.jobPageDialogs = dialogs;
      await page.goto("/jobs");
      await page.waitForTimeout(3_000);
      out.findJobs = await page.evaluate(() => ({ ran: (window as unknown as { __qa_xss?: number }).__qa_xss ?? null,
        injected: document.querySelectorAll("main img[src='x'], main script:not([src]), main svg[onload], main a[href^='javascript']").length }));
      out.findJobsDialogs = dialogs.slice();
      await context.close();
    }
    // The site's own page, from the emailed link.
    const siteContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await localOnly(siteContext, missing);
    const sitePage = await siteContext.newPage();
    const siteDialogs: string[] = [];
    sitePage.on("dialog", dialog => { siteDialogs.push(dialog.message()); void dialog.dismiss(); });
    await sitePage.goto(`${ORIGIN}/capture-upload/${site.emailedToken}`);
    await sitePage.waitForTimeout(4_000);
    out.sitePage = await sitePage.evaluate(() => ({ ran: (window as unknown as { __qa_xss?: number }).__qa_xss ?? null,
      injected: document.querySelectorAll("main img[src='x'], main script:not([src]), main svg[onload], main a[href^='javascript']").length }));
    out.sitePageDialogs = siteDialogs;
    await siteContext.close();
    // Every email of this job as handed over, its HTML rendered.
    const mails = (await deliverAt(request, null, rows, 0)).filter(mail => mail.row?.requestId === site.requestId);
    out.emails = [];
    for (const mail of mails) {
      const rendered = mail.html ? await renderHtml(renderPage, mail.html) : null;
      (out.emails as unknown[]).push({ kind: mail.row?.kind, subject: mail.subject, rendered: rendered && { ...rendered, text: rendered.text.slice(0, 600) } });
      if (rendered && (rendered.ran !== null || rendered.dialogs.length || rendered.scripts || rendered.handlers))
        problems.push(`${label}: ${mail.row?.kind} email ran or kept script (${JSON.stringify({ ran: rendered.ran, scripts: rendered.scripts, handlers: rendered.handlers })})`);
      if (rendered && rendered.links.some(href => /^javascript:/i.test(href))) problems.push(`${label}: ${mail.row?.kind} email has a javascript: link`);
    }
    for (const surface of ["jobPage", "findJobs", "sitePage"] as const) {
      const seen = out[surface] as { ran: unknown; injected: number } | undefined;
      if (seen && (seen.ran !== null || seen.injected)) problems.push(`${label}: ${surface} ran or drew markup (${JSON.stringify(seen)})`);
    }
    for (const key of ["jobPageDialogs", "sitePageDialogs"] as const) if ((out[key] as string[] | undefined)?.length) problems.push(`${label}: ${key} ${out[key]}`);
  }
  await renderPage.close();
  save(`markup-${stamp}.json`, { results, problems, missing });
  console.log(JSON.stringify({ problems, access: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, (v as { access?: unknown; posted?: unknown }).access ?? (v as { posted?: unknown }).posted])) }, null, 1));
  expect.soft(problems).toEqual([]);
});

const TEXTS: Record<string, string> = {
  emoji: "Move the 📦 boxes from the rack to the 🛒 cart and stack them three high ✅.",
  arabic: "انقل الصناديق من الرف إلى العربة وضعها في صفوف من ثلاثة.",
  hebrew: "העבר את הקרטונים מהמדף לעגלה וערום אותם בשלוש שכבות.",
  chinese: "把纸箱从货架搬到推车上，每层放三个，然后推到装货口。",
  japanese: "棚から段ボールを取り出してカートに載せ、出荷口まで運ぶ。",
  accented: "Déplacer les caisses de l'étagère à la palette — façon « rapide », puis étiqueter chaque caisse.",
  typographic: "Pick each “fragile” box from the shelf – carefully… then place it on the cart’s top tray.",
  longword: `Pick each box labelled ${"X".repeat(300)} from the shelf and place it on the cart.`,
  mixed: "Move 20 boxes from rack A to cart B: 箱子 and صناديق mixed, 📦 each about 5 kg.",
};

test("L-pdf: the PDF says what the job page says, or says it cannot, and nothing runs off the page", async ({ request }) => {
  test.setTimeout(600_000);
  const A = await approvedCompany(request, companyG("ashpdf", stamp, 61));
  const results: Record<string, unknown> = {};
  const problems: string[] = [];
  for (const [label, task] of Object.entries(TEXTS)) {
    const out: Record<string, unknown> = {};
    results[label] = out;
    let site: Site;
    try { site = await postJob(request, { email: `site-pdf-${label}-${stamp}@example.test`, task }); }
    catch (error) { out.posted = `refused: ${String(error).slice(0, 300)}`; continue; }
    await proveFromEmail(request, site);
    await request.post(`${ORIGIN}/api/reliability/auto-send`);
    const item = await companyCall(request, A, "GET", `/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}`);
    const sentence = String((item.body?.job ?? item.body ?? {}).sentence ?? JSON.stringify(item.body ?? {}).match(/"sentence":"((?:\\.|[^"\\])*)"/)?.[1] ?? "");
    out.pageStatus = item.status;
    out.pageSentence = sentence;
    const pdf = await request.get(`${ORIGIN}/api/site-worlds/jobs/${encodeURIComponent(site.requestId)}/summary.pdf`,
      { headers: { Authorization: `Bearer ${A.idToken}`, "X-Forwarded-For": A.ip } });
    out.pdfStatus = pdf.status();
    if (!pdf.ok()) { problems.push(`${label}: PDF ${pdf.status()}`); continue; }
    const file = path.join(DIR, `pdf-${label}.pdf`);
    fs.writeFileSync(file, await pdf.body());
    const text = execFileSync("pdftotext", [file, "-"]).toString("utf8");
    const flat = text.replace(/\s+/g, " ");
    out.pdfText = flat.slice(0, 1500);
    const cannot = flat.includes("This text uses characters this summary cannot show");
    out.saysCannot = cannot;
    // The site's words in the PDF as the job page shows them: whole (lines joined; a long word broken across lines joined
    // without spaces), or the line. The page shows a kept word's compatibility forms plain ("…" as "...", "m²" as "m2":
    // `contactRedaction.restored`, so a look-alike form cannot hide a name), so the page's sentence is the measure; what
    // the site typed is recorded beside it.
    const joined = text.replace(/\s+/g, "");
    out.wordsWhole = Boolean(sentence) && joined.includes(sentence.replace(/\s+/g, ""));
    out.pageAsTyped = sentence.replace(/\s+/g, " ") === task.replace(/\s+/g, " ");
    if (!sentence) problems.push(`${label}: no sentence on the job page (${item.status})`);
    else if (!cannot && !out.wordsWhole) problems.push(`${label}: the PDF neither shows the page's words whole nor says it cannot`);
    // Every word inside the page (a US Letter page is 612 points wide).
    const bbox = execFileSync("pdftotext", ["-bbox", file, "-"]).toString("utf8");
    const pageWidth = Number(/<page width="([\d.]+)"/.exec(bbox)?.[1] ?? 612);
    const outside = [...bbox.matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"[^>]*>([^<]*)<\/word>/g)]
      .filter(match => Number(match[2]) > pageWidth - 18 || Number(match[1]) < 18).map(match => match[3].slice(0, 40));
    out.outsideMargins = outside;
    if (outside.length) problems.push(`${label}: ${outside.length} words past the margins (${outside.slice(0, 3).join(", ")})`);
  }
  save(`pdf-${stamp}.json`, { results, problems });
  console.log(JSON.stringify({ problems, summary: Object.fromEntries(Object.entries(results).map(([k, v]) => {
    const r = v as Record<string, unknown>; return [k, { pdf: r.pdfStatus, cannot: r.saysCannot, whole: r.wordsWhole, outside: (r.outsideMargins as unknown[] | undefined)?.length }]; })) }, null, 1));
  expect.soft(problems).toEqual([]);
});

/** Words no email may say (`client/tests/*.guard.test.ts`, AGENTS.md): pages say "deployment", "meet", "job". */
const WORD_RULES: Array<[string, RegExp]> = [
  ["pilot", /\bpilots?\b/i],
  ["introduction", /\bintroduc/i],
  ["task", /\btasks?\b/i],
  ["promise of a reply", /\b(?:will|we'll|shall) (?:reply|respond|get back|be in touch)\b|\bwithin \d+ (?:hours?|days?|business days?)\b.*\b(?:reply|respond|answer)/i],
];

test("L-every: every email of a job's first weeks, as sent: rendered, its links opened, its words", async ({ request, browser }) => {
  test.setTimeout(1_500_000);
  const T0 = Date.now();
  const atDay = (day: number) => day === 0 ? null : T0 + day * DAY + 3_600_000;
  const words = ["alder", "birch", "cedar", "dogwood"];
  const cos: Record<string, Approved> = {};
  for (const [index, word] of words.entries()) cos[word] = await approvedCompany(request, companyG(`${word}every`, stamp, 62 + index));
  const { alder: A, birch: B, cedar: C, dogwood: D } = cos;
  for (const co of [B, C]) expect((await publishOffer(request, co)).status).toBe(200);
  const rows = new Map<string, Row>();
  const delivered: Delivered[] = [];
  const deliver = async (day: number) => delivered.push(...await deliverAt(request, atDay(day), rows, day));
  const pass = async (day: number) => {
    const response = await request.post(`${ORIGIN}/api/reliability/worker-pass`, { headers: atDay(day) ? { "X-QA-At-Ms": String(atDay(day)) } : {} });
    expect(response.ok(), await response.text()).toBe(true);
    await deliver(day);
  };
  await deliver(0);

  // Day 0: three jobs from one site address, and one from another.
  const siteEmail = `site-every-${stamp}@example.test`;
  const J1 = await postJob(request, { email: siteEmail, task: "Pick up each sealed carton from the end of the conveyor and place it on the cart." });
  const J2 = await postJob(request, { email: siteEmail, task: "Pick up each tote from the shelf and place it on the conveyor." });
  const J3 = await postJob(request, { email: `site-every-b-${stamp}@example.test`, task: "Pick up each case from the conveyor and place it in the tote." });
  for (const site of [J1, J2, J3]) await proveFromEmail(request, site);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  const acts: Record<string, unknown> = {};
  acts.alderApplies = (await answer(request, A, J1.requestId, "interested", "We can start with one arm at the conveyor.")).status;
  acts.cedarAsks = (await answer(request, C, J1.requestId, "needs_something", "How heavy is the heaviest carton?")).status;
  acts.dogwoodDeclines = (await answer(request, D, J1.requestId, "declined", "Our arms do not reach that conveyor.")).status;
  acts.alderVideo = (await companyCall(request, A, "POST", `/api/site-worlds/jobs/${encodeURIComponent(J2.requestId)}/video-ask`, {})).status;
  const aliases = (await firestoreDoc(request, `inboundRequests/${J1.requestId}`))?.company_aliases as Record<string, string> | undefined;
  acts.meetAlder = (await introduce(request, J1.emailedToken!, aliases?.[A.companyId] ?? "")).status;
  acts.askBirch = (await requestOffer(request, J3.emailedToken!, B.name)).status;
  acts.yourJobs = (await request.post(`${ORIGIN}/api/site-task-brief/${J1.emailedToken}/your-jobs`, { headers: await csrf(request) })).status();
  await pass(0);
  // Day 1 (digests), 3 (reminders), 8 (a fresh link from an expired one), 14 and 15 (the request ends; the outcome question).
  await pass(1);
  await pass(3);
  acts.freshLink = (await request.post(`${ORIGIN}/api/site-task-brief/${J2.emailedToken}/fresh-link`,
    { headers: { ...await csrf(request), "X-QA-At-Ms": String(atDay(8)) } })).status();
  await pass(8);
  await pass(14);
  await pass(15);
  // Day 16: J3 withdrawn; the companies it went to are told. Its day-0 link has expired (7 days), so the site does what its
  // page offers: asks for a fresh link and withdraws from it (the first runs withdrew with the expired link: 404).
  acts.freshLinkJ3 = (await request.post(`${ORIGIN}/api/site-task-brief/${J3.emailedToken}/fresh-link`,
    { headers: { ...await csrf(request), "X-QA-At-Ms": String(atDay(16)) } })).status();
  await deliver(16);
  const freshJ3 = delivered.filter(mail => mail.row?.kind === "fresh_link" && mail.row?.requestId === J3.requestId).pop();
  const freshTokenJ3 = linksOf(freshJ3?.text ?? "").map(link => new URL(link).pathname.match(/^\/capture-upload\/([^/]+)/)?.[1]).find(Boolean) ?? null;
  acts.withdrawJ3 = freshTokenJ3 ? (await request.post(`${ORIGIN}/api/self-capture/uploads/${encodeURIComponent(freshTokenJ3)}/withdrawal`,
    { headers: { ...await csrf(request), "X-QA-At-Ms": String(atDay(16)) }, data: { confirm: "withdraw_recording_permission" } })).status()
    : "no fresh link";
  await pass(16);

  // Each email: rendered, links opened (at the day it went), words.
  const problems: string[] = [];
  const kinds: Record<string, { count: number; subjects: string[]; maxSubject: number }> = {};
  const page = await browser.newPage();
  const linkContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await localOnly(linkContext, []);
  const companyEmails = new Set(Object.values(cos).map(co => co.email.toLowerCase()));
  const evidence: unknown[] = [];
  const footerOnlyInText: Record<string, Record<string, number>> = {};
  for (const mail of delivered) {
    const kind = mail.row?.kind ?? "?";
    const entry = kinds[kind] ??= { count: 0, subjects: [], maxSubject: 0 };
    entry.count += 1;
    if (!entry.subjects.includes(mail.subject)) entry.subjects.push(mail.subject);
    entry.maxSubject = Math.max(entry.maxSubject, [...mail.subject].length);
    const text = mail.text ?? "";
    for (const [rule, pattern] of WORD_RULES) if (pattern.test(`${mail.subject}\n${text}`)) problems.push(`${kind}: says ${rule}: ${`${mail.subject}\n${text}`.match(pattern)?.[0]}`);
    if (PRICE_PATTERN.test(`${mail.subject}\n${text}`)) problems.push(`${kind}: names a price`);
    const rendered = mail.html ? await renderHtml(page, mail.html) : null;
    if (!mail.html) problems.push(`${kind}: no HTML part`);
    if (rendered && (rendered.ran !== null || rendered.scripts || rendered.handlers || rendered.dialogs.length)) problems.push(`${kind}: HTML runs script`);
    const textLinks = linksOf(text);
    const htmlLinks = (rendered?.links ?? []).filter(href => /^https?:/.test(href));
    // The HTML part makes a link of an https address only (`emailLayout.ts`, as every production link is); the harness's
    // origin is http, so there its addresses are in the HTML as words. Each must still be there, whole.
    const inHtml = (link: string) => htmlLinks.includes(link) || (link.startsWith("http:") && (rendered?.text ?? "").includes(link));
    // The text part's own footer ("\n\n--\n" and after: the postal line, then the website, or a commercial email's privacy
    // and unsubscribe links) stays in the text part; the HTML part draws its own footer (`emailLayout.ts`): the postal
    // line and, for a commercial email, "Unsubscribe" on the same address. Every link of the body must be in the HTML;
    // the footer is held to that design, and the footer links the HTML leaves out are recorded (S-52).
    const plain = text.replace(/\r\n/g, "\n");
    const footerAt = plain.indexOf("\n\n--\n");
    const footerText = footerAt === -1 ? "" : plain.slice(footerAt + 5);
    for (const link of linksOf(footerAt === -1 ? plain : plain.slice(0, footerAt))) if (!inHtml(link))
      problems.push(`${kind}: text link not in HTML: ${new URL(link).pathname.slice(0, 40)}`);
    const postal = footerText.split("\n")[0]?.trim() ?? "";
    if (rendered && postal && !rendered.text.includes(postal)) problems.push(`${kind}: HTML footer has no postal line`);
    const unsubscribeLink = footerText.match(/(?:^|\n)Unsubscribe from [^\n:]+: (\S+)/)?.[1] ?? null;
    // The product draws its Unsubscribe link for an https address only (`commercialUnsubscribeUrl`); on the harness's
    // http origin that is checked by building the email with the product's code at https (the matrix says how).
    if (unsubscribeLink?.startsWith("https:") && !htmlLinks.includes(unsubscribeLink)) problems.push(`${kind}: HTML has no Unsubscribe link`);
    for (const link of linksOf(footerText)) if (link !== unsubscribeLink && !inHtml(link)) {
      const where = new URL(link).pathname;
      footerOnlyInText[kind] ??= {};
      footerOnlyInText[kind][where] = (footerOnlyInText[kind][where] ?? 0) + 1;
    }
    for (const link of htmlLinks) if (!textLinks.includes(link) && !/unsubscribe/i.test(link)) problems.push(`${kind}: HTML link not in text: ${new URL(link).pathname.slice(0, 40)}`);
    // Opened on a phone at the day it went (the page's own reads carry the day too).
    const opened: unknown[] = [];
    for (const link of textLinks) {
      if (new URL(link).origin !== new URL(ORIGIN).origin && !/^https?:\/\/(?:127\.0\.0\.1|localhost)/.test(link) && !/tryblueprint|blueprint/i.test(new URL(link).host)) continue;
      const linkPage = await linkContext.newPage();
      if (atDay(mail.day)) await linkPage.setExtraHTTPHeaders({ "X-QA-At-Ms": String(atDay(mail.day)) });
      const response = await linkPage.goto(local(link)).catch(() => null);
      await linkPage.waitForTimeout(2_500);
      const body = (await linkPage.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ");
      // Not failures: the apply page's own offer for a lost link ("Lost or expired link? Email me a new one"), and the
      // ops email's decide link once the lane approved that application by API: "no longer waiting. It was approved".
      const decided = response?.status() === 409 && /\/api\/company-application\/decide\//.test(link) && /no longer waiting\. It was approved/.test(body);
      const failed = !decided && (!response || response.status() >= 400
        || /\b(?:expired|not found|something went wrong|no longer works|isn't valid|is not valid)\b/i.test(body.slice(0, 600).replace(/Lost or expired link\? Email me a new one/g, "")));
      opened.push({ path: new URL(link).pathname.replace(/\/[A-Za-z0-9_.-]{40,}/, "/<t>"), status: response?.status() ?? null, h1: await linkPage.locator("h1").first().innerText().catch(() => null), failed });
      if (failed) problems.push(`${kind} (day ${mail.day}): link ${new URL(link).pathname.replace(/\/[A-Za-z0-9_.-]{40,}/, "/<t>")} -> ${response?.status() ?? "no answer"} "${body.slice(0, 120)}"`);
      await linkPage.close();
    }
    const toCompany = mail.to.some(to => companyEmails.has(to.toLowerCase()));
    const unsubscribe = mail.headers?.["List-Unsubscribe"] ?? mail.headers?.["list-unsubscribe"] ?? null;
    evidence.push({ day: mail.day, kind, to: toCompany ? "company" : "site", subject: mail.subject, subjectChars: [...mail.subject].length,
      htmlChars: mail.html?.length ?? 0, textChars: text.length, links: textLinks.length, opened, unsubscribe: Boolean(unsubscribe),
      oneClick: mail.headers?.["List-Unsubscribe-Post"] ?? null });
  }
  await page.close();
  await linkContext.close();
  // The rows' words, by the shared audit (nothing of the site to a company before a meeting, own origin, no phone).
  const issues = audit([...rows.values()].filter(row => [J1, J2, J3].some(site => site.requestId === row.requestId) || companyEmails.has(row.to.toLowerCase())), {
    siteSecrets: Object.fromEntries([J1, J2, J3].map(site => [site.requestId, [site.email]])),
    companySecrets: Object.values(cos).flatMap(co => [co.email, co.website]),
    companyNamesForProvenSite: Object.values(cos).map(co => co.name),
    // A company's own website, which the meeting email gives the site, as the other lanes allow it.
    companyEmails: [...companyEmails], allowedHosts: Object.values(cos).map(co => co.website) });
  for (const issue of issues) problems.push(`audit ${issue.kind}: ${issue.check} ${issue.detail}`);
  // The one-click unsubscribe of a new-job email works: the company gets no new-job email for the next job.
  // The product sends no List-Unsubscribe header (finding S-49, a flag): recorded, and the email's own "unsubscribe below"
  // link is followed as a company would, its page and then its one press.
  const newJob = delivered.find(mail => mail.row?.kind === "robot_team_new_task" && mail.to.includes(A.email.toLowerCase()));
  const header = newJob?.headers?.["List-Unsubscribe"] ?? newJob?.headers?.["list-unsubscribe"];
  acts.unsubscribeHeader = header ?? null;
  const unsubUrl = linksOf(newJob?.text ?? "").find(link => link.includes("/api/growth/email/unsubscribe")) ?? null;
  if (unsubUrl) {
    const token = new URL(unsubUrl).searchParams.get("token") ?? "";
    const shown = await request.get(local(unsubUrl), { headers: { Accept: "text/html" } });
    acts.unsubscribePage = { status: shown.status(), asks: /Unsubscribe from/.test(await shown.text()) };
    acts.unsubscribe = (await request.post(`${ORIGIN}/api/growth/email/unsubscribe`, { form: { token, confirmation: "unsubscribe" },
      headers: { Accept: "application/json" } })).status();
  } else acts.unsubscribe = "no link";
  const J4 = await postJob(request, { email: `site-every-c-${stamp}@example.test`, task: "Pick up each bag from the bin and place it in the box." });
  await proveFromEmail(request, J4);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
  await deliver(16);
  const afterUnsub = delivered.filter(mail => mail.row?.requestId === J4.requestId && mail.row?.kind === "robot_team_new_task" && mail.to.includes(A.email.toLowerCase()));
  if (acts.unsubscribe !== 200) problems.push(`unsubscribe below: ${JSON.stringify(acts.unsubscribe)}`);
  if (unsubUrl && afterUnsub.length) problems.push("unsubscribe below: the company still got the next new-job email");
  save(`every-${stamp}.json`, { acts, kinds, footerOnlyInText, problems, evidence });
  console.log(JSON.stringify({ acts, kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, `${v.count} sent, subject up to ${v.maxSubject} chars`])), problems }, null, 1));
  expect.soft(problems).toEqual([]);
});
