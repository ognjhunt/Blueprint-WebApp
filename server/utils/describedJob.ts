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
import { COUNT_WORD, GOODS_BEFORE, REMOVED, asWritten, containsContactDetails, countedGoods, foldDigits, identifyingDetailsRemoved, lookAlikesAsLatin,
  removeIdentifyingDetails, removeNamesNotHeld, type KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { removeSecretSpans } from "./secretSpans";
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
export function describedJobHeldExcerpts(sentence: string | null | undefined): string[] {
  const text = String(sentence ?? "").trim();
  if (!text || !describedJobSentenceHold(text)) return [];
  const segments: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (const boundary of text.matchAll(/(?<=[.!?])\s+|\s*\n\s*/gu)) {
    if (text.slice(start, boundary.index).trim()) segments.push({ start, end: boundary.index! });
    start = boundary.index! + boundary[0].length;
  }
  if (text.slice(start).trim()) segments.push({ start, end: text.length });
  const quote = (from: number, to: number) => narrowed(text.slice(from, to).trim());
  const single = segments.filter(segment => describedJobSentenceHold(text.slice(segment.start, segment.end)));
  if (single.length) return single.slice(0, HELD_EXCERPTS_MAX).map(segment => quote(segment.start, segment.end));
  const pairs: string[] = [];
  for (let k = 0; k + 1 < segments.length && pairs.length < HELD_EXCERPTS_MAX; k += 1)
    if (describedJobSentenceHold(text.slice(segments[k].start, segments[k + 1].end))) pairs.push(quote(segments[k].start, segments[k + 1].end));
  return pairs.length ? pairs : [narrowed(text)];
}

/** A quote of at most `HELD_EXCERPT_LENGTH` characters: a longer part is narrowed to a stretch that holds on its own. */
function narrowed(part: string): string {
  if (part.length <= HELD_EXCERPT_LENGTH) return part;
  const width = 200, step = 100;
  for (let from = 0; from < part.length; from += step) {
    const to = Math.min(part.length, from + width);
    // Whole words at either end.
    const left = from === 0 ? 0 : part.indexOf(" ", from) + 1 || from;
    const right = to === part.length ? to : part.lastIndexOf(" ", to) > left ? part.lastIndexOf(" ", to) : to;
    const stretch = part.slice(left, right).trim();
    if (describedJobSentenceHold(stretch)) return `${left > 0 ? "…" : ""}${stretch}${right < part.length ? "…" : ""}`;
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
/** Two decimals with at least three places, a latitude then a longitude ("39.7817, -89.6501"), not a size with a unit, not
 * two parts of a position with three ("(0.277, -0.182, 0.539) m") and not a list of sizes that goes on ("0.875, 1.250 and
 * 1.500 inch"). Two places or fewer ("39.78, -89.65") are left out: sizes and spacings are written that way. What the pair
 * must hold besides is `isPrecisePlace`. */
const COORDINATE_PAIR = /(?<![\p{L}\p{N}.])(?<!\d\s*[,;]\s*)([-+]?)(\d{1,2}\.\d{3,})\s*(°?\s*[NS]?)(?:\s*[,;]\s*|\s+)([-+]?)(\d{1,3}\.\d{3,})\s*(°?\s*[EW]?)(?!\p{N}|\.\d)(?!\s*[,;]?\s*[-+]?\d)(?!\s*(?:&|and|or|to)\s*[-+]?\d*\.\d)(?!\s*\)?\s*(?:mm|cm|m|km|kg|g|lbs?|in(?!\s+(?:the|a|an|our|this|that)\b)|inch|inches|ft|s|sec|min|hrs?|%)(?![\p{L}]))/gu;
/**
 * Whether two decimals are a place on the map and not two sizes ("0.001, 0.002 tolerance", "0.250, -0.125"): in range, one
 * of them above 1 (within a degree of 0, 0 is open sea), and written as a place is: with a sign, a degree sign or a
 * hemisphere letter, or with four decimals in both, or where the United States lies (17 to 72 by 60 to 180).
 */
function isPrecisePlace([, latSign, lat, latMark, lonSign, lon, lonMark]: RegExpMatchArray): boolean {
  const north = Number(lat), east = Number(lon);
  if (north > 90 || east > 180 || Math.max(north, east) <= 1) return false;
  if ((latSign + lonSign + latMark + lonMark).trim()) return true;
  const places = (value: string) => value.split(".")[1].length;
  return (places(lat) >= 4 && places(lon) >= 4) || (north >= 17 && north <= 72 && east >= 60);
}
/** A value in degrees with its hemisphere letter and its minutes or decimals ("39°46'54\"N", "39.7817° N", "N 39° 46.9'");
 * a bare angle ("90°"), a whole angle and a side ("Rotate the part 90° E": alone it would name a strip 110 km wide) or a
 * temperature ("180°C") is not a place. Degrees with no hemisphere letter are left out. */
const DEGREES = /(?<![\p{L}\p{N}])(?:\d{1,3}\.\d+\s*°\s*|\d{1,3}(?:\.\d+)?\s*°\s*\d{1,2}(?:\.\d+)?\s*['’′]\s*(?:\d{1,2}(?:\.\d+)?\s*(?:["”″]|['’′]{2})\s*)?)[NSEW](?![\p{L}])|(?<![\p{L}])[NSEW]\s*\d{1,3}(?:\.\d+)?\s*°\s*\d{1,2}(?:\.\d+)?\s*['’′]/u;
/** A plus code (Open Location Code): four, six or eight of its letters and digits, "+", then two or three ("86HJQ8HV+2X",
 * "Q8HV+2X"), with at least one letter. A code padded with zeros (an area, "86HJ0000+") is left out. */
const PLUS_CODE = /(?<![\p{L}\p{N}+])(?:[23456789CFGHJMPQRVWX]{8}|[23456789CFGHJMPQRVWX]{6}|[23456789CFGHJMPQRVWX]{4})\+[23456789CFGHJMPQRVWX]{2,3}(?![\p{L}\p{N}])/giu;
/** A house number, an optional direction, one to three name words and a plain street word, in any case ("15 mill road",
 * "1200 n main st"). Only street words that are not also everyday job words; "lane", "way", "drive", "place" and "court"
 * are left out ("pick lane 12", "the same way"), and goods with a street word in them are not one ("Paint 100 temporary
 * road signs", `countedGoods`). */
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
 * so "1200 x 800" and a model "X400" are not one); a length after it ("extension 12 m") is not one, nor a count of goods
 * ("x100 boxes", "packs x250"), nor two figures after a tool's extension ("Use extension 10 poles"). */
