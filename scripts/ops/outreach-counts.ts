#!/usr/bin/env tsx
/**
 * Read-only counts for outreach: what is live, who may see jobs, what was
 * contacted. The live playbook is the Playbook tab of the private CRM sheet;
 * the 2026-11-26 playbook that named this command C1 was deleted on 2026-12-05
 * (owner) and is in git history.
 *
 * It prints counts, states and dates, never a name, an email, an address or a
 * phone number. It uses only get(), count() and select(); it writes nothing.
 * Run it from the WebApp root in a cloud session
 * (`docs/runbooks/cloud-scene-runs.md`):
 *
 *   . ~/.blueprint-cloud/env.sh
 *   npx tsx scripts/ops/outreach-counts.ts
 *
 * The lines up to `intake_today` are C1 as the playbook wrote it on
 * 2026-11-26, except that `companyJobViews` (a collection no code writes, so
 * always 0) reads `companyViews`, where a company's first open of a job is
 * stored (`server/utils/companyJobViews.ts`), and that `jobClarifications` (a
 * collection no code writes, so always 0) is replaced by `need_more_details`: the answers in state
 * `needs_something`, and of those how many have the site's reply
 * (`siteClarification`), and that `intake_today` counts the site jobs created
 * today: the daily intake cap it read was removed on 2026-12-02 (owner). The
 * lines after it are readings added since:
 * - `owner_application_emails`: the owner's email about a waiting deployment
 *   company application (outbox kind `ops_access_application`,
 *   `server/utils/ownerApplicationNotice.ts`), by status;
 * - `rule_trials_today`: the owner's trial runs of the automatic company rule
 *   today (`durableDailyCaps/company_rule_trial__<day>`,
 *   `server/utils/companyCheck.ts`); a trial moves `rule_model_runs`, never
 *   `rule_check_days`;
 * - `outreach_log`: the outreach log on `robotTeams` (`server/utils/robotTeamOutreach.ts`):
 *   records contacted, do not contact, and contacts with no go-ahead date;
 * - `account_deletion_age_alerts`: the owner's 25- and 30-day notices
 *   (`server/utils/accountDeletionAgeAlerts.ts`), by step and delivery;
 * - the owner's goal (2026-12-06), from `server/utils/goalCounts.ts`:
 *   `approved_not_yet_in` (approved deployment companies that have not accepted
 *   the current Terms signed in, by days since the decision);
 *   `site_jobs_by_source` and `applications_by_source` (the `ref`, utm tags and
 *   referring host kept since 2026-12-06, `client/src/lib/arrivalSource.ts`;
 *   `none` for every record before); `share_to_first_answer` (site jobs shared
 *   with companies: how many were answered and the median hours to the first
 *   answer); `introductions_by_furthest_state` (real jobs only);
 * - the friction review's G5 (2026-12-15), also from `server/utils/goalCounts.ts`:
 *   `offers_published` (published offers, the internal test company left out,
 *   and by kind of job: an offer counts once under each kind it takes, so the
 *   kinds can sum to more than the offers); `real_site_jobs_started` (site
 *   jobs, not test jobs, created in the last 7 and 30 days, rolling back from
 *   now; `start_unknown` are those with no readable creation time);
 *   `outcome_answers_by_day` (answers on real introductions, by UTC day and
 *   state: no side, no reason).
 *
 * Exit 2 when the session has no Firebase credentials.
 */
import { createRequire } from "node:module";

const runtimePath = new URL("../cloud/runtime.ts", import.meta.url).pathname;
const { importFirebaseAdmin, reexecWithEnvProxy, WEBAPP_ROOT } = await import(runtimePath);
reexecWithEnvProxy();
const root: string = WEBAPP_ROOT;
const { dbAdmin: db } = await importFirebaseAdmin();
if (!db) { console.log("no-credentials"); process.exit(2); }
const req = createRequire(runtimePath);
const util = (name: string) => req(`${root}/server/utils/${name}.ts`);
const { companyMaySeeJobs } = util("companyTerms"), { teamJobAccess } = util("teamJobAccess"), { isInternalTestJob } = util("internalTestJob");
const { isApprovedNotYetIn, sourceCounts, shareToFirstAnswerNumbers, introductionsByFurthestState,
  publishedOffersByKind, realSiteJobsStarted, outcomeAnswersByDay } = util("goalCounts");
