import "@/components/site/example-clips.css";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";
import { PilotPreview } from "@/components/site/PilotPreview";
import { ClipGallery, ClipTiles, ExampleClipCard } from "@/components/site/ExampleClips";
import { JobExampleTiles, PublicButton, PublicCards, PublicSection, PublicSteps } from "@/components/site/PublicParts";
import {
  FIND_JOBS_PATH, FREE_FOR_BOTH, HOME_CLOSING_TITLE, HOW_STEPS, HOW_VIDEO_ASIDE, HOME_SUB_LINE, HOME_TITLE, I_DEPLOY_ROBOTS, POST_JOB, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_LEAD, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { captureRegionAheadLine } from "@/data/captureResidency";

/**
 * Development-only (`/dev/example-clips?option=a|b|c`): the home page as it would look with the example clips in one of
 * three places. Mirrors `pages/Home.tsx`; the real home page is not changed. Registered only when `import.meta.env.DEV`.
 */
const OPTIONS = [
  { key: "a", label: "A: hero card" },
  { key: "b", label: "B: example tiles" },
  { key: "c", label: "C: gallery" },
] as const;

export default function ExampleClipsPreview() {
  const requested = typeof window === "undefined" ? "a" : new URLSearchParams(window.location.search).get("option");
  const option = OPTIONS.some(o => o.key === requested) ? (requested as "a" | "b" | "c") : "a";
  // Bare route, wrapped here in the home page's own layout ("/" is a minimal public path; this path is not).
  return (
    <MinimalSiteLayout path="/">
      <nav className="clip-switcher" aria-label="Preview option">
        <span>Preview only, not the real home page:</span>
        {OPTIONS.map(o => <a key={o.key} href={`/dev/example-clips?option=${o.key}`} aria-current={o.key === option ? "page" : undefined}>{o.label}</a>)}
      </nav>
      <div className="pp">
        <section className="pp-hero" aria-labelledby="home-title">
          <div className="pp-wrap pp-hero-grid">
            <div className="pp-hero-copy">
              <h1 id="home-title">{HOME_TITLE}</h1>
              <p className="pp-hero-sub">{HOME_SUB_LINE}</p>
              <div className="pp-actions home-start">
                <PublicButton href={POST_PATH} describedBy="home-free">{POST_JOB}</PublicButton>
                <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>
              </div>
              <p className="pp-note" id="home-free">{FREE_FOR_BOTH}</p>
              <p className="pp-note pp-note-quiet home-region">{captureRegionAheadLine}</p>
            </div>
            {option === "a" ? <ExampleClipCard /> : <PilotPreview />}
          </div>
        </section>

        <PublicSection id="examples" label={JOB_EXAMPLES_TITLE} lead={JOB_EXAMPLES_LEAD}>
          {option === "b"
            ? <ClipTiles examples={JOB_EXAMPLES} label={JOB_EXAMPLES_TITLE} />
            : <JobExampleTiles examples={JOB_EXAMPLES} label={JOB_EXAMPLES_TITLE} />}
        </PublicSection>

        {option === "c" && (
          <PublicSection id="example-clips" label="Example jobs in video" lead="What a job can look like once a company puts a robot to work on it.">
            <ClipGallery />
          </PublicSection>
        )}

        <PublicSection id="how-it-works" label="How it works" className="pp-how">
          <PublicSteps steps={HOW_STEPS} label="How it works for sites" />
          <p className="pp-note pp-note-quiet">{HOW_VIDEO_ASIDE}</p>
        </PublicSection>

        <PublicSection id="trust" label="What you can count on">
          <PublicCards cards={TRUST_CARDS} label="What you can count on" />
        </PublicSection>

        <PublicSection id="get-started" label="Get started" title={HOME_CLOSING_TITLE} tone="band">
          <div className="pp-actions">
            <PublicButton href={POST_PATH}>{POST_JOB}</PublicButton>
            <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>
          </div>
        </PublicSection>
      </div>
    </MinimalSiteLayout>
  );
}
