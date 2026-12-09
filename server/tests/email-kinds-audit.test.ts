// @vitest-environment node
/**
 * Every email kind of the describe-first workflow, built the way the server builds it (stress test lane G, 2026-11-29):
 * the site's and the company's emails read for the word "pilot", a price, a phone number, a link off the app's own
 * origin, and, before an introduction, anything of the other side. Each site detail and company detail is planted, so a
 * builder that started to carry one would be caught here, whatever its words. The drivers in
 * `e2e/qa-stress/qa-g-emails.spec.ts` read the same rows from the outbox on the journey harness.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withoutLinkTokens } from "./helpers/readableText";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ dbAdmin: null, default: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/accountInvitations", () => ({ robotTeamAccountInvitation: () => "invitation-fixture" }));

const ORIGIN = "https://app.lane-g.example";
const SITE = { email: "owner-plant@site-plant.example", place: "12 Testfield Road, Austin, TX", sentence: "SENTENCE-PLANT stack the cartons",
  name: "ZEBRAPLANT Foods", contact: "Pat Plantsubmitter" };
const COMPANY = { company: "North PLANT Robotics", name: "Riley Northplant", email: "ops@north-plant.example", website: "https://north-plant.example" };
const JOB = "capture-lane-g-0001";
/** The job's one title for companies (`companyJobTitle.ts`): words already cleared for companies, never the site's sentence. */
const JOB_TITLE = "Stack sealed cartons";
const COMPANY_ID = "a".repeat(64);

type Email = { kind: string; to: "site" | "company"; afterIntroduction?: boolean; subject: string; body: string };