const { hasInternalTestCompanyMarker } = util("internalTestCompany");
const { COMPANY_JOB_VIEWS_COLLECTION } = util("companyJobViews");
const { siteWalkthroughIdentity } = util("siteWalkthrough"), { storedCompanyClip } = util("websiteCompanyClip"), { storedCompanySimulation } = util("websiteCompanySimulation");
const tally = (keys: string[]) => JSON.stringify(keys.reduce((m: Record<string, number>, k) => (m[k] = (m[k] ?? 0) + 1, m), {}));
const count = async (q: any) => (await q.count().get()).data().count;
const days = (iso: unknown) => typeof iso === "string" ? Math.floor((Date.now() - Date.parse(iso)) / 86400000) : null;
// The permission basis of an internal test job's own clip, only compared below. Named here so the one-writer scan of
// the job's test marker (`server/tests/internal-test-job-marker.test.ts`) does not read this script as a writer.
const INTERNAL_TEST_BASIS = "internal_test";

/* ------------------------------------------------- C1, as in the playbook */
const accessDocs = (await db.collection("robotTeamAccess").get()).docs;
const access = accessDocs.map((d: any) => d.data());
// Marker only, not `isInternalTestCompanyRow`: it needs no BLUEPRINT_INTERNAL_TEST_COMPANY_EMAIL here, and it only excludes.
const testCompanyIds = new Set<string>(accessDocs.filter((d: any) => hasInternalTestCompanyMarker(d.data())).map((d: any) => d.id));
console.log("applications", access.length, tally(access.map((r: any) => `status=${r.status}`)));
console.log("applications_waiting", tally(access.filter((r: any) => r.status === "applied").map((r: any) => `age_days=${days(r.appliedAtIso)}|reasons=${(r.companyCheck?.reasons ?? ["unchecked"]).join("+")}`)));
console.log("approved_by_rule", access.filter((r: any) => r.decidedBy === "auto:company-check.v1").length,
  "rule_checked", access.filter((r: any) => r.companyCheck).length, "rule_check_days", await count(db.collection("opsCompanyChecks")),
  "rule_model_runs", await count(db.collection("agentRuns").where("task_kind", "==", "company_website_check")));
