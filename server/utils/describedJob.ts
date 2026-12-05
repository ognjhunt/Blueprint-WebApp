/**
 * A job posted by describing it (owner, 2026-11-29: "LETS STREAMLINE THIS AND REMOVE FRICTION"; spec 12). A site in the
 * United States posts its sentence, its place and its email under description authority `2026-11-29.v7`, and the job is
 * listed to approved deployment companies with no video. A video is optional: the site can add one any time, under its
 * own recording agreement at that moment, and a company can ask for one.
 *
 * Every rule a described job is listed under is here, read by `teamJobAccess` (the one listing rule):
 * - rights: the site agreed to v7, and nothing else lists a job with no video (`describedJobShares`);
 * - a real address is no longer a listing rule (owner, 2026-12-02: "post and done"): a job is listed as it is posted, since
 *   before an introduction a company reads only the city, the state and the screened words. Whether the poster is proven
 *   (`posterProven`: signed in with a verified email, or it opened the job from a link that went only to its email or
 *   typed that email's code, `poster_email_proof`, `sitePoster.ts`; a typed address proves nothing) is told to companies
 *   ("Poster's email verified" or "not verified yet", `jobValidated.ts`), decides whether the site's emails name a
 *   company, and keeps the private reading of the site's company website (`siteCompanyResearch.ts`) and the brief's
 *   daily limit for unproven posters as they were. Every press that shares the site's contact details or records a
 *   billable event still needs the proven browser (`siteProof.ts`);
 * - privacy: a sentence holding a contact detail or a street address holds the job (`describedJobSentenceHold`: not
 *   listed; the site is told why and asked to reword it). A listed job's words then get the name check a video job's
 *   words get before the other side reads them (`describedJobModelScreening`, on: owner, 2026-11-29);
 * - money: the name check and the job brief (with the lesson a company's answer teaches the next brief) are the only
 *   things a described job spends on (owner, 2026-11-30), each held against the job's one cap like a video job's
 *   (`freeTextScreening.ts`, `jobBrief.ts`, `jobBriefLessons.ts`; the brief also against a daily limit while its poster
 *   is not proven). No grant, no simulation, no Pipeline call. A described job's category
 *   is the rule-based reading of its sentence (`anonymizedOpportunityDraft`); its quick questions are its job brief's,
 *   written at posting from its description, and the catalog's for that category while there is no brief
 *   (`client/src/lib/adaptiveTaps.ts`).
 */
import { DESCRIPTION_AUTHORITY_DESCRIBED_V7_VERSION, isDescribedJobAuthorityVersion } from "../../client/src/lib/siteSubmissionAuthority";
import { REMOVED, asWritten, containsContactDetails, foldDigits, identifyingDetailsRemoved, lookAlikesAsLatin, removeIdentifyingDetails,
  removeNamesNotHeld,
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
 * poster opened the job from a link that went only to its email, or typed the 6-digit code that went with it
 * (`posterEmailCode.ts`), and the job still carries that address (`sitePoster.provenPosterKeys`). Never a typed address alone, and never an account that has not verified its email:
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
  // Coordinates, a plus code, a lower-case street address or an extension hold it too, in either form (owner decision 3).
  if (holdOnlyDetail(text) || (plain !== text && holdOnlyDetail(plain))) return "contact_detail";
  return identifyingDetailsRemoved(text, none) || (plain !== text && identifyingDetailsRemoved(plain, none)) ? "contact_detail" : null;
}

/** A described job's brief as the hold reads it: its sentence and its success rule. */
export type DescribedJobWords = { summary?: unknown; successCriteria?: unknown } | null | undefined;

/**
 * The success rule the site typed under "Add details" ("What counts as success?", owner 2026-11-30), as companies read it
 * beside the sentence (`companyJobPage.siteSuccessRuleSource`), or "" when there is none or the site said it does not know.
 */
export function describedJobSuccessRule(brief: DescribedJobWords): string {
  const success = (brief as { successCriteria?: { successDefinition?: unknown; unknown?: unknown } | null } | null | undefined)?.successCriteria;
  return success?.unknown ? "" : String(success?.successDefinition ?? "").trim().slice(0, 1000);
}

/**
 * Whether a described job's success rule holds the job. A contact detail, a link or a street address in it is taken out of
 * what companies read (`freeTextScreening.siteWordsDeterministic`, the reading every surface gives the site's words), so
 * only what that reading leaves is held: owner decision 3's forms (a precise place, a phone extension), which it does not
 * take out (stress test 2026-12-04: a success rule with coordinates was listed, and reached companies with only the
 * model pass between them).
 */
