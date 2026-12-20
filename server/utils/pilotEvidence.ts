/**
 * Staff-only, on demand. Read existing authorized records, including older answers without a source marker.
 * No provider calls, telemetry, mail or writes. No identifiers, text, wages, private checks or files leave this read.
 */
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { jobKindFromWords } from "../../client/src/lib/jobDetailKinds";
import { estimateFieldsMade } from "../../client/src/lib/jobBrief";
import { JOB_BRIEF_LESSON_REASONS } from "../../client/src/lib/jobBriefLessons";
import { sanitizeProblems } from "../../client/src/lib/deploymentRecord";
import { finalTermsListable } from "../../client/src/lib/finalTerms";
import { acceptedOutputComparison, type WorkCriteria } from "../../client/src/lib/workCriteria";
import type { ShiftRecord } from "../../client/src/lib/deploymentShifts";
import type { PilotEvidence, TaskEvidence } from "../../client/src/types/pilotEvidence";
import { jobBriefOfRecord } from "./jobBrief";
import { jobReadingOf } from "./siteRobotFit";
import { readSiteQuestionProgress } from "./siteQuestionProgress";
import { agreedWorkEvidenceOf, workEvidenceOf } from "./workEvidence";
import { hasInternalTestCompanyMarker, internalTestCompanyId, INTERNAL_TEST_COMPANY_FIELD } from "./internalTestCompany";
import { isInternalTestJob, INTERNAL_TEST_FIELD } from "./internalTestJob";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { describedJobShares } from "./describedJob";
import { recordingStatementShares } from "./jobSharedListing";
import { operatorListingHold } from "./operatorListing";
import { companyBlockersOf, companyDecisionHistoryOf } from "./companyDecisionHistory";
import { companyMaySeeJobs, isApprovedDeploymentCompanyRecord } from "./companyTerms";
import { deploymentMarksOf, storedVersionsOf } from "./introductionRecord";
import { shiftsOf, shiftSharingOf } from "./deploymentShifts";
import { isResponse } from "./marketplaceNumbers";

type Data = Record<string, any>;
type Pair = { jobId: string; companyId: string; data: Data };
interface Inputs {
  jobs: Map<string, Data>; briefs: Map<string, Data>; companies: Map<string, Data>;
  answers: Pair[]; lessons: Pair[]; introductions: Pair[];
}

const measuredGoal = (w: WorkCriteria) => Boolean(w.target || w.accuracyPct !== undefined
  || w.successRatePct !== undefined || w.cycleTimeSeconds !== undefined);
const DAY = 86_400_000;

// Do not reopen unconsented, private, test, withdrawn or held jobs for analysis. A job need not still be
// taking applications to have an agreed deployment. The older anonymized card alone never suffices here.
function permitted(r: Data) {
  const scope = r.request?.pilotOpportunity;
  return r.request?.buyerType === "site_operator" && !r.workspace_evaluation && !isInternalTestJob(r)
    && !r.debug?.autoCreatedByPipeline && !r.capture_withdrawal && !projectWebsiteCaptureRights(r).consent_revoked
    && !operatorListingHold(r) && !(scope?.requested === true && scope.visibility !== "anonymized")
    && r.evidence_tier !== "development_only" && r.pipeline?.evidence_tier !== "development_only"
    && ![r.pipeline?.rights_review_status, r.evaluation_readiness?.rights_review_status].some(v => v === "blocked" || v === "needs_review")
    && (describedJobShares(r) || recordingStatementShares(r));
}

