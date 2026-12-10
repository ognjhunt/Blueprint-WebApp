import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { NO_RESPONSES_YET, SITE_RESPONSE_LABELS, companyAliasName } from "@/lib/companyResponses";
import { EXAMPLE_TAG } from "@/lib/publicCopy";
import { jobExampleHref, type JobExample } from "@/lib/jobExamples";
import { EXAMPLE_CLIPS, EXAMPLE_CLIPS_NOTE, EXAMPLE_CLIP_LOOP_SECONDS, TILE_CLIP_SLUGS, clipPoster, clipSrc, type ExampleClip } from "@/lib/exampleClips";

/**
 * Three places the computer-made example clips could go on the home page (development preview only, `/dev/example-clips`):
 * `ExampleClipCard` (the hero's "Example job" card, with a clip where the line art is), `ClipTiles` (the six "Start from an
 * example" tiles) and `ClipGallery` (a new section of all twelve). The real `PilotPreview` and `JobExampleTiles` are untouched.
 *
 * A clip is a muted 11-second loop. It has no `src` until it is near the screen, plays only while in view, and under
 * "reduce motion" starts paused on its first frame with a Play button. A clip file that is not there yet shows a plain
 * placeholder and is picked up when the file appears.
 */

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Which clips exist now (a missing file is answered by the dev server with a web page, not a video); rechecked while any is missing. */
export function useAvailableClips(slugs: readonly string[]): ReadonlySet<string> {
  const [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const key = slugs.join(",");
  useEffect(() => {
    let stopped = false;
    let timer = 0;
    const wanted = key ? key.split(",") : [];
    const check = async () => {
      const results = await Promise.all(wanted.map(async slug => {
        try {
          const res = await fetch(clipSrc(slug), { headers: { Range: "bytes=0-0" }, cache: "no-store" });
          const ok = res.ok && (res.headers.get("content-type") ?? "").startsWith("video/");
          void res.body?.cancel();
          return ok ? slug : null;
        } catch { return null; }
      }));
      if (stopped) return;
      const next = new Set(results.filter((s): s is string => !!s));
      setFound(prev => prev.size === next.size && [...next].every(s => prev.has(s)) ? prev : next);
      if (next.size < wanted.length) timer = window.setTimeout(check, 15000);
    };
    void check();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [key]);
  return found;
}

function useSeen(ref: React.RefObject<Element | null>, options: IntersectionObserverInit): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !ref.current) { setSeen(true); return; }
    const observer = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), options);
    observer.observe(ref.current);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return seen;
}

/**
 * One clip with its "Example job" label. `paused`/`onTogglePaused` make the parent own the play state (the card's own
 * pause button); without them the clip carries its own Play/Pause button.
 */
