import { useId, useState } from "react";
import { useLocation } from "wouter";
import { ArrowRight } from "lucide-react";
import { JobExampleChips } from "@/components/site/JobExampleChips";
import { FIND_JOBS_PATH, FREE_FOR_BOTH, HERO_BOX_CONTINUE, HERO_BOX_LABEL, HERO_BOX_PLACEHOLDER, I_DEPLOY_ROBOTS, POST_PATH } from "@/lib/publicCopy";
import { JOB_EXAMPLES } from "@/lib/jobExamples";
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
export function HeroJobBox({ placeholder }: { placeholder?: string }) {
  const id = useId().replace(/:/g, "");
  const boxId = `hero-job-${id}`;
  const [text, setText] = useState("");
  const [, navigate] = useLocation();
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const words = text.trim();
    if (words) navigate(POST_PATH, { state: { [HERO_HANDOFF_KEY]: words } });
    else navigate(POST_PATH);
  }
  return (
    <>
      <form className="hero-box" onSubmit={submit}>
        <label htmlFor={boxId}>{HERO_BOX_LABEL}</label>
        <textarea id={boxId} rows={3} value={text} maxLength={JOB_DESCRIPTION_MAX_LENGTH} placeholder={placeholder ?? HERO_BOX_PLACEHOLDER}
          onChange={event => setText(event.target.value)} aria-describedby="home-free" />
        <JobExampleChips textareaId={boxId} />
        <div className="hero-box-row">
          <button type="submit" className="pp-button">{HERO_BOX_CONTINUE}<ArrowRight size={18} aria-hidden="true" /></button>
          <a className="hero-box-link" href={FIND_JOBS_PATH}>{I_DEPLOY_ROBOTS} <span aria-hidden="true">→</span></a>
        </div>
      </form>
      <p className="pp-note" id="home-free">{FREE_FOR_BOTH}</p>
      <p className="pp-note pp-note-quiet home-region">{captureRegionAheadLine}</p>
    </>
  );
}
