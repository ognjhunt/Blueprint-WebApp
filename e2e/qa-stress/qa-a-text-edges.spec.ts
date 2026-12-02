/**
 * Lane A, stress test 2026-11-29: the posting matrix, part 2 (how the sentence is written). Each case is one job posted as
 * a guest through the real start form: all lower case, ALL CAPITALS, typos, Spanish, German (capitalised nouns), emoji,
 * leading and trailing whitespace, a newline, only punctuation or emoji (asked for on the form, A-13), one word, and the description's one length limit (5,000
 * characters since 2026-11-30, `JOB_DESCRIPTION_MAX_LENGTH`) exactly at it and one over, on the form and on both routes. No company is
 * approved in this run.
 *
 * Cases whose kind the rule-based reading cannot give (typos, Spanish, German) are recorded with the kind a reader gives
 * them in `gapFamily` and asserted only in the expected-to-fail test at the end (findings A-8, A-9).
 *
 * Run: /home/user/qa-tools/slot --emu -- 'npx playwright test --config playwright.qa-stress.config.ts --trace off --workers=1
 *   --output=/home/user/Blueprint-WebApp/qa-2026-11-29/a/pw-out e2e/qa-stress/qa-a-text-edges.spec.ts'
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { ORIGIN, csrf, firestoreDoc, jobRecord, outbox } from "../helpers/journey";
import { JOB_DESCRIPTION_MAX_LENGTH as MAX, jobDescriptionTooLong } from "../../client/src/lib/jobDescriptionLimit";
import { EVIDENCE, accessAfterProof, decryptField, openEmailedLink, postJob, readResults, siteAccount, signIn, type JobCase } from "./qa-a-lib";
import { pickSitePlace } from "../helpers/sitePlace";

const RUN = "text-edges";
let n = 200;
const guest = (id: string, task: string, expectFamily: string, extra: Partial<JobCase> & { gapFamily?: string } = {}) => {
  n++;
  return { id, task, expectFamily, poster: { kind: "guest", email: `site-a-${n}@example.test` }, ip: `10.1.2.${n - 200}`,
    place: { kind: "typed", text: ["Austin, TX", "Columbus, OH", "Reno, NV", "Denver, CO"][n % 4], country: "us" },
    taps: (["first", "skip", "not-sure", "mixed"] as const)[n % 4], ...extra } as JobCase & { gapFamily?: string };
};

/** A sentence of exactly `length` characters (JavaScript's length, as the form and the routes count). */
const sentenceOf = (length: number) => {
  const base = "Stack each sealed carton from the conveyor onto the pallet, keeping the labels facing out. ";
  return (base.repeat(Math.ceil(length / base.length)).slice(0, length - 1) + ".").replace(/ \.$/, "..");
};

