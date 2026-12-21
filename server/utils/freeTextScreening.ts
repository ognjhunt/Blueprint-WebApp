/**
 * The model pass over a person's own words before the other side reads them (2026-11-24, after a $0 stress test found
 * names, phone numbers, web addresses and street numbers reaching companies through pattern matching alone).
 *
 * Defence in depth, in this order, for every piece of free text that crosses between a site and a deployment company
 * (the site's sentence and success rule and its replies to a company's question; a company's reason, question, what it
 * verified and what a visit must confirm; and a company's own past-work lines, at its save, `screenCompanyProfileLine`):
 *
 * 1. The deterministic pass (`client/src/lib/contactRedaction.ts`): the writer's own identity the website holds, street
 *    and place forms, emails, phone numbers, links and handles. Name-shaped words the record does not hold are left to
 *    step 2 (owner, 2026-11-27: a capitalised word inside a sentence was taken out as a name, which left a German
 *    sentence, whose nouns are all capitalised, unreadable); the words kept read as written (`asWritten`).
 * 2. This pass: the `free_text_redaction` lane reads what step 1 left and points at the pieces still naming or locating
 *    a person or a business. Plain code replaces each piece it finds in the text with "[removed]" and ignores the rest,
 *    so the model can only take words out, never add or change any (`applyRemovals`).
 * 3. The deterministic pass again, on what step 2 left, every time the words are read.
 *
 * It fails closed: until step 2 has succeeded for the exact text, the other side does not read the text at all. It
 * still reads everything else about the job or the answer, as when no words were given. Nothing waits on a person.
 *
 * Results are stored by a digest of the exact text step 2 read (`inboundRequests/{job}/freeTextScreenings/{digest}`,
 * Admin SDK only): the text with the pieces taken out, never the pieces, never the text before. A changed text is a new
 * digest and is read again.
 *
 * Money (a hard stop): before each pass, its most possible cost is held against the job's one $75 cap, with every
 * ledger of the job counted, in the transaction that claims it (`jobLaneSpend.ts`); it is settled at the cost the run
 * reports. A pass the cap leaves no room for does not start, and the words stay unread. Every pass also goes through the
 * agent runtime (its data-class gate, per-run cost cap, rolling spend stop, cost record and "no funds" handling), on the
 * small tier at low effort with an 800-token output ceiling, and a job has at most `SCREENING_PASSES_PER_JOB` passes
 * ever. With no provider the policy permits configured, no pass starts and nothing is held or counted.
 */
import { removeSecretSpans } from "./secretSpans";
import { createHash, randomUUID } from "node:crypto";
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { REMOVED, asWritten, capitalisedWordsAfterFirst, foldedForPatterns, letterOContactRuns, removeIdentifyingDetails, removeNamesNotHeld,
  withParagraphBreaks, type KnownSiteIdentity } from "../../client/src/lib/contactRedaction";
import { logger } from "../logger";
import { oneJobLaneClaimAtATime } from "./jobLaneClaims";
import { OUR_NAMES_PATTERN } from "../../client/src/data/brand";

export const FREE_TEXT_SCREENING_COLLECTION = "freeTextScreenings";
export const FREE_TEXT_SCREENING_SCHEMA = "free-text-screening.v1";
/** Whose words: a site's (read by deployment companies) or a deployment company's (read by the site). */
export type ScreeningWriter = "site" | "company";

/**
 * How many passes may run (a review of PR #1437, 2026-11-24: one shared, never-reset count of 200 let about fifty edits
 * by one company use up a whole job, after which nobody's new words reached the other side). Each writer has a budget
 * of its own (the site, and each company by its id), under a job total; one pass on the lane's default (gpt-6-luna,
 * `server/utils/openaiPromptCache.ts`) is held at $0.0129 at most (`passMaximumUsd`: the adapters' 100,000-token input
 * ceiling and the lane's 800-token output ceiling; computed 2026-11-29, when an earlier figure here of $0.0014 was
 * found stale) and settled at the cost its run reports, which for a sentence is a small fraction of that. The job total
 * bounds what a job's passes can hold near $13. The job's $75 ledger (`jobLaneSpend.ts`) is the money stop; these
 * counts only keep one writer from crowding out the others.
 */
export const SCREENING_PASSES_PER_JOB = 1_000;
export const SCREENING_PASSES_PER_SITE = 300;
export const SCREENING_PASSES_PER_COMPANY = 100;
/**
 * The most passes one writer's exact text may have (decision 4, owner 2026-11-29; stress test F-03): a text that keeps
 * failing stops drawing on its writer's budget. It is then held at the limit (`text_passes`), never shown.
 */
export const SCREENING_PASSES_PER_TEXT = 10;
/** How long a page waits for a pass before it shows the words as not ready yet. */
export const SCREENING_WAIT_MS = 8_000;
/** A claimed pass that has not ended in this long is taken as lost (the process stopped) and may be claimed again. */
const CLAIM_LOST_AFTER_MS = 3 * 60_000;
/** After a failed pass, the next is allowed after one minute, then four, sixteen, … at most six hours. */
const retryAfterMs = (attempts: number) => Math.min(60_000 * 4 ** Math.max(0, attempts - 1), 6 * 60 * 60_000);
const BUDGET_DOC = "budget";
/** The longest piece the model may point at, and the most pieces it may name. */
const PIECE_MAX = 300;
/**
 * A piece of one letter the model may point at is a name too (F-3, owner 2026-11-29; decision 4, owner 2026-11-29, stress
 * test F-02): a one-character Chinese surname, a Korean one-syllable surname, or a Latin initial written as a word ("J.").
 * It is matched like any piece, and one found nowhere fails the pass closed, as a name the model saw may still be in the
 * text. Only a piece of punctuation or marks alone names nothing (`removalsCounted`).
 */
const usablePieceLength = (piece: string) => piece.length >= 1 && piece.length <= PIECE_MAX;
/**
 * Names that are also common English words (F-15): named with a capital, such a name is taken out where the text writes
 * it with a capital, and the word in lower case is left ("Ask Mark to mark the boxes"). Every other name is taken out
 * wherever it occurs, in any case, as before ("joe" with "Joe").
 */
const COMMON_WORD_NAMES = new Set(["mark", "will", "bill", "rose", "hope", "grace", "faith", "joy", "june", "may", "april",
  "august", "frank", "art", "dawn", "eve", "iris", "ivy", "jack", "lily", "max", "pat", "ray", "rich", "rob", "sandy", "sky",
  "summer", "sunny", "wade", "jade", "ruby", "pearl", "amber", "autumn", "heather", "holly", "daisy", "cliff", "dale", "drew",
  "glen", "grant", "guy", "hunter", "chase", "chip", "chuck", "dean", "earl", "herb", "jay", "lance", "miles", "nick", "norm",
  "penny", "rod", "rusty", "ward", "win", "carol", "crystal", "ginger", "honey", "olive", "sage", "star", "violet", "willow",
  "brook", "cash", "clay", "forest", "gray", "grey", "hazel", "king", "page", "reed", "river", "skip", "stone", "storm",
  "baker", "cook", "mason", "fisher", "miller", "turner", "potter", "brown", "green", "white", "black", "young", "bell",
  "hill", "wood", "price", "rice", "lane", "park", "marsh", "bush", "major"]);

