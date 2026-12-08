/**
 * Lane A, stress test 2026-11-29: the posting matrix, part 3 (the place, the poster, the taps, and what a company reads).
 *
 * - The place: a picked US city (synthetic suggestions), typed text with the country chosen, a picked and a typed non-US
 *   city, "Use my location" in and outside the US (a synthetic reverse lookup), and no place at all (asked for on the form
 *   since 2026-11-30, S-7: nothing is saved).
 * - The poster: a guest; a signed-in account whose email is verified; a signed-in account whose email is not. When each
 *   counts as proven (`posterProven`): at posting, or only after opening the link emailed to it.
 * - The taps: all "Not sure", and a reload half way.
 * - A sample per kind, proven by opening the emailed link from the outbox, then read as an approved deployment company
 *   (`GET /api/site-worlds/jobs/:id`): the site's words after the name check, the summary chips, the kind, the answers.
 *
 * The first test runs before any company is approved (what a proven poster is told then); the company is approved after.
 *
 * Run: /home/user/qa-tools/slot --emu -- 'npx playwright test --config playwright.qa-stress.config.ts --trace off --workers=1
 *   --output=/home/user/Blueprint-WebApp/qa-2026-11-29/a/pw-out e2e/qa-stress/qa-a-places-posters.spec.ts'
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { ORIGIN, applyAndApprove, companyBrowser, csrf, type Company } from "../helpers/journey";
import { EVIDENCE, SYNTHETIC_POSITIONS, accessAfterProof, companyRead, openEmailedLink, postJob, readResults, siteAccount, signIn,
  type JobCase } from "./qa-a-lib";
import { JOB_FACT_SHORT_LABELS, jobFactLabel, type JobFactKey } from "../../client/src/lib/jobFacts";
import { SITE_PLACE_REQUIRED } from "../../client/src/lib/intakeFieldLimits";

const RUN = "places-posters";
const PALLET = "Stack each sealed carton from the conveyor onto the pallet";
let n = 300;
const job = (id: string, extra: Partial<JobCase>): JobCase => {
  n++;
  return { id, task: PALLET, expectFamily: "Palletizing", poster: { kind: "guest", email: `site-a-${n}@example.test` }, ip: `10.1.3.${n - 300}`,
    place: { kind: "typed", text: "Austin, TX", country: "us" }, taps: "first", ...extra };
};

const COMPANY: Company = { email: "ops@lanea-robotics.example.test", name: "Lanea Robotics", website: "https://lanea-robotics.example.test",
  contact: "Casey Testperson", password: "lane-a-company-pass", ip: "10.1.9.1" };

const PLACES: JobCase[] = [
  job("place-picked-us", { place: { kind: "picked", query: "Aus", label: "Austin, TX, USA" } }),
  job("place-typed-us", { place: { kind: "typed", text: "Columbus, OH", country: "us" } }),
  job("place-typed-non-us", { place: { kind: "typed", text: "Toronto, Ontario", country: "non_us" } }),
  job("place-picked-non-us", { place: { kind: "picked", query: "Tor", label: "Toronto, ON, Canada" } }),
  job("place-picked-france", { place: { kind: "picked", query: "Lyo", label: "Lyon, France" } }),
  job("place-geo-us", { place: { kind: "geo", position: SYNTHETIC_POSITIONS[0] } }),
  job("place-geo-non-us", { place: { kind: "geo", position: SYNTHETIC_POSITIONS[1] } }),
  job("place-empty-us", { place: { kind: "empty", country: "us" } }),
  job("place-empty-non-us", { place: { kind: "empty", country: "non_us" } }),
];

const VERIFIED = { kind: "account" as const, email: "site-a-390@example.test", password: "lane-a-site-pass", verified: true };
const UNVERIFIED = { kind: "account" as const, email: "site-a-391@example.test", password: "lane-a-site-pass", verified: false };
const POSTERS_BEFORE_COMPANY: JobCase[] = [
  job("poster-verified-no-company", { poster: VERIFIED, task: "Mop the hard floors in the packing hall every night after the last shift",
    expectFamily: "Cleaning" }),
  job("poster-unverified", { poster: UNVERIFIED, task: "Inspect every bottle cap for cracks before it is sealed", expectFamily: "Quality inspection" }),
];
const TAPS: JobCase[] = [
  job("taps-not-sure", { taps: "not-sure", task: "Take each carton off the incoming pallet and put it on the conveyor", expectFamily: "Depalletizing" }),
  job("taps-reload", { taps: "reload", task: "Sweep the warehouse aisles every night", expectFamily: "Cleaning" }),
];

/** One sentence per kind the reading gives, plus the German and capitals cases, for what a company reads. */
const KIND_SAMPLE: JobCase[] = [
  ["kind-palletizing", PALLET, "Palletizing"],
  ["kind-depalletizing", "Take each carton off the incoming pallet and put it on the conveyor", "Depalletizing"],
  ["kind-pallet-handling", "Move empty pallets from the dock to the wrapping station", "Pallet handling"],
  ["kind-material-handling", "Pick up full totes from the returns cart and put them into rack bay 4, about 300 a day", "Material handling"],
  ["kind-case-packing", "Pack 12 jars into each shipping case", "Case packing"],
  ["kind-packaging", "Pack each order into a padded mailer", "Packaging"],
  ["kind-machine-tending", "Load blanks into the press and take finished parts out", "Machine tending"],
  ["kind-inspection", "Inspect every bottle cap for cracks before it is sealed", "Quality inspection"],
  ["kind-cleaning", "Mop the hard floors in the packing hall every night after the last shift", "Cleaning"],
  ["kind-unloading", "Unload the cartons from the back of the truck at the loading bay", "Unloading"],
  ["kind-dishes", "Unload the dishwasher and stack the plates on the shelf", "Dish handling"],
  ["kind-other", "Water the plants along the front windows every morning", "Other"],
  ["kind-german", "Jeden versiegelten Karton vom Förderband auf die Palette stapeln", "Other"],
  ["kind-capitals", "STACK EACH SEALED CARTON FROM THE CONVEYOR ONTO THE PALLET", "Palletizing"],
  // A sentence with no word in it (A-13, fixed) is asked for on the form, so it cannot be posted from it: qa-a-text-edges
  // shows the form's ask, and that both routes keep it as no sentence and never list it.
].map(([id, task, family]) => job(id, { task, expectFamily: family, place: { kind: "typed", text: "Reno, NV", country: "us" } }));