/** A shift contributes measurements once, on its latest revision, and only after the other party confirms it. */
function countShifts(result: PilotEvidence, task: TaskEvidence, rows: ShiftRecord[], criteria: WorkCriteria, now: number) {
  const s = result.shifts;
  const dates: number[] = [];
  for (const { facts: f, status, date } of rows) {
    if (status === "disputed") { s.disputed++; continue; }
    if (status !== "confirmed") { s.pending++; continue; }
    task.confirmed++; s.confirmed++;
    const comparison = acceptedOutputComparison(criteria, f);
    if (comparison) {
      task.comparable++;
      if (comparison.actual >= comparison.target) task.atOrAboveTarget++;
    }
    if (f.paid === "yes") { s.paid++; task.paid++; dates.push(Date.parse(date)); }
    if (f.paid === "no") s.unpaid++;
    if (f.paid === "free") s.free++;
    if (f.setupMinutes !== undefined) { s.setup++; if (f.setupMinutes <= 480) s.withinEightHours++; }
    if (f.assistanceMinutes !== undefined) { s.assistance++; s.assistanceMinutes += f.assistanceMinutes; }
    if (f.downtimeMinutes !== undefined) { s.stops++; s.downtimeMinutes += f.downtimeMinutes; }
    if (f.prepMinutes !== undefined) { s.withPrep++; s.prepMinutes += f.prepMinutes; }
    if (f.interventions !== undefined) { s.withInterventions++; s.interventions += f.interventions; }
    if (f.crewMinutes !== undefined) { s.withCrewTime++; s.crewMinutes += f.crewMinutes; }
    if (f.service) { s.withService++; if (f.service !== "none") s.technician++; }
    if (f.testUnits && f.testPassed !== undefined) { s.tests++; s.testPassed += f.testPassed; s.testUnits += f.testUnits; }
    if (f.unit && f.unit !== "other") {
      let summary = s.byUnit.find(v => v.unit === f.unit);
      if (!summary) { summary = { unit: f.unit, shifts: 0, minutes: 0, accepted: 0, withRejects: 0, rejects: 0 }; s.byUnit.push(summary); }
      summary.shifts++; summary.minutes += f.minutes; summary.accepted += f.accepted;
      if (f.rejects !== undefined) { summary.withRejects++; summary.rejects += f.rejects; }
    }
  }
  // Evidence of another paid work date on the same agreement, never inferred from a working mark or a booking.
  if (!dates.length) return;
  const first = Math.min(...dates);
  for (const window of result.repeat) {
    const cutoff = first + DAY * window.days;
    if (now < cutoff) continue;
    window.eligible++;
    if (dates.some(d => d >= cutoff && d <= now)) window.observed++;
  }
}