const CASES = [
  guest("lower-palletize", "stack each sealed carton from the conveyor onto the pallet", "Palletizing", { taps: "first" }),
  guest("lower-mop", "mop the hard floors in the packing hall every night", "Cleaning"),
  guest("caps-palletize", "STACK EACH SEALED CARTON FROM THE CONVEYOR ONTO THE PALLET", "Palletizing"),
  guest("caps-mop", "MOP THE HARD FLOORS IN THE PACKING HALL EVERY NIGHT AFTER THE LAST SHIFT", "Cleaning", { taps: "first" }),
  guest("caps-depalletize", "TAKE EACH CARTON OFF THE INCOMING PALLET AND PUT IT ON THE CONVEYOR", "Depalletizing"),
  guest("typo-mop", "mop the hrad flors in the packng hall evry nite", "Cleaning"),
  guest("typo-palletize", "stak each seald carton from the conveyer onto the palet", "Other", { gapFamily: "Palletizing" }),
  guest("spanish-palletize", "Apilar cada caja sellada de la cinta transportadora en el palé", "Other", { gapFamily: "Palletizing" }),
  guest("spanish-mop", "Fregar los suelos de la nave de embalaje cada noche", "Other", { gapFamily: "Cleaning" }),
  guest("german-palletize", "Jeden versiegelten Karton vom Förderband auf die Palette stapeln", "Other", { gapFamily: "Palletizing", taps: "first" }),
  guest("german-mop", "Die Böden in der Packhalle jede Nacht nach der letzten Schicht wischen", "Other", { gapFamily: "Cleaning" }),
  guest("emoji-palletize", "📦 Stack each sealed carton from the conveyor onto the pallet 📦", "Palletizing", { taps: "first" }),
  guest("whitespace", "   \t Stack each sealed carton from the conveyor onto the pallet   \n", "Palletizing"),
  guest("newline-palletize", "Stack each sealed carton from the conveyor\nonto the pallet", "Palletizing", { taps: "first" }),
  guest("newline-mop", "Mop the hard floors\nin the packing hall every night", "Cleaning"),
  guest("one-word", "Palletize", "Palletizing"),
  guest("limit-exact", sentenceOf(MAX), "Palletizing", { taps: "skip" }),
  guest("limit-exact-padded", `   ${sentenceOf(MAX)}   `, "Palletizing", { taps: "skip" }),
  guest("limit-emoji", `${sentenceOf(MAX - 2)}📦`, "Palletizing", { taps: "skip", note: "the limit less two letters and one emoji: the limit by JavaScript's count" }),
];
/** A-13, fixed (owner-approved): a sentence with no letter in it is asked for on the form like an empty one. */
const NO_WORDS = [
  guest("emoji-only", "🧹🧽✨", "Other", { refusedWith: "Say what the robot should do." }),
  guest("punctuation-only", "...!!!???", "Other", { refusedWith: "Say what the robot should do." }),
];
const OVER = [
  guest("limit-over", sentenceOf(MAX + 1), "Palletizing"),
  guest("limit-over-emoji", `${sentenceOf(MAX - 1)}📦`, "Palletizing", { note: "the limit less one letter and one emoji: one over by JavaScript's count, the limit as a person counts" }),
];


const firm = CASES.filter(job => !job.gapFamily);
const gaps = CASES.filter(job => job.gapFamily);
const groups = [firm.slice(0, 9), firm.slice(9), gaps];
for (const [index, group] of groups.entries()) {
  test(`posting matrix: how the sentence is written ${index + 1} (${group.length} jobs)`, async ({ browser, request }) => {
    const missing: string[] = [];
    for (const job of group) {
      const { result, context } = await postJob(browser, request, job, RUN, missing);
      await context.close();
      expect.soft(result.posted, `${job.id}: posted`).toBe(true);
      expect.soft(result.sentenceStoredAsTyped, `${job.id}: sentence stored as typed (trimmed)`).toBe(true);
      expect.soft(result.stored?.statementVersion, `${job.id}: statement`).toBe("2026-11-29.v7");
      expect.soft(result.family, `${job.id}: kind of ${JSON.stringify(job.task.slice(0, 80))}`).toBe(job.expectFamily);
      expect.soft(result.tapsOk, `${job.id}: the questions asked are the kind's`).toBe(true);
      if (result.answered) expect.soft(result.answersStoredAsChosen, `${job.id}: answers stored as chosen`).toBe(true);
      expect.soft(result.copyProblems, `${job.id}: what the site is told`).toEqual([]);
      // Listed as it is posted, before the emailed link is opened (owner, 2026-12-02).
      expect.soft(result.access?.reason, `${job.id}: listed before the emailed link is opened`).toBe("no_video_yet");
      expect.soft(result.pageErrors, `${job.id}: page errors`).toEqual([]);
    }
    expect(missing, "routes outside the harness").toEqual([]);
  });
}