export function describedJobSuccessRuleHold(rule: string | null | undefined): DescribedSentenceHold | null {
  const text = String(rule ?? "").trim();
  if (!text) return null;
  const left = asWritten(text, removeIdentifyingDetails(text, { names: [], addresses: [], contacts: [] }));
  const plain = lookAlikesAsLatin(left);
  return holdOnlyDetail(left) || (plain !== left && holdOnlyDetail(plain)) ? "contact_detail" : null;
}

/**
 * What holds a described job: its sentence (`describedJobSentenceHold`) or its success rule
 * (`describedJobSuccessRuleHold`), the two texts of the site's own words a company reads.
 */
export function describedJobWordsHold(brief: DescribedJobWords): DescribedSentenceHold | null {
  const summary = (brief as { summary?: unknown } | null | undefined)?.summary;
  return describedJobSentenceHold(typeof summary === "string" ? summary : null)
    ?? describedJobSuccessRuleHold(describedJobSuccessRule(brief));
}

/** How many parts of a held description its page quotes, and how long a quote may be. */
export const HELD_EXCERPTS_MAX = 3;
const HELD_EXCERPT_LENGTH = 300;

/**
 * Where a held description holds the job, in the site's own words, for the site's own page only (the describe box's
 * probes, 2026-11-30: on a long description "Take out phone numbers, emails, …" did not say where). The same rule as the
 * hold (`describedJobSentenceHold`), run on each sentence, then on each pair of sentences next to each other (a detail
 * written across a full stop, "acme . com"); a sentence too long to quote is narrowed to the stretch that holds it. At
 * most `HELD_EXCERPTS_MAX` quotes, in the order written; the whole description, cut to a quote's length, when no part of
 * it holds alone. Nothing for a description that is not held. It quotes the site its own words back: nothing new is
 * shared, and nothing reaches a company.
 */
export function describedJobHeldExcerpts(sentence: string | null | undefined,
  holds: (text: string) => DescribedSentenceHold | null = describedJobSentenceHold): string[] {
  const text = String(sentence ?? "").trim();
  if (!text || !holds(text)) return [];
  const segments: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (const boundary of text.matchAll(/(?<=[.!?])\s+|\s*\n\s*/gu)) {
    if (text.slice(start, boundary.index).trim()) segments.push({ start, end: boundary.index! });
    start = boundary.index! + boundary[0].length;
  }
  if (text.slice(start).trim()) segments.push({ start, end: text.length });
  const quote = (from: number, to: number) => narrowed(text.slice(from, to).trim(), holds);
  const single = segments.filter(segment => holds(text.slice(segment.start, segment.end)));
  if (single.length) return single.slice(0, HELD_EXCERPTS_MAX).map(segment => quote(segment.start, segment.end));
  const pairs: string[] = [];
  for (let k = 0; k + 1 < segments.length && pairs.length < HELD_EXCERPTS_MAX; k += 1)
    if (holds(text.slice(segments[k].start, segments[k + 1].end))) pairs.push(quote(segments[k].start, segments[k + 1].end));
  return pairs.length ? pairs : [narrowed(text, holds)];
}

/**
 * Where a described job's words hold it, for the site's own page: the parts of its sentence, then of its success rule
 * (`describedJobSuccessRuleHold`), at most `HELD_EXCERPTS_MAX` in all; and the success rule itself when it holds the job,
 * so the page can offer it to reword beside the sentence.
 */
export function describedJobHeldWords(brief: DescribedJobWords): { heldAt: string[]; heldSuccessRule: string | null } {
  const summary = (brief as { summary?: unknown } | null | undefined)?.summary;
  const rule = describedJobSuccessRule(brief);
  const heldSuccessRule = describedJobSuccessRuleHold(rule) ? rule : null;
  const heldAt = [...describedJobHeldExcerpts(typeof summary === "string" ? summary : null),
    ...(heldSuccessRule ? describedJobHeldExcerpts(heldSuccessRule, describedJobSuccessRuleHold) : [])].slice(0, HELD_EXCERPTS_MAX);
  return { heldAt, heldSuccessRule };
}

/** A quote of at most `HELD_EXCERPT_LENGTH` characters: a longer part is narrowed to a stretch that holds on its own. */
function narrowed(part: string, holds: (text: string) => DescribedSentenceHold | null): string {
  if (part.length <= HELD_EXCERPT_LENGTH) return part;
  const width = 200, step = 100;
  for (let from = 0; from < part.length; from += step) {
    const to = Math.min(part.length, from + width);
    // Whole words at either end.
    const left = from === 0 ? 0 : part.indexOf(" ", from) + 1 || from;
    const right = to === part.length ? to : part.lastIndexOf(" ", to) > left ? part.lastIndexOf(" ", to) : to;
    const stretch = part.slice(left, right).trim();
    if (holds(stretch)) return `${left > 0 ? "…" : ""}${stretch}${right < part.length ? "…" : ""}`;
    if (to === part.length) break;
  }
  return `${part.slice(0, HELD_EXCERPT_LENGTH).trimEnd()}…`;
}

