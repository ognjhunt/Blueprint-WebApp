/**
 * A private, optional shift record scoped to one introduction and one version of agreed terms.
 * There is no automatic outcome, payment, review, public listing or notification from these actions.
 * Shared reads strip the company's optional station reference. Job-level readers must exclude withdrawn jobs.
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { scheduleShiftRetention } from "./deploymentShiftRetention";
import { SHIFT_SHARING_STATEMENT_VERSION, shiftFactsSchema, type ShiftRecord, type ShiftSharing } from "../../client/src/lib/deploymentShifts";
import { agreedEndMs } from "../../client/src/lib/deploymentRecord";
import { isoDateMs } from "../../client/src/lib/finalTerms";
import { projectWebsiteCaptureRights } from "./websiteCaptureRights";
import { storedVersionsOf } from "./introductionRecord";

type Data = Record<string, any>;
type Target = { requestId: string; companyId: string } & ({ side: "site"; alias: string } | { side: "company"; uid?: string });
const DAY_MS = 86_400_000;
const MAX_EVENTS = 960;
const MAX_SHIFTS = 366;
const version = z.number().int().positive();
const identity = { termsVersion: version, date: z.string().length(10).refine(d => isoDateMs(d) !== null),
  shift: z.number().int().min(1).max(6), revision: z.number().int().nonnegative() };

const pressSchema = z.discriminatedUnion("action", [
  z.object({ termsVersion: version, action: z.enum(["allow", "revoke"]), statementVersion: z.string().max(80) }).strict(),
  z.object({ ...identity, action: z.literal("report"), facts: shiftFactsSchema }).strict(),
  z.object({ ...identity, action: z.enum(["confirm", "dispute"]) }).strict(),
]);
const instant = z.string().length(24).datetime();
const storedShift = z.object({ ...identity, revision: version, by: z.enum(["site", "company"]), atIso: instant,
  facts: shiftFactsSchema, status: z.enum(["reported", "confirmed", "disputed"]), reviewedAtIso: instant.optional(),
  stationRevision: version.optional(),
}).strict().refine(s => (s.status === "reported") === (s.reviewedAtIso === undefined));
type InternalShift = z.infer<typeof storedShift>;
const permission = z.object({ termsVersion: version, statementVersion: z.literal(SHIFT_SHARING_STATEMENT_VERSION),
  site: instant.nullish(), company: instant.nullish(), revokedBy: z.enum(["site", "company"]).nullish(), revokedAtIso: instant.nullish(),
}).strict();

/** Use the earlier end of the agreed deployment and the job. Withdrawal immediately ends use. */
export function deploymentShiftExpiryMs(job: Data | undefined, intro: Data): number | null {
  if (typeof intro.cancelledAtIso === "string" || job?.capture_withdrawal || projectWebsiteCaptureRights(job).consent_revoked) return 0;
  const candidates: number[] = [];
  const stored = Date.parse(intro.deploymentShiftsExpireAtIso);
  if (Number.isFinite(stored)) candidates.push(stored);
  for (const closure of Object.values(job?.website_run_closures ?? {}) as Array<Data | null>) {
    const closed = Date.parse(closure?.closed_at_iso);
    if (Number.isFinite(closed)) candidates.push(closed + 365 * DAY_MS);
  }
  return candidates.length ? Math.min(...candidates) : null;
}

export function deploymentShiftsExpired(job: Data | undefined, intro: Data, nowMs = Date.now()): boolean {
  const expires = deploymentShiftExpiryMs(job, intro);
  return expires !== null && nowMs >= expires;
}

function scopeOf(intro: Data | null | undefined, nowMs: number, job?: Data) {
  if (!intro || typeof intro.cancelledAtIso === "string") return;
  const agreed = storedVersionsOf(intro).reverse().find(v => v.status === "agreed");
  if (!agreed) return;
  const start = isoDateMs(agreed.terms.startDate), end = agreedEndMs(agreed.terms);
  if (start === null || end === null || nowMs >= end + 365 * DAY_MS) return;
  const parsed = permission.safeParse(intro.deploymentShiftPermissions);
  // An expired prior agreement must not stop the parties opting in afresh on a later agreement.
  const sameTerms = parsed.success && parsed.data.termsVersion === agreed.n;
  if (sameTerms && deploymentShiftsExpired(job, intro, nowMs)) return;
  const closureDeadline = deploymentShiftExpiryMs(job, {}) ?? Infinity;
  // Twelve months of inactivity close a job. A shift update is activity, so cap its retention even on multi-year terms.
  const expiresAt = Math.min(closureDeadline, end + 365 * DAY_MS, nowMs + 730 * DAY_MS);
  if (expiresAt <= nowMs) return;
  const grants = sameTerms && !parsed.data.revokedAtIso ? parsed.data : undefined;
  const sharing = { site: Boolean(grants?.site), company: Boolean(grants?.company) };
  return { termsVersion: agreed.n, start, end, grants, sharing, expiresAt };
}

