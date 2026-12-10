import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { FIND_JOBS_PATH, FREE_FOR_BOTH, HERO_BOX_CONTINUE, HERO_BOX_LABEL, HERO_BOX_PLACEHOLDER, HERO_EXAMPLE_SHORT_TITLES, I_DEPLOY_ROBOTS, POST_PATH } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { HERO_HANDOFF_KEY } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { currentArrivalSource, withArrivalTags } from "@/lib/arrivalSource";

/** The home hero's clip, by slug, to the example whose starter the box's placeholder shows. */
export const CLIP_EXAMPLE: Record<string, string> = {
  "pack-orders": "pack", palletize: "palletize", "move-totes": "totes", "fold-towels": "fold", "portion-food": "portion", "sort-parcels": "sort",
};

/** The placeholder that follows the clip: "e.g. " and that example's starter; the plain one for a clip with no example. */
export const clipPlaceholder = (slug: string | null) => {
  const example = slug ? JOB_EXAMPLES.find(item => item.key === CLIP_EXAMPLE[slug]) : undefined;
  return example ? `e.g. ${example.starter}` : HERO_BOX_PLACEHOLDER;
};

/** The six example buttons, a 3x2 grid with the example's line drawing as a thumbnail. A press fills the box and puts the cursor at its end. */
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
        <button type="button" onClick={() => fill(example.starter)} title={example.title}>
          <span className="hero-example-picture" aria-hidden="true"><JobDrawing kind={example.drawing} /></span>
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
 * The address keeps the page's `ref` and `utm_*` tags, as a press on a link would.
 */
export function HeroJobBox({ placeholder }: { placeholder?: string }) {
  const id = useId().replace(/:/g, "");
  const boxId = `hero-job-${id}`;
  const [text, setText] = useState("");
  const [, navigate] = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);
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
    if (words) navigate(to, { state: { [HERO_HANDOFF_KEY]: words } });
    else navigate(to);
  }
  return (
    <>
      <form className="hero-box" onSubmit={submit}>
        <label htmlFor={boxId}>{HERO_BOX_LABEL}</label>
        <textarea id={boxId} ref={box} rows={2} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} placeholder={placeholder ?? HERO_BOX_PLACEHOLDER}
          onChange={event => setText(event.target.value)} aria-describedby="home-free" />
        <HeroExamples textareaId={boxId} />
        <div className="hero-box-row">
          <button type="submit" className="pp-button">{HERO_BOX_CONTINUE}<ArrowRight size={18} aria-hidden="true" /></button>
          <a className="hero-box-link" href={FIND_JOBS_PATH}>{I_DEPLOY_ROBOTS} <span aria-hidden="true">→</span></a>
        </div>
      </form>
      <p className="pp-note hero-free" id="home-free">{FREE_FOR_BOTH}</p>
    </>
  );
}
