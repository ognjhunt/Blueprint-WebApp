import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { JobExampleChips } from "@/components/site/JobExampleChips";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { FIND_JOBS_PATH, FREE_FOR_BOTH, HERO_BOX_CONTINUE, HERO_BOX_LABEL, HERO_BOX_PLACEHOLDER, HERO_EXAMPLE_SHORT_TITLES, I_DEPLOY_ROBOTS, POST_PATH } from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { HERO_HANDOFF_KEY } from "@/lib/jobLink";
import { JOB_DESCRIPTION_MAX_LENGTH } from "@/lib/jobDescriptionLimit";
import { captureRegionAheadLine } from "@/data/captureResidency";

/** The home hero's clip, by slug, to the example whose starter the box's placeholder shows (variant C). */
export const CLIP_EXAMPLE: Record<string, string> = {
  "pack-orders": "pack", palletize: "palletize", "move-totes": "totes", "fold-towels": "fold", "portion-food": "portion", "sort-parcels": "sort",
};

/** The placeholder that follows the clip: "e.g. " and that example's starter; the plain one for a clip with no example. */
export const clipPlaceholder = (slug: string | null) => {
  const example = slug ? JOB_EXAMPLES.find(item => item.key === CLIP_EXAMPLE[slug]) : undefined;
  return example ? `e.g. ${example.starter}` : HERO_BOX_PLACEHOLDER;
};

/**
 * Preview of the hero's description box (`?hero=b`, `?hero=c`): the first field of /post, in the hero. Continue goes to /post with
 * the words in the browser's history state (read by `jobFromHandoff` in the start form, which puts them in its box through the
 * same path as a link's words); they are never in the URL. An empty box goes to /post as it is.
 */
/** The six example buttons of C1 (a 3x2 grid, thumbnail left) and C2 (one row of tiles, thumbnail on top). A press fills the box and puts the cursor at its end. */
function HeroExamples({ textareaId, layout }: { textareaId: string; layout: "grid" | "row" }) {
  function fill(words: string) {
    const box = document.getElementById(textareaId);
    if (!(box instanceof HTMLTextAreaElement)) return;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(box, words);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
    box.setSelectionRange(words.length, words.length);
  }
  return <div className={`hero-examples hero-examples-${layout}`} role="group" aria-label={JOB_EXAMPLES_TITLE}>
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

export function HeroJobBox({ placeholder, examples = "chips" }: { placeholder?: string; examples?: "chips" | "grid" | "row" }) {
  const id = useId().replace(/:/g, "");
  const boxId = `hero-job-${id}`;
  const [text, setText] = useState("");
  const [, navigate] = useLocation();
  const box = useRef<HTMLTextAreaElement>(null);
  // The box starts at two rows and grows with the words, up to six.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 22;
    const pad = el.offsetHeight - el.clientHeight + parseFloat(getComputedStyle(el).paddingTop) * 2;
    el.style.height = `${Math.min(el.scrollHeight + (el.offsetHeight - el.clientHeight), Math.round(line * 6 + pad))}px`;
  }, [text]);
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const words = text.trim();
    if (words) navigate(POST_PATH, { state: { [HERO_HANDOFF_KEY]: words } });
    else navigate(POST_PATH);
  }
  return (
    <>
      <form className={`hero-box${examples === "chips" ? "" : " hero-box-tight"}`} onSubmit={submit}>
        <label htmlFor={boxId}>{HERO_BOX_LABEL}</label>
        <textarea id={boxId} ref={box} rows={examples === "chips" ? 3 : 2} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} placeholder={placeholder ?? HERO_BOX_PLACEHOLDER}
          onChange={event => setText(event.target.value)} aria-describedby="home-free" />
        {examples === "chips" ? <JobExampleChips textareaId={boxId} /> : <HeroExamples textareaId={boxId} layout={examples} />}
        <div className="hero-box-row">
          <button type="submit" className="pp-button">{HERO_BOX_CONTINUE}<ArrowRight size={18} aria-hidden="true" /></button>
          <a className="hero-box-link" href={FIND_JOBS_PATH}>{I_DEPLOY_ROBOTS} <span aria-hidden="true">→</span></a>
        </div>
      </form>
      <p className={examples === "chips" ? "pp-note" : "pp-note hero-free"} id="home-free">{FREE_FOR_BOTH}</p>
      {examples === "chips" && <p className="pp-note pp-note-quiet home-region">{captureRegionAheadLine}</p>}
    </>
  );
}