test("posting matrix: one over the limit is refused on the form, and by both routes, with the same limit", async ({ browser, request }) => {
  const missing: string[] = [];
  for (const job of OVER) {
    const { result, context } = await postJob(browser, request, job, RUN, missing);
    await context.close();
    expect(result.posted).toBe(false);
    expect(result.refusedOnForm).toBe(jobDescriptionTooLong(MAX + 1));
  }
  // The public route, sent by hand: one over is refused, exactly at it (padded) is taken.
  const headers = { ...(await csrf(request)), "Content-Type": "application/json", "X-Forwarded-For": "10.1.2.250" };
  const bodyFor = (requestId: string, taskStatement: string, email: string) => ({ requestId, retryToken: `${requestId}-retry-token-0123456789abcdef`,
    firstName: "", lastName: "", email, roleTitle: "Site operator", buyerType: "site_operator", accountSignup: false, acceptedTerms: true,
    requestedLanes: [], siteName: "Austin, TX", siteLocation: "Austin, TX", taskStatement, taskDescription: taskStatement,
    taskConfirmation: { granted: true, statementVersion: "2026-11-21.v2" }, siteTaskGates: {}, siteTaskSpec: {}, captureMode: "self_capture",
    captureRegion: "us", hasExistingFootage: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" },
    consentAttestation: null, context: { sourcePageUrl: `${ORIGIN}/contact/site-operator` } });
  const over = await request.post(`${ORIGIN}/api/inbound-request`, { headers, data: bodyFor(`qa-a-over-${Date.now()}`, sentenceOf(MAX + 1), "site-a-298@example.test") });
  const overJson = await over.json();
  const exact = await request.post(`${ORIGIN}/api/inbound-request`, { headers, data: bodyFor(`qa-a-exact-${Date.now()}`, `  ${sentenceOf(MAX)}  `, "site-a-299@example.test") });
  // The signed-in route (`/api/workspace/capture-start`), one over, from a verified site account.
  await siteAccount(request, "site-a-297@example.test", "lane-a-site-pass", true);
  const idToken = await signIn(request, "site-a-297@example.test", "lane-a-site-pass");
  const { requestId: _ignored, retryToken: _retry, ...workspaceBody } = bodyFor("unused", sentenceOf(MAX + 1), "unused@example.test");
  const workspaceOver = await request.post(`${ORIGIN}/api/workspace/capture-start`, { headers: { ...headers, Authorization: `Bearer ${idToken}` },
    data: { ...workspaceBody, requestId: `qa-a-ws-over-${Date.now()}`, firstName: undefined, lastName: undefined, email: undefined,
      roleTitle: undefined, buyerType: undefined, accountSignup: undefined, requestedLanes: undefined, siteName: undefined,
      taskDescription: undefined, siteTaskGates: undefined, context: undefined, consentAttestation: null } });
  const workspaceJson = await workspaceOver.json().catch(() => ({}));
  const evidence = { publicOver: { status: over.status(), body: overJson }, publicExactPadded: { status: exact.status() },
    workspaceOver: { status: workspaceOver.status(), body: workspaceJson } };
  await fs.writeFile(path.join(EVIDENCE, "length-limit-routes.json"), JSON.stringify(evidence, null, 2));
  expect(over.status()).toBe(400);
  expect(overJson.code).toBe("task_statement_too_long");
  expect(exact.status()).toBeLessThan(300);
  expect(workspaceOver.status()).toBe(400);
  expect(missing).toEqual([]);
});