export function ClipVideo({ clip, available, paused: controlledPaused, showTag = true }: {
  clip: ExampleClip; available: boolean; paused?: boolean; showTag?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [ownPaused, setOwnPaused] = useState(reducedMotion);
  const paused = controlledPaused ?? ownPaused;
  const near = useSeen(box, { rootMargin: "300px" });
  const [everNear, setEverNear] = useState(false);
  useEffect(() => { if (near) setEverNear(true); }, [near]);
  const inView = useSeen(box, { threshold: 0.3 });
  const play = available && everNear && inView && !paused;
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (play) void el.play().catch(() => undefined);
    else el.pause();
  }, [play, available, everNear]);
  const name = `${EXAMPLE_TAG}: ${clip.title}. ${clip.line}`;
  return (
    <div className="clip-media" ref={box}>
      {available
        ? <video ref={video} className="clip-video" muted loop playsInline autoPlay={!paused} preload={everNear ? "metadata" : "none"}
          src={everNear ? clipSrc(clip.slug) : undefined} poster={clipPoster(clip.slug)} aria-label={name} />
        : <div className="clip-missing" role="img" aria-label={`${name} (clip not ready yet)`}><span>Clip still rendering</span></div>}
      {showTag && <span className="clip-tag">{EXAMPLE_TAG}</span>}
      {available && controlledPaused === undefined && (
        <button type="button" className="clip-toggle" onClick={() => setOwnPaused(p => !p)} aria-label={`${paused ? "Play" : "Pause"} clip: ${clip.title}`}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

/** Option A: the hero card, with a clip in place of the line art, rotating through the twelve one loop at a time. */
export function ExampleClipCard() {
  const clips = EXAMPLE_CLIPS;
  const available = useAvailableClips(clips.map(c => c.slug));
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(reducedMotion);
  const [held, setHeld] = useState(false);
  const [inView, setInView] = useState(true);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !root.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (paused || held || !inView) return;
    const id = window.setTimeout(() => setActive(i => (i + 1) % clips.length), EXAMPLE_CLIP_LOOP_SECONDS * 1000);
    return () => window.clearTimeout(id);
  }, [active, paused, held, inView, clips.length]);
  const step = useCallback((by: number) => setActive(i => (i + by + clips.length) % clips.length), [clips.length]);
  const clip = clips[active];
  return (
    <section className="bare-example clip-card" aria-labelledby="clip-card-label" ref={root}>
      <div className="bare-example-stage">
        <div className="bare-example-head">
          <p className="bare-example-tag" id="clip-card-label">{EXAMPLE_TAG}</p>
          <button type="button" className="bare-example-pause" onClick={() => setPaused(p => !p)} aria-label={paused ? "Play examples" : "Pause examples"}>
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
          </button>
        </div>
        <ClipVideo key={clip.slug} clip={clip} available={available.has(clip.slug)} paused={paused} showTag={false} />
      </div>
      <div className="bare-example-content">
        <div className="clip-card-nav" role="group" aria-label="Example jobs" onFocus={() => setHeld(true)}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false); }}>
          <button type="button" onClick={() => step(-1)} aria-label="Previous example"><ChevronLeft size={18} aria-hidden="true" /></button>
          <p aria-live="off">{active + 1} of {clips.length}</p>
          <button type="button" onClick={() => step(1)} aria-label="Next example"><ChevronRight size={18} aria-hidden="true" /></button>
        </div>
        {/* All twelve panels share one grid cell, so the card keeps the height of the tallest and nothing moves as it rotates. */}
        <div className="bare-example-panels">
          {clips.map((item, i) => (
            <div key={item.slug} className="bare-example-panel" hidden={i !== active} aria-hidden={i !== active}>
              <h2 className="bare-example-name">{item.title}</h2>
              <p className="clip-card-line">{item.line}</p>
              {item.answers.length > 0
                ? <ul className="bare-example-answers" aria-label="Example responses">
                  {item.answers.map((state, n) => (
                    <li key={n}>
                      <span>{companyAliasName("ABC"[n])}</span>
                      <span className="bare-example-status" data-state={state}>{SITE_RESPONSE_LABELS[state]}</span>
                    </li>
                  ))}
                </ul>
                : <p className="bare-example-by">{NO_RESPONSES_YET}</p>}
            </div>
          ))}
        </div>
        <p className="pp-note pp-note-quiet clip-note">{EXAMPLE_CLIPS_NOTE}</p>
      </div>
    </section>
  );
}

/** Option B: the six example tiles, each with its matching clip where the line drawing was. */
export function ClipTiles({ examples, label }: { examples: readonly JobExample[]; label: string }) {
  const bySlug = new Map(EXAMPLE_CLIPS.map(c => [c.slug, c]));
  const slugs = examples.map(e => TILE_CLIP_SLUGS[e.key]).filter(Boolean);
  const available = useAvailableClips(slugs);
  return <>
    <ul className="pp-tiles clip-tiles" aria-label={label}>
      {examples.map(example => {
        const clip = bySlug.get(TILE_CLIP_SLUGS[example.key]);
        return <li key={example.key} className="clip-tile">
          {clip && <ClipVideo clip={clip} available={available.has(clip.slug)} />}
          <a className="clip-tile-text" href={jobExampleHref(example)}>
            <span className="pp-tile-title">{example.title}</span>
            <span className="pp-tile-line">{example.starter}</span>
          </a>
        </li>;
      })}
    </ul>
    <p className="pp-note pp-note-quiet clip-note">{EXAMPLE_CLIPS_NOTE}</p>
  </>;
}

/** Option C: all twelve clips in a grid with title and line. */
export function ClipGallery() {
  const available = useAvailableClips(EXAMPLE_CLIPS.map(c => c.slug));
  return <>
    <ul className="clip-gallery" aria-label="Example jobs in video">
      {EXAMPLE_CLIPS.map(clip => (
        <li key={clip.slug}>
          <figure className="clip-figure">
            <ClipVideo clip={clip} available={available.has(clip.slug)} />
            <figcaption><span className="pp-tile-title">{clip.title}</span><span className="pp-tile-line">{clip.line}</span></figcaption>
          </figure>
        </li>
      ))}
    </ul>
    <p className="pp-note pp-note-quiet clip-note">{EXAMPLE_CLIPS_NOTE}</p>
  </>;
}
