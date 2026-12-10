/**
 * Problems on an agreed deployment (spec 2026-12-09, "Problems"; words and shapes in `client/src/lib/deploymentRecord.ts`),
 * kept as `problems` on `inboundRequests/{job}/introductions/{company}` and seen only by the two sides.
 *
 * - Either side reports one (`reportProblem`) once terms are agreed, under the same check as the marks
 *   (`agreedDeploymentIn`): at most `PROBLEMS_MAX`, a note of at most `PROBLEM_NOTE_MAX` characters. A report emails the
 *   other side once, through the outbox as the final-terms emails go (preview switch, suppression), and not at all once
 *   the site has withdrawn its job. No amount, nothing of the site the company does not already hold.
 * - The side that did not report presses "We're on it" (`markProblemSeen`); either side marks it fixed (`markProblemFixed`).
 *   Each is recorded once; a repeat changes nothing. Neither sends an email.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import {
  PROBLEM_KIND_CODES, PROBLEM_NOTE_MAX, PROBLEMS_MAX, isProblemKind, problemKindLabel, sanitizeProblems, type Problem, type ProblemKind,
} from "../../client/src/lib/deploymentRecord";
import { agreedDeploymentIn, companyJobLink, mayEmail, previewOnly, siteEmailAddress, type AgreedDeploymentRefusal } from "./finalTerms";

type Data = Record<string, any>;
type Side = "site" | "company";

export const PROBLEM_SITE_EMAIL_KIND = "deployment_problem_site" as const;
export const PROBLEM_COMPANY_EMAIL_KIND = "deployment_problem_company" as const;
export const PROBLEM_EMAIL_SUBJECT = "A problem was reported on your deployment";

export type ProblemRefusal = AgreedDeploymentRefusal | "full" | "not_found" | "own_report" | "invalid";
export type ProblemResult = { ok: true; problems: Problem[] } | { ok: false; reason: ProblemRefusal };

function requireDb() {
  if (!db) throw new Error("deployment_problems_store_unavailable");
  return db;
}

/**
 * The email to the side that did not report. `reporter` is the reporting side as the reader already knows it: the company's
 * name for the site, "The site" for the company. Never an amount.
 */
export function problemEmail(input: { reader: Side; reporter: string; kind: ProblemKind; note?: string; jobUrl: string }): { subject: string; body: string } {
  const opening = `${input.reporter} reported a problem on your deployment: ${problemKindLabel(input.kind)}.`;
  // On the label's own line, its white space collapsed and in quotes: a note is never its own paragraph, so never a button.
  const note = input.note ? `\n\nTheir note: "${input.note.replace(/\s+/g, " ").trim()}"` : "";
  const link = input.reader === "site"
    ? `\n\nThis link opens your job without a password, so please don't forward it.\n\nOpen your job:\n${input.jobUrl}`
    : `\n\nOpen the job:\n${input.jobUrl}`;
  return { subject: PROBLEM_EMAIL_SUBJECT, body: `${opening}${note}${link}` };
}

/** One side reports a problem to the other. */
export async function reportProblem(input: { requestId: string; companyId: string; side: Side; kind: ProblemKind; note?: string },
  now: () => Date = () => new Date()): Promise<ProblemResult> {
  const store = requireDb();
  const note = typeof input.note === "string" ? input.note.trim() : "";
  if (!isProblemKind(input.kind) || note.length > PROBLEM_NOTE_MAX) return { ok: false, reason: "invalid" };
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  const { captureUploadUrlFor } = await import("./captureUploadToken");
  const { SITE_RESPONSES_SECTION, toSection, withApplicantFirst } = await import("../../client/src/lib/jobPageSections");
  const { storedAliases } = await import("./jobCompanies");
  const { ROBOT_TEAM_ACCESS_COLLECTION } = await import("./robotTeamEarlyAccess");
  const companyRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId);
  return store.runTransaction(async (tx): Promise<ProblemResult> => {
    const deployment = await agreedDeploymentIn(tx, input);
    if (!deployment.ok) return deployment;
    const { job, intro, introRef, jobWithdrawn } = deployment;
    const problems = sanitizeProblems(intro.problems);
    if (problems.length >= PROBLEMS_MAX) return { ok: false, reason: "full" };
    const company = ((await tx.get(companyRef)).data() ?? {}) as Data;
    const reader: Side = input.side === "site" ? "company" : "site";
    const to = reader === "site" ? await siteEmailAddress(job) : String(company.email ?? "").trim().toLowerCase();
    // After the site withdrew its job nothing new is sent to either side.
    const emailOk = !jobWithdrawn && !previewOnly() && await mayEmail(tx, to);
    const problem: Problem = { id: randomUUID(), by: input.side, kind: input.kind, ...(note ? { note } : {}), atIso: now().toISOString() };
    const next = sanitizeProblems([...problems, problem]);
    tx.update(introRef, { problems: next });
    if (emailOk) {
      const jobUrl = reader === "site"
        ? withApplicantFirst(toSection(captureUploadUrlFor(input.requestId, "owner", { via: "email" }), SITE_RESPONSES_SECTION),
          storedAliases(job)[input.companyId] ?? null)
        : await companyJobLink(input.requestId, input.companyId, company, to);
      const reporter = reader === "site" ? String(company.company ?? "").trim() || "The deployment company" : "The site";
      const message = problemEmail({ reader, reporter, kind: problem.kind, note: problem.note, jobUrl });
      const kind = reader === "site" ? PROBLEM_SITE_EMAIL_KIND : PROBLEM_COMPANY_EMAIL_KIND;
      const key = `${kind}:${input.requestId}:${input.companyId}:${problem.id}`;
      tx.create(store.collection(CAPTURE_OUTBOX_COLLECTION).doc(key), buildOutboxEntry({ idempotencyKey: key, requestId: input.requestId,
        kind, to, subject: message.subject, body: message.body }));
    }
    return { ok: true, problems: next };
  });
}