const EXTENSION = /(?<![\p{L}])(?:ext|extn|extension)\.?\s*(?:no\.?\s*)?#?\s*\d{2,6}(?![\p{N}])(?!\s*(?:mm|cm|m|km|ft|in|inch|inches|feet|metres|meters|kg|lbs?|%)(?![\p{L}]))|(?<![\p{L}\p{N}.])(?<!\d\s{0,2})x\d{3,6}(?![\p{L}\p{N}])/giu;

const GOODS_AFTER_COUNT = new RegExp(`^\\s*${COUNT_WORD}`, "u");
const GOODS_BEFORE_COUNT = new RegExp(`(?<![\\p{L}\\p{N}])${COUNT_WORD}\\s+(?:of\\s+)?$`, "u");
/** An extension that is a thing: a tool or a length of something, with what it is made up of after the figures. */
const TOOL_EXTENSION = /(?<![\p{L}])(?:use|fit|attach|add|install|with|pipe|pole|cable|cord|boom|arm|table|drawer|ladder)\s+$/iu;
function isExtension(match: string, before: string, after: string): boolean {
  // The bare "x" form is read in lower case only ("X400" is a model); the worded forms in any case.
  if (/^X/.test(match)) return false;
  if (/^x/.test(match)) return !GOODS_BEFORE_COUNT.test(before) && !(GOODS_BEFORE.test(before) && GOODS_AFTER_COUNT.test(after));
  return !(/^extension\s+\d{2}$/i.test(match) && TOOL_EXTENSION.test(before) && /^\s+\p{Ll}{2,}s(?!\p{L})/u.test(after));
}

/** Whether the sentence holds one of the hold-only forms above (owner decision 3). */
function holdOnlyDetail(sentence: string): boolean {
  const text = foldDigits(sentence.replace(/[º˚]/g, "°").normalize("NFKC")).replace(/[\u2212\u2012\u2013]/g, "-");
  // The words on either side of a match, to tell a detail from goods.
  const before = (match: RegExpMatchArray) => text.slice(Math.max(0, match.index! - 60), match.index!);
  const after = (match: RegExpMatchArray) => text.slice(match.index! + match[0].length, match.index! + match[0].length + 40);
  for (const match of text.matchAll(COORDINATE_PAIR)) if (isPrecisePlace(match)) return true;
  if (DEGREES.test(text)) return true;
  for (const match of text.matchAll(PLUS_CODE)) if (/[a-z]/i.test(match[0])) return true;
  for (const match of text.matchAll(LOWER_CASE_STREET))
    if (!match[1].trim().toLowerCase().split(/\s+/).some(word => NOT_A_STREET_NAME.has(word))
      && !countedGoods(match[0], before(match), after(match))) return true;
  for (const match of text.matchAll(EXTENSION)) if (isExtension(match[0], before(match), after(match))) return true;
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
  // Each secret's span too (a card or bank number, an access code or password), as `siteWordsDeterministic` takes it out.
  const source = removeSecretSpans(String(text ?? ""));
  const out = removeNamesNotHeld(removeSecretSpans(asWritten(source, removeIdentifyingDetails(source, known)))).trim();
  return out.split(REMOVED).join("").replace(/[\s.,;:!?-]/g, "") ? out : "";
}
