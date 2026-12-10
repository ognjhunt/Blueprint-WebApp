import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { ClipPlayer } from "./ExampleClips";
import { EVERYDAY_ANSWERS, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";
import { EXAMPLE_CLIPS } from "@/lib/exampleClips";

/**
 * The example jobs on the Find jobs page (owner, 2026-12-10: six computer-made clips replaced the five real sample jobs,
 * with made-up details), laid out as an approved company sees a live job (`CompanyJob.tsx`), so a company knows what it
 * is applying for. Each is made up (`SAMPLE_JOBS`), worded as a site would post it, led by its example clip (`ClipPlayer`:
 * muted, looping, a pause button, the poster under "reduce motion", loaded only for the selected tab) and said to be "not
 * a live job" where each starts. No source, link or credit: none has one. A live job's simulation is named, never
 * imitated. No first look: a company's page does not show one (owner, 2026-11-25). The tabs start on the first example
 * and never move on their own; the right column is the same for all.
 */
export function SampleJob() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const sample = SAMPLE_JOBS[index]!;
  const clip = EXAMPLE_CLIPS.find(c => c.slug === sample.slug)!;
  const last = SAMPLE_JOBS.length - 1;
  const select = (next: number, focus = false) => {
    setIndex(next);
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

  return <section className="bare-screen company-job company-job-ready sample-job" id="sample-job" aria-labelledby="sample-job-title">
    <p className="bare-example-tag">{SAMPLE_JOB.tag}</p>
    <h2 id="sample-job-title">{SAMPLE_JOB.tag}</h2>
    <p className="sample-job-lead">{SAMPLE_JOB.lead}</p>
    <div className="sample-job-tabs" role="tablist" aria-label="Example jobs" onKeyDown={onKeyDown}>
      {SAMPLE_JOBS.map((entry, i) => <button key={entry.tab} type="button" role="tab" id={`sample-job-tab-${i}`}
        ref={node => { tabs.current[i] = node; }} aria-selected={i === index} aria-controls="sample-job-panel"
        tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>{entry.tab}</button>)}
    </div>

    <div className="company-job-grid">
      <div className="company-job-overview">
        <div id="sample-job-panel" role="tabpanel" aria-labelledby={`sample-job-tab-${index}`}>
          <h3 className="sample-job-name">{sample.title}</h3>
          <p className="opportunity-meta"><span>{SAMPLE_JOB.notLive}</span></p>
          <ClipPlayer key={sample.slug} clip={clip} />
          <section aria-label="The job">
            <h3>The job, in the site's words</h3>
            <blockquote>{sample.sentence}</blockquote>
            <div className="company-job-success"><h3>What counts as done</h3><p>{sample.done}</p></div>
            <ul aria-label="About the job">{sample.facts.map(line => <li key={line}>{line}</li>)}</ul>
          </section>
        </div>
        <div className="sample-job-steps">
          <button type="button" className="sample-job-step" disabled={index === 0} onClick={() => select(index - 1)}>
            <ArrowLeft size={16} aria-hidden="true" />Previous</button>
          <span aria-live="polite">{`${index + 1} of ${SAMPLE_JOBS.length}`}</span>
          <button type="button" className="sample-job-step" disabled={index === last} onClick={() => select(index + 1)}>
            Next<ArrowRight size={16} aria-hidden="true" /></button>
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
