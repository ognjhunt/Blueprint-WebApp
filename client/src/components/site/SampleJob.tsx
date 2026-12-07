import { useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { SampleVisual } from "./SampleVisual";
import { EVERYDAY_ANSWERS, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";

/**
 * The sample jobs on the Find jobs page (owner, 2026-11-20; five real ones to click through, 2026-12-07), laid out as an
 * approved company sees a live job (`CompanyJob.tsx`), so a company knows what it is applying for. Each is a real
 * deployment an AI-robot deployment company shows on its own website (`SAMPLE_JOBS`), worded as a site would post it and
 * linked to its source. Labelled "Sample jobs" and "not a live job" where each starts: no site posted it on Blueprint,
 * and neither company is connected with Blueprint. Like a live job each shows the city and state, never the site's name,
 * which only the source line carries. Each leads with the company's official YouTube video, played by YouTube's own player only after the visitor presses play (`SampleVisual.tsx`; record in `public/licenses/sample-jobs/README.txt`); we host none of the companies' video or images (rights), and the story is a link out.
 * A live job's simulation is named, never imitated. No first look: a company's page does not show one (owner,
 * 2026-11-25). The tabs start on the first sample and never move on their own; the right column is the same for all.
 */
export function SampleJob() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const sample = SAMPLE_JOBS[index]!;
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
    <div className="sample-job-tabs" role="tablist" aria-label="Sample jobs" onKeyDown={onKeyDown}>
      {SAMPLE_JOBS.map((entry, i) => <button key={entry.tab} type="button" role="tab" id={`sample-job-tab-${i}`}
        ref={node => { tabs.current[i] = node; }} aria-selected={i === index} aria-controls="sample-job-panel"
        tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>{entry.tab}</button>)}
    </div>

    <div className="company-job-grid">
      <div className="company-job-overview">
        <div id="sample-job-panel" role="tabpanel" aria-labelledby={`sample-job-tab-${index}`}>
          <h3 className="sample-job-name">{sample.title}</h3>
          <p className="opportunity-meta"><span>{sample.notLive}</span></p>
          <SampleVisual key={sample.tab} visual={sample.visual} />
          <section aria-label="The job">
            <h3>The job, in the site's words</h3>
            <blockquote>{sample.sentence}</blockquote>
            <div className="company-job-success"><h3>What counts as done</h3><p>{sample.done}</p></div>
            <ul aria-label="About the job">{sample.facts.map(line => <li key={line}>{line}</li>)}</ul>
          </section>
          <section aria-label="The story">
            <h3>The story</h3>
            <p>{sample.storyLine}</p>
            <p><a className="sample-job-source" href={sample.storyUrl} target="_blank" rel="noopener noreferrer">{sample.storyLink}
              <span className="sr-only"> (opens in a new tab)</span><ExternalLink size={14} aria-hidden="true" /></a></p>
            <p className="ms-field-hint">{sample.credit}</p>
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
