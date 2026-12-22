/**
 * Past deployments a deployment company adds, done outside Fullshift (owner, 2026-12-16; the words and shapes are in
 * `client/src/lib/pastDeployments.ts`).
 *
 * Kept where the offer form kept them: on the company's offer record (`pilotOffers/{companyId}`), which only the server
 * reads, as `pastWork` (each entry's facts, `months` and `running` only when set) and `pastWorkChecked` (the lines the
 * model name check cleared, E-3). Each line is screened as the offer form's past work is (`profileTextProblem`, the
 * company's own-site link rule, the model name check); a line not cleared is saved and shown to nobody.
 */
import { z } from "zod";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import {
  PAST_WORK_LINE_MAX_CHARS, PAST_WORK_MAX, PAST_WORK_MONTHS_MAX, PAST_WORK_NOT_CHECKED, PAST_WORK_REFUSED, PAST_WORK_URL_MAX_CHARS,
  PAST_WORK_YEAR_REFUSED, ROBOT_KINDS, acceptedOwnSiteUrl, pastWorkYearOk, profileTextForNameCheck, profileTextProblem, sanitizePastWork,
  type PastWorkEntry, type ProfileRefusal,
} from "../../client/src/lib/companyProfiles";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";
import { PAST_DEPLOYMENTS_TOO_MANY, PAST_WORK_MONTHS_REFUSED, type CompanyPastDeploymentsView } from "../../client/src/lib/pastDeployments";
import { companyIdentityOf, resetPublicCompaniesCache } from "./companyProfileCache";
import { companyProfileLineKey, screenCompanyProfileLine } from "./freeTextScreening";
import { companyMayOffer, PILOT_OFFERS_COLLECTION } from "./pilotOffers";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";

type Data = Record<string, any>;
export { PAST_WORK_NOT_CHECKED };

function requireDb() {
  if (!db) throw new Error("past_deployments_store_unavailable");
  return db;
}

/** What the company's page saves: every entry, in its order. */
export const pastDeploymentsInputSchema = z.object({
  entries: z.array(z.object({
    kind: z.enum(PILOT_OFFER_JOB_TYPES),
    robot: z.enum(ROBOT_KINDS),
    year: z.number().int().refine(year => pastWorkYearOk(year)),
    months: z.number().int().min(1).max(PAST_WORK_MONTHS_MAX).nullable().optional(),
    running: z.boolean().optional(),
    line: z.string().trim().min(1).max(PAST_WORK_LINE_MAX_CHARS),
    url: z.string().max(PAST_WORK_URL_MAX_CHARS).nullable().optional(),
  }).strict()).max(PAST_WORK_MAX),
}).strict();
export type PastDeploymentsInput = z.infer<typeof pastDeploymentsInputSchema>;

/** Why a save could not be read, naming the part that failed. */
export function pastDeploymentsRefusal(issues: ReadonlyArray<{ code: string; path: ReadonlyArray<PropertyKey> }>): string {
  const issue = issues[0];
  if (!issue || issue.code === "unrecognized_keys") return "Your past deployments could not be read. Reload the page and save again.";
  if (issue.path[0] === "entries" && issue.path.length === 1) return PAST_DEPLOYMENTS_TOO_MANY;
  if (issue.path[2] === "year") return PAST_WORK_YEAR_REFUSED;
  if (issue.path[2] === "months") return PAST_WORK_MONTHS_REFUSED;
  return PAST_WORK_REFUSED;
}

/** The company's page starts once it is listed (published under a statement that lists it, approved, named): its slug. */
async function pageSlugOf(companyId: string, company: Data | undefined, record: Data | undefined): Promise<string | null> {
  const { isListable } = await import("./companyProfiles");
  return isListable(companyId, company, record) ? String(record!.publicSlug) : null;
}

const keyOfLine = (company: Data | undefined) => {
  const identity = companyIdentityOf(company);
  return (line: string) => companyProfileLineKey(profileTextForNameCheck(line, identity));
};

async function viewOf(companyId: string, company: Data | undefined, record: Data | undefined): Promise<CompanyPastDeploymentsView> {
  const slug = await pageSlugOf(companyId, company, record);
  if (!slug) return { page: false };
  const checked = new Set(Array.isArray(record?.pastWorkChecked) ? record!.pastWorkChecked : []);
  const entries = sanitizePastWork(record?.pastWork);
  const keyOf = keyOfLine(company);
  return { page: true, slug, entries, ...(entries.some(entry => !checked.has(keyOf(entry.line))) ? { unchecked: true as const } : {}) };
}

