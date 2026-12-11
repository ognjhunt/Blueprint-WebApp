import { PRIVACY_URL, TERMS_URL } from "@/lib/legalAcceptance";

/** `line` split at the first `word`: the text before it and the text after it, or null when the word is not there. */
function splitAt(line: string, word: string): [string, string] | null {
  const at = line.indexOf(word);
  return at < 0 ? null : [line.slice(0, at), line.slice(at + word.length)];
}

/**
 * A recorded consent sentence as the site reads it where it presses: word for word, with "Terms" and "Privacy Policy"
 * linked to our Terms and Privacy Policy (opened in a new tab). The start form's line and the line above "Agree and
 * continue" at "Add a video" both use it (stress test 2026-11-30, STMT-2). The text is never changed: a sentence that
 * names neither word is shown as it is.
 */
export function ConsentWithLinks({ line }: { line: string }) {
  const terms = splitAt(line, "Terms");
  const privacy = terms && splitAt(terms[1], "Privacy Policy");
  if (!terms || !privacy) return <>{line}</>;
  const [before] = terms;
  const [middle, after] = privacy;
  // The two links and the words between them keep to one line (Bench's `agreementLinks`, 2026-12-11); the text is unchanged.
  return <>{before}<span className="bench-agreement-links"><a href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a>{middle}<a href={PRIVACY_URL} target="_blank" rel="noreferrer">Privacy Policy</a></span>{after}</>;
}