/*
 * Owner decision 3 (2026-11-29; stress test lanes A and B): what holds a described job's sentence on top of the shared
 * redaction, read by the hold alone (the redaction other surfaces show is not widened): a precise place (coordinates as a
 * decimal pair or in degrees, or a plus code), a street address written in lower case, and a phone extension written on
 * its own. Each pattern is narrow on purpose, so a clean job sentence (counts, sizes, rates, rack bays, lines, "the same
 * way") is never held; what each leaves out is said beside it.
 */
/** Two decimals with at least three places, a latitude then a longitude ("39.7817, -89.6501"), not a size with a unit and
 * not two parts of a position with three ("(0.277, -0.182, 0.539) m"). Two places or fewer ("39.78, -89.65") are left out:
 * sizes and spacings are written that way. "in" is the unit only when no place follows it: "in the", "in a", "in our" or
 * "in" and a capital ("… -97.7431 in the north dock", "… in Austin") say where, and hold (stress test 2026-12-04, S-37).
 * A full stop after the pair ends the sentence; only a digit after it continues the number ("… at 39.7817, -89.6501." was
 * listed whole, stress test 2026-12-04). */
const COORDINATE_PAIR = /(?<![\p{L}\p{N}.])(?<!\d\s*[,;]\s*)[-+]?(\d{1,2}\.\d{3,})\s*°?\s*[NS]?(?:\s*[,;]\s*|\s+)[-+]?(\d{1,3}\.\d{3,})\s*°?\s*[EW]?(?!\p{N}|\.\p{N})(?!\s*[,;]\s*[-+]?\d)(?!\s*\)?\s*(?:mm|cm|m|km|kg|g|lbs?|in(?!\s+(?:the|a|an|our|this|that|its|their|\p{Lu}))|ft|s|sec|min|hrs?|%)(?![\p{L}]))/gu;
/** The same pair written with its hemisphere letters first, in capitals ("N 30.2672 W 97.7431", "N30.2672, W97.7431"),
 * or named ("lat 30.2672 long -97.7431", "latitude: 30.2672, longitude: -97.7431"): stress test 2026-12-04, listed whole.
 * The letters or the words say it is a place, so no unit check is needed; three places, as above. */
const COORDINATE_PAIR_MARKED: readonly RegExp[] = [
  /(?<![\p{L}\p{N}])[NS][^\S\n]*[-+]?(\d{1,2}\.\d{3,})[^\S\n]*°?[^\S\n]*[,;]?[^\S\n]*[EW][^\S\n]*[-+]?(\d{1,3}\.\d{3,})(?!\p{N}|\.\p{N})/gu,
  /(?<![\p{L}\p{N}])lat(?:itude)?\.?[^\S\n]*[:=]?[^\S\n]*[-+]?(\d{1,2}\.\d{3,})[^\S\n]*°?[^\S\n]*[NS]?[^\S\n]*[,;/]?[^\S\n]*(?:lng|lon|long|longitude)\.?[^\S\n]*[:=]?[^\S\n]*[-+]?(\d{1,3}\.\d{3,})(?!\p{N}|\.\p{N})/giu,
];
/** A value in degrees with its hemisphere letter ("39°46'54\"N", "39.7817° N", "N 39° 46.9'"); a bare angle ("90°") or a
 * temperature ("180°C") is not a place. Degrees with no hemisphere letter are left out. */
