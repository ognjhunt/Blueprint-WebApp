/**
 * A job posted by describing it (owner, 2026-11-29: "LETS STREAMLINE THIS AND REMOVE FRICTION"; spec 12). A site in the
 * United States posts its sentence, its place and its email under description authority `2026-11-29.v7`, and the job is
 * listed to approved deployment companies with no video. A video is optional: the site can add one any time, under its
 * own recording agreement at that moment, and a company can ask for one.
 *
 * Every rule a described job is listed under is here, read by `teamJobAccess` (the one listing rule):
 * - rights: the site agreed to v7, and nothing else lists a job with no video (`describedJobShares`);
 * - a real address: the poster is proven (`posterProven`): signed in with a verified email, or it opened the job from a
 *   link that went only to its email (`poster_email_proof`, `sitePoster.ts`). A typed address proves nothing;
 * - privacy: a company reads the sentence only after a deterministic screening that spends nothing
 *   (`describedJobSentenceHold`, `describedJobWordsForCompany`). A sentence holding a contact detail or a street address
 *   holds the job (not listed; the site is told why and asked to reword it);
 * - money: nothing here calls a model, the Pipeline or anything that spends. A described job's kind is the rule-based
 *   reading of its sentence (`anonymizedOpportunityDraft`), and its questions are the catalog's for that kind.
 */
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, isDescribedJobAuthorityVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { REMOVED, asWritten, containsContactDetails, identifyingDetailsRemoved, removeIdentifyingDetails, removeNamesNotHeld,
  type KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { hasCurrentDescriptionAuthority } from "./descriptionAuthority";

export { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION };

const isRecord = (value: unknown): value is Record<string, any> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const EMAIL_KEY = /^e1-[a-f0-9]{64}$/;

/** The job was posted, or later agreed on its page, under v7 (current, not withdrawn), whether or not a video was added since. */
export function postedAsDescribedJob(record: unknown): boolean {
  const request = isRecord(record) && isRecord(record.request) ? record.request : null;
  return request?.buyerType === "site_operator" && hasCurrentDescriptionAuthority(request.description_authority)
    && isDescribedJobAuthorityVersion(request.description_authority.statement_version);
}

/**
 * The site agreed that its job is shared with no video (v7), its site is in the United States (a site outside it is
 * saved, never listed), and the agreement stands (no withdrawal of the job or of its recording).
 */
export function describedJobShares(record: unknown): boolean {
  if (!postedAsDescribedJob(record)) return false;
  const raw = record as Record<string, any>;
  if (raw.request.capture_region !== "us" || raw.capture_withdrawal) return false;
  const attestation = raw.request.consent_attestation;
  return !(isRecord(attestation) && (attestation.revoked_at_iso || attestation.withdrawn_at_iso || attestation.granted === false));
}

/** On the job: its signed-in poster's email was verified when it posted (`workspace.ts`); a claim always needs one. */
export const POSTER_ACCOUNT_VERIFIED_FIELD = "poster_account_verified";

/**
 * The poster is proven: a real address stands behind the job. Either the job is saved to an account whose email was
 * verified (at posting, `POSTER_ACCOUNT_VERIFIED_FIELD`, or at the claim, which refuses an unverified one), or the
 * poster opened the job from a link that went only to its email and the job still carries that address
 * (`sitePoster.provenPosterKeys`). Never a typed address alone, and never an account that has not verified its email:
 * that account opens the emailed link like anyone else.
 */
export function posterProven(record: unknown): boolean {
  if (!isRecord(record)) return false;
  const account = typeof record.account_owner_uid === "string" && Boolean(record.account_owner_uid.trim());
  if (account && (record[POSTER_ACCOUNT_VERIFIED_FIELD] === true || typeof record.claimed_at_iso === "string")) return true;
  const proof = isRecord(record.poster_email_proof) ? record.poster_email_proof.key : null;
  const current = record.poster_email_key;
  return typeof proof === "string" && EMAIL_KEY.test(proof) && (current === undefined || current === proof);
}

/** Why a described job's sentence holds the job, or null when a company may read it. */
export type DescribedSentenceHold = "contact_detail";

/**
 * The screening a described job's sentence passes before a company reads it, with nothing spent: the model pass a video
 * job's words also get is paid from the job's cap (`freeTextScreening.ts`), which a described job never spends, so the
 * deterministic pass decides alone, and fails closed. An email address, a phone number, a link, a handle, a street
 * address or a place written out (`containsContactDetails`, `identifyingDetailsRemoved` with no identity) holds the job.
 */
export function describedJobSentenceHold(sentence: string | null | undefined): DescribedSentenceHold | null {
  const text = String(sentence ?? "").trim();
  if (!text) return null;
  if (containsContactDetails(text)) return "contact_detail";
  return identifyingDetailsRemoved(text, { names: [], addresses: [], contacts: [] }) ? "contact_detail" : null;
}

/**
 * A described job's own words as a company reads them: the site's known identity out (its email, its typed place and any
 * name the record holds, as `freeTextScreening.siteWordsDeterministic` takes it out), then every name-shaped word the record does not hold
 * (`removeNamesNotHeld`: a business, a person or a brand), each as "[removed]". No model pass, so nothing is spent. Empty
 * when the identity cannot be read (never words that might name the site) or when nothing is left.
 */
export function describedJobWordsForCompany(text: string, known: KnownSiteIdentity | null): string {
  if (!known) return "";
  const source = String(text ?? "");
  const out = removeNamesNotHeld(asWritten(source, removeIdentifyingDetails(source, known))).trim();
  return out.split(REMOVED).join("").replace(/[\s.,;:!?-]/g, "") ? out : "";
}
