import { useState } from "react";
import { HeroJobBox, clipPlaceholder } from "@/components/site/HeroJobBox";
import { ExampleClipCard } from "@/components/site/ExampleClips";
import { JobExampleTiles, PublicButton, PublicCards, PublicSection, PublicSteps } from "@/components/site/PublicParts";
import { SEO } from "@/components/SEO";
import {
  FIND_JOBS_PATH, FREE_FOR_BOTH, HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE,
  HOW_STEPS, HOW_VIDEO_ASIDE, I_DEPLOY_ROBOTS, POST_JOB, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { HOME_CLIPS } from "@/lib/exampleClips";
import { JOB_EXAMPLES, JOB_EXAMPLES_LEAD, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { organizationJsonLd, webPageJsonLd, websiteJsonLd } from "@/lib/seoStructuredData";
import { captureRegionAheadLine } from "@/data/captureResidency";

/**
 * The home page (2026-12-06 redesign): a two-sided job board in one look. The hero says who it is for, with the site's
 * button and the company's way in; then six example jobs to start from, each with its line drawing, the site's three
 * steps (the company's are on Find jobs since 2026-12-09), three points on privacy, approval and cost as a plain list,
 * and the two buttons again. The example job card beside the hero plays six computer-made clips with example company answers (owner, 2026-12-10: the clips in the hero card, six here and six on /jobs); it is invented and says so.
 */
export default function Home() {
  // Preview only: `?hero=b` is the job box in the hero, `?hero=c` the same with a placeholder that follows the clip. No param: today's hero.
  const [variant] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("hero") ?? "");
  const [clip, setClip] = useState<string | null>(null);
  const tight = variant === "c" || variant === "c1" || variant === "c2"; // C: no example tiles under the hero
  const box = variant === "b" || tight;
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Blueprint", description: HOME_SEO_DESCRIPTION })]} />
      <div className="pp">
        <section className="pp-hero" aria-labelledby="home-title">
          <div className="pp-wrap pp-hero-grid">
            <div className="pp-hero-copy">
              <h1 id="home-title">{HOME_TITLE}</h1>
              <p className="pp-hero-sub">{HOME_SUB_LINE}</p>
              {box ? <HeroJobBox examples={variant === "c2" ? "row" : tight ? "grid" : "chips"} placeholder={tight ? clipPlaceholder(clip) : undefined} /> : <>
                <div className="pp-actions home-start">
                  <PublicButton href={POST_PATH} describedBy="home-free">{POST_JOB}</PublicButton>
                  <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>
                </div>
                <p className="pp-note" id="home-free">{FREE_FOR_BOTH}</p>
                {/* Before a site starts (owner, 2026-12-02): jobs are listed only from the United States for now. */}
                <p className="pp-note pp-note-quiet home-region">{captureRegionAheadLine}</p>
              </>}
            </div>
            <ExampleClipCard clips={HOME_CLIPS} showAnswers onClipChange={tight ? setClip : undefined} />
          </div>
        </section>

        {!tight && <PublicSection id="examples" label={JOB_EXAMPLES_TITLE} lead={JOB_EXAMPLES_LEAD}>
          <JobExampleTiles examples={JOB_EXAMPLES} label={JOB_EXAMPLES_TITLE} />
        </PublicSection>}

        {/* The site's three steps only (2026-12-09); a deployment company's three are on Find jobs, beside its application. */}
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
    </>
  );
}