export function pilotEvidenceOf(input: Inputs, now: number): PilotEvidence {
  const out: PilotEvidence = {
    asOf: new Date(now).toISOString(),
    operators: { approved: 0, active: 0, policyStatements: 0 },
    jobs: { eligible: 0, assessed: 0, classified: 0, videoEstimates: 0, estimatedCycle: 0, fromDescription: 0,
      calculator: 0, answered: 0, unsure: 0, draftRules: 0, baseline: 0, target: 0, shiftHours: 0, rateOrQuality: 0, siteConditions: 0 },
    decisions: { responses: 0, human: 0, auto: 0, legacy: 0, changed: 0, passes: 0, questions: 0,
      reasons: JOB_BRIEF_LESSON_REASONS.map(reason => ({ reason, pairs: 0 })) },
    agreements: { count: 0, measurable: 0, workingMark: 0, helpRequested: 0, sharing: 0 },
    issues: { reported: 0, unresolved: 0, fixed: 0, safetyOrDamage: 0, medianMinutesToFix: null },
    shifts: { pending: 0, disputed: 0, confirmed: 0, paid: 0, unpaid: 0, free: 0, setup: 0, withinEightHours: 0,
      assistance: 0, assistanceMinutes: 0, stops: 0, downtimeMinutes: 0, tests: 0, testPassed: 0, testUnits: 0,
      withPrep: 0, prepMinutes: 0, withInterventions: 0, interventions: 0, withCrewTime: 0, crewMinutes: 0, withService: 0,
      technician: 0, byUnit: [] },
    repeat: [30, 60, 90].map(days => ({ days, eligible: 0, observed: 0 })), tasks: [],
  };
  const groups = new Map<string, TaskEvidence>();
  const external = new Set<string>();
  const internal = internalTestCompanyId();
  for (const [id, r] of input.companies) {
    if (id === internal || hasInternalTestCompanyMarker(r) || r.partnerRole === "technology") continue;
    external.add(id);
    if (!isApprovedDeploymentCompanyRecord(r)) continue;
    out.operators.approved++;
    if (companyMaySeeJobs(r)) out.operators.active++;
    if (r.standsBehind?.insurance?.validTo) out.operators.policyStatements++;
  }
  const j = out.jobs;
  for (const [id, r] of input.jobs) {
    if (!permitted(r)) continue;
    const brief = input.briefs.get(id);
    const progress = readSiteQuestionProgress(r, brief);
    const w = workEvidenceOf(r, brief?.confirmedAtIso ? brief : { summary: brief?.summary });
    const { current, estimates } = jobBriefOfRecord(r, brief);
    const videoKind = jobReadingOf(r)?.kind;
    const kind = current?.descriptionKind ?? (videoKind && videoKind !== "other" ? videoKind : current?.sentenceReading?.kind)
      ?? jobKindFromWords(typeof brief?.summary === "string" ? brief.summary.slice(0, 4000) : "") ?? videoKind ?? "unknown";
    let task = out.tasks.find(t => t.kind === kind);
    if (!task) {
      task = { kind, jobs: 0, withBaseline: 0, withRule: 0, agreements: 0, confirmed: 0, companiesWithConfirmedShifts: 0,
        comparable: 0, atOrAboveTarget: 0, paid: 0 };
      out.tasks.push(task);
    }
    groups.set(id, task);
    task.jobs++; j.eligible++;
    if (kind !== "unknown") j.classified++;
    if (current) j.assessed++;
    if (estimateFieldsMade(estimates).length) j.videoEstimates++;
    if (estimates?.cycleSeconds != null) j.estimatedCycle++;
    if (progress?.inferred.length) j.fromDescription++;
    if (Object.keys(w.numbers).length) j.calculator++;
    if (progress?.confirmed.length) j.answered++;
    if (progress?.unsure.length) j.unsure++;
    if (progress?.draft.length) j.draftRules++;
    if (progress?.confirmed.some(k => ["floorSpace", "power", "network", "conditions"].includes(k))) j.siteConditions++;
    if (w.baseline) { j.baseline++; task.withBaseline++; }
    if (w.target) j.target++;
    if (w.shiftHours) j.shiftHours++;
    if (measuredGoal(w)) j.rateOrQuality++;
    if (brief?.confirmedAtIso && !brief.successCriteria?.unknown && typeof brief.successCriteria?.successDefinition === "string"
      && brief.successCriteria.successDefinition.trim()) task.withRule++;
  }
  const d = out.decisions;
  for (const { jobId, companyId, data } of input.answers) {
    if (!groups.has(jobId) || !external.has(companyId) || !isResponse(data)) continue;
    d.responses++;
    const events = companyDecisionHistoryOf(data);
    const latest = events.at(-1);
    if (events.length > 1) d.changed++;
    if (!latest || latest.state !== data.state || latest.source === "legacy") d.legacy++;
    else if (latest.source === "auto") d.auto++;
    else d.human++;
    if (data.state === "declined") d.passes++;
    if (data.state === "needs_something") d.questions++;
  }
  for (const { jobId, companyId, data } of input.lessons) {
    if (!groups.has(jobId) || !external.has(companyId)) continue;
    const reasons = companyBlockersOf(data);
    for (const tally of d.reasons) if (reasons.includes(tally.reason)) tally.pairs++;
  }
  d.reasons = d.reasons.filter(r => r.pairs).sort((a, b) => b.pairs - a.pairs);
  const seen = new Set<string>();
  const elapsed: number[] = [];
  for (const { jobId, companyId, data } of input.introductions) {
    const task = groups.get(jobId);
    if (!task || !external.has(companyId) || data.cancelledAtIso) continue;
    const terms = storedVersionsOf(data).reverse().find(v => v.status === "agreed");
    if (!terms?.agreedAtIso || !finalTermsListable(terms.companyStatementVersion, terms.siteStatementVersion)) continue;
    task.agreements++; out.agreements.count++;
    const criteria = agreedWorkEvidenceOf(data);
    if (measuredGoal(criteria)) out.agreements.measurable++;
    if (deploymentMarksOf(data).some(m => m.state === "robot_working")) out.agreements.workingMark++;
    const problems = sanitizeProblems(data.problems);
    if (problems.length) out.agreements.helpRequested++;
    for (const p of problems) {
      const start = Date.parse(p.atIso);
      if (start > now) continue;
      out.issues.reported++;
      if (p.kind === "safety" || p.kind === "damage") out.issues.safetyOrDamage++;
      const end = p.fixedAtIso ? Date.parse(p.fixedAtIso) : NaN;
      if (end >= start && end <= now) {
        out.issues.fixed++;
        elapsed.push((end - start) / 60_000);
      } else out.issues.unresolved++;
    }
    const r = input.jobs.get(jobId);
    const grants = shiftSharingOf(data, now, r);
    if (!grants?.company || !grants.site) continue;
    out.agreements.sharing++;
    const rows = shiftsOf(data, now, r);
    const companyTask = task.kind + "/" + companyId;
    if (!seen.has(companyTask) && rows.some(s => s.status === "confirmed")) {
      task.companiesWithConfirmedShifts++; seen.add(companyTask);
    }
    countShifts(out, task, rows, criteria, now);
  }
  if (elapsed.length) {
    elapsed.sort((a, b) => a - b);
    out.issues.medianMinutesToFix = Math.round((elapsed[Math.floor((elapsed.length - 1) / 2)] + elapsed[Math.floor(elapsed.length / 2)]) / 2);
  }
  out.tasks.sort((a, b) => b.jobs - a.jobs || a.kind.localeCompare(b.kind));
  return out;
}