/** The company's own page: its entries as saved, or `{ page: false }` before its company page starts. */
export async function companyPastDeployments(companyId: string, company: Data | undefined): Promise<CompanyPastDeploymentsView> {
  return viewOf(companyId, company, (await requireDb().collection(PILOT_OFFERS_COLLECTION).doc(companyId).get()).data());
}

/** Each entry as it would be stored, screened against the company's record as it is now, or why not. */
function entriesForSave(input: PastDeploymentsInput, company: Data | undefined): { ok: true; entries: PastWorkEntry[] } | { ok: false; reason: ProfileRefusal } {
  const identity = companyIdentityOf(company);
  const entries: Data[] = [];
  for (const entry of input.entries) {
    const line = entry.line.replace(/\s+/g, " ").trim();
    const problem = profileTextProblem(line, identity, { names: true });
    if (problem) return { ok: false, reason: problem === "contact" ? "profile_contact" : "profile_name" };
    const typed = typeof entry.url === "string" && entry.url.trim() ? entry.url : null;
    const url = typed ? acceptedOwnSiteUrl(typed, company?.website) : null;
    if (typed && !url) return { ok: false, reason: "past_work_link" };
    entries.push({ kind: entry.kind, robot: entry.robot, year: entry.year, line, url,
      ...(typeof entry.months === "number" ? { months: entry.months } : {}), ...(entry.running ? { running: true } : {}) });
  }
  return { ok: true, entries: sanitizePastWork(entries) };
}

export type SavePastDeploymentsResult = { ok: true; view: CompanyPastDeploymentsView; unchecked: boolean }
  | { ok: false; reason: "no_page" | ProfileRefusal };

/**
 * Save every entry the page sends. The rule-based screening first, then the model name check over each line not already
 * cleared for the company's name as its record holds it now (outside the transaction: a model call never runs inside one),
 * then the write, which re-reads the company and screens again.
 */
export async function savePastDeployments(input: { companyId: string; entries: PastDeploymentsInput }): Promise<SavePastDeploymentsResult> {
  const store = requireDb();
  const ref = store.collection(PILOT_OFFERS_COLLECTION).doc(input.companyId);
  const companyRef = store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId);
  const [company, prior] = await Promise.all([companyRef.get(), ref.get()]).then(docs => docs.map(doc => doc.data()));
  if (!companyMayOffer(input.companyId, company) || !await pageSlugOf(input.companyId, company, prior)) return { ok: false, reason: "no_page" };
  const screened = entriesForSave(input.entries, company);
  if (!screened.ok) return screened;
  const identity = companyIdentityOf(company);
  const held = new Set<string>(Array.isArray(prior?.pastWorkChecked) ? prior!.pastWorkChecked : []);
  const texts = [...new Set(screened.entries.map(entry => profileTextForNameCheck(entry.line, identity)))]
    .filter(text => !held.has(companyProfileLineKey(text)));
  const reads = await Promise.all(texts.map(async text => ({ text, read: await screenCompanyProfileLine(input.companyId, text) })));
  if (reads.some(item => item.read === "named")) return { ok: false, reason: "profile_name" };
  const cleared = new Set([...held, ...reads.filter(item => item.read === "clear").map(item => companyProfileLineKey(item.text))]);
  return store.runTransaction(async (tx): Promise<SavePastDeploymentsResult> => {
    const nowCompany = (await tx.get(companyRef)).data();
    const record = (await tx.get(ref)).data();
    if (!companyMayOffer(input.companyId, nowCompany) || !await pageSlugOf(input.companyId, nowCompany, record)) return { ok: false, reason: "no_page" };
    const again = entriesForSave(input.entries, nowCompany);
    if (!again.ok) return again;
    const keyOf = keyOfLine(nowCompany);
    const pastWork = again.entries;
    const pastWorkChecked = [...new Set(pastWork.map(entry => keyOf(entry.line)).filter(key => cleared.has(key)))];
    const next = { ...record, pastWork, pastWorkChecked };
    tx.set(ref, next);
    return { ok: true, view: await viewOf(input.companyId, nowCompany, next), unchecked: pastWork.some(entry => !cleared.has(keyOf(entry.line))) };
  // Emptied once committed: a read between the write and the commit would keep the old lines.
  }).finally(resetPublicCompaniesCache);
}