async function everyEmail(): Promise<Email[]> {
  const [{ buildTaskLifecycleNotification, introductionMadeSiteCopy }, { siteVideoAskedEmail, companyVideoAddedEmail },
    { siteOfferNoticeCopy }, { siteReplyReminderCopy }, { clarificationEmailBody, CLARIFICATION_SUBJECT },
    { withdrawalCompanyBody, withdrawalCompanyOpenedBody, WITHDRAWAL_COMPANY_SUBJECT }, { pilotRequestEmail },
    { accessApprovedEmail, accessDeclinedEmail, newJobEmail, openJobsEmail, simulationReadyEmail, simulationNotBuiltEmail, introductionCompanyEmail },
    { signInLinkEmail }, { buildOutcomeQuestionEmail, buildSiteOutcomeRoundEmail }, { buildSiteActionNotification }, { captureUploadUrlFor }, { companyJobUrl },
    { applicationReminderCopy }, { pilotRequestReminderEmail, pilotRequestEndedSiteEmail }, { jobEmailUrl, findJobsEmailUrl },
    { SITE_OFFERS_SECTION, toSection }, { siteSawApplicationEmail }] = await Promise.all([
    import("../utils/taskLifecycleNotifications"), import("../utils/videoAsks"), import("../utils/siteOfferNotice"),
    import("../utils/siteReplyReminders"), import("../utils/jobClarifications"), import("../utils/withdrawalCompanyNotice"),
    import("../utils/pilotOffers"), import("../utils/robotTeamAccessEmails"), import("../utils/companySignInLink"),
    import("../utils/jobOutcomes"), import("../utils/siteActionNeeded"), import("../utils/captureUploadToken"), import("../utils/jobCompanies"),
    import("../utils/siteApplicationReminders"), import("../utils/pilotRequestWaits"), import("../utils/jobAutoSend"),
    import("../../client/src/lib/jobPageSections"), import("../utils/siteSawApplication")]);
  const ownerUrl = captureUploadUrlFor(JOB, "owner", { via: "email" });
  const jobUrl = companyJobUrl(JOB);
  // The company's one-use sign-in link, as the server mints it for its job emails (G-6, X-9).
  const signInFor = { id: COMPANY_ID, email: COMPANY.email, revision: "2026-11-29T00:00:00.000Z" };
  const company = { name: COMPANY.name, email: COMPANY.email, company: COMPANY.company, website: COMPANY.website, status: "approved",
    decidedAtIso: "2026-11-29T00:00:00.000Z", source: "application" } as never;
  const emails: Email[] = [];
  const site = (kind: string, built: { subject: string; body: string }, afterIntroduction = false) =>
    emails.push({ kind, to: "site", afterIntroduction, subject: built.subject, body: built.body });
  const toCompany = (kind: string, built: { subject: string; body: string }, afterIntroduction = false) =>
    emails.push({ kind, to: "company", afterIntroduction, subject: built.subject, body: built.body });
  for (const described of [null, { proven: true }, { proven: false }])
    for (const companiesCanSee of [true, false, undefined])
      for (const videoIn of [false, true])
        site("task_received", buildTaskLifecycleNotification({ requestId: JOB, milestone: "task_received", to: SITE.email, described,
          companiesCanSee, videoIn, captureRegion: "us" }));
  site("task_received", buildTaskLifecycleNotification({ requestId: JOB, milestone: "task_received", to: SITE.email, captureRegion: "non_us" }));
  // With its 6-digit code, which leads the email with the link (owner, 2026-11-30; S2-2, X2-9).
  for (const described of [null, { proven: false }])
    site("task_received", buildTaskLifecycleNotification({ requestId: JOB, milestone: "task_received", to: SITE.email, described,
      companiesCanSee: true, captureRegion: "us", posterCode: "555123" }));
  for (const state of ["interested", "declined", "needs_something"] as const)
    for (const introductionOffered of [true, false])
      site("company_answered", buildTaskLifecycleNotification({ requestId: JOB, milestone: "company_answered", to: SITE.email,
        companyAnswerState: state, introductionOffered, questionOnPage: true, eventId: `A-${state}` }));
  site("introduction_made_site", introductionMadeSiteCopy({ name: COMPANY.company, contactName: COMPANY.name, email: COMPANY.email,
    website: COMPANY.website }, ownerUrl, "Interested"), true);
  site("site_video_asked", siteVideoAskedEmail(JOB, SITE.email));
  site("site_offers_fit", siteOfferNoticeCopy(ownerUrl));
  // The one email to an older job's site (owner, 2026-12-02; `olderJobAgreementEmail.ts`), in both of its cases.
  const { olderJobAgreementCopy } = await import("../utils/olderJobAgreementEmail");
  for (const listedAsCard of [false, true]) site("older_job_agreement", olderJobAgreementCopy(ownerUrl, listedAsCard));
  site("site_reply_reminder", siteReplyReminderCopy(ownerUrl));
  for (const count of [1, 3]) site("site_application_reminder", applicationReminderCopy(ownerUrl, count));
  // X2-8 (owner-approved 2026-11-30): it names no company, as no site email does before an introduction.
  site("pilot_request_ended_site", pilotRequestEndedSiteEmail({ jobUrl: toSection(ownerUrl, SITE_OFFERS_SECTION) }));
  site("site_action_needed", buildSiteActionNotification({ requestId: JOB, to: SITE.email,
    ask: { key: "k", title: "Your job is waiting for its video", nextStep: "Film or upload one full round of the job from this link." } }));
  toCompany("company_video_added", companyVideoAddedEmail(JOB, COMPANY_ID, COMPANY.email, jobUrl));
  toCompany("job_clarification", { subject: CLARIFICATION_SUBJECT, body: clarificationEmailBody(jobUrl) });
  toCompany("job_withdrawn_company", { subject: WITHDRAWAL_COMPANY_SUBJECT, body: withdrawalCompanyBody("November 29, 2026", "Move materials") });
  toCompany("job_withdrawn_company", { subject: WITHDRAWAL_COMPANY_SUBJECT, body: withdrawalCompanyOpenedBody("November 29, 2026", "Move materials") });
  // The job's one title for companies and the offer the site asked for (C2-8; `companyJobTitle.ts`).
  toCompany("pilot_requested_company", pilotRequestEmail({ jobUrl, title: JOB_TITLE, kinds: ["palletizing", "pick_and_place"] }));
  toCompany("pilot_request_reminder", pilotRequestReminderEmail({ jobUrl, requestedAtIso: "2026-11-27T10:00:00.000Z", title: JOB_TITLE,
    kinds: ["palletizing", "pick_and_place"] }));
  // Owner, 2026-12-07: the company is told once that the site opened its page and saw the application; a date, no site detail.
  toCompany("company_application_seen", siteSawApplicationEmail({ jobUrl: jobEmailUrl(jobUrl, JOB, signInFor), title: JOB_TITLE }));
  toCompany("robot_team_access_approved", accessApprovedEmail(company));
  toCompany("robot_team_access_declined", accessDeclinedEmail(company));
  toCompany("robot_team_new_task", newJobEmail({ to: COMPANY.email, jobUrl, kind: "Move materials", country: "United States", title: "Move materials" }));
  toCompany("robot_team_new_task", openJobsEmail({ to: COMPANY.email, findJobsUrl: findJobsEmailUrl(signInFor) }));
  toCompany("company_simulation_ready", simulationReadyEmail({ to: COMPANY.email, jobUrl, title: "Move materials" }));
  // Owner, 2026-12-02: the company that asked is told when the simulation it asked for cannot be built.
  toCompany("company_simulation_not_built", simulationNotBuiltEmail({ to: COMPANY.email, jobUrl, title: "Move materials" }));
  toCompany("robot_team_sign_in_link", signInLinkEmail(company, "token-fixture"));
  toCompany("introduction_made_company", introductionCompanyEmail({ site: { name: SITE.place, contactName: null, email: SITE.email, phone: null,
    location: SITE.place }, jobUrl: jobEmailUrl(jobUrl, JOB, signInFor), contactName: COMPANY.name, answerLabel: "Apply", placeLabel: "Place",
    title: JOB_TITLE }), true);
  site("job_outcome_question", buildOutcomeQuestionEmail({ requestId: JOB, companyId: COMPANY_ID, side: "site", otherSideName: COMPANY.company }), true);
  site("job_outcome_question", buildSiteOutcomeRoundEmail({ requestId: JOB, companies: [{ companyId: COMPANY_ID, name: COMPANY.company },
    { companyId: "b".repeat(64), name: "Second Robotics" }] }), true);
  toCompany("job_outcome_question", buildOutcomeQuestionEmail({ requestId: JOB, companyId: COMPANY_ID, side: "company",
    otherSideName: `the site at ${SITE.place}` }), true);
  // Final terms after a meeting (owner, 2026-12-08): to the site when terms are sent or changed, to the company when answered.
  const { finalTermsSiteEmail, finalTermsCompanyEmail } = await import("../utils/finalTerms");
  for (const changed of [false, true]) site("final_terms_site", finalTermsSiteEmail({ company: COMPANY.company, jobUrl: ownerUrl, changed }), true);
  for (const answer of ["agreed", "change", "declined"] as const)
    toCompany("final_terms_company", finalTermsCompanyEmail({ answer, jobUrl, note: answer === "change" ? "Start a week later" : null,
      reason: answer === "declined" ? "timing" as never : null }), true);
  // The site visit (owner, 2026-12-08): every event to the side it goes to, the reminder and the question to both.
  const { siteVisitEmail, siteVisitReminderEmail, siteVisitFollowUpEmail } = await import("../utils/siteVisit");
  const visit = { zone: "America/Chicago" as const, length: 120 as const, start: "2027-01-06T16:00:00.000Z",
    times: ["2027-01-06T16:00:00.000Z", "2027-01-07T16:00:00.000Z"], details: { lengthMinutes: 120 as const, people: 2, names: ["Ana Ruiz"],
      check: "Floor flatness at dock 4", bring: ["tools" as const] } };
  for (const event of ["proposed", "confirmed", "changed", "cancelled"] as const)
    site("site_visit_site", siteVisitEmail({ to: "site", event, otherName: COMPANY.company, jobUrl: ownerUrl, ...visit }), true);
  site("site_visit_site", siteVisitEmail({ to: "site", event: "confirmed", otherName: COMPANY.company, jobUrl: ownerUrl, recordedByOther: true, ...visit }), true);
  for (const event of ["suggested", "confirmed", "changed", "cancelled"] as const)
    toCompany("site_visit_company", siteVisitEmail({ to: "company", event, otherName: "the site", jobUrl, ...visit }), true);
  toCompany("site_visit_company", siteVisitEmail({ to: "company", event: "confirmed", otherName: "the site", jobUrl, recordedByOther: true, ...visit }), true);
  const rules = { choices: ["safety_shoes" as const, "photo_id" as const], arrive: "Dock 4, ask for the shift lead" };
  site("site_visit_reminder", siteVisitReminderEmail({ when: "Wed 6 Jan, 10:00–12:00 Central Time", rules, details: visit.details, jobUrl: ownerUrl }), true);
  toCompany("site_visit_reminder", siteVisitReminderEmail({ when: "Wed 6 Jan, 10:00–12:00 Central Time", rules: null, details: visit.details, jobUrl }), true);
  const answerUrl = (answer: string) => `${ORIGIN}/api/site-visit/${answer}-token.sig`;
  site("site_visit_followup", siteVisitFollowUpEmail({ otherName: COMPANY.company, yesUrl: answerUrl("yes"), noUrl: answerUrl("no"), jobUrl: ownerUrl }), true);
  toCompany("site_visit_followup", siteVisitFollowUpEmail({ otherName: "the site", yesUrl: answerUrl("yes"), noUrl: answerUrl("no"), jobUrl }), true);
  return emails;
}