/** Deliberately refuse an incomplete result. This is a bounded, on-demand staff diagnostic, never a page-view write. */
export async function loadPilotEvidence(store = dbAdmin, now = Date.now()): Promise<PilotEvidence> {
  if (!store) throw new Error("store unavailable");
  const db = store;
  async function read(query: FirebaseFirestore.Query, fields: string[]) {
    const page = await query.select(...fields).limit(2501).get();
    if (page.size > 2500) throw new Error("deployment report read limit");
    return page.docs;
  }
  const rights = ["consent_revoked", "consent_revoked_at", "consent_status", "future_processing_allowed"];
  const jobDocs = await read(db.collection("inboundRequests").where("request.buyerType", "==", "site_operator"),
    ["request.buyerType", "request.capture_region", "request.description_authority", "request.consent_attestation",
      "request.pilotOpportunity.requested", "request.pilotOpportunity.visibility", ...rights, ...rights.map(f => "request." + f), "capture_rights",
      "capture_withdrawal", INTERNAL_TEST_FIELD, "workspace_evaluation", "debug.autoCreatedByPipeline", "operator_listing_hold.held",
      "evaluation_readiness.rights_review_status", "pipeline.rights_review_status", "evidence_tier", "pipeline.evidence_tier",
      "website_run_closures", "site_question_saves", "open_to", "job_numbers", "job_facts", "job_brief",
      "walkthrough_job_estimates.job_estimates", "site_video_evidence"]);
  const jobs = new Map(jobDocs.filter(d => permitted(d.data())).map(d => [d.id, d.data()]));
  const briefs = new Map<string, Data>();
  const refs = Array.from(jobs.keys(), id => db.collection("siteTaskBriefs").doc(id));
  for (let i = 0; i < refs.length; i += 100) {
    const page = await db.getAll(...refs.slice(i, i + 100), { fieldMask: ["summary", "confirmedAtIso", "successCriteria"] });
    for (const doc of page) if (doc.exists) briefs.set(doc.id, doc.data()!);
  }
  async function pairs(collection: string, fields: string[]) {
    const docs = await read(db.collectionGroup(collection), fields);
    return docs.flatMap(doc => {
      const [root, jobId, child, id, ...rest] = doc.ref.path.split("/");
      return root === "inboundRequests" && child === collection && id === doc.id && !rest.length && jobs.has(jobId)
        ? [{ jobId, companyId: id, data: doc.data() }] : [];
    });
  }
  const [companies, answers, lessons, introductions] = await Promise.all([
    read(db.collection("robotTeamAccess"), [INTERNAL_TEST_COMPANY_FIELD, "partnerRole", "status", "termsAcceptedByUid",
      "termsAcceptance.accepted_terms", "termsAcceptance.terms_version", "termsAcceptance.privacy_version",
      "termsAcceptance.terms_url", "termsAcceptance.privacy_url", "termsAcceptance.accepted_at", "standsBehind.insurance.validTo"]),
    pairs("robotTeamInterest", ["state", "recordedBy", "decisionHistory", "updatedAtIso"]),
    pairs("jobBriefLessonRuns", ["counted"]),
    pairs("introductions", ["cancelledAtIso", "finalTerms.versions", "outcomes", "problems", "deploymentShiftPermissions",
      "deploymentShifts", "deploymentShiftsExpireAtIso"]),
  ]);
  return pilotEvidenceOf({ jobs, briefs, companies: new Map(companies.map(x => [x.id, x.data()])), answers, lessons, introductions }, now);
}