/** Sets one field pair on one problem once; a repeat is `ok` and changes nothing. */
async function pressProblem(input: { requestId: string; companyId: string; side: Side; problemId: string },
  press: (problem: Problem, atIso: string) => Problem | ProblemRefusal | null, now: () => Date): Promise<ProblemResult> {
  const store = requireDb();
  return store.runTransaction(async (tx): Promise<ProblemResult> => {
    const deployment = await agreedDeploymentIn(tx, input);
    if (!deployment.ok) return deployment;
    const problems = sanitizeProblems(deployment.intro.problems);
    const at = problems.find(problem => problem.id === input.problemId);
    if (!at) return { ok: false, reason: "not_found" };
    const pressed = press(at, now().toISOString());
    if (typeof pressed === "string") return { ok: false, reason: pressed };
    if (!pressed) return { ok: true, problems };
    const next = problems.map(problem => problem.id === at.id ? pressed : problem);
    tx.update(deployment.introRef, { problems: next });
    return { ok: true, problems: next };
  });
}

/** "We're on it": only the side that did not report; once. */
export function markProblemSeen(input: { requestId: string; companyId: string; side: Side; problemId: string },
  now: () => Date = () => new Date()): Promise<ProblemResult> {
  return pressProblem(input, (problem, atIso) => problem.by === input.side ? "own_report"
    : problem.seenAtIso ? null : { ...problem, seenAtIso: atIso }, now);
}

/** "Mark as fixed": either side; once. */
export function markProblemFixed(input: { requestId: string; companyId: string; side: Side; problemId: string },
  now: () => Date = () => new Date()): Promise<ProblemResult> {
  return pressProblem(input, (problem, atIso) => problem.fixedAtIso ? null : { ...problem, fixedAtIso: atIso, fixedBy: input.side }, now);
}

/* ------------------------------------------------------------------------------------------------ routes */

/** What both problem routes take (strict; the site's route adds `alias`). `kind` with "report", `problemId` otherwise. */
export const problemBodySchema = z.object({ action: z.enum(["report", "seen", "fixed"]), kind: z.enum(PROBLEM_KIND_CODES).optional(),
  note: z.string().max(10_000).optional(), problemId: z.string().trim().min(1).max(100).optional() }).strict();
export const problemBodyComplete = (body: z.infer<typeof problemBodySchema>): boolean =>
  body.action === "report" ? Boolean(body.kind) : Boolean(body.problemId);
export const PROBLEM_INVALID = `Pick what happened, and keep the note to ${PROBLEM_NOTE_MAX} characters.`;
/** The refusals both sides read alike; each route adds its own `not_met`, `not_agreed` and `withdrawn`. */
export const PROBLEM_REFUSED = {
  full: `This deployment has reached its limit of ${PROBLEMS_MAX} problems.`,
  not_found: "That problem is not on this deployment any more. Reload the page.",
  own_report: "You reported this problem. The other side says when they are on it.",
} as const;

/** One press from a route, by its action. */
export function pressProblemFor(target: { requestId: string; companyId: string; side: Side },
  body: { action: "report" | "seen" | "fixed"; kind?: ProblemKind; note?: string; problemId?: string }): Promise<ProblemResult> {
  if (body.action === "report") return reportProblem({ ...target, kind: body.kind!, note: body.note });
  const press = { ...target, problemId: body.problemId! };
  return body.action === "seen" ? markProblemSeen(press) : markProblemFixed(press);
}
