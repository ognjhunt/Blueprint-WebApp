/**
 * A link that carries a job's description (owner, 2026-12-05): `/post?job=<words>` (and the older `/contact/site-operator?job=`) opens the start
 * form with the words in the description box, so a site that was sent its job in words does not retype them. The words
 * are only put in the box: nothing is posted until the person presses the button themselves.
 */
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import { JOB_EXAMPLES } from "./jobExamples";

/** The words a link's query carries in `job`, trimmed; null when it carries none, or more than a description may hold. */
export function jobFromLink(search: string): string | null {
  const words = (new URLSearchParams(search).get("job") ?? "").trim();
  return words && words.length <= JOB_DESCRIPTION_MAX_LENGTH ? words : null;
}

/** The example a link names in `example` (its hints go under the box); null for none or a key we do not know. */
export function exampleFromLink(search: string): string | null {
  const key = new URLSearchParams(search).get("example");
  return JOB_EXAMPLES.some(example => example.key === key) ? key : null;
}

/** The key under which the home page's job box hands its words to /post in the browser's history state (never the URL). */
export const HERO_HANDOFF_KEY = "bpJob";

/** The words the home page's job box handed over with the navigation, trimmed; null when none or more than a description may hold. */
export function jobFromHandoff(): string | null {
  if (typeof window === "undefined") return null;
  const value = (window.history.state as Record<string, unknown> | null)?.[HERO_HANDOFF_KEY];
  const words = typeof value === "string" ? value.trim() : "";
  return words && words.length <= JOB_DESCRIPTION_MAX_LENGTH ? words : null;
}

/** The early handoff strips tracking tags and the task from the address before fonts are requested. */
export function suggestionSearch(): string {
  const held = window.history.state?.bpSuggestion;
  return window.location.search || (typeof held === "string" ? held : "");
}

// One press on the home form starts one check. Only the text can be recovered
// from history. Refreshing a page or opening a shared link never starts a call.
// A video chosen in the home box (owner, 2026-12-20) rides with that one press. It is held in the page only: history
// holds nothing of it, so a reload or a shared link never sends one.
let pendingCheck: { id: string; words: string; video?: File } | undefined;
let handedVideo: File | undefined;
export function homeJobCheck(words: string, video?: File) {
  pendingCheck = { id: crypto.randomUUID(), words, video };
  handedVideo = undefined;
  return { [HERO_HANDOFF_KEY]: words, bpReview: pendingCheck.id };
}

export function takeHomeCheck() {
  const pending = pendingCheck;
  pendingCheck = undefined;
  const mine = pending && window.history.state?.bpReview === pending.id && jobFromHandoff() === pending.words ? pending : undefined;
  handedVideo = mine?.video;
  return mine?.words;
}

/** The video that came with the check just taken, once; none when that check was not this page's own press. */
export function takeHomeVideo() {
  const video = handedVideo;
  handedVideo = undefined;
  return video;
}
