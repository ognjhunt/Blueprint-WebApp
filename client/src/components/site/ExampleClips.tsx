import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { NO_RESPONSES_YET, companyAliasName, siteResponseTag } from "@/lib/companyResponses";
import { EXAMPLE_TAG } from "@/lib/publicCopy";
import { EXAMPLE_CLIPS_HEAD_NOTE, clipPoster, clipSeconds, clipSources, type ExampleClip } from "@/lib/exampleClips";

/**
 * The "Example job" card with computer-made clips (owner, 2026-12-10: the clips in the hero card, six here and six on
 * /jobs). The home page's hero shows six (the kinds of its "Start from an example" tiles) with the example company
 * answers; Find jobs shows the other six in a section of its own, with no answers, since there the reader is a company.
 *
 * A clip is a muted loop of about 11 seconds. It plays only while in view and, under "reduce motion", starts paused on its
 * poster with a Play button. The card moves to the next clip after the current clip's own length (`clipSeconds`), unless
 * paused, held by keyboard focus, or out of view.
 *
 * Loading (owner, 2026-12-10: make the clips load and play fast, most of all on a phone). A `<video>` takes its `<source>`
 * children once, when the first is inserted into it with no `src`; changing them afterwards does nothing. So each video is
 * given its sources one time. The hero card's first clip has them in the prerendered HTML (`preload="auto"`, no `autoplay`,
 * so a reduced-motion visitor sees no motion before the page loads), and once hydrated the card plays it from its buffer.
 * The card keeps one `<video>` per clip, stacked; only the active one shows and plays. Once the active clip can play
 * through, and only while the card is in view, the next clip is given its sources and buffers, so the turn to it is instant.
 * The Find jobs clips (`ClipVideo`) stay lazy: no sources until near the screen.
 */

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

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

/** The two files of a clip, AV1 first, as `<source>` children (see `clipSources`). */
function ClipSources({ slug }: { slug: string }) {
  return <>{clipSources(slug).map(source => <source key={source.src} src={source.src} type={source.type} />)}</>;
}

const clipLabel = (clip: ExampleClip) => `${EXAMPLE_TAG}: ${clip.title}. A computer-made example, not a real site.`;

/** One clip: lazy (no sources until near the screen, then once), playing only while at least a third of it is in view and the card is not paused. */
export function ClipVideo({ clip, paused }: { clip: ExampleClip; paused: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const near = useSeen(box, { rootMargin: "300px" });
  const [everNear, setEverNear] = useState(false);
  useEffect(() => { if (near) setEverNear(true); }, [near]);
  const inView = useSeen(box, { threshold: 0.3 });
  const play = everNear && inView && !paused;
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (play) void el.play().catch(() => undefined);
    else el.pause();
  }, [play, everNear]);
  return (
    <div className="clip-media" ref={box}>
      <video ref={video} className="clip-video" muted loop playsInline preload={everNear ? "metadata" : "none"}
        poster={clipPoster(clip.slug)} aria-label={clipLabel(clip)}>
        {everNear && <ClipSources slug={clip.slug} />}
      </video>
    </div>
  );
}

/**
 * The hero card's clips: one `<video>` each, stacked in one frame so the card never changes height. The first has its
 * sources from the start (also on the server); the active one gets them when it becomes active; the next gets them once
 * the active clip can play through and the card is in view. Hidden ones are paused (and wound back), `aria-hidden` and not focusable.
 */