export function shiftSharingOf(intro: Data | null | undefined, nowMs = Date.now(), job?: Data): ShiftSharing | undefined {
  return scopeOf(intro, nowMs, job)?.sharing;
}

const keyOf = (s: { date: string; shift: number }) => s.date + "/" + s.shift;
function latestShifts(intro: Data, scope: NonNullable<ReturnType<typeof scopeOf>>) {
  const latest = new Map<string, InternalShift>();
  if (!scope.sharing.site || !scope.sharing.company || !Array.isArray(intro.deploymentShifts)) return latest;
  for (const row of intro.deploymentShifts.slice(-MAX_EVENTS)) {
    const parsed = storedShift.safeParse(row);
    if (!parsed.success || parsed.data.termsVersion !== scope.termsVersion) continue;
    const saved = parsed.data, date = isoDateMs(saved.date)!;
    if (date < scope.start || date > scope.end) continue;
    const key = keyOf(saved);
    if ((latest.get(key)?.revision ?? 0) < saved.revision) latest.set(key, saved);
  }
  return latest;
}

const shared = ({ stationRevision: _private, ...row }: InternalShift): ShiftRecord => row;

export function shiftsOf(intro: Data | null | undefined, nowMs = Date.now(), job?: Data): ShiftRecord[] {
  const scope = scopeOf(intro, nowMs, job);
  return intro && scope ? [...latestShifts(intro, scope).values()].map(shared)
    .sort((a, b) => b.date.localeCompare(a.date) || b.shift - a.shift) : [];
}

const errors = {
  invalid: "Check the shift date, counts and minutes.",
  not_met: "Open the job for the company you agreed to meet.",
  not_agreed: "Agree the deployment terms before sharing shifts.",
  withdrawn: "The site withdrew this job.",
  stale: "This record changed. Reload the job to see the latest version.",
  permissions: "Both sides must agree to share shifts for these terms first.",
  expired: "The reporting period has ended.",
  date: "Choose a date within the agreed deployment, up to today.",
  own_report: "Only the other party can review this report.",
  unchanged: "Change a value to send a correction.",
  full: "This deployment has reached its shift history limit.",
};
type Refusal = keyof typeof errors;
type Result = { ok: false; reason: Refusal; error: string }
  | { ok: true; shift: ShiftRecord } | { ok: true; shiftSharing: ShiftSharing };
const refuse = (reason: Refusal): Result => ({ ok: false, reason, error: errors[reason] });

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
export const JOB_KEYS = "deploymentReportKeys";

// Issued only by the company's authenticated job route. Replacing or revoking removes the old key immediately.
export async function issueReportCode(target: {requestId: string; companyId: string}, body: unknown) {
  const parsed = z.object({termsVersion: version, shift: z.number().int().min(1).max(6), stop: z.boolean()}).strict().safeParse(body);
  const db = dbAdmin;
  if (!parsed.success || !db) return null;
  const input = parsed.data;
  const { agreedDeploymentIn } = await import("./finalTerms");
  const id = digest(JSON.stringify([target.requestId, target.companyId]));
  const ref = db.collection(JOB_KEYS).doc(id);
  const code = randomBytes(8).toString("hex").toUpperCase();
  return db.runTransaction(async tx => {
    const info = await agreedDeploymentIn(tx, {...target, side: "company"});
    if (!info.ok || info.jobWithdrawn) return null;
    const scope = scopeOf(info.intro, Date.now(), info.job);
    if (!scope?.sharing.company || !scope.sharing.site || scope.termsVersion !== input.termsVersion) return null;
    tx.update(info.introRef, {stationReportKey: input.stop ? null : id});
    if (input.stop) tx.delete(ref);
    else tx.set(ref, {requestId: target.requestId, companyId: target.companyId, termsVersion: input.termsVersion,
      shift: input.shift, pairHash: digest(code), expires: Date.now()+600000, secretHash:null});
    return {ok:true, code: input.stop ? null : code};
  });
}