const DEGREES = /(?<![\p{L}\p{N}])\d{1,3}(?:\.\d+)?\s*°\s*(?:\d{1,2}(?:\.\d+)?\s*['’′]\s*(?:\d{1,2}(?:\.\d+)?\s*(?:["”″]|['’′]{2})\s*)?)?[NSEW](?![\p{L}])|(?<![\p{L}])[NSEW]\s*\d{1,3}(?:\.\d+)?\s*°\s*\d{1,2}(?:\.\d+)?\s*['’′]/u;
/** A plus code (Open Location Code): four, six or eight of its letters and digits, "+", then two or three ("86HJQ8HV+2X",
 * "Q8HV+2X"), with at least one letter. A code padded with zeros (an area, "86HJ0000+") is left out. */
const PLUS_CODE = /(?<![\p{L}\p{N}+])(?:[23456789CFGHJMPQRVWX]{8}|[23456789CFGHJMPQRVWX]{6}|[23456789CFGHJMPQRVWX]{4})\+[23456789CFGHJMPQRVWX]{2,3}(?![\p{L}\p{N}])/giu;
/** A house number, an optional direction, one to three name words and a plain street word, in any case ("15 mill road",
 * "1200 n main st"). Only street words that are not also everyday job words; "lane", "way", "drive", "place" and "court"
 * are left out ("pick lane 12", "the same way"). */
const LOWER_CASE_STREET = /(?<![\p{L}\p{N}])\d{1,6}[a-z]?\s+(?:(?:n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?\s+)?((?:\p{L}[\p{L}'-]*\s+){1,3})(?:street|st|avenue|ave|road|rd|boulevard|blvd|highway|hwy|parkway|pkwy)\.?(?![\p{L}\p{N}])/giu;
/** Words that make the number a count, not a house number ("3 carts down the road", "2 pallets on main road"). */
const NOT_A_STREET_NAME = new Set(["the", "a", "an", "to", "from", "on", "in", "of", "at", "by", "for", "into", "onto", "off", "out", "up",
  "down", "over", "under", "and", "or", "then", "per", "each", "every", "same", "other", "more", "less", "than", "with", "along", "across",
  "near", "past", "lane", "lanes", "way", "sided", "story", "storey", "level", "floor", "wide", "deep", "high", "long", "boxes", "box",
  "cartons", "carton", "cases", "case", "totes", "tote", "pallets", "pallet", "parts", "part", "items", "item", "pieces", "piece", "units",
  "bins", "bin", "trays", "tray", "crates", "crate", "bags", "bag", "bottles", "cans", "carts", "cart", "trucks", "truck", "vans", "loads",
  "orders", "packages", "parcels", "rolls", "sheets", "times", "minutes", "hours", "days", "shifts", "people", "workers", "robots", "miles",
  "mile", "km", "kg", "lb", "lbs", "m", "cm", "mm", "ft", "feet", "foot", "meters", "metres", "inch", "inches"]);
/** A phone extension: "ext 4471", "extension 4471", "x4471" (a lower-case x and three to six digits, not after a number,
 * so "1200 x 800" and a model "X400" are not one); a length after it ("extension 12 m") is not one. */
const EXTENSION = /(?<![\p{L}])(?:ext|extn|extension)\.?\s*(?:no\.?\s*)?#?\s*\d{2,6}(?![\p{N}])(?!\s*(?:mm|cm|m|km|ft|in|inch|inches|feet|metres|meters|kg|lbs?|%)(?![\p{L}]))|(?<![\p{L}\p{N}.])(?<!\d\s{0,2})x\d{3,6}(?![\p{L}\p{N}])/giu;

/** Whether the sentence holds one of the hold-only forms above (owner decision 3). */
function holdOnlyDetail(sentence: string): boolean {
  const text = foldDigits(sentence.replace(/[º˚]/g, "°").normalize("NFKC")).replace(/[\u2212\u2012\u2013]/g, "-");
  for (const match of text.matchAll(COORDINATE_PAIR)) if (Number(match[1]) <= 90 && Number(match[2]) <= 180) return true;
  for (const form of COORDINATE_PAIR_MARKED)
    for (const match of text.matchAll(form)) if (Number(match[1]) <= 90 && Number(match[2]) <= 180) return true;
  if (DEGREES.test(text)) return true;
  for (const match of text.matchAll(PLUS_CODE)) if (/[a-z]/i.test(match[0])) return true;
  for (const match of text.matchAll(LOWER_CASE_STREET))
    if (!match[1].trim().toLowerCase().split(/\s+/).some(word => NOT_A_STREET_NAME.has(word))) return true;
  // The bare "x" form is read in lower case only ("X400" is a model); the worded forms in any case.
  for (const match of text.matchAll(EXTENSION)) if (!/^X/.test(match[0])) return true;
  return false;
}

/**
 * The name check for a described job: whether a listed described job's words go through the model pass a video job's
 * words get (`freeTextScreening.ts`: the same lane, the same per-job cap and pass limits, the same fail-closed reading,
 * the same "being prepared" and "limit" lines), paid from the job's one cap. On (owner, 2026-11-29: "yes to the paid
 * name check"): rule-based screening alone lets a name typed in lower case through (a review of PR #1473). Off only
 * when `BLUEPRINT_DESCRIBED_JOB_NAME_CHECK` is exactly "off", read at each call: then a described job's words pass the
 * deterministic screening alone (`describedJobWordsForCompany`, `DETERMINISTIC_ONLY`), its job brief's words too, and
 * nothing is spent on them; no lesson run starts. In both positions the deterministic hold (`describedJobSentenceHold`)
 * comes first and a job no company can see starts no pass. On, a company's answer on a described job teaches a lesson
 * under the kind its brief read from the description (owner, 2026-11-30). The job brief has its own switch
 * (`BLUEPRINT_JOB_BRIEF_AT_POSTING`, `jobBrief.ts`).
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
