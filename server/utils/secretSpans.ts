import { REMOVED } from "../../client/src/lib/contactRedaction";

/**
 * Secrets in a site's own words, taken out span by span where a company reads them (stress test, 2026-12-08): a payment card
 * number (13 to 19 digits that pass the Luhn check), an IBAN (its mod-97 check passes), and the value after a label for an
 * access code or a password ("door code 4512", "lockbox code is 4512", "wifi password is Pelican-88", "wifi pw Pelican88"). Only the span goes, as "[removed]"; the job is
 * never held for it. "code" alone (barcode, QR code, error code) is no label, and an ordinary number (a weight, a rate, a
 * SKU, a count) is not a card because it does not pass the check.
 */

const CODE_LABEL = /(?<![\p{L}\p{N}])((?:door|gate|alarm|entry|access|lock\s?box|key\s?box|lock|garage|keypad|security|building|safe)\s*(?:code|pin|passcode|combination)(?![\p{L}])\s*)((?:[:=]\s*|\bis\b\s*|\bare\b\s*|-\s*)?)#?([\p{L}\p{N}*#-]+)/giu;
// "pw" and "pass" are a password's label only after the network or account they open ("PW 4512 valves", "each pass").
const PASSWORD_LABEL = /(?<![\p{L}\p{N}])((?:pass(?:word|code|phrase)s?|(?:wi-?fi|wlan|network|guest|login)\s+(?:pw|pwd|pass)|pwd)(?![\p{L}])\s*)((?:[:=]\s*|\bis\b\s*|\bare\b\s*|-\s*)?)([\p{L}\p{N}*#!@$%^&_-]+)/giu;
const NOT_A_SECRET_WORD = new Set(["the", "a", "an", "to", "and", "or", "so", "at", "in", "on", "for", "will", "must", "can", "may", "is", "are", "was",
  "has", "have", "of", "that", "which", "who", "when", "if", "it", "we", "you", "they", "changes", "change", "needed", "required", "reader", "panel",
  "keypad", "system", "ask", "call", "see", "check", "none", "unknown", "tbd", "varies", "different", "manager", "protected", "reset", "expires"]);

function luhn(digits: string): boolean {
  let sum = 0;
  for (let k = 0; k < digits.length; k += 1) {
    let digit = Number(digits[digits.length - 1 - k]);
    if (k % 2 === 1) { digit *= 2; if (digit > 9) digit -= 9; }
    sum += digit;
  }
  return sum % 10 === 0;
}

function ibanValid(compact: string): boolean {
  if (compact.length < 15 || compact.length > 34) return false;
  let remainder = 0;
  for (const ch of compact.slice(4) + compact.slice(0, 4))
    remainder = Number(String(remainder) + (/\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55))) % 97;
  return remainder === 1;
}

/** The text with each secret's span replaced by "[removed]"; the same text when it holds none. */
export function removeSecretSpans(text: string): string {
  // An IBAN first (its digits could also pass as a card): the longest run of words from its start whose mod-97 check passes.
  let out = text.replace(/(?<![\p{L}\p{N}])[A-Za-z]{2}\d{2}(?:[ -]?[A-Za-z0-9]){11,34}(?![\p{L}\p{N}])/gu, match => {
    for (let end = match.length; end >= 15; end -= 1) {
      if (end < match.length && !/[ -]/.test(match[end])) continue;
      if (ibanValid(match.slice(0, end).replace(/[ -]/g, "").toUpperCase())) return REMOVED + match.slice(end);
    }
    return match;
  });
  out = out.replace(/(?<![\p{N}])\d(?:[ -]?\d){12,18}(?![\p{N}])/gu, match => {
    const digits = match.replace(/\D/g, "");
    return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? REMOVED : match;
  });
  // A code label needs a value: a figure in it, or any word after ":" or "is". A password label: after ":" or "is" any word,
  // or else a word with a figure or a symbol in it ("wifi password Pelican88"); never "password manager".
  out = out.replace(CODE_LABEL, (whole, label: string, glue: string, value: string) => {
    if (value === REMOVED.slice(1, -1) || /^\[/.test(value)) return whole;
    return /\d/.test(value) || (glue && !NOT_A_SECRET_WORD.has(value.toLowerCase())) ? `${label}${glue}${REMOVED}` : whole;
  });
  out = out.replace(PASSWORD_LABEL, (whole, label: string, glue: string, value: string) => {
    if (NOT_A_SECRET_WORD.has(value.toLowerCase()) && !/\d/.test(value)) return whole;
    return glue || /[\d*#!@$%^&_-]/.test(value) ? `${label}${glue}${REMOVED}` : whole;
  });
  return out;
}