export async function pressShift(target: Target, body: unknown, now = () => new Date(),
  device?: {id:string; secretHash:string}): Promise<Result> {
  const parsed = pressSchema.safeParse(body);
  if (!parsed.success || [target.requestId, target.companyId].some(id => !id || id.includes("/"))) return refuse("invalid");
  const input = parsed.data;
  const { agreedDeploymentIn } = await import("./finalTerms");
  if (!dbAdmin) throw new Error("deployment_shifts_store_unavailable");
  return dbAdmin.runTransaction(async (tx): Promise<Result> => {
    const deployment = await agreedDeploymentIn(tx, target);
    if (!deployment.ok) return refuse(deployment.reason);
    const { job, intro, introRef, jobWithdrawn } = deployment;
    if (jobWithdrawn) return refuse("withdrawn");
    if (target.side === "site" && job.company_aliases?.[target.companyId] !== target.alias) return refuse("not_met");
    const time = now(), atIso = time.toISOString();
    const scope = scopeOf(intro, time.getTime(), job);
    if (!scope) return refuse("expired");
    const { termsVersion, start, end, grants, sharing, expiresAt } = scope;
    if (input.termsVersion !== termsVersion) return refuse("stale");

    if (device) {
      const {companyMaySeeJobs}=await import("./companyTerms");
      const {isInternalTestCompanyRow}=await import("./internalTestCompany");
      if (input.action !== "report" || target.side !== "company" || input.revision !== 0 ||
          intro.stationReportKey !== device.id) return refuse("permissions");
      const key = (await tx.get(dbAdmin!.collection(JOB_KEYS).doc(device.id))).data();
      const access = (await tx.get(dbAdmin!.collection("robotTeamAccess").doc(target.companyId))).data();
      if (!key || key.secretHash !== device.secretHash || key.requestId !== target.requestId ||
          key.companyId !== target.companyId || key.termsVersion !== termsVersion || key.shift !== input.shift ||
          !companyMaySeeJobs(access as never) || isInternalTestCompanyRow(target.companyId, access)) return refuse("permissions");
    }
    if ("statementVersion" in input) {
      if (input.statementVersion !== SHIFT_SHARING_STATEMENT_VERSION) return refuse("stale");
      const { statementVersion } = input;
      const revoke = input.action === "revoke";
      if (!revoke && sharing[target.side]) return { ok: true, shiftSharing: sharing };
      scheduleShiftRetention(tx, target.requestId, job, expiresAt);
      if (revoke && intro.stationReportKey) {
        tx.delete(dbAdmin!.collection(JOB_KEYS).doc(intro.stationReportKey));
        tx.update(introRef, {stationReportKey: null});
      }
      // Revocation removes all summaries and both grants. A new agreement never inherits the previous permissions.
      tx.update(introRef, {
        deploymentShiftPermissions: revoke ? { termsVersion, statementVersion, site: null, company: null, revokedBy: target.side, revokedAtIso: atIso }
          : { termsVersion, statementVersion, site: grants?.site ?? null, company: grants?.company ?? null,
            revokedBy: null, revokedAtIso: null, [target.side]: grants?.[target.side] ?? atIso },
        deploymentShiftsExpireAtIso: new Date(expiresAt).toISOString(),
        ...(revoke || !grants ? { deploymentShifts: [] } : {}),
      });
      return { ok: true, shiftSharing: revoke ? { site: false, company: false } : { ...sharing, [target.side]: true } };
    }

    if (!sharing.site || !sharing.company) return refuse("permissions");
    const { date, shift } = input, day = isoDateMs(date)!;
    // Some sites are already on tomorrow's UTC date. Do not accept a day that hasn't begun anywhere.
    if (day < start || day > end || day > time.getTime() + 14 * 3_600_000) return refuse("date");
    const latest = latestShifts(intro, scope), old = latest.get(keyOf(input));
    if (device && old && input.action === "report" && old.by === "company" &&
        JSON.stringify(input.facts) === JSON.stringify(old.facts)) return {ok:true, shift:shared(old)};
    if (input.revision !== (old?.revision ?? 0)) return refuse("stale");
    const history = Array.isArray(intro.deploymentShifts) ? intro.deploymentShifts : [];
    if (history.length >= MAX_EVENTS || (!old && latest.size >= MAX_SHIFTS)) return refuse("full");
    // A monotonic revision survives revoke / re-enable, so an old review cannot bless a new row for the same shift.
    const revision = Math.max(Number.isSafeInteger(intro.deploymentShiftRevision) ? intro.deploymentShiftRevision : 0, old?.revision ?? 0) + 1;
    let next: InternalShift;
    if (input.action === "report") {
      if (old && JSON.stringify(old.facts) === JSON.stringify(input.facts)) return refuse("unchanged");
      let stationRevision: number | undefined;
      if (target.side === "company") {
        const { stationRevisionForReport } = await import("./companyStation");
        stationRevision = await stationRevisionForReport(tx, target);
      }
      next = { termsVersion, date, shift, revision, facts: input.facts, by: target.side, atIso, status: "reported",
        ...(stationRevision ? { stationRevision } : {}) };
    } else {
      if (!old) return refuse("stale");
      if (old.by === target.side) return refuse("own_report");
      const status = input.action === "confirm" ? "confirmed" : "disputed";
      if (old.status === status) return refuse("unchanged");
      next = { ...old, revision, status, reviewedAtIso: atIso };
    }
    // Leave room for the introduction's other data within Firestore's per-document limit.
    const updated = [...history, next];
    if (Buffer.byteLength(JSON.stringify(updated)) > 480 * 1024) return refuse("full");
    scheduleShiftRetention(tx, target.requestId, job, expiresAt);
    tx.update(introRef, { deploymentShifts: updated, deploymentShiftRevision: revision,
      deploymentShiftsExpireAtIso: new Date(expiresAt).toISOString() });
    return { ok: true, shift: shared(next) };
  });
}
