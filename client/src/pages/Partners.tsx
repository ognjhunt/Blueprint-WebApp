import { useEffect, useRef, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { currentClaimKey } from "@/lib/claimListing";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { ClipVideo } from "@/components/site/ExampleClips";
import { EXAMPLE_CLIPS, clipPoster, clipSources } from "@/lib/exampleClips";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { LineIcon } from "@/components/site/BenchArt";
import { SampleJob } from "@/components/site/SampleJob";
import { PublicJobsList } from "@/components/site/PublicJobsList";
import { OPEN_JOBS_NONE_LINE, SHOW_OPEN_JOBS } from "@/lib/publicJobs";
import {
  FIND_JOBS_PATH, PARTNERS_LEAD,
  PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_SMALL_PRINT, PARTNERS_TITLE, SAMPLE_JOBS, SEE_EXAMPLE_JOBS,
} from "@/lib/publicCopy";

/** Not the packing job: it already leads the home page and the example jobs below (owner, 2026-12-22). */
const PREVIEW_INDEX = SAMPLE_JOBS.findIndex(entry => entry.slug === "grocery-restock");

/**
 * One example clip beside the application, playing on its own, muted and on a loop, like the other example clips (owner, 2026-12-22).
 * It stands still while paused, under "reduce motion", while the larger player is open and while the visitor types in the form (`holdMotion`).
 * The poster is a plain image under the video, so the prerendered page shows it before the video is given its sources.
 */
function ExamplePreview({ holdMotion }: { holdMotion: boolean }) {
  const example = SAMPLE_JOBS[PREVIEW_INDEX]!;
  const clip = EXAMPLE_CLIPS.find(c => c.slug === example.slug)!;
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const [choice, setPaused] = useState<boolean>();
  const paused = choice ?? reduced;
  const [open, setOpen] = useState(false);
  function enlarge() {
    setOpen(true);
    dialog.current?.showModal();
    // Keep native playback controls available if autoplay is blocked.
    void video.current?.play().catch(() => {});
  }
  return <div className="fj-preview">
    <div className="fj-play">
      <img src={clipPoster(example.slug)} alt="" />
      <ClipVideo clip={clip} paused={paused || open || holdMotion} />
      <button type="button" className="fj-enlarge" aria-label={`Open larger video: ${example.title}`} aria-haspopup="dialog" onClick={enlarge} />
      <button type="button" className="clip-toggle" aria-label={paused ? "Play preview" : "Pause preview"} onClick={() => setPaused(!paused)}>
        <LineIcon name={paused ? "play" : "pause"} />
      </button>
    </div>
    <div className="fj-details">
      <strong>Example job · {PREVIEW_INDEX + 1} of {SAMPLE_JOBS.length}</strong>
      <h2>{example.title}</h2>
      <p>{example.volume} {example.unit} · {example.people} people</p>
      <a href="#sample-job">{SEE_EXAMPLE_JOBS}<span aria-hidden="true"> →</span></a>
    </div>
    <dialog className="video-dialog" ref={dialog} aria-label={example.title} onClose={() => { video.current?.pause(); setOpen(false); }}>
      <button type="button" aria-label="Close preview" onClick={() => dialog.current?.close()}><LineIcon name="close" /></button>
      <p>Computer-made example, not a real site.</p>
      <video ref={video} playsInline controls preload="none" aria-label={example.title}>
        {clipSources(example.slug).map(source => <source key={source.src} {...source} />)}
      </video>
    </dialog>
  </div>;
}

export default function Partners() {
  const signedIn = Boolean(useOptionalAuth()?.currentUser);
  // Set once the open-jobs list has been read without a filter: true when no job is open and none is shown only to approved companies.
  const [noOpenJobs, setNoOpenJobs] = useState(false);
  // A listing's claim key from the address (`claimListing.ts`), read once drawn so the first draw matches the prerendered page.
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setClaimKey(currentClaimKey()); }, []);
  const [typing, setTyping] = useState(false);
  // Keep native fragment navigation, including repeat clicks and links from other pages.
  // The heading and form change height as fields wrap or stack on smaller screens.
  useEffect(() => {
    const application = document.getElementById("partner-application");
    if (!application) return;
    const measure = () => application.style.setProperty("--application-half-height", `${application.offsetHeight / 2}px`);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(application);
    return () => observer.disconnect();
  }, []);
  // The page loads after the browser has looked for the anchor, so /jobs#sample-job opens on the example jobs here.
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#sample-job" || hash === "#partner-application") document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: "start" });
  }, []);
  return <>
    <SEO title={`${PARTNERS_PAGE_NAME} | Fullshift`} description={PARTNERS_SEO_DESCRIPTION} canonical={FIND_JOBS_PATH} />
    <div className="find-jobs bench-page">
      <section className="fj-intro" aria-labelledby="find-jobs-title">
        <div className="fj-pitch">
          <h1 id="find-jobs-title">{PARTNERS_TITLE}</h1>
          <p className="fj-lead">{PARTNERS_LEAD}</p>
          <ExamplePreview holdMotion={typing} />
        </div>
        <div id="partner-application" className="fj-panel" tabIndex={-1} onFocus={event => setTyping(event.target.matches("input, textarea, select"))}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setTyping(false); }}>
          <PartnerApplication intro={PARTNERS_SMALL_PRINT} />
          {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
          <p className="fj-access">Already approved? {signedIn
            ? <a href={BROWSE_JOBS_PATH}>See jobs</a> : <a href={jobLibrarySignInHref(claimKey)}>Sign in</a>}</p>
        </div>
      </section>

      {/* The open jobs, one row and one public page each (owner, 2026-12-08 and 2026-12-10); read after the page loads. */}
      {SHOW_OPEN_JOBS && <PublicJobsList onEmptyChange={setNoOpenJobs} />}

      <SampleJob
        note={SHOW_OPEN_JOBS && noOpenJobs ? <p className="fj-empty" role="status">{OPEN_JOBS_NONE_LINE}</p> : null}
        accessLink={!signedIn && <a className="fj-return" href="#partner-application">
          Request access for your company<span aria-hidden="true"> ↑</span>
        </a>}
      />
    </div>
  </>;
}
