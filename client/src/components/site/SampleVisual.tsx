import { useState } from "react";
import { Play } from "lucide-react";
import type { SampleVisual as Visual } from "@/lib/publicCopy";

/**
 * A sample's visual (owner, 2026-12-07). An official video shows YouTube's thumbnail with a play button and loads
 * nothing from YouTube but that image until the visitor presses it; then YouTube's own privacy-enhanced player replaces
 * it, muted. An openly licensed image shows its attribution under it. A company's own photo or video file is never
 * hosted or hotlinked (rights).
 */
export function SampleVisual({ visual }: { visual: Visual }) {
  const [playing, setPlaying] = useState(false);
  if (visual.kind === "image") {
    return <figure className="sample-visual">
      <img src={visual.src} alt={visual.alt} loading="lazy" />
      <figcaption className="ms-field-hint"><a href={visual.licenseUrl} target="_blank" rel="noopener noreferrer">{visual.credit}</a></figcaption>
    </figure>;
  }
  return <figure className="sample-visual">
    <div className="sample-visual-frame">
      {playing
        ? <iframe src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(visual.id)}?autoplay=1&mute=1&rel=0`} title={visual.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        : <button type="button" className="sample-visual-play" onClick={() => setPlaying(true)} aria-label={`Play video: ${visual.title}`}>
          <img src={visual.thumbnail} data-fit={visual.fit} alt={`Thumbnail of the video: ${visual.title}`} loading="lazy" referrerPolicy="no-referrer" />
          <span className="sample-visual-button" aria-hidden="true"><Play size={28} /></span>
          <span className="sample-visual-title">{visual.title}</span>
        </button>}
    </div>
    <figcaption className="ms-field-hint">{`Video: ${visual.channel} on YouTube.${visual.note ? ` ${visual.note}` : ""}`}</figcaption>
  </figure>;
}