const URLS = /https?:\/\/[^\s<>"]+/g;
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/;

describe("every email of the describe-first workflow (lane G audit)", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_PUBLIC_APP_URL", ORIGIN);
    vi.stubEnv("APP_URL", ORIGIN);
    vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "lane-g-fixture-secret-never-production");
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("never says pilot, never states a price or a phone number, and links only to the app's own origin", async () => {
    const emails = await everyEmail();
    expect(new Set(emails.map(email => email.kind)).size).toBe(30);
    for (const email of emails) {
      const words = `${email.subject}\n${email.body}`;
      const read = withoutLinkTokens(words);
      expect(read, `${email.kind}: pilot`).not.toMatch(/\bpilots?\b/i);
      expect(read, `${email.kind}: price`).not.toMatch(/[$€£]\s?\d|\bUSD\b|\bprice\b|\bpricing\b|\bfees?\b/i);
      expect(read, `${email.kind}: phone`).not.toMatch(PHONE);
      for (const url of words.match(URLS) ?? []) {
        // The introduced company's own website is the one outside link, in the site's "Meet" email.
        if (email.kind === "introduction_made_site" && url === COMPANY.website) continue;
        expect(new URL(url).origin, `${email.kind}: ${url}`).toBe(ORIGIN);
      }
    }
  });

  it("carries nothing of the site to a company, and names no company to the site, before an introduction", async () => {
    for (const email of (await everyEmail()).filter(item => !item.afterIntroduction)) {
      const words = `${email.subject}\n${email.body}`.toLowerCase();
      const secrets = email.to === "company" ? [SITE.email, "testfield", SITE.sentence, SITE.name, SITE.contact]
        : [COMPANY.company, COMPANY.email, COMPANY.name, "north-plant"];
      for (const secret of secrets) expect(words, `${email.kind} carries ${secret}`).not.toContain(secret.toLowerCase());
    }
  });

  it("links each email to the step it names", async () => {
    const emails = await everyEmail();
    const linkOf = (kind: string) => emails.find(email => email.kind === kind)!.body.match(URLS)!;
    expect(linkOf("site_video_asked")[0]).toMatch(/\/capture-upload\/[^/?]+\?step=video$/);
    for (const kind of ["task_received", "company_answered", "site_offers_fit", "site_reply_reminder", "site_application_reminder", "introduction_made_site",
      "older_job_agreement"])
      expect(linkOf(kind).find(url => url.includes("/capture-upload/")), kind).toMatch(/\/capture-upload\/[^/?\s]+$/);
    // The job link email with its code: the code and the link first, the link once, and no phone-shaped code.
    for (const email of emails.filter(item => item.kind === "task_received" && item.body.includes("555 123"))) {
      expect(email.body).toMatch(/^Your code: 555 123\. To accept a company, enter it on your job page, or open your job from this link:\n\nhttps:\/\/\S+\/capture-upload\/[^/?\s]+\n\n/);
      expect(email.body.match(URLS)).toHaveLength(1);
    }
    expect(emails.filter(item => item.kind === "task_received" && item.body.includes("555 123"))).toHaveLength(2);
    // The site's email that its request ended opens the offers that fit on its job page (X2-8).
    expect(linkOf("pilot_request_ended_site")[0]).toMatch(/\/capture-upload\/[^/?#\s]+#offers$/);
    for (const kind of ["company_video_added", "job_clarification", "pilot_requested_company", "pilot_request_reminder", "company_application_seen",
      "company_simulation_ready",
      "company_simulation_not_built"])
      expect(linkOf(kind)[0], kind).toMatch(new RegExp(`/jobs/${JOB}(\\?|$)`));
    // X-9 (owner-approved, 2026-11-30): the introduction email carries the company's one-use sign-in link for the job, as
    // its other job emails do.
    expect(linkOf("introduction_made_company")[0]).toMatch(new RegExp(`^${ORIGIN}/jobs/${JOB}\\?link=[^\\s&]+$`));
    // Find jobs, from an email a company reads signed out, goes through sign-in (G-3) with its one-use link (X-9).
    expect(emails.filter(email => email.kind === "robot_team_new_task" && /Find jobs:/.test(email.body))
      .map(email => email.body.match(/Find jobs:\n(\S+)/)![1])).toEqual([expect.stringMatching(
        new RegExp(`^${ORIGIN}/sign-in\\?next=%2Fcontact%2Frobot-team&link=[^\\s&]+$`))]);
    expect(linkOf("robot_team_sign_in_link")[0]).toMatch(/\/sign-in\?link=/);
    for (const url of linkOf("job_outcome_question")) expect(url).toMatch(/\/api\/job-outcomes\/[^/?]+$/);
    // The visit's emails open the visit on the reader's page; the day-after answers are signed one-press links.
    expect(emails.find(email => email.kind === "site_visit_site")!.body.match(URLS)!.find(url => url.includes("/capture-upload/"))).toMatch(/\/capture-upload\/[^/?\s]+$/);
    expect(linkOf("site_visit_followup").filter(url => url.includes("/api/")).every(url => /\/api\/site-visit\/[^/?]+$/.test(url))).toBe(true);
  });

  // C2-8 (owner-approved, 2026-11-30): every request read "A site asked for your deployment offer" and its reminder "A site
  // is waiting to hear from you", with no job and no offer. Each now names the job by its one title for companies, and its
  // first line the job and the offer; a subject names the job, never a company, and no email adds the site's city or state.
  it("C2-8: the request and its reminder name the job and the offer, never a company or the site's place", async () => {
    const emails = await everyEmail();
    const of = (kind: string) => emails.find(email => email.kind === kind)!;
    expect(of("pilot_requested_company").subject).toBe(`A site asked for your offer: ${JOB_TITLE}`);
    expect(of("pilot_request_reminder").subject).toBe(`A site is waiting to hear from you: ${JOB_TITLE}`);
    for (const kind of ["pilot_requested_company", "pilot_request_reminder"]) {
      expect(of(kind).body.split("\n")[0], kind).toBe(`Job: ${JOB_TITLE}. Your offer: Palletizing, Pick and place.`);
      expect(`${of(kind).subject}\n${of(kind).body}`, kind).not.toMatch(/austin|texas|\bTX\b/i);
    }
    // No subject sent before an introduction names a company.
    for (const email of emails.filter(item => item.to === "company" && !item.afterIntroduction))
      for (const name of [COMPANY.company, "north plant", "north-plant"]) expect(email.subject.toLowerCase(), email.kind).not.toContain(name.toLowerCase());
    expect(of("introduction_made_company").body).toContain(`\n\nJob: ${JOB_TITLE}\n`);
  });

  // G-7 (owner, 2026-11-30): the company emails built in `robotTeamAccessEmails.ts` and `companySignInLink.ts` read only
  // APP_URL, every other email VITE_PUBLIC_APP_URL first (DEPLOYMENT.md: the canonical origin for generated links), so
  // when the two differed one company got links on two origins. Every generated link now reads `appOrigin()`.
  it("G-7: every email links to one origin when VITE_PUBLIC_APP_URL and APP_URL differ", async () => {
    vi.stubEnv("APP_URL", "https://other-origin.lane-g.example");
    for (const email of await everyEmail())
      for (const url of `${email.subject}\n${email.body}`.match(URLS) ?? [])
        if (!(email.kind === "introduction_made_site" && url === COMPANY.website)) expect(new URL(url).origin, `${email.kind}: ${url}`).toBe(ORIGIN);
  });
});