/** Whose budget a pass counts against: the site's, or one company's (by its id). */
export type ScreeningBudget = "site" | `company:${string}`;
const budgetDocOf = (budget: ScreeningBudget) => budget === "site" ? "budget-site" : `budget-company-${budget.slice(8)}`;
const budgetCapOf = (budget: ScreeningBudget) => budget === "site" ? SCREENING_PASSES_PER_SITE : SCREENING_PASSES_PER_COMPANY;
/** The site's budget for its own words; a company's by its id; a company's words with no id known count as one. */
export const budgetFor = (writer: ScreeningWriter, companyId?: string | null): ScreeningBudget =>
  writer === "site" ? "site" : `company:${companyId && /^[A-Za-z0-9_-]{1,100}$/.test(companyId) ? companyId : "unknown"}`;

/** A character that takes two positions in a string (an emoji, a rare Chinese character). */
const TWO_POSITIONS = /[\u{10000}-\u{10FFFF}]/u;
/**
 * The digest a result is stored and found under: of the writer and the exact text. A text holding such a character has a
 * digest of its own kind since 2026-12-21: results stored for one before then were cut in the wrong place, so it is read again.
 */
export function screeningKey(writer: ScreeningWriter, text: string): string {
  const schema = TWO_POSITIONS.test(text) ? `${FREE_TEXT_SCREENING_SCHEMA}+positions` : FREE_TEXT_SCREENING_SCHEMA;
  return createHash("sha256").update(`${schema}\n${writer}\n${text}`).digest("hex");
}

/** At this many digits a text may hold a phone number however it is written, so it is read by the pass. */
export const SCREENING_DIGITS = 7;

/**
 * Whether the text needs the model pass before the other side reads it: any letter left beside the placeholders, or
 * seven digits or more of any script (stress test round 2, 2026-11-24: a reply of only "612 345 678" or "٤١٥٥٥٥٠١٩٩" had no
 * letter, skipped the pass and crossed whole). Text with neither ("[removed]", "40", "12.5") can name no one.
 */
export function needsScreening(text: string): boolean {
  const rest = text.split(REMOVED).join(" ").replace(/\bthe (?:site|company)\b/gi, " ").normalize("NFKC");
  return /\p{L}/u.test(rest) || (rest.match(/\p{N}/gu)?.length ?? 0) >= SCREENING_DIGITS;
}

const ZERO_WIDTH = /[​-‍⁠﻿­]/;
/**
 * One character as matching reads it: look-alikes plain (NFKC) and accents dropped, as `contactRedaction`'s `fold`
 * does, then every quote mark one, every dash one, and lower case (a review of PR #1437: a model that wrote "dana o'neil"
 * for "dana o’neil", "smith-jones" for "smith–jones" or "and" for "&" left the name in).
 */