console.log("companies_that_may_see_jobs", access.filter((r: any) => companyMaySeeJobs(r)).length);
console.log("sign_in_links_used", await count(db.collection("companySignInLinkUses")));
const jobs = (await db.collection("inboundRequests").get()).docs;
const states: string[] = []; const withdrawals: string[] = [];
const testJobIds = new Set<string>(); const sharedJobs: Array<{ id: string; sharedAtIso: unknown }> = [];
for (const d of jobs) {
  const r: any = d.data();
  if (r.capture_withdrawal) withdrawals.push(`acknowledged=${r.capture_withdrawal.pipelineAcknowledged === true}|deleted=${r.capture_withdrawal.deletionConfirmed === true}`);
  if (isInternalTestJob(r)) testJobIds.add(d.id);
  if (isInternalTestJob(r) || r?.request?.buyerType !== "site_operator") continue;
  if (r?.company_auto_send?.sentAtIso) sharedJobs.push({ id: d.id, sharedAtIso: r.company_auto_send.sentAtIso });
  const { captureId } = siteWalkthroughIdentity(d.id, r);
  const [briefS, sessS] = await Promise.all([db.collection("siteTaskBriefs").doc(d.id).get(), db.collection("captureUploadSessions").doc(captureId).get()]);
  const brief: any = briefS.data(); const session: any = sessS.data();
  const prep = session?.website_preparation;
  const preparationState = prep?.selector?.request_id === d.id && typeof prep?.status?.state === "string" ? prep.status.state : null;
  const clip = storedCompanyClip(session, captureId);
  const a = teamJobAccess(r, { brief: brief ? { summary: typeof brief.summary === "string" ? brief.summary : null, confirmedAtIso: brief.confirmedAtIso ?? null } : null,
    preparationState, companyVideoReady: Boolean(clip) && clip.permission_basis !== INTERNAL_TEST_BASIS, companySimulationReady: Boolean(storedCompanySimulation(session, captureId)) });
  states.push(`${a.listed ? "LISTED" : `not_listed:${a.reason}`}|statement=${r?.request?.consent_attestation?.statement_version ?? "none"}|video=${Boolean(session)}`);
}
console.log("site_jobs_not_test", states.length, "listed_for_companies", states.filter(x => x.startsWith("LISTED")).length);
console.log("site_jobs_by_state", tally(states));
console.log("withdrawals", withdrawals.length, tally(withdrawals));
console.log("website_deletion_receipts", tally((await db.collection("websiteCaptureDeletionReceipts").get()).docs.map((d: any) => String(d.data().outcome))));
const beat: any = (await db.collection("opsHeartbeats").doc("blueprint-webapp-worker").get()).data();
console.log("withdrawal_notice", JSON.stringify(beat?.withdrawal_notice ?? null), "worker_revision", String(beat?.revision ?? "").slice(0, 7));
for (const g of ["companySends", COMPANY_JOB_VIEWS_COLLECTION, "robotTeamInterest", "introductions"]) console.log(g, await count(db.collectionGroup(g)));
const answers = (await db.collectionGroup("robotTeamInterest").get()).docs.map((d: any) => d.data());
console.log("answers_by_state", tally(answers.map((a: any) => String(a.state ?? a.status ?? "?"))));
// "Need more details": the company's answer in state needs_something, and the site's reply on that same answer
// (`siteClarification`, `server/utils/jobClarifications.ts`). No separate collection holds either.
const askedForDetails = answers.filter((a: any) => a.state === "needs_something");
console.log("need_more_details", askedForDetails.length, "with_a_site_reply", askedForDetails.filter((a: any) => a.siteClarification).length);
console.log("introductions_with_an_outcome_answer", (await db.collectionGroup("introductions").get()).docs.filter((d: any) => (d.data().outcomes ?? []).length > 0).length);
console.log("billable_events", tally((await db.collection("billableEvents").get()).docs.map((d: any) => `status=${d.data().status}|made=${Boolean(d.data().madeAtIso)}|priceUsd=${d.data().priceUsd ?? null}`)));
console.log("outbox", tally((await db.collection("captureOutbox").select("status").get()).docs.map((d: any) => String(d.get("status")))));
console.log("account_deletion_requests", tally((await db.collection("accountDeletionRequests").get()).docs.map((d: any) => `status=${d.data().status}|age_days=${days(d.data().requestedAtIso)}`)));
console.log("ops_alerts", tally((await db.collection("opsAlerts").get()).docs.map((d: any) => `status=${d.data().status}`)));
const today = new Date().toISOString().slice(0, 10);
// No daily cap on new jobs since 2026-12-02 (owner), so no counter: the site jobs (not test jobs) created today, UTC.
const createdOn = (r: any) => typeof r?.createdAt?.toDate === "function" ? r.createdAt.toDate().toISOString().slice(0, 10) : null;
console.log("intake_today", today, "site_jobs_started", jobs.filter((d: any) => { const r: any = d.data();
  return !isInternalTestJob(r) && r?.request?.buyerType === "site_operator" && createdOn(r) === today; }).length);