const PROOFS = path.join(EVIDENCE, "proofs-places-posters");
/** What opening the emailed link changed, kept on disk (a failed test restarts the worker). */
async function recordProof(id: string, value: Record<string, unknown>) {
  await fs.mkdir(PROOFS, { recursive: true });
  await fs.writeFile(path.join(PROOFS, `${id}.json`), JSON.stringify(value, null, 2));
}

test("posters before any company is approved: a verified account is proven at posting, an unverified one only by the emailed link",
  async ({ browser, request }) => {
    const missing: string[] = [];
    await siteAccount(request, VERIFIED.email, VERIFIED.password, true);
    await siteAccount(request, UNVERIFIED.email, UNVERIFIED.password, false);
    for (const item of POSTERS_BEFORE_COMPANY) {
      const { result, context } = await postJob(browser, request, item, RUN, missing);
      await context.close();
      expect.soft(result.posted, `${item.id}: posted`).toBe(true);
      expect.soft(result.body?.descriptionAuthority, `${item.id}: v7`).toEqual({ granted: true, statementVersion: "2026-12-08.v10" });
      expect.soft(result.stored?.accountOwner, `${item.id}: saved to the account`).toBe(true);
      expect.soft(result.family, `${item.id}: kind`).toBe(item.expectFamily);
      expect.soft(result.copyProblems, `${item.id}: what the site is told`).toEqual([]);
      const verified = item.poster.kind === "account" && item.poster.verified;
      expect.soft(result.stored?.posterAccountVerified, `${item.id}: poster_account_verified`).toBe(verified ? true : null);
      // Listed at posting, verified or not (owner, 2026-12-02: "post and done").
      expect.soft(result.access, `${item.id}: listed at posting`).toEqual({ listed: true, reason: "no_video_yet" });
      // A proven poster with no approved company: the end of the taps says what is true now (finding A-5 if not).
      if (verified) {
        expect.soft(result.postedTitle, `${item.id}: end of the taps`).toBe("Your job is posted.");
        expect.soft(result.postedLine, `${item.id}: no company can see it yet`).not.toMatch(/^Approved companies can see it\./);
        // The owner-approved words while no company is approved (stress test H-23): where the job goes, at the end of the
        // taps; on the job page no "Live". Since the owner's 2026-12-01 header (one place for the job's status) the page's
        // header shows the chip alone ("Posted") and the tracker under Applicants says no approved company can see it yet.
        expect.soft(result.postedLine, `${item.id}: the end of the taps says where the job goes`).toMatch(/Your job goes to companies as soon as one is approved\./);
        expect.soft(result.pageStatus, `${item.id}: the job page's chip`).toBe("Posted");
        expect.soft(result.pageStatus, `${item.id}: no Live chip`).not.toMatch(/Live/);
        expect.soft(result.noCompanyLineShown, `${item.id}: the page says no approved company can see it yet`).toBe(true);
      }
      if (!verified && result.emailLink) {
        const { context: proof, page } = await openEmailedLink(browser, result.emailLink, item.ip, missing);
        await page.screenshot({ path: path.join(EVIDENCE, "screens", RUN, `${item.id}-after-link.png`), fullPage: true });
        await proof.close();
        const after = { access: await accessAfterProof(request, result.requestId!, true) };
        await recordProof(item.id, { before: result.access, after: after.access });
        expect.soft(after.access, `${item.id}: proven by the emailed link`).toEqual({ listed: true, reason: "no_video_yet" });
      }
    }
    expect(missing).toEqual([]);
  });