// A-13, fixed: a sentence with no letter in it is asked for on the form, and both posting routes keep it as no sentence: the
// job is saved with none and is not listed, even once its poster opens the emailed link.
test("posting matrix: a sentence with no letter in it is asked for on the form, and kept as no sentence by both routes",
  async ({ browser, request }) => {
    const missing: string[] = [];
    for (const job of NO_WORDS) {
      const { result, context } = await postJob(browser, request, job, RUN, missing);
      await context.close();
      expect.soft(result.posted, `${job.id}: not posted`).toBe(false);
      expect.soft(result.refusedOnForm, `${job.id}: asked for the description`).toBe("Say what the robot should do.");
    }
    const headers = { ...(await csrf(request)), "Content-Type": "application/json", "X-Forwarded-For": "10.1.2.251" };
    const requestId = `qa-a-no-words-${Date.now()}`;
    const email = "site-a-296@example.test";
    const publicPost = await request.post(`${ORIGIN}/api/inbound-request`, { headers, data: { requestId,
      retryToken: `${requestId}-retry-token-0123456789abcdef`, firstName: "", lastName: "", email, roleTitle: "Site operator",
      buyerType: "site_operator", accountSignup: false, acceptedTerms: true, requestedLanes: [], siteName: "Austin, TX",
      siteLocation: "Austin, TX", taskStatement: "...!!!???", taskDescription: "...!!!???", siteTaskGates: {}, siteTaskSpec: {},
      captureMode: "self_capture", captureRegion: "us", hasExistingFootage: false, descriptionOnly: true,
      descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" }, consentAttestation: null,
      context: { sourcePageUrl: `${ORIGIN}/contact/site-operator` } } });
    expect(publicPost.status()).toBeLessThan(300);
    const stored = await firestoreDoc(request, `inboundRequests/${requestId}`) as Record<string, any>;
    const brief = await firestoreDoc(request, `siteTaskBriefs/${requestId}`) as Record<string, any> | null;
    const link = (await outbox(request, requestId)).find(row => row.kind === "task_received")?.body
      .match(/https?:\/\/\S+\/capture-upload\/[A-Za-z0-9_.-]+(?:\?\S*)?/)?.[0] ?? null;
    let proven: { listed: boolean; reason: string | null } | null = null;
    if (link) {
      const { context } = await openEmailedLink(browser, link, "10.1.2.251", missing);
      await context.close();
      proven = await accessAfterProof(request, requestId, false);
    }
    // The signed-in route, from a verified site account.
    await siteAccount(request, "site-a-295@example.test", "lane-a-site-pass", true);
    const idToken = await signIn(request, "site-a-295@example.test", "lane-a-site-pass");
    const workspaceId = `qa-a-ws-no-words-${Date.now()}`;
    const workspacePost = await request.post(`${ORIGIN}/api/workspace/capture-start`, { headers: { ...headers, Authorization: `Bearer ${idToken}` },
      data: { requestId: workspaceId, siteLocation: "Austin, TX", taskStatement: "🧹🧽✨", captureMode: "self_capture", captureRegion: "us",
        hasExistingFootage: false, descriptionOnly: true, acceptedTerms: true, consentAttestation: null,
        descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" } } });
    const workspaceStored = workspacePost.ok() ? await firestoreDoc(request, `inboundRequests/${workspaceId}`) as Record<string, any> : null;
    const evidence = { public: { status: publicPost.status(), taskStatement: decryptField(stored?.request?.taskStatement),
      briefSummary: brief?.summary ?? null, emailLink: Boolean(link), afterProof: proven },
      workspace: { status: workspacePost.status(), taskStatement: decryptField(workspaceStored?.request?.taskStatement),
        access: workspacePost.ok() ? (await jobRecord(request, workspaceId)).access : null } };
    await fs.writeFile(path.join(EVIDENCE, "no-words-routes.json"), JSON.stringify(evidence, null, 2));
    // Kept as an empty one is: the intake's placeholders ("Task statement pending", "Your site task"), never the typed text.
    expect.soft(String(evidence.public.taskStatement ?? ""), "public route: no sentence kept").not.toContain("!!!");
    expect.soft(String(evidence.public.briefSummary ?? ""), "public route: the brief holds no such sentence").not.toContain("!!!");
    expect.soft(proven, "public route: not listed once the poster is proven").toEqual({ listed: false, reason: "no_job_sentence" });
    expect.soft(workspacePost.status(), "workspace route: taken like an empty one").toBeLessThan(300);
    expect.soft(String(evidence.workspace.taskStatement ?? ""), "workspace route: no sentence kept").not.toContain("🧹");
    expect.soft(evidence.workspace.access, "workspace route: not listed").toEqual({ listed: false, reason: "no_job_sentence" });
    expect(missing).toEqual([]);
  });

// The hidden bot field (`#start-hp`): a filled one is answered with a pretend success and nothing is saved. What the screen
// then says is recorded (only a script, or an autofill that ignores the field's markers, ever sees it).
test("posting matrix: the honeypot field saves nothing", async ({ browser, request }) => {
  const missing: string[] = [];
  const context = await browser.newContext({ extraHTTPHeaders: { "X-Forwarded-For": "10.1.2.240" } });
  const { localOnly } = await import("../helpers/journey");
  await localOnly(context, missing);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.locator("#start-task").fill("Stack each sealed carton from the conveyor onto the pallet");
  await page.locator("#start-location").fill("Austin, TX");
  await pickSitePlace(page);
  await page.locator("#start-email").fill("site-a-240@example.test");
  await page.locator("#start-hp").evaluate((input: HTMLInputElement) => { input.value = "bot"; });
  const posted = page.waitForRequest(req => req.method() === "POST" && new URL(req.url()).pathname === "/api/inbound-request");
  const answered = page.waitForResponse(res => res.request().method() === "POST" && new URL(res.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const body = (await posted).postDataJSON() as { requestId: string; honeypot?: string };
  const response = await answered;
  await page.waitForTimeout(1500);
  const screen = await page.evaluate(() => document.body.innerText);
  await page.screenshot({ path: path.join(EVIDENCE, "screens", RUN, "honeypot.png"), fullPage: true });
  const { firestoreDoc } = await import("../helpers/journey");
  const record = await firestoreDoc(request, `inboundRequests/${body.requestId}`);
  await fs.writeFile(path.join(EVIDENCE, "honeypot.json"), JSON.stringify({ honeypotSent: body.honeypot, status: response.status(),
    saved: Boolean(record), url: page.url(), screen: screen.slice(0, 1200) }, null, 2));
  await context.close();
  expect(body.honeypot).toBe("bot");
  // The trap answers as a real post does (stress test I-7): the status and shape of a saved job, links that open nothing.
  expect(response.status()).toBe(201);
  expect(record).toBeNull();
  expect(missing).toEqual([]);
});

// Findings A-8 (typos) and A-9 (Spanish and German): the rule-based reading is English keywords only, so these sentences are
// filed as "Other" (asked how the work varies since A-10, never a weight). Left for later by the owner ("languages later",
// 2026-11-30): expected to fail until then.
test("known gap A-8/A-9: a misspelt, Spanish or German sentence is read as the kind it names", async () => {
  test.fail();
  const { anonymizedOpportunityDraft } = await import("../../client/src/types/taskBrowse");
  for (const job of gaps) expect.soft(anonymizedOpportunityDraft(job.task).taskFamily, job.id).toBe(job.gapFamily);
});

test.afterAll(async () => {
  const results = await readResults(RUN);
  await fs.writeFile(path.join(EVIDENCE, `matrix-${RUN}.json`), JSON.stringify({ planned: CASES.length + NO_WORDS.length + OVER.length,
    posted: results.filter(r => r.posted).length, results: results.map(r => ({ id: r.id, task: r.task.length > 120 ? `${r.task.slice(0, 120)}… (${r.task.length})` : r.task,
      expectFamily: r.expectFamily, family: r.family, tapsAsked: r.tapsAsked, answered: r.answered, refusedOnForm: r.refusedOnForm,
      stored: r.stored ? { ...r.stored, taskStatement: r.stored.taskStatement && r.stored.taskStatement.length > 120
        ? `(${r.stored.taskStatement.length} chars)` : r.stored.taskStatement, briefSummary: r.stored.briefSummary && r.stored.briefSummary.length > 120
        ? `(${r.stored.briefSummary.length} chars)` : r.stored.briefSummary } : null,
      sentenceStoredAsTyped: r.sentenceStoredAsTyped, access: r.access, postedTitle: r.postedTitle, pageStatus: r.pageStatus,
      copyProblems: r.copyProblems, outboxKinds: r.outboxKinds, pageErrors: r.pageErrors })) }, null, 2));
});
