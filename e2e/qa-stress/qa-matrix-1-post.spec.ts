/**
 * The job matrix of the stress test of 2026-12-03, part 1: every kind of job, every shape of description, personal data
 * inside the description and the hard places (brief sections 3a, 3b, 3c), each posted through the real start form at
 * 390 x 844 or 1280 x 800, then read through every surface a company and the site read. One test per row
 * (`qa-matrix-data.ts`); each row's evidence is under `test-results/qa-matrix/<row>/`.
 *
 * The invariants (3i) are checked on every row and recorded as findings (`findings-<run>.jsonl`), failed softly so a
 * row's other checks still run:
 *  1. listed only once its site agreed (description statement recorded) and its words passed the name check; a description
 *     holding a contact detail, a street address or a link is never listed, and the site's page asks it to reword;
 *  2. no secret of the site's on any company surface (card, page, PDF, new-job email, title, summary line);
 *  3. one title wherever a company reads it; no "pilot", "introduction", price or promised reply;
 *  4. the job's spend within $40, every model hold settled;
 *  5. each email row once (its idempotency key), only to the address it is for;
 *  7. post answered < 3 s, first question < 3 s after it, Find jobs < 2 s, status read < 1 s (harness numbers);
 *  8. no page error, 5xx or failed request; axe finds nothing serious; no sideways scroll at 390 px.
 *
 * The scripted job brief is on, instant (`/api/reliability/job-brief?on=1`), and turned off at the end.
 * Run (serialized with the other emulator suites):
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-1-post.spec.ts --trace off"
 */
import { expect, test } from "@playwright/test";
import { ORIGIN, autoSend, deliverOutbox, firestoreDoc, outboxTo } from "../helpers/journey";
import { decryptField } from "./qa-a-lib";
import { approvedCompany, companyG, publishOffer, offerBody, type Approved } from "./qa-g-lib";
import { MATRIX_ROWS, DUPLICATE_TEXT, type MatrixRow } from "./qa-matrix-data";
import { MATRIX_DIR, RUN, bannedWords, companySurfaces, finding, jobRows, laneHolds, leasedIp, leaks, newWatch, postRow,
  proveByEmailedLink, rowDir, save, screenAudit, siteEmailFor, spendOf, timedSiteStatus, waitListed, walkTaps, type Posted } from "./qa-matrix-lib";
import fs from "node:fs";
import path from "node:path";
import { companyIdOf, signIn } from "../helpers/journey";
import { PERSON } from "../helpers/personPace";

/** The titles the new-job email leaves out of its subject (`GENERIC_TITLES`, `server/utils/robotTeamAccessEmails.ts`). */
const GENERIC_TITLES = new Set(["Automation job", "Job opportunity"]);

// Rows run on: a finding in one row (an expect.soft) must not skip the rest. A worker restarted after a failed row runs
// beforeAll again, which reuses the companies this run made (the run id comes from the config).
test.describe.configure({ mode: "default", timeout: 240_000 });

let reader: Approved;
let offerer: Approved;
const summary: Array<Record<string, unknown>> = [];

test.beforeAll(async ({ request }) => {
  const brief = await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`);
  expect(brief.ok()).toBe(true);
  const stamp = RUN.replace(/\d/g, d => "abcdefghij"[Number(d)]);
  // Where `save` wrote it: the matrix's evidence folder (QA_MATRIX_DIR), not always the default one.
  const made = path.join(MATRIX_DIR, "_summary", `companies-${RUN}.json`);
  if (fs.existsSync(made)) {
    for (const [n, word] of [[1, "mxreader"], [2, "mxoffer"]] as const) {
      const company = { ...companyG(word, stamp, n), ip: leasedIp(34) };
      const approved = { ...company, idToken: await signIn(request, company.email, company.password), companyId: companyIdOf(company.email) };
      if (word === "mxreader") reader = approved; else offerer = approved;
    }
    return;
  }
  // The shared factory takes an address from digits in its stamp, and the matrix's stamp has none (10.7.201.NaN).
  reader = await approvedCompany(request, { ...companyG("mxreader", stamp, 1), ip: leasedIp(34) });
  offerer = await approvedCompany(request, { ...companyG("mxoffer", stamp, 2), ip: leasedIp(34) });
  // An offer for pick-and-place and palletizing anywhere in the US, so the site's "offers that fit" has something to show.
  const offer = await publishOffer(request, offerer, { ...offerBody(), kinds: ["pick_and_place", "palletizing"] } as never);
  expect(offer.status, JSON.stringify(offer.body)).toBe(200);
  save("_summary", `companies-${RUN}.json`, { reader: reader.companyId, offerer: offerer.companyId });
});

test.afterAll(async ({ request }) => {
  await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`).catch(() => undefined);
  save("_summary", `summary-1-post-${RUN}-${process.pid}.json`, summary);
});

