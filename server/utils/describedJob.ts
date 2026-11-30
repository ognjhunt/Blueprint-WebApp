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
 * - privacy: a sentence holding a contact detail or a street address holds the job (`describedJobSentenceHold`: not
 *   listed; the site is told why and asked to reword it). A listed job's words then get the name check a video job's
 *   words get before the other side reads them (`describedJobModelScreening`, on: owner, 2026-11-29);
 * - money: the name check is the only thing a described job spends on, held against the job's one cap like a video
 *   job's (`freeTextScreening.ts`). No grant, no simulation, no Pipeline call. A described job's kind is the rule-based
 *   reading of its sentence (`anonymizedOpportunityDraft`), and its questions are the catalog's for that kind.
 */
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, isDescribedJobAuthorityVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { REMOVED, asWritten, containsContactDetails, identifyingDetailsRemoved, lookAlikesAsLatin, removeIdentifyingDetails, removeNamesNotHeld,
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
 * The account half of `posterProven`: the job is saved to an account whose email was verified at posting
 * (`POSTER_ACCOUNT_VERIFIED_FIELD`) or at the claim. A job proven this way needs no proof in the browser that presses
 * (`siteProof.ts`); one proven only by its emailed link does.
 */
export function posterProvenByAccount(record: unknown): boolean {
  if (!isRecord(record)) return false;
  const account = typeof record.account_owner_uid === "string" && Boolean(record.account_owner_uid.trim());
  return account && (record[POSTER_ACCOUNT_VERIFIED_FIELD] === true || typeof record.claimed_at_iso === "string");
}

/**
 * The poster is proven: a real address stands behind the job. Either the job is saved to an account whose email was
 * verified (at posting, `POSTER_ACCOUNT_VERIFIED_FIELD`, or at the claim, which refuses an unverified one), or the
 * poster opened the job from a link that went only to its email and the job still carries that address
 * (`sitePoster.provenPosterKeys`). Never a typed address alone, and never an account that has not verified its email:
 * that account opens the emailed link like anyone else.
 */
export function posterProven(record: unknown): boolean {
  if (!isRecord(record)) return false;
  if (posterProvenByAccount(record)) return true;
  const proof = isRecord(record.poster_email_proof) ? record.poster_email_proof.key : null;
  const current = record.poster_email_key;
  return typeof proof === "string" && EMAIL_KEY.test(proof) && (current === undefined || current === proof);
}

/** Why a described job's sentence holds the job, or null when a company may read it. */
export type DescribedSentenceHold = "contact_detail";

/**
 * The hold a described job's sentence passes before the job is listed at all, with nothing spent: the deterministic
 * pass decides alone here, and fails closed (the name check, `describedJobModelScreening`, comes after, on a listed job). An email address, a phone number, a link, a handle, a street
 * address or a place written out (`containsContactDetails`, `identifyingDetailsRemoved` with no identity) holds the job.
 */
export function describedJobSentenceHold(sentence: string | null | undefined): DescribedSentenceHold | null {
  const text = String(sentence ?? "").trim();
  if (!text) return null;
  if (containsContactDetails(text)) return "contact_detail";
  // A street or place written with look-alike letters ("12 Testfield Rоad", a Cyrillic "о") holds it too (stress test lane F).
  const none = { names: [], addresses: [], contacts: [] };
  const plain = lookAlikesAsLatin(text);
  return identifyingDetailsRemoved(text, none) || (plain !== text && identifyingDetailsRemoved(plain, none)) ? "contact_detail" : null;
}

/**
 * The name check for a described job: whether a listed described job's words go through the model pass a video job's
 * words get (`freeTextScreening.ts`: the same lane, the same per-job cap and pass limits, the same fail-closed reading,
 * the same "being prepared" and "limit" lines), paid from the job's one cap. On (owner, 2026-11-29: "yes to the paid
 * name check"): rule-based screening alone lets a name typed in lower case through (a review of PR #1473). Off only
 * when `BLUEPRINT_DESCRIBED_JOB_NAME_CHECK` is exactly "off", read at each call: then a described job's words pass the
 * deterministic screening alone (`describedJobWordsForCompany`, `DETERMINISTIC_ONLY`) and nothing is spent. In both
 * positions the deterministic hold (`describedJobSentenceHold`) comes first, a job no company can see starts no pass,
 * and no lesson run starts.
 */
export function describedJobModelScreening(): boolean {
  return process.env.BLUEPRINT_DESCRIBED_JOB_NAME_CHECK !== "off";
}

/**
 * A described job's own words as a company reads them: the site's known identity out (its email, its typed place and any
 * name the record holds, as `freeTextScreening.siteWordsDeterministic` takes it out), then every name-shaped word the record does not hold
 * (`removeNamesNotHeld`: a business, a person or a brand), each as "[removed]". The reading with the name check off: no
 * model pass, so nothing is spent, and a name typed in lower case is not caught. Empty
 * when the identity cannot be read (never words that might name the site) or when nothing is left.
 */
export function describedJobWordsForCompany(text: string, known: KnownSiteIdentity | null): string {
  if (!known) return "";
  const source = String(text ?? "");
  const out = removeNamesNotHeld(asWritten(source, removeIdentifyingDetails(source, known))).trim();
  return out.split(REMOVED).join("").replace(/[\s.,;:!?-]/g, "") ? out : "";
}
