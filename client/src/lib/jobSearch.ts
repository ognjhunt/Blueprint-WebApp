/**
 * Find jobs "Search jobs": each typed term must match the START of a word in the job's listing text, case-insensitively
 * ("cap" finds "capsule", "balt" finds "Baltimore", "x" does not find "box"). Anything that is not a letter or a digit
 * breaks a word, so "pick-and-place" holds the words "pick", "and" and "place" and "10" finds "10 grams". Every typed
 * term must match (AND). A term is itself cut at punctuation, so "pick-and" is two terms.
 */
const NOT_WORD = /[^\p{L}\p{N}]+/u;

/** The lower-cased words of a text; accents are kept as typed. */
export function searchWords(text: string): string[] {
  return text.toLowerCase().split(NOT_WORD).filter(Boolean);
}

/** The terms a search box holds: its words, none empty. */
export function searchTerms(typed: string): string[] {
  return searchWords(typed);
}

/** Whether every term starts some word of the listing. No terms match everything. */
export function listingMatchesTerms(listing: string, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;
  const words = searchWords(listing);
  return terms.every(term => words.some(word => word.startsWith(term)));
}
