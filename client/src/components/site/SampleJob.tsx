import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ClipPlayer, reducedMotion, useAutoAdvance } from "./ExampleClips";
import { EVERYDAY_ANSWERS, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";
import { EXAMPLE_CLIPS, clipSeconds } from "@/lib/exampleClips";

/**
 * The example jobs on the Find jobs page (owner, 2026-12-10: six computer-made clips replaced the five real sample jobs,
 * with made-up details), laid out as an approved company sees a live job (`CompanyJob.tsx`), so a company knows what it
 * is applying for. Each is made up (`SAMPLE_JOBS`), worded as a site would post it, led by its example clip (`ClipPlayer`:
 * muted, looping, a pause button, the poster under "reduce motion", loaded only for the selected tab) and said to be "not
 * a live job" where each starts. No source, link or credit: none has one. A live job's simulation is named, never
 * imitated. No first look: a company's page does not show one (owner, 2026-11-25). The right column is the same for all.
 *
 * Owner, 2026-12-10 ("can we loop through these as well?"): the tabs start on the first example and move to the next after
 * the clip's own length (`clipSeconds`, then the first after the sixth), the way the home card does (`useAutoAdvance`). It
 * moves only while the section is on screen and the browser tab is visible; holds while keyboard focus is inside it (not
 * for the pointer: it would rest over a section this tall almost all the time); stops for good once the visitor picks a
 * tab, Previous, Next or uses a tab key; and does not move while the clip is paused (the clip's button is "Pause examples": the one control for the moving content) or under "reduce
 * motion". An automatic move is silent to a screen reader; the visitor's own moves are announced. The six panels sit in one
 * grid cell, so the section keeps the tallest one's height and nothing below it moves; only the selected one mounts its clip.
 */
export function SampleJob() {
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

  return <section className="bare-screen company-job company-job-ready sample-job" id="sample-job" aria-labelledby="sample-job-title" ref={root}
    onFocus={() => setFocused(true)}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
    <p className="bare-example-tag">{SAMPLE_JOB.tag}</p>
    <h2 id="sample-job-title">{SAMPLE_JOB.tag}</h2>
    <p className="sample-job-lead">{SAMPLE_JOB.lead}</p>
    <div className="sample-job-tabs" role="tablist" aria-label="Example jobs" onKeyDown={onKeyDown}>
      {SAMPLE_JOBS.map((entry, i) => <button key={entry.tab} type="button" role="tab" id={`sample-job-tab-${i}`}
        ref={node => { tabs.current[i] = node; }} aria-selected={i === index} aria-controls={`sample-job-panel-${i}`}
        tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>{entry.tab}</button>)}
    </div>

    <div className="company-job-grid">
      <div className="company-job-overview">
        {/* All six panels share one grid cell, so the section keeps the tallest one's height as it moves on. A panel that is
            not selected holds a clip-sized blank instead of the clip, so it is as tall as it would be with one. */}
        <div className="sample-job-panels">
          {SAMPLE_JOBS.map((entry, i) => {
            const selected = i === index;
            const entryClip = EXAMPLE_CLIPS.find(c => c.slug === entry.slug)!;
            return <div key={entry.slug} id={`sample-job-panel-${i}`} className="sample-job-panel" role="tabpanel" aria-labelledby={`sample-job-tab-${i}`} hidden={!selected}>
              <h3 className="sample-job-name">{entry.title}</h3>
              <p className="opportunity-meta"><span>{SAMPLE_JOB.notLive}</span></p>
              {selected ? <ClipPlayer key={entry.slug} clip={entryClip} paused={paused} onTogglePaused={() => setPaused(p => !p)} />
                : <div className="clip-player" aria-hidden="true"><div className="clip-media" /></div>}
              <section aria-label="The job">
                <h3>The job, in the site's words</h3>
                <blockquote>{entry.sentence}</blockquote>
                <div className="company-job-success"><h3>What counts as done</h3><p>{entry.done}</p></div>
                <ul aria-label="About the job">{entry.facts.map(line => <li key={line}>{line}</li>)}</ul>
              </section>
            </div>;
          })}
        </div>
        <div className="sample-job-steps">
          <button type="button" className="sample-job-step" disabled={index === 0} onClick={() => select(index - 1)}>
            <ArrowLeft size={16} aria-hidden="true" />Previous</button>
          <span aria-live="off">{`${index + 1} of ${SAMPLE_JOBS.length}`}</span>
          <button type="button" className="sample-job-step" disabled={index === last} onClick={() => select(index + 1)}>
            Next<ArrowRight size={16} aria-hidden="true" /></button>
          {/* Only the visitor's own moves are spoken; the counter above changes silently when the examples move on by themselves. */}
          <span className="sample-job-announce" aria-live="polite">{announced}</span>
        </div>
      </div>

      <div className="company-job-overview sample-job-live">
        <section aria-label="On a live job">
          <h3>A live job can also include</h3>
          <ul>{SAMPLE_JOB.liveAlso.map(line => <li key={line}>{line}</li>)}</ul>
          <h3>How you answer</h3>
          <p>{`Choose ${EVERYDAY_ANSWERS}.`}</p>
          <p>{SAMPLE_JOB.introduction}</p>
          <p><a className="ms-button" href="#partner-application">{SAMPLE_JOB.cta}<ArrowRight size={18} aria-hidden="true" /></a></p>
        </section>
      </div>
    </div>
  </section>;
}
