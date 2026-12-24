import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { LineIcon } from "@/components/site/BenchArt";
import { NO_RESPONSES_YET, companyAliasName, siteResponseTag, usdInWords } from "@/lib/companyResponses";
import { EXAMPLE_TAG } from "@/lib/publicCopy";
import { EXAMPLE_CLIPS_HEAD_NOTE, EXAMPLE_CLIP_SHOWN_SECONDS, clipPoster, clipSources, type ClipEstimate, type ExampleClip } from "@/lib/exampleClips";
import { itemNoun, offerAMonth, savingAMonth, todayAMonth, usd, usdCents } from "@/lib/jobEstimate";
import type { PilotOfferTerms } from "@/lib/pilotOffers";

/**
 * The "Example job" card with computer-made clips (owner, 2026-12-10: the clips in the hero card, six here and six on
 * /jobs). The home page's hero shows six (the kinds of its "Start from an example" tiles) with the example company
 * answers; Find jobs shows the other six in a section of its own, with no answers, since there the reader is a company.
 *
 * Clips play muted only while in view and, under "reduce motion", start paused on a poster with a Play button.
 * The home card's clip plays once and the card moves on the moment it ends (owner, 2026-12-22: no wait on the last frame), or after
 * `EXAMPLE_CLIP_SHOWN_SECONDS` if the video never plays. It does not move on while paused, held by focus on its arrows or by the page (`holdMotion`, while the visitor types beside it), or out of view or hidden (`useAutoAdvance`, which the Find jobs example jobs share).
 * A clip that ends while the arrows have focus stays on its last frame with a Replay button.
 *
 * Loading (owner, 2026-12-10: make the clips load and play fast, most of all on a phone). A `<video>` takes its `<source>`
 * children once, when the first is inserted into it with no `src`; changing them afterwards does nothing. So each video is
 * given its sources one time. The hero card has none in the prerendered HTML, so the scripts that wake the page are not slowed
 * by a video download, and no video has its poster there: a wide screen draws the first one behind the video (preloaded from
 * the head), a phone fetches it once the page is running. Once hydrated and seen, the active clip
 * is given its sources. There is no `autoplay` attribute anywhere; the effect plays the clip unless paused (reduced motion).
 * The card keeps one `<video>` per clip, stacked; only the active one shows and plays. Once the active clip can play
 * through and is half watched, and only while the card is in view, the next clip is given its sources and buffers, so the turn
 * to it is instant and a visitor who leaves at once downloads one clip, not two.
 * The Find jobs clip (`ClipVideo`) stays lazy: no sources until it is within 300 px of the screen, and no poster until within
 * 1000 px. On a phone it is nearly three screens below the fold, and a poster in the page would download at once, sharing
 * the link with the scripts the page needs to show its open jobs.
 */

// The card header can be on screen while the robot is still below the fold on a phone.
const HERO_VIDEO_THRESHOLD = 0.7;

function useSeen(ref: React.RefObject<Element | null>, { rootMargin, threshold = 0 }: { rootMargin?: string; threshold?: number }, initial = false): boolean {
  const [seen, setSeen] = useState(initial);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !ref.current) { setSeen(true); return; }
    const observer = new IntersectionObserver(([entry]) =>
      setSeen(entry.isIntersecting && (entry.intersectionRatio ?? 1) >= threshold), { rootMargin, threshold });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref, rootMargin, threshold]);
  return seen;
}

/** The two files of a clip, AV1 first, as `<source>` children (see `clipSources`). */
function ClipSources({ slug }: { slug: string }) {
  return <>{clipSources(slug).map(source => <source key={source.src} src={source.src} type={source.type} />)}</>;
}

const clipLabel = (clip: ExampleClip) => `${EXAMPLE_TAG}: ${clip.title}. A computer-made example, not a real site.`;

/**
 * Whether a Find jobs clip has been within 1000 px of the screen on this page. Once one has, each clip shown after it (a tab
 * change or the examples moving on) has its poster from its first render, so its panel is never shown empty. Only an effect
 * sets it, so it is false on the server and at hydration.
 */
let findJobsPostersNear = false;

/** For tests only: forget that a Find jobs clip has been near, as on a freshly loaded page. */
export function resetFindJobsPostersNearForTests() { findJobsPostersNear = false; }

/**
 * One clip: lazy (no poster until within 1000 px of the screen, or until an earlier clip on the page has been; no sources
 * until within 300 px; each then kept), playing only while at least a third of it is in view and the card is not paused.
 */
