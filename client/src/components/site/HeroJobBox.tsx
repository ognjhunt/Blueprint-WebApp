import type { AdStarters } from "@/lib/adLanding";
import { checkDestination } from "@/lib/campaignTags";
import { measure } from "@/lib/visitMetrics";
import { useEffect, useId, useMemo, useRef, useState, type MutableRefObject } from "react";
import { useLocation } from "wouter";
import { LineIcon, TaskIcon, type TaskIconKey } from "@/components/site/BenchArt";
import { ADD_VIDEO, JOB_CHECK_VIDEO_ACCEPT, JOB_CHECK_VIDEO_MAX_SECONDS, JOB_CHECK_VIDEO_STATEMENT, VIDEO_TOO_LONG, jobCheckVideoProblem } from "@/lib/jobCheckVideo";
import { VideoAttachment } from "./VideoAttachment";
import { videoSeconds } from "@/lib/videoSeconds";
import { afterIdle } from "@/lib/afterIdle";
import { FIND_JOBS_PATH, HERO_BOX_CONTINUE, HERO_BOX_LABEL, HERO_EMPTY_PRESS_PHONE, HERO_EMPTY_PRESS_TAB, HERO_EXAMPLE_SHORT_TITLES, HERO_TAB_ADDED, HERO_TAB_HINT, HERO_TAB_HINT_KEY, HERO_TAB_HINT_PRESS, JOB_CHECK_NEEDS_WORDS, HOME_US_ONLY, I_DEPLOY_ROBOTS, POST_PATH } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE, parcelStarter, isUntouchedExample, TYPED_STARTERS, fullerTypedExample, acceptedTabStarter } from "@/lib/jobExamples";
import { JobCheckNotice } from "./JobCheckNotice";
import { homeJobCheck } from "@/lib/jobLink";
import { warmCsrfToken } from "@/lib/csrf";
import { enoughToCheck } from "@/lib/jobAdvice";
import { JOB_DESCRIPTION_MAX_LENGTH, jobDescriptionTooLong } from "@/lib/jobDescriptionLimit";
import { useTypingPlaceholder } from "@/lib/useTypingPlaceholder";
import { useTypedBeforeReady } from "@/lib/useTypedBeforeReady";
import { currentArrivalSource, withArrivalTags } from "@/lib/arrivalSource";

/** The sentences the box's placeholder types out, in order: twelve, each hero example's starter alternating with one more real job (owner, 2026-12-11). */
const TYPED_SENTENCES = TYPED_STARTERS;
/**
 * The same twelve, each with what its site wants to improve (owner, 2026-12-17: "just add the second sentence in genreal for
 * the placeholders"): same order, so switching between the lists never changes which example is on show.
 */
const FULLER_SENTENCES: readonly string[] = TYPED_STARTERS.map(fullerTypedExample);

/**
 * Where the placeholder types the fuller example (2026-12-17): where the box is tall enough to hold the longest of them and
 * a free line for the Tab hint. It must match the `@media (min-width: 581px)` block that raises `.hero-box textarea`'s
 * min-height in bare-public.css (client/tests/components/HeroJobBoxHeights.test.ts fails if they drift). At 580 px and
 * under (phones, and the short windows the 84 px rules are for) the box keeps its height and the placeholder its short
 * sentence, so "Check my job" does not move down.
 */
export const HERO_FULLER_PLACEHOLDER_MEDIA = "(min-width: 581px)";

/** Each example's drawn task (Bench's starters, 2026-12-11), by the example's key. */
const STARTER_ICONS: Record<string, TaskIconKey> = {
  pick: "pick-shelves", pack: "pack-orders", fold: "fold-towels", palletize: "stack-cases", portion: "portion-food", totes: "move-totes", sort: "sort-items",
};