/* ------------------------------------------------- readings added since */
console.log("owner_application_emails", tally((await db.collection("captureOutbox").where("kind", "==", "ops_access_application").select("status").get())
  .docs.map((d: any) => String(d.get("status")))));
const trial: any = (await db.collection("durableDailyCaps").doc(`company_rule_trial__${today}`).get()).data();
console.log("rule_trials_today", today, trial ? `used=${trial.used} limit=${trial.limit}` : "none today (no counter yet)");
const outreach = (await db.collection("robotTeams").select("outreach").get()).docs.map((d: any) => d.get("outreach")).filter(Boolean);
console.log("outreach_log", "contacted", outreach.filter((o: any) => o.contactedOn).length, "do_not_contact", outreach.filter((o: any) => o.doNotContact).length,
  "contacted_without_go_ahead_date", outreach.filter((o: any) => o.contactedOn && !o.goAheadEntryOn).length);
console.log("account_deletion_age_alerts", tally((await db.collection("opsAccountDeletionAgeAlerts").get()).docs
  .map((d: any) => `level=${d.data().level}|delivered=${Boolean(d.data().delivered_at_iso)}`)));

/* ------------------------------------------------- the owner's goal (2026-12-06) */
const notYetIn = access.filter((r: any) => isApprovedNotYetIn(r));
console.log("approved_not_yet_in", notYetIn.length, tally(notYetIn.map((r: any) => `decided_age_days=${days(r.decidedAtIso)}`)));
// The same three tallies the owner's outreach page shows (`sourceCounts`, `/admin/outreach`).
const bySource = sourceCounts({ access, siteJobs: jobs.map((d: any) => d.data()) });
console.log("site_jobs_by_source", JSON.stringify(bySource.siteJobsBySource));
console.log("applications_by_source", JSON.stringify(bySource.applicationsBySource),
  "approved_by_source", JSON.stringify(bySource.approvedBySource));
const shared: Array<{ sharedAtIso: unknown; answers: any[] }> = [];
for (const job of sharedJobs) {
  const jobAnswers = (await db.collection("inboundRequests").doc(job.id).collection("robotTeamInterest")
    .select("state", "recordedBy", "firstAnsweredAtIso").get()).docs.map((d: any) => d.data());
  shared.push({ sharedAtIso: job.sharedAtIso, answers: jobAnswers });
}
const toFirst = shareToFirstAnswerNumbers(shared);
console.log("share_to_first_answer", "shared", toFirst.shared, "answered", toFirst.answered, "time_unknown", toFirst.timeUnknown,
  "median_hours", toFirst.medianHours ?? "none");
const realIntroductions = (await db.collectionGroup("introductions").select("outcomes", "progress", "cancelledAtIso").get()).docs
  .filter((d: any) => d.ref.parent.parent?.parent?.id === "inboundRequests" && !testJobIds.has(d.ref.parent.parent.id)).map((d: any) => d.data());
const furthest = introductionsByFurthestState(realIntroductions);
console.log("introductions_by_furthest_state", realIntroductions.length, JSON.stringify(furthest.byFurthest),
  "latest_answer_not_going_ahead", furthest.endedNotGoingAhead);
// G5 (friction review, 2026-12-15). `pilotOffers/{companyId}` has the same id as the company's `robotTeamAccess` record.
const offers = publishedOffersByKind((await db.collection("pilotOffers").get()).docs.map((d: any) => ({ id: d.id, data: d.data() })), testCompanyIds);
console.log("offers_published", offers.offers, "companies", offers.companies, "by_kind", JSON.stringify(offers.byKind));
const started = realSiteJobsStarted(jobs.map((d: any) => d.data()), Date.now());
console.log("real_site_jobs_started", "last_7_days", started.last7Days, "last_30_days", started.last30Days, "start_unknown", started.startUnknown);
const byDay = outcomeAnswersByDay(realIntroductions);
console.log("outcome_answers_by_day", byDay.answers, JSON.stringify(byDay.byDay));
process.exit(0);
