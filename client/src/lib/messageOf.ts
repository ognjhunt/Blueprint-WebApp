/**
 * The sentence a person reads when a press fails: the one the form threw (the server's refusal, or its own), else the
 * written fallback. Only a plain `Error` carries such a sentence: a lost connection (`TypeError`), an unreadable reply
 * (`SyntaxError`), a time-out or a failed security check carry the browser's words, which are never shown.
 */
export function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof Error && Object.getPrototypeOf(cause) === Error.prototype && cause.message ? cause.message : fallback;
}
