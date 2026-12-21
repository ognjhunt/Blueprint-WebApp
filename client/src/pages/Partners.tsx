import { useEffect, useRef, useState } from "react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";
import { currentClaimKey } from "@/lib/claimListing";
import { SEO } from "@/components/SEO";
import { PartnerApplication } from "@/components/site/PartnerApplication";
import { clipPoster, clipSources } from "@/lib/exampleClips";
import { LineIcon } from "@/components/site/BenchArt";
import { SampleJob } from "@/components/site/SampleJob";
import { PublicJobsList } from "@/components/site/PublicJobsList";
import { OPEN_JOBS_NONE_LINE, SHOW_OPEN_JOBS } from "@/lib/publicJobs";
import { PublicButton } from "@/components/site/PublicParts";
import {
  EVERYDAY_ANSWERS, FIND_JOBS_PATH, HOW_COMPANY_STEPS, MEETING_COMMITS_NEITHER, PARTNERS_BENEFITS, PARTNERS_BENEFITS_TITLE, PARTNERS_LEAD,
  PARTNERS_PAGE_NAME, PARTNERS_SEO_DESCRIPTION, PARTNERS_SMALL_PRINT, PARTNERS_TITLE, SAMPLE_JOB, SAMPLE_JOBS, SEE_EXAMPLE_JOBS,
} from "@/lib/publicCopy";

// A deployment company's three steps (`HOW_COMPANY_STEPS`, the same words as the home page's switch), in Bench's numbered
// rows (2026-12-11). Step 1 is its number and title only here: the form above it asks the four fields its line names.
const PAGE_STEPS = HOW_COMPANY_STEPS.map((step, index) => index === 0 ? { key: step.key, title: step.title } : step);

function PackingPreview() {
  const example = SAMPLE_JOBS[0];
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  function play() {
    dialog.current?.showModal();
    // Keep native playback controls available if autoplay is blocked.
    void video.current?.play().catch(() => {});
  }
  return <div className="fj-preview">
    <button type="button" className="fj-play" aria-label={`Play example video: ${example.title}`} aria-haspopup="dialog" onClick={play}>
      <img src={clipPoster(example.slug)} alt="" />
      <LineIcon name="play" />
    </button>
    <div className="fj-details">
      <strong>Example job · 1 of {SAMPLE_JOBS.length}</strong>
      <h2>{example.title}</h2>
      <p>180 orders an hour · Two people</p>
      <a href="#sample-job">{SEE_EXAMPLE_JOBS}<span aria-hidden="true"> →</span></a>
    </div>
    <dialog className="video-dialog" ref={dialog} aria-label={example.title} onClose={() => video.current?.pause()}>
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
          <PackingPreview />
        </div>
        <div id="partner-application" className="fj-panel">
          <PartnerApplication intro={PARTNERS_SMALL_PRINT} />
          {/* Signed in already: straight to the jobs; signed out: the sign-in page, then the jobs. */}
          <p className="fj-access">Already approved? {signedIn
            ? <a href={BROWSE_JOBS_PATH}>See jobs</a> : <a href={jobLibrarySignInHref(claimKey)}>Sign in</a>}</p>
        </div>
      </section>

      {/* The open jobs, one row and one public page each (owner, 2026-12-08 and 2026-12-10); read after the page loads. */}
      {SHOW_OPEN_JOBS && <PublicJobsList onEmptyChange={setNoOpenJobs} />}

      <section className="fj-feature fj-benefits" aria-labelledby="fj-benefits-heading">
        <h2 id="fj-benefits-heading">{PARTNERS_BENEFITS_TITLE}</h2>
        <ul className="fj-benefit-list">
          {PARTNERS_BENEFITS.map(item => <li key={item.key}><strong>{item.title}</strong> {item.line}</li>)}
        </ul>
      </section>

      <section className="fj-feature fj-apply" id="how-it-works" aria-labelledby="how-it-works-heading">
        <h2 id="how-it-works-heading">How it works</h2>
        <ol className="fj-steps" aria-label="How it works for deployment companies">
          {PAGE_STEPS.map((step, index) => <li key={step.key}>
            <span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
            <div><h3>{step.title}</h3>{"line" in step && <p>{step.fact} {step.line}</p>}</div>
          </li>)}
        </ol>
      </section>

      <SampleJob note={SHOW_OPEN_JOBS && noOpenJobs ? <p className="fj-empty" role="status">{OPEN_JOBS_NONE_LINE}</p> : null} />

      {/* What a live job adds to the examples, and how a company answers (once, under the examples). */}
      <section className="fj-feature fj-more" aria-label="On a live job">
        <div>
          <h3>{SAMPLE_JOB.liveAlsoTitle}</h3>
          <p>{SAMPLE_JOB.liveAlso}</p>
        </div>
        <div>
          <h3>How you answer</h3>
          <p>{`Choose ${EVERYDAY_ANSWERS}. ${SAMPLE_JOB.introduction} ${MEETING_COMMITS_NEITHER}`}</p>
          <PublicButton href="#partner-application">{SAMPLE_JOB.cta}</PublicButton>
        </div>
      </section>
    </div>
  </>;
}