function ClipStack({ clips, active, paused }: { clips: readonly ExampleClip[]; active: number; paused: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const visible = useSeen(box, { threshold: 0.3 });
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set());
  const [given, setGiven] = useState<ReadonlySet<number>>(() => new Set([0]));
  const next = (active + 1) % clips.length;
  const gets = (i: number) => given.has(i) || i === active || (i === next && visible && ready.has(active));
  const markReady = useCallback((i: number) => setReady(prev => (prev.has(i) ? prev : new Set(prev).add(i))), []);
  useEffect(() => {
    const add = clips.map((_, i) => i).filter(i => !given.has(i) && gets(i));
    if (add.length) setGiven(prev => new Set([...prev, ...add]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, visible, ready, clips.length]);
  // The first clip may have been buffered before the page woke up: its event is gone, its state is not.
  useEffect(() => { videos.current.forEach((el, i) => { if (el && el.readyState >= 4) markReady(i); }); }, [markReady]);
  useEffect(() => {
    videos.current.forEach((el, i) => {
      if (!el) return;
      if (i === active && visible && !paused) void el.play().catch(() => undefined);
      else {
        el.pause();
        if (i !== active && el.currentTime > 0) el.currentTime = 0;
      }
    });
  }, [active, visible, paused]);
  return (
    <div className="clip-media" ref={box}>
      {clips.map((clip, i) => {
        const shown = i === active;
        const has = gets(i);
        return (
          <video key={clip.slug} ref={el => { videos.current[i] = el; }} className={shown ? "clip-video clip-stacked" : "clip-video clip-stacked clip-off"}
            muted loop playsInline preload={has ? "auto" : "none"} poster={has ? clipPoster(clip.slug) : undefined}
            aria-hidden={shown ? undefined : true} tabIndex={shown ? undefined : -1} aria-label={shown ? clipLabel(clip) : undefined}
            onCanPlayThrough={() => markReady(i)}>
            {has && <ClipSources slug={clip.slug} />}
          </video>
        );
      })}
    </div>
  );
}

/** A clip with its own pause button (the Find jobs example jobs): starts paused on its poster under "reduce motion". */
export function ClipPlayer({ clip }: { clip: ExampleClip }) {
  const [paused, setPaused] = useState(reducedMotion);
  return (
    <div className="clip-player">
      <ClipVideo clip={clip} paused={paused} />
      <button type="button" className="clip-toggle" onClick={() => setPaused(p => !p)} aria-label={`${paused ? "Play" : "Pause"} clip: ${clip.title}`}>
        {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
      </button>
    </div>
  );
}

/**
 * The card: one clip at a time, rotating through `clips`. `showAnswers` adds the example company answers (Company A, B, C
 * and the tag the site's job page shows for each, `siteResponseTag`) under the title, as the job page would show them to the site; without it the card is the clip,
 * its tag, title and line. One head row holds the "Example job" tag with its second line ("Computer-made, not a real site"),
 * the previous and next buttons with "1 of 6", and the pause button.
 */
export function ExampleClipCard({ clips, showAnswers }: { clips: readonly ExampleClip[]; showAnswers: boolean }) {
  const labelId = useId();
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
    const id = window.setTimeout(() => setActive(i => (i + 1) % clips.length), clipSeconds(clips[active]) * 1000);
    return () => window.clearTimeout(id);
  }, [active, paused, held, inView, clips]);
  const step = useCallback((by: number) => setActive(i => (i + by + clips.length) % clips.length), [clips.length]);
  return (
    <section className="bare-example clip-card" aria-labelledby={labelId} ref={root}>
      <div className="bare-example-stage">
        <div className="bare-example-head clip-head">
          <div>
            <p className="bare-example-tag" id={labelId}>{EXAMPLE_TAG}</p>
            <p className="clip-head-note">{EXAMPLE_CLIPS_HEAD_NOTE}</p>
          </div>
          <div className="clip-head-controls">
            <div className="clip-card-nav" role="group" aria-label="Example jobs" onFocus={() => setHeld(true)}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false); }}>
              <button type="button" onClick={() => step(-1)} aria-label="Previous example"><ChevronLeft size={18} aria-hidden="true" /></button>
              <p aria-live="off">{active + 1} of {clips.length}</p>
              <button type="button" onClick={() => step(1)} aria-label="Next example"><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
            <button type="button" className="bare-example-pause" onClick={() => setPaused(p => !p)} aria-label={paused ? "Play examples" : "Pause examples"}>
              {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <ClipStack clips={clips} active={active} paused={paused} />
      </div>
      <div className="bare-example-content">
        {/* All the panels share one grid cell, so the card keeps the height of the tallest and nothing moves as it rotates. */}
        <div className="bare-example-panels">
          {clips.map((item, i) => (
            <div key={item.slug} className="bare-example-panel" hidden={i !== active} aria-hidden={i !== active}>
              <h2 className="bare-example-name">{item.title}</h2>
              <p className="clip-card-line">{item.line}</p>
              {showAnswers && (item.answers.length > 0
                ? <ul className="bare-example-answers" aria-label="Example responses">
                  {item.answers.map((answer, n) => (
                    <li key={n}>
                      <span>{companyAliasName("ABC"[n])}</span>
                      <span className="bare-example-status" data-state={answer.state}>{siteResponseTag(answer, answer.sentOffer)}</span>
                    </li>
                  ))}
                </ul>
                : <p className="bare-example-by">{NO_RESPONSES_YET}</p>)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