test("places: picked, typed, non-US, my location and none; a non-US job is saved and never listed", async ({ browser, request }) => {
  const missing: string[] = [];
  for (const item of PLACES) {
    const { result, context } = await postJob(browser, request, item, RUN, missing);
    await context.close();
    if (item.place.kind === "empty") {
      // The place is required (owner, 2026-11-30, S-7): no place is asked for on the form and nothing is saved. Until
      // 2026-11-30 the form asked for the country and saved it (stress3 site, 2026-12-01).
      expect.soft(result.posted, `${item.id}: not saved`).toBe(false);
      expect.soft(result.refusedOnForm, `${item.id}: the place is asked for`).toBe(SITE_PLACE_REQUIRED);
      expect.soft(result.copyProblems, `${item.id}: what the site is told`).toEqual([]);
      continue;
    }
    const nonUs = (item.place.kind === "typed" || item.place.kind === "empty") ? item.place.country === "non_us"
      : item.place.kind === "picked" ? !item.place.label.endsWith("USA") : item.place.position.countrycode !== "us";
    expect.soft(result.posted, `${item.id}: saved`).toBe(true);
    expect.soft(result.sentenceStoredAsTyped, `${item.id}: sentence stored as typed`).toBe(true);
    expect.soft(result.stored?.region, `${item.id}: region`).toBe(nonUs ? "non_us" : "us");
    // Outside the United States the line under "Save my job" is v9, "By saving" (owner, 2026-11-30; finding A-15).
    expect.soft(result.stored?.statementVersion, `${item.id}: statement`).toBe(nonUs ? "2026-11-30.v9" : "2026-12-08.v10");
    expect.soft(result.stored?.listingRecord, `${item.id}: listing record`).toBe(!nonUs);
    expect.soft(result.copyProblems, `${item.id}: what the site is told`).toEqual([]);
    if (item.place.kind === "picked" || item.place.kind === "geo") expect.soft(result.body?.siteLocationMetadata, `${item.id}: picked parts sent`).toBeTruthy();
    // Typed text is picked as it reads (owner, 2026-12-01: the country comes only from a picked address), so its parts go too.
    else if (item.place.kind === "typed") expect.soft((result.body?.siteLocationMetadata as { country?: string } | undefined)?.country,
      `${item.id}: the picked country sent`)
      .toBe(item.place.country === "us" ? "US" : "CA");
    else expect.soft(result.body?.siteLocationMetadata, `${item.id}: no place, no parts`).toBeUndefined();
    // Proven by the emailed link: a US job is listed; a non-US job never is, not even with v7 sent by hand afterwards.
    if (result.emailLink) {
      const { context: proof, page } = await openEmailedLink(browser, result.emailLink, item.ip, missing);
      const pageText = await page.evaluate(() => document.body.innerText);
      await page.screenshot({ path: path.join(EVIDENCE, "screens", RUN, `${item.id}-after-link.png`), fullPage: true });
      let handV7: number | null = null;
      if (nonUs) {
        expect.soft(pageText, `${item.id}: no posting offered to a non-US site`).not.toMatch(/Post my job/);
        const headers = { ...(await csrf(page.request)), "Content-Type": "application/json" };
        const sent = await page.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(result.token!)}/description-consent`,
          { headers, data: { statementVersion: "2026-11-29.v7" } });
        handV7 = sent.status();
      }
      await proof.close();
      const after = { access: await accessAfterProof(request, result.requestId!, !nonUs) };
      await recordProof(item.id, { before: result.access, after: after.access, handV7, pageText: pageText.slice(0, 800) });
      expect.soft(after.access.listed, `${item.id}: listed after the link`).toBe(!nonUs);
    } else expect.soft(nonUs, `${item.id}: an emailed link`).toBe(true);
  }
  expect(missing).toEqual([]);
});

test("taps: all Not sure, and a reload half way", async ({ browser, request }) => {
  const missing: string[] = [];
  for (const item of TAPS) {
    const { result, context } = await postJob(browser, request, item, RUN, missing);
    await context.close();
    expect.soft(result.family, `${item.id}: kind`).toBe(item.expectFamily);
    expect.soft(result.tapsOk, `${item.id}: every question asked once (${result.tapsAsked?.join(",")})`).toBe(true);
    expect.soft(result.answersStoredAsChosen, `${item.id}: answers stored as chosen`).toBe(true);
    if (item.taps === "not-sure") expect.soft(Object.values(result.answered ?? {}).every(code => code === "unsure"), `${item.id}: unsure`).toBe(true);
  }
  expect(missing).toEqual([]);
});

test("a sample per kind, proven by the emailed link, as an approved company reads it", async ({ browser, request }) => {
  const missing: string[] = [];
  await applyAndApprove(request, COMPANY);
  const reads: Array<Record<string, unknown>> = [];
  let companyToken: string | null = null;
  for (const item of KIND_SAMPLE) {
    const { result, context } = await postJob(browser, request, item, RUN, missing);
    await context.close();
    expect.soft(result.family, `${item.id}: kind`).toBe(item.expectFamily);
    expect(result.emailLink, `${item.id}: emailed link`).toBeTruthy();
    const { context: proof } = await openEmailedLink(browser, result.emailLink!, item.ip, missing);
    await proof.close();
    const listed = { access: await accessAfterProof(request, result.requestId!, true) };
    expect.soft(listed.access, `${item.id}: listed once proven`).toEqual({ listed: true, reason: "no_video_yet" });
    if (!companyToken) {
      // The company signs in through the sign-in page and accepts the Terms on the first job's page, as a company does.
      const { context: company, page } = await companyBrowser(browser, COMPANY, missing, result.requestId!);
      await page.screenshot({ path: path.join(EVIDENCE, "screens", RUN, `${item.id}-company.png`), fullPage: true });
      await company.close();
      companyToken = await signIn(request, COMPANY.email, COMPANY.password);
    }
    const read = await companyRead(request, companyToken, result.requestId!);
    const answeredLines = Object.entries(result.answered ?? {}).map(([key, code]) =>
      `${JOB_FACT_SHORT_LABELS[key as JobFactKey]}: ${jobFactLabel(key as JobFactKey, code)}`);
    const row = { id: item.id, typed: item.task, family: result.family, status: read.status, sentence: read.sentence, summaryLine: read.summaryLine ?? null,
      taskFamily: read.taskFamily, title: read.title, headline: read.headline, country: read.country, described: read.described,
      video: read.video, jobFacts: read.jobFacts, answeredLines, aboutSite: read.aboutSite };
    reads.push(row);
    expect.soft(read.status, `${item.id}: the company can open it`).toBe(200);
    expect.soft(read.sentence, `${item.id}: the site's words as typed, after the name check`).toBe(item.task);
    expect.soft(read.taskFamily, `${item.id}: the kind the company sees`).toBe(item.expectFamily);
    for (const line of answeredLines) expect.soft(read.jobFacts as string[], `${item.id}: answer shown`).toContain(line);
    expect.soft(JSON.stringify(read), `${item.id}: no email or place beyond the city and state`).not.toMatch(/example\.test|Reno, NV/);
  }
  // The place jobs posted earlier in this run, as the same company reads them: the place it is told, and nothing typed.
  const earlier = await readResults(RUN);
  for (const id of ["place-picked-us", "place-typed-us", "place-geo-us", "place-empty-us", "poster-verified-no-company", "poster-unverified"]) {
    const found = earlier.find(result => result.id === id);
    if (!found?.requestId || !companyToken) continue;
    const read = await companyRead(request, companyToken, found.requestId);
    reads.push({ id, typedPlace: found.place, status: read.status, country: read.country, aboutSite: read.aboutSite, sentence: read.sentence,
      taskFamily: read.taskFamily });
    expect.soft(JSON.stringify(read), `${id}: no placeholder place shown`).not.toMatch(/Location pending|Task statement pending/);
  }
  await fs.writeFile(path.join(EVIDENCE, "company-reads.json"), JSON.stringify(reads, null, 2));
  expect(missing).toEqual([]);
});

test.afterAll(async () => {
  const results = await readResults(RUN);
  const proofs = Object.fromEntries(await Promise.all((await fs.readdir(PROOFS).catch(() => [] as string[])).map(async file =>
    [file.replace(/\.json$/, ""), JSON.parse(await fs.readFile(path.join(PROOFS, file), "utf8"))])));
  await fs.writeFile(path.join(EVIDENCE, `matrix-${RUN}.json`), JSON.stringify({ posted: results.filter(r => r.posted).length,
    proofs, results: results.map(r => ({ id: r.id, task: r.task, poster: r.poster, place: r.place, family: r.family, tapsAsked: r.tapsAsked,
      answered: r.answered, stored: r.stored, sentenceStoredAsTyped: r.sentenceStoredAsTyped, answersStoredAsChosen: r.answersStoredAsChosen,
      access: r.access, postedTitle: r.postedTitle, postedLine: r.postedLine, pageStatus: r.pageStatus, noCompanyCanSee: r.noCompanyCanSee,
      bodyPlace: r.body ? { siteLocation: r.body.siteLocation, siteLocationMetadata: r.body.siteLocationMetadata, captureRegion: r.body.captureRegion,
        descriptionAuthority: r.body.descriptionAuthority } : null, consentLine: r.consentLine, buttonLabel: r.buttonLabel, copyProblems: r.copyProblems, outboxKinds: r.outboxKinds, pageErrors: r.pageErrors })) }, null, 2));
});

