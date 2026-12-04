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
import { ORIGIN, autoSend, deliverOutbox, outboxTo } from "../helpers/journey";
import { approvedCompany, companyG, publishOffer, offerBody, type Approved } from "./qa-g-lib";
import { MATRIX_ROWS, DUPLICATE_TEXT, type MatrixRow } from "./qa-matrix-data";
import { MATRIX_DIR, RUN, checkRow, companySurfaces, finding, leasedIp, leaks, newWatch, postRow, proveByEmailedLink, save,
  siteEmailFor } from "./qa-matrix-lib";
import fs from "node:fs";
import path from "node:path";
import { companyIdOf, signIn } from "../helpers/journey";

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

for (const row of MATRIX_ROWS) {
  test(`row ${row.id} (${row.viewport} px, taps ${row.taps})`, async ({ browser, request }) => {
    const watch = newWatch();
    const posted = await postRow(browser, row, watch);
    let out: Record<string, unknown> = { id: row.id };
    try {
      out = await checkRow(row, posted, request, reader);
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
