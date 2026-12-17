import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "wouter";
import { TaskIcon, type TaskIconKey } from "@/components/site/BenchArt";
import { FIND_JOBS_PATH, FREE_FOR_BOTH, HERO_BOX_CONTINUE, HERO_BOX_LABEL, HERO_EXAMPLE_SHORT_TITLES, HOME_US_ONLY, I_DEPLOY_ROBOTS, POST_PATH } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE, TYPED_STARTERS } from "@/lib/jobExamples";
import { ADVICE_NOTICE } from "@/lib/jobAdvice";
import { homeJobCheck } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { useTypingPlaceholder } from "@/lib/useTypingPlaceholder";
import { currentArrivalSource, withArrivalTags } from "@/lib/arrivalSource";

/** The sentences the box's placeholder types out, in order: twelve, each hero example's starter alternating with one more real job (owner, 2026-12-11). */
const TYPED_SENTENCES = TYPED_STARTERS;

/** Each example's drawn task (Bench's starters, 2026-12-11), by the example's key. */
const STARTER_ICONS: Record<string, TaskIconKey> = {
  pack: "pack-orders", fold: "fold-towels", palletize: "stack-cases", portion: "portion-food", totes: "move-totes", sort: "sort-items",
};

/** The six example buttons (Bench's starters): a 3x2 grid, each with its drawn task. A press fills the box and puts the cursor at its end. */
function HeroExamples({ textareaId }: { textareaId: string }) {
  function fill(words: string) {
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    // React tracks the value it last set; the native setter and an input event make it see this as typed text.
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
    box.setSelectionRange(words.length, words.length);
  }
  return <div className="hero-examples" role="group" aria-label={JOB_EXAMPLES_TITLE}>
    <ul>
      {JOB_EXAMPLES.map(example => <li key={example.key}>
        <button type="button" className="hero-starter" onClick={() => fill(example.starter)} title={example.title}>
          {STARTER_ICONS[example.key] && <TaskIcon kind={STARTER_ICONS[example.key]} className="bench-task hero-starter-icon" />}
          <span className="hero-example-title">{HERO_EXAMPLE_SHORT_TITLES[example.key] ?? example.title}</span>
        </button>
      </li>)}
    </ul>
  </div>;
}

/**
 * The home hero's description box (2026-12-10): the first field of /post, in the hero. Continue goes to /post with the words
 * in the browser's history state (`jobFromHandoff`, read by the start form, which puts them in its box through the same path
 * as a link's words and keeps them in the saved draft); they are never in the URL. An empty box goes to /post as it is.
 * The address keeps the page's `ref` and `utm_*` tags, as a press on a link would. The placeholder types itself out, sentence
 * after sentence, and is written on the element by `useTypingPlaceholder` (the textarea is given none from React); it does not
 * follow the example clip beside the hero (owner, 2026-12-11). `onTypingChange` hears whether the box has focus or holds
 * words, so the page can hold the example card still while the visitor types (site audit, 2026-12-17).
 */
export function HeroJobBox({ onTypingChange }: { onTypingChange?: (typing: boolean) => void } = {}) {
  const id = useId().replace(/:/g, "");
  const boxId = `hero-job-${id}`;
  const [text, setText] = useState("");
  const [, navigate] = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  const typing = focused || text.length > 0;
  const heard = useRef(onTypingChange);
  heard.current = onTypingChange;
  useEffect(() => { heard.current?.(typing); }, [typing]);
  useTypingPlaceholder(box, TYPED_SENTENCES, text.length > 0);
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
  }, [text]);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const words = text.trim();
    const tagged = withArrivalTags(POST_PATH, window.location.origin, currentArrivalSource(false));
    const url = new URL(tagged, window.location.origin);
    const to = `${url.pathname}${url.search}`;
    if (words) navigate(to, { state: homeJobCheck(words) });
    else navigate(to);
  }
  return (
    <form className="hero-box" onSubmit={submit}>
      <div className="hero-box-describe">
        <label htmlFor={boxId}>{HERO_BOX_LABEL}</label>
      </div>
      <textarea id={boxId} ref={box} rows={2} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH}
        onChange={event => setText(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        aria-describedby="home-free home-us" />
      <HeroExamples textareaId={boxId} />
      <div className="hero-box-row">
        <button type="submit" className="pp-button" aria-describedby="home-check">{HERO_BOX_CONTINUE}</button>
        <a className="pp-button pp-button-quiet hero-box-link" href={FIND_JOBS_PATH}>{I_DEPLOY_ROBOTS}</a>
      </div>
      <p className="pp-note hero-free"><span id="home-check">{ADVICE_NOTICE}</span> <span id="home-free">{FREE_FOR_BOTH}</span>{" "}<span id="home-us">{HOME_US_ONLY}.</span></p>
    </form>
  );
}
