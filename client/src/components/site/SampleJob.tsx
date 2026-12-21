import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ClipVideo, reducedMotion, useAutoAdvance } from "./ExampleClips";
import { LineIcon } from "./BenchArt";
import { EXAMPLE_TAG, SAMPLE_JOB, SAMPLE_JOBS } from "@/lib/publicCopy";
import { COMPANY_RESPONSE_LABELS as ANSWER } from "@/lib/companyResponses";
import { EXAMPLE_CLIPS, EXAMPLE_CLIPS_HEAD_NOTE, clipSeconds } from "@/lib/exampleClips";

import { ArrowRight, Bookmark, Eye, Info, LockKeyhole, MoveHorizontal, Server, Warehouse, Pill, ShoppingBasket, Hospital, Coffee, Sprout } from "lucide-react";
import type { SampleJobEntry } from "@/lib/publicCopy";

const icons = { "pack-orders": Warehouse, pharmacy: Pill, "grocery-restock": ShoppingBasket,
  "hospital-carts": Hospital, "cafe-cups": Coffee, "datacentre-cables": Server, "greenhouse-tomatoes": Sprout };
type Reply = "interested" | "needs_something" | "declined";

// Each preview keeps its own in-memory choices. No account, storage or live job actions.
function JobPreview({ entry, active, site, paused, togglePlayback, interact, reset }: {
  entry: SampleJobEntry; active: boolean; site: boolean; paused: boolean; togglePlayback: () => void; interact: () => void; reset: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  if (!active) return null;
  const clip = EXAMPLE_CLIPS.find(c => c.slug === entry.slug)!;
  const Icon = icons[entry.slug as keyof typeof icons] ?? Warehouse;
  const responses = {
    interested: "We’d like to review this job with you and confirm the setup on site.",
    needs_something: entry.question,
    declined: "This job isn’t a fit for our current equipment.",
  };
  const answer = (choice: Reply) => {
    interact();
    setReply(reply === choice ? null : choice);
  };
  return <>
    <div className="fj-legend">
      <div className="fj-meta"><span><Icon />{entry.setting}</span>
        {!site && <button type="button" aria-pressed={saved} onClick={() => { interact(); setSaved(!saved); }}>
          <Bookmark fill={saved ? "currentColor" : "none"} />{saved ? "Saved" : "Save job"}
        </button>}
      </div>
      <h3 className="sample-job-name">{entry.title}<span aria-hidden="true">.</span></h3>
    </div>
    <section className="fj-layout" aria-label="The job">
      <figure className="fj-media">
        <div className="fj-clip">
          <ClipVideo clip={clip} paused={paused} />
          <button type="button" className="fj-watch" onClick={togglePlayback}>
            <LineIcon name={paused ? "play" : "pause"} />{paused ? "Watch example" : "Pause video"}
            <span>0:{String(Math.round(clipSeconds(clip))).padStart(2, "0")}</span>
          </button>
        </div>
        <figcaption><Info /> Computer-generated example. No site footage is shown.</figcaption>
      </figure>
      <aside className="fj-side">
        <div className="fj-estimate">
          <h4>{site ? "Your estimate" : "Site estimate"}</h4>
          <strong>{entry.volume}</strong><span>{entry.unit}</span>
          <dl>
            <div><dt>Hours a week</dt><dd>{entry.hours}</dd></div>
            <div><dt>People on the job</dt><dd>{entry.people}</dd></div>
            <div><dt>Desired start</dt><dd>{entry.start}</dd></div>
            <div><dt>Site approval</dt><dd className={entry.approval === "Approved" ? "fj-approved" : ""}>{entry.approval}</dd></div>
            <div><dt>Trial price</dt><dd>Not set</dd></div>
          </dl>
          {site ? <div className="fj-reply">
            <b>{reply ? "Operator response" : "A question to prepare for"}</b>
            <p>{responses[reply ?? "needs_something"]}</p>
          </div> : <>
            <p><b>Before quoting</b> {entry.question}</p>
            <div className="fj-actions" role="group" aria-label="Try an example response">
              <button type="button" aria-pressed={reply === "needs_something"} onClick={() => answer("needs_something")}>{ANSWER.needs_something}<ArrowRight /></button>
              <button type="button" aria-pressed={reply === "interested"} onClick={() => answer("interested")}>{ANSWER.interested}</button>
              <button type="button" aria-pressed={reply === "declined"} onClick={() => answer("declined")}>{ANSWER.declined}</button>
            </div>
            <div aria-live="polite">{reply && <div role="status" className="fj-reply"><b>Response preview · Nothing sent</b><p>{responses[reply]}</p></div>}</div>
          </>}
        </div>
        <small><LockKeyhole />Site name and exact location stay private until both sides agree to meet.</small>
      </aside>
      <div className="fj-story">
        <h4>{site ? "Your description" : "In the site's words"}</h4>
        <p>{entry.sentence}</p>
        <h4>What counts as done</h4><p>{entry.done}</p>
        <h4>Work area</h4>
        <dl>{entry.area.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {entry.area.some(([label]) => label === "Recording") && <small>Agree on recording with the site before filming.</small>}
        <h4>What a visit needs to confirm</h4>
        <ul><li><MoveHorizontal />{entry.checks[0]}</li><li><Eye />{entry.checks[1]}</li></ul>
      </div>
    </section>
    <div className="fj-foot">
      <small>Fictional job · Preview only. Nothing is sent or saved outside this page.</small>
      <button type="button" onClick={() => {
        setSaved(false);
        setReply(null);
        reset();
      }}>Reset example</button>
    </div>
  </>;
}

export function SampleJob({ note }: { note?: ReactNode } = {}) {
  const [index, setIndex] = useState(0);
  const [site, setSite] = useState(false);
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
        <div className="fj-view" role="group" aria-label="View as">
          <button type="button" aria-pressed={!site} onClick={() => { setChosen(true); setSite(false); }}>Operator</button>
          <button type="button" aria-pressed={site} onClick={() => { setChosen(true); setSite(true); }}>Site</button>
        </div>
        <div className="fj-caption">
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

      <div className="fj-panels">
        {SAMPLE_JOBS.map((entry, i) => <div key={entry.slug} id={`sample-job-panel-${i}`} className="fj-panel-example"
          role="tabpanel" aria-labelledby={`sample-job-tab-${i}`} hidden={i !== index}>
          <JobPreview active={i === index} reset={() => { setChosen(true); setSite(false); }} entry={entry} site={site} paused={paused}
            interact={() => setChosen(true)} togglePlayback={() => { setChosen(true); setPaused(!paused); }} />
        </div>)}
      </div>
    </div>
    <p className="fj-preferences"><strong>{SAMPLE_JOB.preferencesTitle}</strong> {SAMPLE_JOB.preferences}</p>
  </section>;
}