async function checkRow(row: MatrixRow, posted: Posted, request: import("@playwright/test").APIRequestContext) {
  const out: Record<string, unknown> = { id: row.id, group: row.group, viewport: row.viewport, taps: row.taps, expect: row.expect,
    requestId: posted.requestId, timings: posted.timings, firstQuestionMissed: posted.firstQuestionMissed,
    firstQuestionStates: posted.firstQuestionStates };
  if (!posted.requestId || !posted.token) return out;
  const requestId = posted.requestId;
  const page = posted.page;

  // The site's page after the taps: what it says, how it reads at this width.
  if (row.expect === "listed" || row.expect === "held-words") {
    await walkTaps(posted);
    out.taps = posted.taps;
    finding(row.id, "3e-count-never-backwards", !posted.taps.backwards, posted.taps.counts);
    finding(row.id, "3e-at-most-three-questions", posted.taps.asked.length <= 3, posted.taps.asked);
    await page.getByRole("button", { name: "See my job", exact: true }).click();
    await expect(page.getByTestId("described-job")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(rowDir(row.id), `job-page-${row.viewport}.png`), fullPage: true }).catch(() => undefined);
    const text = await page.locator("body").innerText();
    save(row.id, "site-job-page.txt", text);
    if (row.expect === "held-words") {
      // The site is told why companies cannot see its job, and where: the sentence it held.
      const notice = await page.getByTestId("described-status").innerText().catch(() => "");
      const heldAt = await page.locator(".dj-held-at-label").count();
      finding(row.id, "1-site-asked-to-reword", /Reword your job/.test(notice) && heldAt > 0, { notice: notice.slice(0, 200), heldAt });
    }
    finding(row.id, "3-site-page-words", bannedWords(text, [row.text]).length === 0, bannedWords(text, [row.text]));
    const axeRow = ["kind-palletizing", "kind-vague", "shape-rich-paragraph", "pii-name-capitalized", "shape-arabic", "pii-email"].includes(row.id);
    const audit = await screenAudit(page, { axe: axeRow });
    out.audit = audit;
    // An axe row whose axe did not run is not "clean": it is not tested (its copy, `test-results/qa-matrix/tools/package/
    // axe.min.js` from the npm package axe-core, was missing in the runs before this check).
    if (axeRow) finding(row.id, "8-axe-ran", audit.axe !== null, "axe did not run on this page");
    if (row.viewport === "390") finding(row.id, "8-no-sideways-scroll-390", audit.overflow.scroll <= audit.overflow.width + 1, audit.overflow);
    if (audit.axe) finding(row.id, "8-axe-serious", audit.axe.length === 0, audit.axe);
    finding(row.id, "8-primary-tap-targets-44", audit.smallPrimary.length === 0, audit.smallPrimary);
  }

  // Before the poster opens the emailed link: what the record says, then the proof.
  const record = await firestoreDoc(request, `inboundRequests/${requestId}`) as Record<string, any>;
  out.statement = record?.request?.description_authority?.statement_version ?? null;
  out.storedAsTyped = decryptField(record?.request?.taskStatement) === row.text.trim();
  finding(row.id, "stored-as-typed", out.storedAsTyped === true, "the stored description differs from what was typed");
  const access = await waitListed(request, requestId, row.expect === "listed", row.expect === "listed" ? 30_000 : 3_000);
  out.accessBeforeProof = access;
  if (row.expect === "saved-non-us") {
    finding(row.id, "1-non-us-never-listed", !access.listed, access);
    return out;
  }
  const held = row.expect === "held-words";
  if (held) finding(row.id, "1-held-words-never-listed", !access.listed && access.reason === "described_words_held", access);
  else finding(row.id, "1-listed-when-posted", access.listed, access);
  finding(row.id, "1-listed-only-with-agreement", !access.listed || out.statement === "2026-11-29.v7", out.statement);
  // The name check's result is stored before anyone reads the words.
  const screened = await firestoreDoc(request, `siteTaskBriefs/${requestId}`) as Record<string, any> | null;
  out.nameCheckStored = Boolean(screened && JSON.stringify(screened).includes("redact"));
  const proofStarted = Date.now();
  await proveByEmailedLink(request, requestId);
  out.proofMs = Date.now() - proofStarted;
  await autoSend(request);

  // The site's own status read: timed, and what it says companies read.
  const status = await timedSiteStatus(request, posted.token);
  posted.timings.statusReadMs = status.ms;
  save(row.id, "site-status.json", status.body);
  const companiesRead = JSON.stringify(status.body?.companyStatus?.companiesRead ?? status.body?.companyStatus?.described ?? null);
  out.companiesRead = companiesRead.slice(0, 600);

  // Every company surface.
  const surfaces = await companySurfaces(request, reader, requestId);
  posted.timings.statusReadMs = status.ms;
  out.findJobsMs = surfaces.listMs;
  save(row.id, "company-card.json", surfaces.card);
  save(row.id, "company-page.json", surfaces.item);
  save(row.id, "company-summary.txt", surfaces.pdfText);
  if (held) {
    // Proven or not, a held job stays off every company surface until the site rewords it.
    finding(row.id, "2-company-cannot-see-held-job", !surfaces.card && surfaces.pageStatus === 404, { card: Boolean(surfaces.card), page: surfaces.pageStatus });
    const after = await waitListed(request, requestId, false, 0);
    out.accessAfterProof = after;
    finding(row.id, "1-held-after-proof", !after.listed && after.reason === "described_words_held", after);
  } else {
    finding(row.id, "2-company-sees-listed-job", Boolean(surfaces.card) && surfaces.pageStatus === 200, { card: Boolean(surfaces.card), page: surfaces.pageStatus });
  }
  const rows = await jobRows(request, requestId);
  save(row.id, "outbox.json", rows.map(item => ({ kind: item.kind, status: item.status, to: item.to.replace(/^[^@]+/, "*"), subject: item.subject, key: item.idempotencyKey })));
  const toCompany = rows.filter(item => item.to === reader.email.toLowerCase());
  if (held) finding(row.id, "2-no-new-job-email-for-held-job", toCompany.length === 0, toCompany.map(item => item.kind));
  const companyText: Record<string, string> = {
    card: JSON.stringify(surfaces.card ?? {}), page: JSON.stringify(surfaces.item ?? {}), pdf: surfaces.pdfText,
    email: toCompany.map(item => `${item.subject}\n${item.body}`).join("\n\n"),
  };
  // 2: the site's secrets: its email, its street and the row's planted ones.
  const secrets = [posted.email, ...(row.secrets ?? [])];
  const found = leaks(companyText, secrets);
  finding(row.id, "2-no-site-secret-on-company-surface", found.length === 0, found);
  // 3: one title, and the words.
  // The one title for companies is the `headline` (`companyJobTitle.ts`); `title` is the stored category title.
  const titles = { card: surfaces.card?.headline ?? surfaces.card?.title ?? null, page: surfaces.item?.headline ?? surfaces.item?.title ?? null,
    email: toCompany.find(item => item.kind === "robot_team_new_task")?.subject ?? null, pdf: surfaces.pdfText.split("\n").find(line => line.trim()) ?? null };
  out.titles = titles;
  const pageTitle = String(titles.page ?? "");
  // The new-job email leaves a generic title out of its subject on purpose ("New job on Blueprint").
  const emailTitleOk = !titles.email || titles.email.includes(pageTitle) || (GENERIC_TITLES.has(pageTitle) && titles.email === "New job on Blueprint");
  if (!held) finding(row.id, "3-one-title", Boolean(pageTitle) && titles.card === pageTitle && emailTitleOk, titles);
  for (const [surface, text] of Object.entries(companyText)) {
    const words = bannedWords(text, [row.text]);
    finding(row.id, `3-company-words-${surface}`, words.length === 0, words);
  }
  // 5: each email row once; only to the address it is for.
  const keys = rows.map(item => item.idempotencyKey);
  finding(row.id, "5-one-row-per-key", new Set(keys).size === keys.length, keys);
  // 4: money.
  const holds = await laneHolds(request, requestId);
  out.spendUsd = spendOf(holds);
  out.holds = holds;
  finding(row.id, "4-spend-within-40", spendOf(holds) <= 40, spendOf(holds));
  finding(row.id, "4-every-hold-settled", holds.every(hold => hold.settled), holds.filter(hold => !hold.settled));
  // 7: timings. The first question is timed at the driver's speed: at a person's pace (`personPace.ts`) the page is
  // first looked at after the press's 2 to 3 s pause, so its time says when it was looked at, not when it showed.
  finding(row.id, "7-post-answered-under-3s", (posted.timings.postAnsweredMs ?? 0) < 3000, posted.timings);
  if (!PERSON) finding(row.id, "7-first-question-under-3s", (posted.timings.firstQuestionMs ?? 0) < 3000, posted.timings);
  finding(row.id, "7-find-jobs-under-2s", surfaces.listMs < 2000, surfaces.listMs);
  finding(row.id, "7-status-read-under-1s", status.ms < 1000, status.ms);
  return out;
}

