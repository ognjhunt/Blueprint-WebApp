/**
 * A deployment company's standing statements (spec 2026-12-09, "A company's standing statements"; the choices and words are
 * in `client/src/lib/standsBehind.ts`). Stored as `standsBehind` on the company's own record
 * (`ROBOT_TEAM_ACCESS_COLLECTION/{companyId}`), so a company with no offer can state them and an applicant's card can show
 * them: the sanitized statements plus the version of the words beside Save, when, and by whom.
 *
 * Saving touches no offer: no `pilotOffers` document, no revision, no pending request and no "agree to meet as soon as a
 * site asks" setting. An empty set is stored as an empty set, so a company can take its statements back. They are shown
 * only under a statement version in force, an insurance month that has passed dropped (`shownStandsBehind`).
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { isCompanyStatementsVersion, sanitizeStandsBehind, shownStandsBehind, type StandsBehind } from "../../client/src/lib/standsBehind";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";

const KNOWN_KEYS = new Set(["insurance", "riskAssessment", "ifItStops", "remoteOperation", "footage"]);

/**
 * Whether the statements as sent are exactly what the sanitized set keeps: an object, no key beyond the five, and no value
 * the lists do not hold. A part sent as null or left out is not stated.
 */
function readable(statements: unknown, kept: StandsBehind): boolean {
  if (!statements || typeof statements !== "object" || Array.isArray(statements)) return false;
  const said = (value: unknown) => value !== null && value !== undefined;
  const stopsGiven = (value: unknown) => value && typeof value === "object" ? Object.values(value).filter(said).length : -1;
  return Object.entries(statements as Record<string, unknown>).filter(([key, value]) => said(value) && !(key === "ifItStops" && stopsGiven(value) === 0))
    .every(([key, value]) => KNOWN_KEYS.has(key) && key in kept
      && (key !== "ifItStops" || stopsGiven(value) === Object.keys(kept.ifItStops ?? {}).length));
}

export async function saveCompanyStatements(input: { companyId: string; uid: string; statements: unknown; statementVersion: string },
  now: () => Date = () => new Date()): Promise<{ ok: true; standsBehind: StandsBehind } | { ok: false; reason: "statement" | "invalid" }> {
  if (!isCompanyStatementsVersion(input.statementVersion)) return { ok: false, reason: "statement" };
  const standsBehind = sanitizeStandsBehind(input.statements);
  if (!readable(input.statements, standsBehind)) return { ok: false, reason: "invalid" };
  if (!db) throw new Error("company_statements_store_unavailable");
  // `mergeFields` replaces the whole field, so a part left out this time is gone, and nothing else on the record changes.
  await db.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(input.companyId).set({ standsBehind: { ...standsBehind,
    statementVersion: input.statementVersion, savedAtIso: now().toISOString(), savedByUid: input.uid } }, { mergeFields: ["standsBehind"] });
  return { ok: true, standsBehind };
}

/** `shownStandsBehind` of a company record's stored field. */
export function companyStatementsOf(company: Record<string, unknown> | undefined, nowMs: number): StandsBehind {
  return shownStandsBehind(company?.standsBehind, nowMs);
}
