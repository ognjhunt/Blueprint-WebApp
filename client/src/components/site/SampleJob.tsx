import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ClipVideo, reducedMotion, useAutoAdvance } from "./ExampleClips";
import { LineIcon } from "./BenchArt";
import { EXAMPLE_TAG, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";
import { COMPANY_RESPONSE_LABELS as ANSWER } from "@/lib/companyResponses";
import { EXAMPLE_CLIPS, EXAMPLE_CLIPS_HEAD_NOTE, clipSeconds } from "@/lib/exampleClips";

/**
 * The example jobs on the Find jobs page (owner, 2026-12-10: six computer-made clips replaced the five real sample jobs,
 * with made-up details), in the Bench look (2026-12-11): the tabs, then the clip on the left under its "Example job" line
 * ("Computer-made, not a real site") with the previous and next buttons, "1 of 7" and the pause button, and the job on the
 * right: its title and setting, the site's words, what counts as done and its facts. Each is made up (`SAMPLE_JOBS`),
 * worded as a site would post it, led by its clip (`ClipVideo`: muted, looping, the poster under "reduce motion", loaded
 * only for the selected tab). No source, link or credit: none has one. A live job's simulation is named, never imitated.
 * No first look: a company's page does not show one (owner, 2026-11-25). The first example (first-yes design, 2026-12-14, 8)
 * also shows the site's answers, what a visit needs to confirm and the three answers a company can give, as a plain list
 * that presses nothing: it is an example.
 *
 * Owner, 2026-12-10 ("can we loop through these as well?"): the tabs start on the first example and move to the next after
 * the clip's own length (`clipSeconds`, then the first after the last), the way the home card does (`useAutoAdvance`). It
 * moves only while the section is on screen and the browser tab is visible; holds while keyboard focus is inside it (not
 * for the pointer: it would rest over a section this tall almost all the time); stops for good once the visitor picks a
 * tab, Previous, Next or uses a tab key; and does not move while paused (the one button for the moving content, "Pause
 * examples") or under "reduce motion". An automatic move is silent to a screen reader; the visitor's own moves are
 * announced. The panels sit in one grid cell, so the section keeps the tallest one's height and nothing below it
 * moves; only the selected one mounts its clip. The controls sit outside the panels, so a press never loses focus.
 */
export function SampleJob({ note }: { note?: ReactNode } = {}) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const sample = SAMPLE_JOBS[index]!;
  const clip = EXAMPLE_CLIPS.find(c => c.slug === sample.slug)!;
  const last = SAMPLE_JOBS.length - 1;
  const root = useRef<HTMLElement>(null);
  const [reduced] = useState(reducedMotion);
  const [paused, setPaused] = useState(reduced);
  const [chosen, setChosen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [announced, setAnnounced] = useState("");
  useAutoAdvance(root, { delayMs: clipSeconds(clip) * 1000, stopped: reduced || paused || chosen || focused, key: index,
    onAdvance: () => setIndex(i => (i === last ? 0 : i + 1)) });
  /** The visitor's own move: stops the rotation for good and is announced (an automatic one is not). */
  const select = (next: number, focus = false) => {
    setChosen(true);
    setIndex(next);
    setAnnounced(`Showing example ${next + 1} of ${SAMPLE_JOBS.length}`);
    if (focus) tabs.current[next]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (to === null) return;
    event.preventDefault();
    select(to, true);
  };

  return <section className="fj-examples sample-job" id="sample-job" aria-labelledby="sample-job-title" ref={root}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
    {note}
    <h2 id="sample-job-title">{SAMPLE_JOB.tag}</h2>
    <p className="sample-job-lead">{SAMPLE_JOB.lead}</p>
    <div className="fj-tabs" role="tablist" aria-label="Example jobs" onKeyDown={onKeyDown}>
      {SAMPLE_JOBS.map((entry, i) => <button key={entry.tab} type="button" role="tab" id={`sample-job-tab-${i}`}
        ref={node => { tabs.current[i] = node; }} aria-selected={i === index} aria-controls={`sample-job-panel-${i}`}
        tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>{entry.tab}</button>)}
    </div>

    <div className="fj-player">
      <div className="fj-figtop">
        <div>
          <strong>{EXAMPLE_TAG}</strong>
          <small>{EXAMPLE_CLIPS_HEAD_NOTE}</small>
        </div>
        <div className="fj-controls">
          <button type="button" className="fj-iconbtn" disabled={index === 0} onClick={() => select(index - 1)} aria-label="Previous example">
            <LineIcon name="prev" /></button>
          <span className="fj-count" aria-live="off">{`${index + 1} of ${SAMPLE_JOBS.length}`}</span>
          <button type="button" className="fj-iconbtn" disabled={index === last} onClick={() => select(index + 1)} aria-label="Next example">
            <LineIcon name="next" /></button>
          <button type="button" className="fj-iconbtn fj-pause" onClick={() => setPaused(p => !p)} aria-label={paused ? "Play examples" : "Pause examples"}>
            <LineIcon name={paused ? "play" : "pause"} /></button>
        </div>
        {/* Only the visitor's own moves are spoken; the counter changes silently when the examples move on by themselves. */}
        <span className="sample-job-announce" aria-live="polite">{announced}</span>
      </div>

      {/* All the panels share one grid cell, so the section keeps the tallest one's height as it moves on. A panel that is
          not selected holds a clip-sized blank instead of the clip, so it is as tall as it would be with one. */}
      <div className="fj-panels">
        {SAMPLE_JOBS.map((entry, i) => {
          const selected = i === index;
          const entryClip = EXAMPLE_CLIPS.find(c => c.slug === entry.slug)!;
          return <div key={entry.slug} id={`sample-job-panel-${i}`} className="fj-panel-example" role="tabpanel" aria-labelledby={`sample-job-tab-${i}`} hidden={!selected}>
            {/* The job first (its title, where and which robot, then the site's words); the clip beside it on a wide screen, above it on a phone. */}
            <div className="fj-copy">
              <div className="fj-legend">
                <h3 className="sample-job-name">{entry.title}</h3>
                <small>{entryClip.line}</small>
              </div>
              <section className="fj-example-copy" aria-label="The job">
                <h4>In the site's words</h4>
                <p>{entry.sentence}</p>
                {entry.packet && <>
                  <h4>The site's answers</h4>
                  <dl className="b-facts">{entry.packet.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
                </>}
                <h4>What counts as done</h4>
                <p>{entry.done}</p>
                {entry.visitConfirms && <>
                  <h4>What a visit needs to confirm</h4>
                  <p>{entry.visitConfirms}</p>
                </>}
                <ul className="fj-facts" aria-label="About the job">{entry.facts.map(line => <li key={line}>{line}</li>)}</ul>
                {entry.packet && <>
                  <h4>How you answer</h4>
                  <ul className="fj-facts" aria-label="The answers you can give">
                    {[ANSWER.interested, ANSWER.needs_something, ANSWER.declined].map(label => <li key={label}>{label}</li>)}
                  </ul>
                </>}
              </section>
            </div>
            <div className="fj-clip">
              {selected ? <ClipVideo key={entry.slug} clip={entryClip} paused={paused} /> : <div className="clip-media" aria-hidden="true" />}
            </div>
          </div>;
        })}
      </div>
    </div>
  </section>;
}