/**
 * Where the Tab hint shows (owner, 2026-12-17): a device with a keyboard likely (hover and a fine pointer), at a size where
 * no example in the placeholder runs into it (measured 2026-12-17, each of the twelve, fresh load per width). From 581 px
 * the box keeps a free line under the longest fuller example for it. At 580 px and under, with the short sentences, every
 * one ends at least 22 px above it from 389 px wide; narrower, the longest takes a third line. In a window at most 700 px
 * high the box is shorter (84 px), and the hint is clear of every example only from 470 px wide. On a phone there is none.
 */
export const HERO_TAB_HINT_MEDIA = "(hover: hover) and (pointer: fine) and (min-width: 470px), (hover: hover) and (pointer: fine) and (min-width: 389px) and (min-height: 701px)";

/** Whether a media query matches, kept up to date; false where `matchMedia` is missing (and in the prerendered page). */
function useMedia(media: string) {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(media);
    if (!query) return;
    setMatches(query.matches);
    const heard = () => setMatches(query.matches);
    query.addEventListener?.("change", heard);
    return () => query.removeEventListener?.("change", heard);
  }, [media]);
  return matches;
}

type ExampleFill = "tab" | "button" | null;

/** Use the browser's undo history where available. The native setter and input event also work without insertText. */
function fillExample(box: HTMLTextAreaElement, words: string, source: NonNullable<ExampleFill>, filling: MutableRefObject<ExampleFill>) {
  box.focus();
  box.select();
  filling.current = source;
  try {
    const inserted = document.activeElement === box && typeof document.execCommand === "function" && document.execCommand("insertText", false, words);
    if (!inserted || box.value !== words) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, words);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
  } finally { filling.current = null; }
  box.setSelectionRange(words.length, words.length);
}

// Lead with tasks where the mix of items or how they sit changes between repetitions.
const campaignExamples = [...JOB_EXAMPLES].sort((a, b) => Number(a.key === "palletize") - Number(b.key === "palletize"));
/**
 * The six example buttons (Bench's starters): a 3x2 grid, each with its drawn task. A press fills the box with the starter
 * and what that site wants to improve (`fullerTypedExample`, owner, 2026-12-17: "make the example buttons add the second
 * sentence too"), the same words Tab takes, and puts the cursor at its end.
 */
