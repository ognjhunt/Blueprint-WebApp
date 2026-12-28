/**
 * A link that carries a job's description (owner, 2026-12-05): `/post?job=<words>` (and the older `/contact/site-operator?job=`) opens the start
 * form with the words in the description box, so a site that was sent its job in words does not retype them. The words
 * are only put in the box: nothing is posted until the person presses the button themselves.
 */
import { JOB_DESCRIPTION_MAX_LENGTH } from "./jobDescriptionLimit";
import { JOB_EXAMPLES, type TabStarter } from "./jobExamples";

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
// holds nothing of it beyond that there was one (`bpVideo`), so a reload or a shared link never sends one.
// Neither is used up by being looked at: the press when its words are checked or are in the box for the person to go on
// with (`takeHomeCheck`), the video when it is sent (`takeHomeVideo`) or let go (`dropHomeVideo`).
let pendingCheck: { id: string; words: string; video?: File; tabStarter?: TabStarter } | undefined;
let handedVideo: File | undefined;
export function homeJobCheck(words: string, video?: File, tabStarter?: TabStarter) {
  pendingCheck = { id: crypto.randomUUID(), words, video, tabStarter };
  handedVideo = undefined;
  return { [HERO_HANDOFF_KEY]: words, bpReview: pendingCheck.id, ...(video ? { bpVideo: true } : {}) };
}

const historyState = () => window.history.state as Record<string, unknown> | null;
function forget(key: "bpReview" | "bpVideo") {
  if (!historyState() || !(key in historyState()!)) return;
  const { [key]: _used, ...rest } = historyState()!;
  window.history.replaceState(rest, "");
}

/** This page's own unused press, while this history entry is still its own. */
function ownPress() {
  return pendingCheck && historyState()?.bpReview === pendingCheck.id && jobFromHandoff() === pendingCheck.words ? pendingCheck : undefined;
}

/** The words of this page's press, not used yet. */
export function homeCheck() {
  return ownPress()?.words;
}

/** This press accepted a rotating starter unchanged. No link, saved draft or reload can supply this marker. */
export function homeTabStarter() {
  return ownPress()?.tabStarter;
}

/** The words of a press not used yet, a reload included: the page's memory of it may be gone, history's is not. */
export function unusedHomeWords() {
  return historyState()?.bpReview ? jobFromHandoff() : null;
}

/** Use the press up. Its video, if any, is then held until it is sent. */
export function takeHomeCheck() {
  const mine = ownPress();
  pendingCheck = undefined;
  if (mine) handedVideo = mine.video;
  forget("bpReview");
  return mine?.words;
}

/** The video waiting to be sent, if any. */
export function heldHomeVideo() {
  return handedVideo ?? ownPress()?.video;
}

/** A video was added with these words and the page no longer has the file (a reload). */
export function homeVideoLost() {
  return historyState()?.bpVideo === true && !heldHomeVideo();
}

/** The video that came with the check just taken, once; none when that check was not this page's own press. */
export function takeHomeVideo() {
  const video = handedVideo;
  handedVideo = undefined;
  if (video) forget("bpVideo");
  return video;
}

/** Let a video still waiting go, without using up the press it came with. It never left the device. */
export function dropHomeVideo() {
  handedVideo = undefined;
  if (pendingCheck) pendingCheck.video = undefined;
  forget("bpVideo");
}