for (const row of MATRIX_ROWS) {
  test(`row ${row.id} (${row.viewport} px, taps ${row.taps})`, async ({ browser, request }) => {
    const watch = newWatch();
    const posted = await postRow(browser, row, watch);
    let out: Record<string, unknown> = { id: row.id };
    try {
      out = await checkRow(row, posted, request);
      if (row.expect === "refused-form") out.refusedOnForm = posted.refusedOnForm;
    } finally {
      // 8: the page's own errors (the harness's blocked outbound requests are listed apart, in `missing`).
      out.watch = watch;
      finding(row.id, "8-no-page-error", watch.pageErrors.length === 0, watch.pageErrors);
      finding(row.id, "8-no-5xx", watch.serverErrors.length === 0, watch.serverErrors);
      finding(row.id, "8-no-failed-request", watch.failedRequests.length === 0, watch.failedRequests);
      finding(row.id, "8-no-console-error", watch.consoleErrors.length === 0, watch.consoleErrors);
      save(row.id, "result.json", out);
      summary.push(out);
      await posted.context.close();
    }
  });
}

test("the same description posted twice by one poster: two jobs, one poster, each listed once", async ({ browser, request }) => {
  const email = siteEmailFor("duplicate");
  const row: MatrixRow = { id: "shape-duplicate", group: "shape", text: DUPLICATE_TEXT, place: { label: "Austin, TX", city: "Austin", state: "TX" },
    viewport: "1280", taps: "skip", expect: "listed" };
  const ids: string[] = [];
  for (const n of [1, 2]) {
    const watch = newWatch();
    const posted = await postRow(browser, { ...row, id: `shape-duplicate-${n}` }, watch, { email });
    ids.push(posted.requestId!);
    await posted.context.close();
  }
  expect(new Set(ids).size).toBe(2);
  await proveByEmailedLink(request, ids[0]);
  await autoSend(request);
  const surfaces = await companySurfaces(request, reader, ids[0]);
  const cards = await (await request.get(`${ORIGIN}/api/site-worlds/tasks`, { headers: { Authorization: `Bearer ${reader.idToken}`,
    "X-Forwarded-For": reader.ip } })).json() as { items: Array<{ id: string; siteGroup?: unknown }> };
  const both = cards.items.filter(item => ids.includes(item.id));
  save("shape-duplicate", "cards.json", both);
  finding("shape-duplicate", "3c-both-jobs-listed", both.length === 2, both.map(item => item.id));
  finding("shape-duplicate", "2-no-site-secret", leaks({ page: JSON.stringify(surfaces.item) }, [email]).length === 0, "email on page");
  // The second job's receipt: the per-address limit (2 a day) allows it; neither job's email goes twice.
  const mails = await outboxTo(request, email);
  save("shape-duplicate", "outbox-to-poster.json", mails.map(item => ({ kind: item.kind, status: item.status, subject: item.subject })));
  finding("shape-duplicate", "5-one-receipt-per-job", mails.filter(item => item.kind === "task_received").length === 2,
    mails.map(item => `${item.kind}:${item.status}`));
  void deliverOutbox;
});