export function ClipVideo({ clip, paused }: { clip: ExampleClip; paused: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const near = useSeen(box, { rootMargin: "300px" });
  const [everNear, setEverNear] = useState(false);
  useEffect(() => { if (near) setEverNear(true); }, [near]);
  const posterNear = useSeen(box, { rootMargin: "1000px" });
  const [hasPoster, setHasPoster] = useState(() => findJobsPostersNear);
  useEffect(() => { if (posterNear) { findJobsPostersNear = true; setHasPoster(true); } }, [posterNear]);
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
        poster={hasPoster ? clipPoster(clip.slug) : undefined} aria-label={clipLabel(clip)}>
        {everNear && <ClipSources slug={clip.slug} />}
      </video>
    </div>
  );
}

/**
 * The hero card's clips: one `<video>` each, stacked in one frame so the card never changes height. None has
 * sources on the server or in the first client render (so it hydrates); the active one gets them once the card is seen; the next gets them once
 * the active clip can play through, is half watched and the card is in view. Hidden ones are paused (and wound back), `aria-hidden` and not focusable.
 */
function ClipStack({ clips, active, paused, replay, onEnded, onPlay, onPlaying, box }: { clips: readonly ExampleClip[]; active: number; paused: boolean;
  replay: boolean; onEnded: () => void; onPlay: () => void; onPlaying: () => void; box: React.RefObject<HTMLDivElement> }) {
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const visible = useSeen(box, { threshold: HERO_VIDEO_THRESHOLD });
  const [ready, setReady] = useState<ReadonlySet<number>>(() => new Set());
  const [given, setGiven] = useState<ReadonlySet<number>>(() => new Set());
  // The served page and the first client render give no video a poster (the frame's `--poster` draws it on a wide screen).
  const [running, setRunning] = useState(false);
  useEffect(() => { setRunning(true); }, []);
  const next = (active + 1) % clips.length;
  const gets = (i: number) => given.has(i) || (i === active && visible) || (i === next && visible && ready.has(active));
  const through = useRef(new Set<number>());
  const markReady = useCallback((i: number) => setReady(prev => (prev.has(i) ? prev : new Set(prev).add(i))), []);
  useEffect(() => {
    const add = clips.map((_, i) => i).filter(i => !given.has(i) && gets(i));
    if (add.length) setGiven(prev => new Set([...prev, ...add]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, visible, ready, clips.length]);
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
    <div className="clip-media clip-postered" ref={box} style={{ "--poster": `url(${clipPoster(clips[active].slug)})` } as React.CSSProperties}>
      {clips.map((clip, i) => {
        const shown = i === active;
        const has = gets(i);
        return (
          <video key={clip.slug} ref={el => { videos.current[i] = el; }} className={shown ? "clip-video clip-stacked" : "clip-video clip-stacked clip-off"}
            muted playsInline preload={has ? "auto" : "none"} poster={running && (has || shown) ? clipPoster(clip.slug) : undefined}
            onEnded={() => { if (shown) onEnded(); }} onPlay={() => { if (shown) onPlay(); }} onPlaying={() => { if (shown) onPlaying(); }}
            aria-hidden={shown ? undefined : true} tabIndex={shown ? undefined : -1} aria-label={shown ? clipLabel(clip) : undefined}
            onCanPlayThrough={() => { through.current.add(i); }}
            onTimeUpdate={event => {
              const { currentTime, duration } = event.currentTarget;
              if (through.current.has(i) && currentTime >= duration / 2) markReady(i);
            }}>
            {has && <ClipSources slug={clip.slug} />}
          </video>
        );
      })}
      {replay && !paused && (
        <button type="button" className="clip-replay" aria-label="Replay example" onClick={() => {
          const video = videos.current[active];
          if (!video) return;
          video.currentTime = 0;
          void video.play().catch(() => undefined);
          onPlay();
        }}><LineIcon name="play" /> Replay</button>
      )}
    </div>
  );
}

/**
 * Moves on to the next example after `delayMs`, the way the home card does: not while `stopped`, not while the element is
 * off screen, not while the browser tab is hidden. The timer starts again from zero each time any of those, or `key` (the
 * current example), changes. `onAdvance` is read through a ref, so it need not be stable.
 */
export function useAutoAdvance(root: React.RefObject<Element | null>, { delayMs, stopped, key, onAdvance, threshold = 0 }:
  { delayMs: number; stopped: boolean; key: unknown; onAdvance: () => void; threshold?: number }) {
  const inView = useSeen(root, { threshold }, true);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const advance = useRef(onAdvance);
  advance.current = onAdvance;
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  useEffect(() => {
    if (stopped || !inView || !visible) return;
    const id = window.setTimeout(() => advance.current(), delayMs);
    return () => window.clearTimeout(id);
  }, [key, stopped, inView, visible, delayMs]);
}

const article = (noun: string) => (/^[aeiou]/.test(noun) ? "an" : "a");
/** An example company's rate in words: "… an hour", "… a month" (a robot's), or "… an order" (by the thing done). */
function exampleRateWords(terms: PilotOfferTerms, noun: string): string | null {
  const pays = terms.sitePays;
  if (pays.kind === "per_item") return `${pays.low < 10 ? usdCents(pays.low) : usd(pays.low)} ${article(noun)} ${noun}`;
  const rates = pays.kind === "by_robot" ? terms.fleet?.[0]?.rates : undefined;
  if (rates?.hour) return `${usdInWords(rates.hour)} an hour`;
  if (rates?.month) return `${usd(rates.month)} a month`;
  return null;
}

/**
 * An example estimate under a clip's title (owner, 2026-12-16; all six home examples have one): what the job costs today
 * and, for each example company, what it would save or cost, all worked out at run time from the estimate's numbers
 * (`HOME_CLIP_ESTIMATES`) by the same maths the post page uses. The block carries `data-example-estimate` so the home
 * page's tests can tell its figures, the only dollar figures on the page, from everything else.
 */
export function ClipEstimateRows({ estimate }: { estimate: ClipEstimate }) {
  const n = estimate.numbers;
  const today = todayAMonth(n);
  const noun = itemNoun(estimate.kind);
  return (
    <div className="clip-estimate" data-example-estimate="">
      <p className="clip-assumptions">Illustration only. We assumed the robot costs and speeds. Set-up is extra.</p>
      <ul className="bare-example-answers" aria-label="Example estimate">
        <li><span>Today</span><strong>{today === null ? "-" : `${usd(today)} a month`}</strong></li>
        {estimate.companies.map(company => {
          const offer = offerAMonth(company.terms, n);
          const saving = n.perHour ? savingAMonth(today, offer) : null;
          const diff = saving ? Math.round(saving.low) : null;
          const rate = exampleRateWords(company.terms, noun);
          // A robot slower than the job takes more than one: the label says how many, from the same maths as the figure.
          const robots = company.terms.sitePays.kind === "by_robot" && offer && offer.robots > 1 ? offer.robots : null;
          return (
            <li key={company.name}>
              <span>{rate ? `${company.name} · ${robots ? `${robots} robots at ${rate}` : rate}` : company.name}</span>
              <strong className={diff !== null && diff < 0 ? "clip-estimate-costs" : undefined}>
                {diff === null ? "-" : diff < 0 ? `Costs ${usd(-diff)} more` : `Saves ${usd(diff)} a month`}
              </strong>
            </li>
          );
        })}
      </ul>
      <p className="clip-estimate-note">
        {`${n.people} ${n.people === 1 ? "person" : "people"}${estimate.verb && n.perHour
          ? ` ${estimate.verb} ${n.perHour.toLocaleString("en-US")} ${noun}s an hour` : ""}, ${n.weekHours} hours a week at ${usdInWords(n.payAnHour ?? 0)} an hour. Example figures.`}
      </p>
    </div>
  );
}

/**
 * The card: one clip at a time, rotating through `clips`. `showAnswers` adds the example company answers (Company A, B, C
 * and the tag the site's job page shows for each, `siteResponseTag`) under the title, as the job page would show them to the site; without it the card is the clip,
 * its tag, title and line. `estimates` (the home page, owner, 2026-12-16: one for each of its six clips) shows each clip's
 * example estimate under its title instead (`ClipEstimateRows`); a clip with no estimate shows its title and line alone. One head row holds the "Example job" tag with its second line ("Computer-made, not a real site"),
 * the previous and next buttons with "1 of 6", and the pause button.
 *
 * `holdMotion` (site audit, 2026-12-17: "Pause motion while the user types"; the home page sets it while its hero box has
 * focus or holds words) stops the card moving on and pauses the clip while it is true. It is not the visitor's own pause:
 * the button keeps showing the visitor's choice (or the reduced-motion start), and when the hold ends the card goes back
 * to exactly that, playing only if the visitor has not paused it.
 */
export function ExampleClipCard({ clips, showAnswers, estimates, onClipChange, holdMotion = false }: { clips: readonly ExampleClip[]; showAnswers: boolean;
  estimates?: readonly ClipEstimate[]; onClipChange?: (slug: string) => void; holdMotion?: boolean }) {
  const labelId = useId();
  const [active, setActive] = useState(0);
  // Until the visitor presses, the card starts as their motion setting asks.
  const reduced = useReducedMotion();
  const [choice, setPaused] = useState<boolean>();
  const paused = choice ?? reduced;
  const [held, setHeld] = useState(false);
  const media = useRef<HTMLDivElement>(null);
  // How the shown clip ended: "done" moves the card on at once; "held" (the arrows had focus) leaves it up with a Replay button.
  const [ended, setEnded] = useState<"done" | "held">();
  // Counts each time a clip really starts, or starts again after loading: the time limit runs from there, so a slow one is not cut off.
  const [starts, setStarts] = useState(0);
  const step = useCallback((by: number) => { setEnded(undefined); setActive(i => (i + by + clips.length) % clips.length); }, [clips.length]);
  useAutoAdvance(media, { threshold: HERO_VIDEO_THRESHOLD, delayMs: ended === "done" ? 0 : EXAMPLE_CLIP_SHOWN_SECONDS * 1000,
    stopped: paused || held || holdMotion, key: `${active}-${ended}-${starts}`, onAdvance: () => step(1) });
  const changed = useRef(onClipChange);
  changed.current = onClipChange;
  useEffect(() => { changed.current?.(clips[active].slug); }, [active, clips]);
  const estimateFor = (slug: string) => estimates?.find(estimate => estimate.slug === slug);
  return (
    <section className="bare-example clip-card" aria-labelledby={labelId}>
      <div className="bare-example-stage">
        <div className="bare-example-head clip-head">
          <div className="clip-head-title">
            <p className="bare-example-tag" id={labelId}>{EXAMPLE_TAG}</p>
            <p className="clip-head-note">{EXAMPLE_CLIPS_HEAD_NOTE}</p>
          </div>
          <div className="clip-head-controls">
            <div className="clip-card-nav" role="group" aria-label="Example jobs" onFocus={() => setHeld(true)}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHeld(false); }}>
              <button type="button" onClick={() => step(-1)} aria-label="Previous example"><LineIcon name="prev" /></button>
              <p aria-live="off">{active + 1} of {clips.length}</p>
              <button type="button" onClick={() => step(1)} aria-label="Next example"><LineIcon name="next" /></button>
            </div>
            <button type="button" className="bare-example-pause" onClick={() => setPaused(!paused)} aria-label={paused ? "Play examples" : "Pause examples"}>
              <LineIcon name={paused ? "play" : "pause"} />
            </button>
          </div>
        </div>
        <ClipStack box={media} clips={clips} active={active} paused={paused || holdMotion} replay={ended === "held"}
          onEnded={() => setEnded(held ? "held" : "done")} onPlay={() => setEnded(undefined)} onPlaying={() => setStarts(count => count + 1)} />
      </div>
      <div className="bare-example-content">
        {/* All the panels share one grid cell, so the card keeps the height of the tallest and nothing moves as it rotates. */}
        <div className="bare-example-panels">
          {clips.map((item, i) => (
            <div key={item.slug} className="bare-example-panel" hidden={i !== active} aria-hidden={i !== active}>
              <div className="clip-legend">
                <h2 className="bare-example-name">{item.title}</h2>
                <p className="clip-card-line">{item.line}</p>
              </div>
              {item.checks && <div className="clip-checks">
                <p>What to test at your site</p>
                <ul className="bare-example-answers">
                  {item.checks.map(check => <li key={check}>{check}</li>)}
                </ul>
              </div>}
              {estimateFor(item.slug) && <ClipEstimateRows estimate={estimateFor(item.slug)!} />}
              {showAnswers && (item.answers.length > 0
                ? <ul className="bare-example-answers" aria-label="Example responses">
                  {item.answers.map((answer, n) => (
                    <li key={n}>
                      <span>{companyAliasName("ABC"[n])}</span>
                      <strong className="bare-example-status" data-state={answer.state}>{siteResponseTag(answer, answer.sentOffer)}</strong>
                    </li>
                  ))}
                </ul>
                : <div className="bare-example-answers"><p className="bare-example-by">{NO_RESPONSES_YET}</p></div>)}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