function HeroExamples({ textareaId, filling, starters }: { starters: AdStarters | typeof JOB_EXAMPLES; textareaId: string; filling: MutableRefObject<ExampleFill> }) {
  function fill(words: string) {
    const box = document.getElementById(textareaId);
    if (box instanceof HTMLTextAreaElement) fillExample(box, words, "button", filling);
  }
  return <div className="hero-examples" role="group" aria-label={JOB_EXAMPLES_TITLE}>
    <ul>
      {starters.map(example => <li key={example.key}>
        <button type="button" data-measure-target="example" className="hero-starter" onClick={() => fill(fullerTypedExample(example.starter))} title={example.title}>
          {STARTER_ICONS[example.key] && <TaskIcon kind={STARTER_ICONS[example.key]} className="bench-task hero-starter-icon" />}
          <span className="hero-example-title">{example === parcelStarter ? example.title : HERO_EXAMPLE_SHORT_TITLES[example.key] ?? example.title}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}

/**
 * The home hero's description box (2026-12-10): the first field of /post, in the hero. Continue goes to /post with the words
 * in the browser's history state (`jobFromHandoff`, read by the start form, which puts them in its box through the same path
 * as a link's words and keeps them in the saved draft); they are never in the URL. A press with an empty box (or only
 * spaces) stays here (owner, 2026-12-17, "Build all three"): the cursor goes to the box and one line under it says what to
 * do, heard once by a screen reader, until the box holds words. The button is never held; the header's "Post a job" still
 * opens the form as it is. The address keeps the page's `ref` and `utm_*` tags, as a press on a link would. The placeholder
 * types itself out, sentence after sentence, and is written on the element by `useTypingPlaceholder` (the textarea is given none from React); it does not
 * follow the example clip beside the hero (owner, 2026-12-11). `onTypingChange` hears whether the box has focus or holds
 * words, so the page can hold the example card still while the visitor types (site audit, 2026-12-17).
 *
 * Where the box has room the placeholder types each example with what its site wants to improve (`FULLER_SENTENCES`); on a
 * phone it types the short sentence. Tab in the empty box takes the example the placeholder shows as the visitor's own
 * words, without "e.g. ", always with what that site wants to improve (`fullerTypedExample`, which leaves a fuller text as
 * it is), the cursor at the end (owner, 2026-12-17). It goes in as typing where
 * the browser allows (`execCommand`), so Ctrl/Cmd+Z empties the box again. Once the box holds words, Tab moves on as
 * always, and Shift+Tab is never taken, so the box is no trap. While the box is focused and empty, on a device with a
 * keyboard, a quiet hint at its bottom right says so.
 *
 * "Add video" (owner, 2026-12-20) sits inside the box at its bottom left, as the Tab hint sits at its bottom right (owner,
 * 2026-12-21; it was first in the button row, where it looked wrong and crowded the two buttons). The box keeps one line
 * at its bottom clear for the two of them (bare-public.css). It is optional, and nothing leaves the device until the press
 * on "Check my job". Choosing a file checks its kind, size and length here, names it, and says what adding it confirms
 * (`JOB_CHECK_VIDEO_STATEMENT`); the file then rides to /post with the press, held in the page (`homeJobCheck`). Tab goes
 * from the box to it and then on to the examples, and the box still needs words.
 */
export function HeroJobBox({ onTypingChange, paid, starters }: { paid?: boolean; starters?: AdStarters; onTypingChange?: (typing: boolean) => void } = {}) {
  const id = useId().replace(/:/g, "");
  const boxId = `hero-job-${id}`;
  const typed = useRef(false);
  const [text, setText] = useState("");
  const [, navigate] = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);
  useTypedBeforeReady(box, setText);
  const [focused, setFocused] = useState(false);
  // What the press will need (/post's code and the contact screen), fetched when the box is first focused, so the press
  // does not wait for it. The security token is read on that focus already (`csrfWarmUp`). A failure is left to the press.
  const gotReady = useRef(false);
  function getReady() {
    if (gotReady.current) return;
    gotReady.current = true;
    void import("@/pages/PostJob").catch(() => undefined);
    void import("@/lib/contactRedaction").catch(() => undefined);
  }
  // On a phone the box is often tapped before the page's scripts run, and that focus is never heard: seen here instead.
  useEffect(() => {
    if (document.activeElement !== box.current && !box.current?.value) return;
    warmCsrfToken();
    getReady();
  }, []);
  const typing = focused || text.length > 0;
  const heard = useRef(onTypingChange);
  heard.current = onTypingChange;
  useEffect(() => { heard.current?.(typing); }, [typing]);
  const roomy = useMedia(HERO_FULLER_PLACEHOLDER_MEDIA);
  const lead = starters?.[0]?.starter;
  const sentences = useMemo(() => lead ? [roomy ? fullerTypedExample(lead) : lead]
    : roomy ? FULLER_SENTENCES : TYPED_SENTENCES, [roomy, lead]);
  const shownSentence = useTypingPlaceholder(box, sentences, text.length > 0);
  const hintMedia = useMedia(HERO_TAB_HINT_MEDIA);
  const hint = hintMedia && focused && text.length === 0;
  const hintId = `${boxId}-tab`;
  // Heard once by a screen reader after Tab fills the box; any other change to the words clears it.
  const [added, setAdded] = useState(false);
  const filling = useRef<ExampleFill>(null);
  // Keep only the visitor's last text while they try one or more examples. Never put it in storage or the handoff.
  const fromExample = useRef<ExampleFill>(null);
  const [replaced, setReplaced] = useState<string | null>(null);
  function restoreText() {
    if (replaced === null) return;
    setText(replaced);
    setReplaced(null);
    fromExample.current = null;
    box.current?.focus();
  }
  // Set by a press with an empty box, or with too few letters to check; cleared once the box holds enough, so it shows only
  // after a press.
  const [emptyPress, setEmptyPress] = useState<false | "empty" | "short">(false);
  const emptyId = `${boxId}-empty`;
  // A video to send with the check, once chosen and found to be one the box takes; or what to do about one it cannot.
  const [video, setVideo] = useState<File | null>(null);
  const [videoProblem, setVideoProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const chosen = useRef(0);
  const videoNoteId = `${boxId}-video`;
  async function chooseVideo(file: File | undefined) {
    if (!file) return;
    const mine = ++chosen.current;
    const problem = jobCheckVideoProblem(file);
    setVideo(problem ? null : file);
    setVideoProblem(problem ?? "");
    if (problem) return;
    // Length needs the file opened; a browser that cannot open it leaves that to the server.
    const seconds = await videoSeconds(file);
    if (mine !== chosen.current) return;
    if (seconds === null || seconds <= JOB_CHECK_VIDEO_MAX_SECONDS) {
      measure("video_selected");
      return;
    }
    setVideo(null);
    setVideoProblem(VIDEO_TOO_LONG);
  }
  function removeVideo() {
    chosen.current += 1;
    setVideo(null);
    setVideoProblem("");
  }
  // Offered from the first draw, so nothing moves for a visitor who can use it. Once the page is idle the server is asked
  // whether a video can be read right now; only a plain no takes the button (and any chosen video) away.
  const [videoOffered, setVideoOffered] = useState(true);
  useEffect(() => afterIdle(() => {
    if (typeof fetch !== "function") return;
    fetch("/api/public/job-check-video").then(response => response.ok ? response.json() : null)
      .then(answer => { if (answer?.available === false) { setVideoOffered(false); removeVideo(); } })
      .catch(() => undefined);
  }), []);
  function onChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value;
    const undo = replaced !== null && (event.nativeEvent as InputEvent).inputType === "historyUndo";
    const wasExample = fromExample.current;
    if (filling.current === "button" && !wasExample && text.trim()) setReplaced(text);
    // Native undo can step back through several examples before reaching the original text.
    fromExample.current = filling.current ?? (undo && next !== replaced && isUntouchedExample(next) ? "button" : null);
    if (!fromExample.current) setReplaced(null);
    if (!undo && !filling.current && next.trim()) {
      if (wasExample || isUntouchedExample(text)) measure("example_edited");
      if (!typed.current) {
        typed.current = true;
        measure("job_typing");
      }
    }
    setText(next);
    if (filling.current !== "tab") setAdded(false);
    if (emptyPress === "short" ? enoughToCheck(next) : next.trim()) setEmptyPress(false);
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return;
    const el = event.currentTarget;
    if (el.value.length > 0) return;
    const shown = shownSentence();
    if (!shown) return;
    const sentence = fullerTypedExample(shown);
    event.preventDefault();
    fillExample(el, sentence, "tab", filling);
    setAdded(true);
  }
  // The box starts at its own height (2 rows on a phone, more on a desktop, by CSS) and grows with the words, up to six rows.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const style = getComputedStyle(el);
    const edge = el.offsetHeight - el.clientHeight;
    const line = parseFloat(style.lineHeight) || 22;
    const cap = Math.round(line * 6 + (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0) + edge);
    el.style.height = `${Math.min(el.scrollHeight + edge, cap)}px`;
  }, [text, video]);
  const overLimit = text.trim().length > JOB_DESCRIPTION_MAX_LENGTH;
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (overLimit) { measure("validation_failed"); return box.current?.focus(); }
    const words = text.trim();
    if (!enoughToCheck(words)) {
      measure("validation_failed");
      setEmptyPress(words ? "short" : "empty");
      box.current?.focus();
      return;
    }
    measure("check_clicked");
    const tabStarter = fromExample.current === "tab" ? acceptedTabStarter(words) : undefined;
    if (tabStarter || isUntouchedExample(words)) measure("example_preview");
    const tagged = withArrivalTags(POST_PATH, window.location.origin, currentArrivalSource(false));
    const url = new URL(tagged, window.location.origin);
    const to = checkDestination(url);
    navigate(to, { state: homeJobCheck(words, video ?? undefined, tabStarter) });
  }
  const described = `${emptyPress ? `${emptyId} ` : ""}${hint ? `${hintId} ` : ""}${paid ? "home-summary" : "home-free"} home-us`;
  return (
    <form className="hero-box" onSubmit={submit}>
      <div className="hero-box-describe">
        <label htmlFor={boxId}>{paid ? "What do you do by hand, how often, and what gets in the way?" : HERO_BOX_LABEL}</label>
      </div>
      <div className={video ? "hero-box-field has-video" : "hero-box-field"}>
        <textarea id={boxId} ref={box} rows={2} value={text} aria-errormessage={overLimit ? boxId + "-error" : undefined}
          onChange={onChange}
          onFocus={() => { setFocused(true); getReady(); }} onBlur={() => { setFocused(false); setAdded(false); }} onKeyDown={onKeyDown}
          aria-describedby={described} aria-invalid={overLimit || !!emptyPress || undefined} />
        {/* Inside the box, at its bottom left, as the Tab hint is at its bottom right (owner, 2026-12-21). The box keeps
            that line clear as padding, so words never run under it. */}
        {videoOffered && <>
          <input ref={picker} type="file" hidden tabIndex={-1} accept={JOB_CHECK_VIDEO_ACCEPT} aria-label="Choose a video"
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void chooseVideo(file); }} />
          {video ? <VideoAttachment key={chosen.current} file={video} noteId={videoNoteId} onRemove={removeVideo} /> :
            <button type="button" data-measure-target="add_video" className="hero-box-video" onClick={() => picker.current?.click()}>
              <LineIcon name="clip" />{ADD_VIDEO}
            </button>}
        </>}
        {replaced && <button className="hero-box-restore" type="button" onClick={restoreText}>Restore my text</button>}
        {hint && <span className="hero-box-tab-hint" id={hintId}>
          <span className="sr-only">{HERO_TAB_HINT_PRESS} </span><kbd>{HERO_TAB_HINT_KEY}</kbd> {HERO_TAB_HINT}
        </span>}
        <p className="sr-only" role="status">{added ? HERO_TAB_ADDED : ""}</p>
      </div>
      {emptyPress && <p className="hero-box-empty" id={emptyId} role="alert">{emptyPress === "short" ? JOB_CHECK_NEEDS_WORDS : hintMedia ? HERO_EMPTY_PRESS_TAB : HERO_EMPTY_PRESS_PHONE}</p>}
      {overLimit && <p className="bare-field-error" role="alert" id={boxId + "-error"}>{jobDescriptionTooLong(text.trim().length)}</p>}
      <HeroExamples starters={starters ?? (paid ? campaignExamples : JOB_EXAMPLES)} textareaId={boxId} filling={filling} />
      <div className="hero-box-row">
        <button type="submit" data-measure-target="check_job" className="pp-button" aria-describedby="home-check">{HERO_BOX_CONTINUE}</button>
        {!paid && <a className="pp-button pp-button-quiet hero-box-link" href={FIND_JOBS_PATH}>{I_DEPLOY_ROBOTS}</a>}
      </div>
      {video && <p className="hero-box-video-note" id={videoNoteId}>Video added: {video.name}. {JOB_CHECK_VIDEO_STATEMENT}</p>}
      {videoProblem && <p className="hero-box-video-error" role="alert">{videoProblem}</p>}
      <p className="pp-note hero-free"><span id="home-check"><JobCheckNotice /></span>{" "}<span id="home-us">{HOME_US_ONLY}.</span></p>
    </form>
  );
}