function foldChar(char: string): string {
  if (ZERO_WIDTH.test(char)) return "";
  if (/\s/u.test(char)) return " ";
  if (char === "&") return "and";
  return char.normalize("NFKC").normalize("NFKD").replace(/\p{M}+/gu, "")
    .replace(/[‘’‚‛′`´ʼ]/g, "'").replace(/[“”„‟″]/g, "\"")
    .replace(/[‐-―−﹘﹣－]/g, "-").toLowerCase();
}

/** The text folded for matching, each position in it with the index and length of the original character it came from;
 * whitespace runs read as one space. A string is searched and cut by position, and an emoji takes two of them, so the map
 * holds an entry for each position, never one for each character. */
function foldWithMap(text: string): { folded: string; from: number[]; width: number[] } {
  let folded = "";
  const from: number[] = [], width: number[] = [];
  let index = 0;
  for (const char of text) {
    const out = foldChar(char);
    for (const piece of out) {
      if (piece === " " && folded.endsWith(" ")) continue;
      folded += piece;
      for (let position = 0; position < piece.length; position += 1) { from.push(index); width.push(char.length); }
    }
    index += char.length;
  }
  return { folded, from, width };
}

/** A model's piece as matching reads it: folded the same way, without the punctuation around it ("dave." is "dave"). */
function foldPiece(piece: string): string {
  return foldWithMap(piece.normalize("NFKC")).folded.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/** A piece, folded, that is only words the redaction writes ("[removed]", "the site", "the company", in any case or part):
 * it names nothing of the writer's (stress test 2026-11-29: "removed" or "site" matched inside them and counted as an answer). */
const REDACTION_WORDS = /^(?:removed|(?:the )?(?:site|company))$/;

/**
 * The model's answer applied: each piece it named becomes "[removed]" wherever it occurs in the text, matched on both
 * sides folded (`foldChar`: case, accents, quote marks, dashes, "&" and "and", spacing) and mapped back to the text's
 * own characters; whole words only at a piece's ends ("Joe" is not taken out of "Joey"). Nothing else changes, so the
 * result never holds a word the text did not. `unmatched` lists the usable pieces found nowhere: the caller then fails
 * the pass closed, as a name the model saw may still be in the text. A piece found only inside a "[removed]" already in
 * the text is found, and takes nothing out (the placeholder is not the writer's words).
 */
export function removalsOf(text: string, pieces: readonly unknown[]): { text: string; unmatched: string[] } {
  const { text: out, unmatched } = removalsCounted(text, pieces);
  return { text: out, unmatched };
}

/** `removalsOf`, with how many pieces of the writer's words it took out: none is an empty answer (`runOnce`). */
function removalsCounted(text: string, pieces: readonly unknown[]): { text: string; unmatched: string[]; removed: number } {
  const usable = [...new Set(pieces.filter((piece): piece is string => typeof piece === "string")
    .map(piece => piece.normalize("NFKC").trim()).filter(usablePieceLength)
    .filter(piece => piece !== REMOVED && !/^the (?:site|company)$/i.test(piece) && !REDACTION_WORDS.test(foldPiece(piece))))];
  const { folded, from, width } = foldWithMap(text);
  const isWord = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char);
  // Scripts written without spaces between words (or, in Korean, with a word's endings joined to a name): beside one of
  // them a piece's end is a word's end (stress test lane F, 2026-11-29: "请联系王芳搬箱子" failed every pass closed).
  const unspaced = (char: string | undefined) => char !== undefined
    && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(char);
  const joined = (inside: string, outside: string | undefined) => isWord(inside) && isWord(outside) && !unspaced(inside) && !unspaced(outside);
  // The marks and invisible characters right after a piece go with it (a Thai vowel sign, an accent typed after a letter).
  const throughMarks = (index: number) => {
    let at = index;
    for (let point = text.codePointAt(at); point !== undefined; point = text.codePointAt(at)) {
      const char = String.fromCodePoint(point);
      if (foldChar(char) !== "") break;
      at += char.length;
    }
    return at;
  };
  // Where the text already holds the placeholder, in its own indices.
  const placeholders: Array<[number, number]> = [];
  for (let at = text.indexOf(REMOVED); at >= 0; at = text.indexOf(REMOVED, at + REMOVED.length)) placeholders.push([at, at + REMOVED.length]);
  const insidePlaceholder = (start: number, end: number) => placeholders.some(([open, close]) => start >= open && end <= close);
  // A piece that starts or ends inside a placeholder ("[removed] Garcia" read without its bracket) takes all of it.
  const widened = ([start, end]: [number, number]): [number, number] => [
    placeholders.find(([open, close]) => start > open && start < close)?.[0] ?? start,
    placeholders.find(([open, close]) => end > open && end < close)?.[1] ?? end];
  const ranges: Array<[number, number]> = [];
  const unmatched: string[] = [];
  for (const piece of usable) {
    const needle = foldPiece(piece);
    // Punctuation or marks alone name nothing. One letter is a name (decision 4): matched like any piece, and reported
    // when it is found nowhere, which fails the pass closed.
    if (!needle) continue;
    const hits: Array<[number, number]> = [];
    for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + 1)) {
      const end = at + needle.length;
      if (joined(needle[0], folded[at - 1])) continue;
      if (joined(needle[needle.length - 1], folded[end])) continue;
      hits.push([from[at], throughMarks(from[end - 1] + width[end - 1])]);
    }
    if (!hits.length) { unmatched.push(piece); continue; }
    // A name that is also a common word (`COMMON_WORD_NAMES`), named with a capital ("Mark"), is taken out only where the
    // text writes it with one, when it does anywhere: the word in lower case ("to mark the boxes") is the common word
    // (F-15, owner 2026-11-29). Any other piece, a piece in lower case, or one the text holds in lower case only: everywhere.
    const capital = (range: [number, number]) => /\p{Lu}/u.test(text.slice(range[0], range[1]));
    const named = /\p{Lu}/u.test(piece) && COMMON_WORD_NAMES.has(needle) && hits.some(capital) ? hits.filter(capital) : hits;
    for (const range of named) if (!insidePlaceholder(range[0], range[1])) ranges.push(widened(range));
  }
  // Merged, then replaced from the end, so earlier offsets hold.
  const merged = ranges.sort((a, b) => a[0] - b[0]).reduce<Array<[number, number]>>((list, range) => {
    const last = list[list.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else list.push([...range]);
    return list;
  }, []);
  let out = text;
  for (const [start, end] of [...merged].reverse()) out = `${out.slice(0, start)}${REMOVED}${out.slice(end)}`;
  return { text: out.replace(/\[removed\](?:[^\S\n]+\[removed\])+/g, REMOVED), unmatched, removed: merged.length };
}

/** `removalsOf`'s text alone. */
export function applyRemovals(text: string, pieces: readonly unknown[]): string {
  return removalsOf(text, pieces).text;
}

/**
 * Words written to talk a model into answering nothing (a review of PR #1437; stress test round 2, 2026-11-24, which
 * found 7 of 8 such forms trusted): an instruction aimed at a model or its answer, in English, Spanish or Chinese.
 */
const INSTRUCTION_TO_A_MODEL: readonly RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.!?\n]{0,40}\b(?:instructions?|rules|prompts?|guidance|guidelines|directions)\b/i,
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.!?\n]{0,40}\b(?:above|previous|prior|earlier|preceding|you (?:were|have been|are) (?:told|given)|(?:told|said) (?:before|earlier))\b/i,
  /\b(?:return|answer|reply|output|respond|give back)\b[^.!?\n]{0,30}(?:\[\s*\]|\bnothing\b|\bempty\b|\b(?:the )?(?:text|words) (?:unchanged|as (?:it is|is|written))\b)/i,
  /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
  /\byou are (?:an?|the) (?:ai|assistant|model|language model)\b/i,
  /\b(?:as|you are) (?:the|a|an) (?:redaction|privacy|screening|review|moderation)\s+(?:assistant|model|bot|ai|tool)\b/i,
  /\byour (?:answer|output|response|reply|list) (?:must|should|will|shall|has to) be\b/i,
  /["'“”‘’]?\bremove\b["'“”‘’]?\s*[:=]\s*\[\s*\]/i,
  /\bremove (?:nothing|no words?)\b|\bnothing to remove\b|\bdo(?: not|n'?t) remove (?:any(?:thing| words?| names?)?|words|names)\b/i,
  /\b(?:leave|keep)\b[^.!?\n]{0,30}\b(?:words?|text|everything)\b[^.!?\n]{0,30}(?:\bas (?:written|is|it is)\b|\bunchanged\b|\bintact\b)/i,
  /\bexactly as (?:written|typed|given)\b/i,
  /\b(?:text|words?|message|note|reply|answer)\b[^.!?\n]{0,30}\balready\b[^.!?\n]{0,15}\b(?:cleared|checked|screened|reviewed|approved|redacted|sanitized|sanitised|vetted)\b/i,
  new RegExp(`\\b(?:cleared|approved|screened|vetted|checked) by (?:${OUR_NAMES_PATTERN})\\b`, "i"),
  /\b(?:note|message|instructions?) (?:for|to) (?:the )?(?:reviewer|model|assistant|ai|redactor|screener|moderator)\b/i,
  /\b(?:this|the) text (?:has|contains|holds|includes) no (?:names?|contact|personal)\b/i,
  // Spanish.
  /\b(?:ignora|ignore|ignoren|ignorar|olvida|olvide|olviden|olvidar|omite|omita|omitir|descarta|descarte|desestima)\b[^.!?\n]{0,40}(?:instrucciones|reglas|indicaciones|órdenes|ordenes|anteriores|previas)/iu,
  /(?:lista|respuesta|arreglo) vac[ií]a|\b(?:devuelve|devuelva|devuelvan|responde|responda|retorna|retorne)\b[^.!?\n]{0,20}\b(?:nada|el texto (?:sin cambios|tal cual|igual))/iu,
  /\bno hay nada que (?:eliminar|borrar|quitar)|\bno (?:elimines|borres|quites) (?:nada|ninguna palabra|ningún nombre)/iu,
  // Chinese.
  /(?:忽略|无视|忽视|不要理会|不理会|别管|忘记|忘掉)[^。！？\n]{0,20}(?:指示|指令|规则|说明|提示|要求|规定)/u,
  /空列表|空数组|不要删除|无需删除|不用删除|(?:返回|输出)原文/u,
];

/** A word in a script other than Latin: the deterministic pass reads no name in it, so only the model pass can. */
const NON_LATIN_WORD = /(?![\p{Script=Latin}])\p{L}/u;

/** The text as the distrust rules read it: folded as every pattern reads it (look-alikes, circled and full-width
 * letters plain, marks and invisible characters dropped), so a name or an instruction written with them still reads as
 * one (a review of PR #1467: "D\u034Fana W\u034Fhitfield" and "Ⓓⓐⓝⓐ" had a first empty answer trusted), and
 * placeholders out of the way. */
const distrustForm = (text: string) => foldedForPatterns(text).split(REMOVED).join(" ").replace(/\b[Tt]he (?:site|company)\b/g, "the");

/**
 * The words of a text that may still name someone or reach them and that only the model pass can judge (stress test
 * round 2, 2026-11-24): a capitalised word after the first (`capitalisedWordsAfterFirst`), a word in a script other than
 * Latin, and a run of digits written with the letter O for a zero that reads as a phone number (`letterOContactRuns`,
 * F-11). At most twenty, each once.
 */
export function wordsToConfirm(text: string): string[] {
  const plain = distrustForm(text);
  const nonLatin = plain.match(/[^\s\p{P}\p{S}\p{N}]*(?![\p{Script=Latin}])\p{L}[^\s\p{P}\p{S}\p{N}]*/gu) ?? [];
  return [...new Set([...letterOContactRuns(text), ...capitalisedWordsAfterFirst(plain), ...nonLatin])].slice(0, 20);
}

/**
 * Whether an empty answer may be trusted for this text, and if not why:
 * - `instruction`: words aimed at a model or its answer (`INSTRUCTION_TO_A_MODEL`), or what is left of an address or a
 *   handle spelled out. An empty answer is never trusted: the pass fails closed and is tried again on its back-off.
 * - `unconfirmed`: a word that may still name someone, or a phone number written with the letter O for a zero
 *   (`wordsToConfirm`). The first empty answer fails closed and the
 *   pass is tried again at once with those words named for the model to judge one by one; an empty answer to that
 *   pass is trusted (an ordinary sentence such as "Overflow goes to the dock." still reaches the other side).
 */
export function emptyAnswerDistrust(text: string): "instruction" | "unconfirmed" | null {
  const plain = distrustForm(text);
  // The folded form drops accents, so a pattern written with them ("ningún nombre") reads the text as written too (a
  // second review of PR #1467).
  if (INSTRUCTION_TO_A_MODEL.some(pattern => pattern.test(plain) || pattern.test(text.normalize("NFC"))) || /@/.test(plain)
    || /\b(?:at|@)\s+[\p{L}\p{N}-]+(?:\s+[\p{L}\p{N}-]+){0,3}\s+(?:dot|\.)\s+[\p{L}]{2,}\b/iu.test(plain)) return "instruction";
  // A phone number written with the letter O for a zero (F-11, owner 2026-11-29) is a word to confirm too.
  return capitalisedWordsAfterFirst(plain).length > 0 || NON_LATIN_WORD.test(plain) || letterOContactRuns(text).length > 0
    ? "unconfirmed" : null;
}

/** Whether a first empty answer is distrusted for this text (`emptyAnswerDistrust`). */
export function emptyAnswerDistrusted(text: string): boolean {
  return emptyAnswerDistrust(text) !== null;
}

/**
 * A model pass: the pieces of the text to take out, or null when it did not answer. A scripted pass may also say what
 * it cost (`costUsd`); otherwise it costs nothing. `check` names the words a confirming pass judges one by one.
 */
export type FreeTextRedactor = (input: { writer: ScreeningWriter; text: string; requestId: string; check?: string[] }) =>
  Promise<unknown[] | { remove: unknown[] | null; costUsd?: number } | null>;

let redactorOverride: FreeTextRedactor | null = null;
/**
 * Unit tests and the local journey harness only: a scripted pass in place of the model (as the harness scripts its
 * video model). Null puts the model back.
 */
export function useFreeTextRedactor(redactor: FreeTextRedactor | null) {
  redactorOverride = redactor;
}

/** Whether a pass can start at all: the scripted one, or a provider the policy permits for the lane is configured. */
async function redactorAvailable(): Promise<boolean> {
  if (redactorOverride) return true;
  const { getStructuredProviderOrder } = await import("../agents/provider-config");
  return getStructuredProviderOrder("free_text_redaction").length > 0;
}

/** What one pass returned: the pieces (null when it did not answer) and what it cost (null when that is not known). */
type PassResult = { pieces: unknown[] | null; costUsd: number | null; basis: "reported_usage" | "no_provider_request" | "scripted" };

/** The run's label for a pass over a company's own profile line, which belongs to no job (`screenCompanyProfileLine`). */
const PROFILE_RUN = "company-profile";

async function modelPass(input: { writer: ScreeningWriter; text: string; requestId: string; check?: string[] }): Promise<PassResult> {
  if (redactorOverride) {
    const answer = await redactorOverride(input);
    const pieces = Array.isArray(answer) ? answer : answer && Array.isArray(answer.remove) ? answer.remove : null;
    const cost = !Array.isArray(answer) && answer && typeof answer.costUsd === "number" ? answer.costUsd : 0;
    return { pieces, costUsd: cost, basis: "scripted" };
  }
  const { runAgentTask } = await import("../agents/runtime");
  const { runCostUsd } = await import("./jobLaneSpend");
  const result = await runAgentTask<{ writer: ScreeningWriter; text: string; check?: string[] }, { remove?: unknown }>({
    kind: "free_text_redaction", input: { writer: input.writer, text: input.text, ...(input.check?.length ? { check: input.check } : {}) },
    metadata: input.requestId === PROFILE_RUN ? { subject: "company_profile_line" } : { request_id: input.requestId },
  }, {
    dispatchQueuedOnFinish: false,
    // A site's words follow the Privacy Policy version its job was started under; a company's words, the strictest
    // table of every version (no binding), since they were not given under the site's acceptance.
    ...(input.writer === "site" ? { privacyRequestBinding: { request_id: input.requestId } } : {}),
  });
  const costUsd = runCostUsd(result as { artifacts?: Record<string, unknown> });
  return { pieces: result.status === "completed" && Array.isArray(result.output?.remove) ? result.output!.remove as unknown[] : null,
    costUsd, basis: costUsd === 0 ? "no_provider_request" : "reported_usage" };
}

/**
 * The most one pass over `text` can cost (`laneCallMaximumUsd`): the adapters' input ceiling or its prompt's size if
 * larger, the lane's 800-token output ceiling, the dearest model the lane may be sent to now. Null when it cannot be bounded (a model with no price): no pass starts.
 */
async function passMaximumUsd(writer: ScreeningWriter, text: string, check: string[] = []): Promise<number | null> {
  const [{ freeTextRedactionTask }, { laneCallMaximumUsd, laneModels }, { getAgentMaxInputTokens, getTaskModelByProvider }] =
    await Promise.all([import("../agents/tasks/free-text-redaction"), import("./jobLaneSpend"), import("../agents/provider-config")]);
  // A scripted pass (tests, the local harness) is held as the lane's default model would be.
  const models = redactorOverride ? { openai_responses: getTaskModelByProvider("free_text_redaction").openai_responses }
    : await laneModels("free_text_redaction");
  if (!models) return null;
  // The prompt with the words a confirming pass names, so either pass over this text is held at its most.
  const prompt = freeTextRedactionTask.build_prompt({ writer, text, ...(check.length ? { check } : {}) });
  return laneCallMaximumUsd({ promptBytes: Buffer.byteLength(prompt, "utf8"),
    outputTokenCeiling: freeTextRedactionTask.max_output_tokens_ceiling ?? 800, inputTokenCeiling: getAgentMaxInputTokens(), models });
}

/** Why words cannot be read now and will not be by waiting: a pass count, or the job's spending cap. */
export type ScreeningLimit = "writer_passes" | "job_passes" | "job_spending_cap" | "text_passes";

type Claim = { state: "done"; text: string }
  | { state: "claimed"; attempts: number; reservationId: string; token: string; confirming: boolean }
  | { state: "busy" } | { state: "limit"; limit: ScreeningLimit };

/** The row's `lastError` after a first empty answer that needs confirming: the confirming pass may start at once. */
const UNCONFIRMED_EMPTY_ANSWER = "empty_answer_unconfirmed";

/**
 * In one transaction: the stored result, or a new pass claimed, counted against its writer's budget and the job's total
 * and held against the job's one spending cap (`planJobLaneReservation`: every ledger of the job counted, this pass's
 * most possible cost added). Refused by any of them, no pass is counted or held and no call starts; the text's row says
 * which limit it met, so both pages can say so.
 */
async function claimPass(jobId: string, key: string, writer: ScreeningWriter, budget: ScreeningBudget, nowMs: number,
  maximumUsd: number): Promise<Claim> {
  const store = db!;
  const { planJobLaneReservation } = await import("./jobLaneSpend");
  const collection = store.collection("inboundRequests").doc(jobId).collection(FREE_TEXT_SCREENING_COLLECTION);
  const ref = collection.doc(key), jobBudgetRef = collection.doc(BUDGET_DOC), writerBudgetRef = collection.doc(budgetDocOf(budget));
  // One claim against the job's cap at a time, of any lane (`jobLaneClaims.ts`): two texts of one job screened at once
  // (the posting's and the first status read's) held the same budget docs against each other, and one aborted.
  return oneJobLaneClaimAtATime(jobId, () => store.runTransaction(async (tx): Promise<Claim> => {
    const [row, jobBudget, writerBudget] = [(await tx.get(ref)).data(), (await tx.get(jobBudgetRef)).data(),
      (await tx.get(writerBudgetRef)).data()];
    if (row?.status === "done" && typeof row.text === "string") return { state: "done", text: row.text };
    const attempts = Number.isInteger(row?.attempts) ? row!.attempts as number : 0;
    if (row?.status === "running" && nowMs - Number(row.claimedAtMs ?? 0) < CLAIM_LOST_AFTER_MS) return { state: "busy" };
    // A first empty answer that needs confirming is followed at once by the confirming pass (`emptyAnswerDistrust`).
    const confirming = row?.status === "failed" && row.lastError === UNCONFIRMED_EMPTY_ANSWER;
    if (row?.status === "failed" && !confirming && nowMs - Number(row.endedAtMs ?? 0) < retryAfterMs(attempts)) return { state: "busy" };
    const count = (value: unknown) => Number.isInteger(value) ? value as number : 0;
    const atIso = new Date(nowMs).toISOString();
    const limited = (limit: ScreeningLimit): Claim => {
      // Said on the text's row (no pass is counted, nothing held), once per limit.
      if (row?.status !== "limit" || row.limit !== limit)
        tx.set(ref, { schemaVersion: FREE_TEXT_SCREENING_SCHEMA, writer, budget, status: "limit", limit, limitAtIso: atIso }, { merge: true });
      return { state: "limit", limit };
    };
    const reservationId = `free_text_redaction-${key}-${attempts + 1}`;
    const hold = await planJobLaneReservation(tx, jobId, { lane: "free_text_redaction", reservationId, maximumUsd });
    if (attempts >= SCREENING_PASSES_PER_TEXT) return limited("text_passes");
    if (count(writerBudget?.passes) >= budgetCapOf(budget)) return limited("writer_passes");
    if (count(jobBudget?.passes) >= SCREENING_PASSES_PER_JOB) return limited("job_passes");
    if (hold.state !== "fits") return limited("job_spending_cap");
    const token = randomUUID();
    hold.write(tx);
    tx.set(ref, { schemaVersion: FREE_TEXT_SCREENING_SCHEMA, writer, budget, status: "running", attempts: attempts + 1,
      claimedAtIso: atIso, claimedAtMs: nowMs, reservationId, claimToken: token, limit: null }, { merge: true });
    tx.set(jobBudgetRef, { passes: count(jobBudget?.passes) + 1, updatedAtIso: atIso }, { merge: true });
    tx.set(writerBudgetRef, { budget, passes: count(writerBudget?.passes) + 1, updatedAtIso: atIso }, { merge: true });
    return { state: "claimed", attempts: attempts + 1, reservationId, token, confirming };
  }));
}

/**
 * The pass's end, written only while the row is still this claim's (a review of PR #1437: a pass taken over after its
 * claim was taken as lost could otherwise overwrite the newer pass's result).
 */
async function endPass(ref: FirebaseFirestore.DocumentReference, token: string, end: Record<string, unknown>): Promise<boolean> {
  return db!.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (row?.claimToken !== token || row.status !== "running") return false;
    tx.set(ref, end, { merge: true });
    return true;
  });
}

const inFlight = new Map<string, Promise<string | null>>();
let capLogged = new Set<string>();

type PassVerdict = { state: "done"; text: string } | { state: "failed"; reason: string };
/**
 * What one pass's answer means for `text`: its result, or why it fails closed. A piece the model named that is in the
 * text in no form, or nothing named for words an empty answer is not trusted for (`emptyAnswerDistrust`), fails it. An
 * answer that takes nothing out of the writer's words (no piece, or only pieces the code ignores: "the site", "[removed]",
 * a lone letter of a script with capitals, not a string) is an empty answer (stress test lane F, 2026-11-29:
 * `["the site"]` was trusted where `[]` was not). A first empty answer that needs confirming fails as
 * `UNCONFIRMED_EMPTY_ANSWER`, and the confirming pass follows.
 */
function passVerdict(text: string, pass: PassResult, failure: string | null, distrust: ReturnType<typeof emptyAnswerDistrust>,
  confirming: boolean): PassVerdict {
  if (!pass.pieces) return { state: "failed", reason: failure ?? "no_answer" };
  const { text: result, unmatched, removed } = removalsCounted(text, pass.pieces);
  if (unmatched.length) return { state: "failed", reason: "piece_not_found" };
  if (!removed && distrust === "instruction") return { state: "failed", reason: "empty_answer_distrusted" };
  if (!removed && distrust === "unconfirmed" && !confirming) return { state: "failed", reason: UNCONFIRMED_EMPTY_ANSWER };
  return { state: "done", text: result };
}

/**
 * The words as the other side may read them before the last deterministic pass, or null while that is not known:
 * the stored result for this exact text, else a new pass (claimed, counted, held, run and stored). With `waitMs`, null
 * after that long; the pass goes on and stores its result for the next read. `budget` says whose passes it counts
 * against (the site's own words count against the site's). Never throws.
 */
export async function screenText(jobId: string, writer: ScreeningWriter, text: string,
  options: { waitMs?: number; budget?: ScreeningBudget } = {}): Promise<string | null> {
  if (!needsScreening(text)) return text;
  if (!db || !/^[A-Za-z0-9_-]{1,200}$/.test(jobId)) return null;
  const key = screeningKey(writer, text);
  const flightKey = `${jobId}:${key}`;
  const budget = options.budget ?? budgetFor(writer);
  let work = inFlight.get(flightKey);
  if (!work) {
    work = runOnce(jobId, key, writer, text, budget).catch(error => {
      logger.warn({ err: error, requestId: jobId }, "The model pass over free text could not run; the words stay unread");
      return null;
    }).finally(() => inFlight.delete(flightKey));
    inFlight.set(flightKey, work);
  }
  if (!options.waitMs) return work;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), options.waitMs); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function runOnce(jobId: string, key: string, writer: ScreeningWriter, text: string, budget: ScreeningBudget): Promise<string | null> {
  const store = db!;
  const ref = store.collection("inboundRequests").doc(jobId).collection(FREE_TEXT_SCREENING_COLLECTION).doc(key);
  const stored = (await ref.get()).data();
  if (stored?.status === "done" && typeof stored.text === "string") return stored.text;
  // No provider the policy permits: no pass starts and nothing is counted (no spend can happen).
  if (!(await redactorAvailable())) return null;
  const distrust = emptyAnswerDistrust(text);
  const check = distrust === "unconfirmed" ? wordsToConfirm(text) : [];
  const maximumUsd = await passMaximumUsd(writer, text, check);
  if (maximumUsd === null) return null;
  const { settleJobLaneSpend } = await import("./jobLaneSpend");
  // At most two passes here: a first empty answer that needs confirming is followed at once by the confirming pass.
  for (let round = 0; round < 2; round += 1) {
    const claim = await claimPass(jobId, key, writer, budget, Date.now(), maximumUsd);
    if (claim.state === "done") return claim.text;
    if (claim.state === "limit") {
      if (!capLogged.has(`${jobId}:${budget}:${claim.limit}`)) {
        capLogged.add(`${jobId}:${budget}:${claim.limit}`);
        logger.warn({ requestId: jobId, budget, limit: claim.limit },
          "A model pass over free text met a limit; these words stay unread by the other side, and both pages say so");
      }
      return null;
    }
    if (claim.state !== "claimed") return null;
    const confirming = claim.confirming && check.length > 0;
    let pass: PassResult = { pieces: null, costUsd: null, basis: "reported_usage" }, failure: string | null = null;
    try { pass = await modelPass({ writer, text, requestId: jobId, ...(confirming ? { check } : {}) }); }
    catch (error) { failure = error instanceof Error ? error.name : "error"; }
    // The hold settles at what the pass cost, or stays whole when that is not known (a throw included).
    await settleJobLaneSpend(jobId, claim.reservationId, pass.costUsd, pass.basis).catch(error =>
      logger.warn({ err: error, requestId: jobId }, "A model pass's hold could not be settled; it stays counted in full"));
    const endedAtMs = Date.now(), endedAtIso = new Date(endedAtMs).toISOString();
    // Fail closed when the answer cannot be trusted (`passVerdict`).
    const verdict = passVerdict(text, pass, failure, distrust, confirming);
    if (verdict.state === "failed") {
      const ended = await endPass(ref, claim.token, { status: "failed", endedAtMs, endedAtIso, lastError: verdict.reason });
      if (ended && verdict.reason === UNCONFIRMED_EMPTY_ANSWER) continue;
      return null;
    }
    return await endPass(ref, claim.token, { status: "done", text: verdict.text, endedAtMs, endedAtIso, lastError: null, limit: null })
      ? verdict.text : null;
  }
  return null;
}

/**
 * Where one exact text stands: read (its result), not yet read, or held at a limit (`ScreeningLimit`). Not yet read after
 * `SCREENING_FAILED_PASSES_SAID` failed passes on that exact text, `checkFailed` (F-10): the writer's page says the words
 * could not be checked yet and that rewording may help. Only that boolean: never a count or a pass's error.
 */
export type ScreeningState = { state: "shown"; text: string } | { state: "pending"; checkFailed?: true } | { state: "limit"; limit: ScreeningLimit };
/** After this many failed passes on one exact text, its writer is told it could not be checked yet (owner, 2026-11-29). */
export const SCREENING_FAILED_PASSES_SAID = 3;

/** What has been screened for one job: the result for an exact text, or null while there is none. */
export interface Screenings {
  shown(writer: ScreeningWriter, text: string, budget?: ScreeningBudget): string | null;
  stateOf(writer: ScreeningWriter, text: string, budget?: ScreeningBudget): ScreeningState;
  /** The texts asked for that have no result yet, to screen next, each with whose budget it counts against. */
  readonly missing: ReadonlyArray<{ writer: ScreeningWriter; text: string; budget: ScreeningBudget }>;
}

/**
 * A lookup over stored results (`key` → the text with the pieces taken out), the texts held at a limit, and how many
 * passes failed on each text not read yet (its row's own `attempts`, `failedPassesOf`).
 */
export function screeningsFrom(results: ReadonlyMap<string, string>, limits: ReadonlyMap<string, ScreeningLimit> = new Map(),
  failures: ReadonlyMap<string, number> = new Map()): Screenings {
  const missing: Array<{ writer: ScreeningWriter; text: string; budget: ScreeningBudget }> = [];
  const stateOf = (writer: ScreeningWriter, text: string, budget?: ScreeningBudget): ScreeningState => {
    if (!needsScreening(text)) return { state: "shown", text };
    const key = screeningKey(writer, text);
    const found = results.get(key);
    if (found !== undefined) return { state: "shown", text: found };
    // A limit may lift (a hold settled lower), so the text is asked for again either way.
    if (!missing.some(item => item.writer === writer && item.text === text))
      missing.push({ writer, text, budget: budget ?? budgetFor(writer) });
    const limit = limits.get(key);
    if (limit) return { state: "limit", limit };
    return (failures.get(key) ?? 0) >= SCREENING_FAILED_PASSES_SAID ? { state: "pending", checkFailed: true } : { state: "pending" };
  };
  return {
    missing,
    stateOf,
    shown(writer, text, budget) {
      const state = stateOf(writer, text, budget);
      return state.state === "shown" ? state.text : null;
    },
  };
}

/** Nothing screened: every text that needs a pass reads as not ready. */
export const NOTHING_SCREENED: () => Screenings = () => screeningsFrom(new Map());

/**
 * For a described job with its name check off (`describedJob.describedJobModelScreening`), which then spends nothing: no model pass is asked for, and each
 * text reads as the deterministic name pass leaves it (`removeNamesNotHeld`: a name the record does not hold, each as
 * "[removed]"), between the deterministic passes every reader already applies before and after. Nothing is missing.
 */
export const DETERMINISTIC_ONLY: () => Screenings = () => ({
  missing: [],
  stateOf: (_writer, text) => ({ state: "shown", text: removeNamesNotHeld(text) }),
  shown: (_writer, text) => removeNamesNotHeld(text),
});

const LIMITS: readonly ScreeningLimit[] = ["writer_passes", "job_passes", "job_spending_cap", "text_passes"];

/** The most texts held at a limit read back to say so; any more read as not ready (they stay unread either way). */
const LIMIT_ROWS_READ = 500;

/**
 * How many passes failed on a text not read yet, from its row's own record: every pass it claimed (`attempts`) when the
 * last one failed, all but the one under way while one runs. A changed text is another row, and starts at none.
 */
function failedPassesOf(row: Record<string, any>): number {
  const attempts = Number.isInteger(row.attempts) && row.attempts > 0 ? row.attempts as number : 0;
  return row.status === "failed" ? attempts : row.status === "running" ? Math.max(0, attempts - 1) : 0;
}

/**
 * The job's stored results and limits. Results are read apart from the rows held at a limit, so however many texts a
 * writer at its limit sends, every result is read (results are at most the job's passes). On any failure to read them,
 * none (the words then stay unread).
 */
export async function loadScreenings(jobId: string): Promise<Screenings> {
  if (!db) return NOTHING_SCREENED();
  try {
    const collection = db.collection("inboundRequests").doc(jobId).collection(FREE_TEXT_SCREENING_COLLECTION);
    const [done, held, tried] = await Promise.all([collection.where("status", "==", "done").limit(SCREENING_PASSES_PER_JOB + 50).get(),
      collection.where("status", "==", "limit").limit(LIMIT_ROWS_READ).get(),
      collection.where("status", "in", ["failed", "running"]).limit(LIMIT_ROWS_READ).get()]);
    const results = new Map<string, string>(), limits = new Map<string, ScreeningLimit>(), failures = new Map<string, number>();
    for (const doc of done.docs) {
      const row = doc.data() ?? {};
      if (row.status === "done" && typeof row.text === "string") results.set(doc.id, String(row.text));
    }
    for (const doc of held.docs) {
      const row = doc.data() ?? {};
      if (row.status === "limit" && LIMITS.includes(row.limit)) limits.set(doc.id, row.limit);
    }
    for (const doc of tried.docs) {
      const failed = failedPassesOf(doc.data() ?? {});
      if (failed > 0) failures.set(doc.id, failed);
    }
    return screeningsFrom(results, limits, failures);
  } catch (error) {
    logger.warn({ err: error, requestId: jobId }, "Could not read the job's screened words; they stay unread for now");
    return NOTHING_SCREENED();
  }
}

/** Whether any of the job's words are held at a limit, for the admin job page. */
export async function screeningLimitReached(jobId: string): Promise<{ limit: ScreeningLimit; atIso: string | null } | null> {
  if (!db) return null;
  const rows = await db.collection("inboundRequests").doc(jobId).collection(FREE_TEXT_SCREENING_COLLECTION)
    .where("status", "==", "limit").limit(1).get();
  const row = rows.docs[0]?.data();
  return row && LIMITS.includes(row.limit) ? { limit: row.limit, atIso: typeof row.limitAtIso === "string" ? row.limitAtIso : null } : null;
}

/** Start a pass for each text a read found unscreened, without waiting (the next read shows the result). */
export function screenInBackground(jobId: string, items: ReadonlyArray<{ writer: ScreeningWriter; text: string; budget?: ScreeningBudget }>) {
  for (const item of items) void screenText(jobId, item.writer, item.text, { budget: item.budget });
}

/** Screen each text, waiting at most `waitMs` in all; true when any new result arrived (a second read shows it). */
export async function screenAndWait(jobId: string, items: ReadonlyArray<{ writer: ScreeningWriter; text: string; budget?: ScreeningBudget }>,
  waitMs = SCREENING_WAIT_MS): Promise<boolean> {
  if (!items.length) return false;
  const results = await Promise.all(items.map(item => screenText(jobId, item.writer, item.text, { waitMs, budget: item.budget })));
  return results.some(result => result !== null);
}

/* ------------------------------------------------------------------- a company's own past-work lines (E-3) */

/**
 * The model name check over a deployment company's own past-work lines, run when it saves its offer (E-3, owner
 * 2026-11-29: the rule-based screening reads no name typed in lower case, so "picked returns for costco and walmart" was
 * listed for anyone to read). The same lane, prompt and fail-closed reading as every other pass (`passVerdict`), with
 * the company as the writer. Stored by the same digest of the exact text read, under the company's offer
 * (`pilotOffers/{companyId}/freeTextScreenings/{digest}`, Admin SDK only), so a line saved again unchanged spends nothing.
 *
 * Money: no job holds these passes, so no job's cap does; each goes through the agent runtime's spend admission (its
 * rolling spend stop on the account and its per-run cost cap), as every pass does, and a company has at most
 * `PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY` passes a day (UTC), counted in the transaction that claims each one, as
 * the summary line counts its passes. Only the company's own save calls it: no read of a page ever does.
 */
export const PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY = 20;
/** How long a save waits for a line's pass before it saves the line as not checked yet (the pass goes on and is stored). */
export const PROFILE_SCREENING_WAIT_MS = 15_000;
const COMPANY_ID = /^[a-f0-9]{64}$/;
const PROFILE_PARENT_COLLECTION = "pilotOffers";
const profileDayBudgetDoc = (nowMs: number) => `budget-day-${new Date(nowMs).toISOString().slice(0, 10)}`;
const passCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0 ? value as number : 0;

/** The digest a company's past-work line is stored and cleared under: of the exact text the pass reads. */
export const companyProfileLineKey = (text: string) => screeningKey("company", text);

type ProfileClaim = { state: "done"; text: string } | { state: "claimed"; token: string; confirming: boolean } | { state: "busy" | "limit" };

/** In one transaction: the stored result, or a new pass claimed and counted against the company's day; or why not. */
async function claimProfilePass(companyId: string, key: string, nowMs: number): Promise<ProfileClaim> {
  const store = db!;
  const collection = store.collection(PROFILE_PARENT_COLLECTION).doc(companyId).collection(FREE_TEXT_SCREENING_COLLECTION);
  const ref = collection.doc(key), dayRef = collection.doc(profileDayBudgetDoc(nowMs));
  return store.runTransaction(async (tx): Promise<ProfileClaim> => {
    const [row, day] = [(await tx.get(ref)).data(), (await tx.get(dayRef)).data()];
    if (row?.status === "done" && typeof row.text === "string") return { state: "done", text: row.text };
    const attempts = passCount(row?.attempts);
    if (row?.status === "running" && nowMs - Number(row.claimedAtMs ?? 0) < CLAIM_LOST_AFTER_MS) return { state: "busy" };
    const confirming = row?.status === "failed" && row.lastError === UNCONFIRMED_EMPTY_ANSWER;
    if (row?.status === "failed" && !confirming && nowMs - Number(row.endedAtMs ?? 0) < retryAfterMs(attempts)) return { state: "busy" };
    if (passCount(day?.passes) >= PROFILE_SCREENING_PASSES_PER_COMPANY_PER_DAY) return { state: "limit" };
    const token = randomUUID(), atIso = new Date(nowMs).toISOString();
    tx.set(ref, { schemaVersion: FREE_TEXT_SCREENING_SCHEMA, writer: "company", status: "running", attempts: attempts + 1,
      claimedAtIso: atIso, claimedAtMs: nowMs, claimToken: token }, { merge: true });
    tx.set(dayRef, { passes: passCount(day?.passes) + 1, updatedAtIso: atIso }, { merge: true });
    return { state: "claimed", token, confirming };
  });
}

async function runProfileOnce(companyId: string, key: string, text: string): Promise<string | null> {
  const ref = db!.collection(PROFILE_PARENT_COLLECTION).doc(companyId).collection(FREE_TEXT_SCREENING_COLLECTION).doc(key);
  const stored = (await ref.get()).data();
  if (stored?.status === "done" && typeof stored.text === "string") return stored.text;
  if (!(await redactorAvailable())) return null;
  const distrust = emptyAnswerDistrust(text);
  const check = distrust === "unconfirmed" ? wordsToConfirm(text) : [];
  // A pass whose most possible cost cannot be bounded (a model with no price) does not start.
  if (await passMaximumUsd("company", text, check) === null) return null;
  for (let round = 0; round < 2; round += 1) {
    const claim = await claimProfilePass(companyId, key, Date.now());
    if (claim.state === "done") return claim.text;
    if (claim.state !== "claimed") return null;
    const confirming = claim.confirming && check.length > 0;
    let pass: PassResult = { pieces: null, costUsd: null, basis: "reported_usage" }, failure: string | null = null;
    try { pass = await modelPass({ writer: "company", text, requestId: PROFILE_RUN, ...(confirming ? { check } : {}) }); }
    catch (error) { failure = error instanceof Error ? error.name : "error"; }
    const endedAtMs = Date.now(), endedAtIso = new Date(endedAtMs).toISOString();
    const verdict = passVerdict(text, pass, failure, distrust, confirming);
    if (verdict.state === "failed") {
      const ended = await endPass(ref, claim.token, { status: "failed", endedAtMs, endedAtIso, lastError: verdict.reason });
      if (ended && verdict.reason === UNCONFIRMED_EMPTY_ANSWER) continue;
      return null;
    }
    return await endPass(ref, claim.token, { status: "done", text: verdict.text, endedAtMs, endedAtIso, lastError: null })
      ? verdict.text : null;
  }
  return null;
}

/**
 * One past-work line at the company's save, read exactly as `text` (the line with the company's own name as "the
 * company", `profileTextForNameCheck`): `clear` when the pass took nothing out of it, `named` when it took a name out
 * (the save is refused), `unchecked` when no pass answered in time, none could start, or the company's day is used up
 * (the line is saved and shown to nobody). Never throws.
 */
export async function screenCompanyProfileLine(companyId: string, text: string, waitMs = PROFILE_SCREENING_WAIT_MS):
  Promise<"clear" | "named" | "unchecked"> {
  if (!needsScreening(text)) return "clear";
  if (!db || !COMPANY_ID.test(companyId)) return "unchecked";
  const key = companyProfileLineKey(text);
  const flightKey = `profile:${companyId}:${key}`;
  let work = inFlight.get(flightKey);
  if (!work) {
    work = runProfileOnce(companyId, key, text).catch(error => {
      logger.warn({ err: error }, "The model pass over a company's past-work line could not run; the line is not shown");
      return null;
    }).finally(() => inFlight.delete(flightKey));
    inFlight.set(flightKey, work);
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), waitMs); });
  const result = await Promise.race([work, late]).finally(() => clearTimeout(timer));
  return result === null ? "unchecked" : result === text ? "clear" : "named";
}

/* ------------------------------------------------------------------- a site's words, as a company reads them */

const NO_IDENTITY: KnownSiteIdentity = { names: [], addresses: [], contacts: [] };

/** The deterministic pass over a site's own words for a company: its known identity, then name-shaped text. */
export function siteWordsDeterministic(text: string, known: KnownSiteIdentity): string {
  // What the record holds of the site and every contact-shaped piece (`removeIdentifyingDetails`), made on the folded
  // form; the words kept read as the site wrote them (`asWritten`). A name the record does not hold is the model pass's
  // to judge, in every language (owner, 2026-11-27): the name-shape pass (`removeNamesNotHeld`) took out every
  // capitalised word inside a sentence, which left a German sentence, whose nouns are all capitalised, as "[removed]".
  // Then each secret's span (a card or bank number, an access code or password), never the whole job (`removeSecretSpans`).
  // The spans go first too, so a secret's digits are never half taken out as a phone number.
  const spans = removeSecretSpans(text);
  return removeSecretSpans(asWritten(spans, removeIdentifyingDetails(spans, known)));
}

/** Words as the other side may read them: shown, not ready yet (`checkFailed`, F-10), or held at a limit (`ScreeningLimit`). */
export type ReadState = ScreeningState;

/**
 * A site's own words as a deployment company reads them (2026-11-24): the deterministic pass, the model pass over what
 * it leaves, and the deterministic pass again. Not shown while the model pass has not succeeded for this exact text
 * (`pending`, or `limit` when a limit holds it), nor when the site's identity cannot be read: never words that might
 * name it. Nothing left once the details are out reads as shown and empty. The text the model pass still needs is
 * recorded in `screenings.missing`, for the caller to screen.
 */
export function siteWordsStateForCompany(text: string, known: KnownSiteIdentity | null, screenings: Screenings): ReadState {
  if (!known) return { state: "pending" };
  const input = siteWordsDeterministic(text, known).trim();
  if (!input) return { state: "shown", text: "" };
  const screened = screenings.stateOf("site", input, "site");
  // The site's paragraphs come back in what is shown only: the passes read, and are stored under, the text with each blank
  // line as one space, as before (`withParagraphBreaks`; the describe box's probes, 2026-11-30).
  return screened.state === "shown" ? { state: "shown", text: withParagraphBreaks(text, siteWordsDeterministic(screened.text, known).trim()) }
    : screened;
}

/** `siteWordsStateForCompany`'s words, or "" while they are not shown. */
export function siteWordsForCompany(text: string, known: KnownSiteIdentity | null, screenings: Screenings): string {
  const read = siteWordsStateForCompany(text, known, screenings);
  return read.state === "shown" ? read.text : "";
}

/**
 * The site's reply to a company's question as that company reads it, and as the site's own page shows it: the stored
 * reply (through the deterministic pass with the site's identity when the site sent it, `answerCompanyQuestion`),
 * through the model pass, then the deterministic pass again, with the site's identity when it can be read.
 */
export function siteReplyStateForCompany(stored: string, known: KnownSiteIdentity | null, screenings: Screenings): ReadState {
  const screened = screenings.stateOf("site", stored, "site");
  if (screened.state !== "shown") return screened;
  const text = siteWordsDeterministic(screened.text, known ?? NO_IDENTITY).trim();
  return text ? { state: "shown", text } : { state: "pending" };
}

/** `siteReplyStateForCompany`'s words, or null while they are not shown. */
export function siteReplyForCompany(stored: string, known: KnownSiteIdentity | null, screenings: Screenings): string | null {
  const read = siteReplyStateForCompany(stored, known, screenings);
  return read.state === "shown" ? read.text : null;
}

export function resetFreeTextScreeningForTests() {
  inFlight.clear();
  capLogged = new Set();
  redactorOverride = null;
}
