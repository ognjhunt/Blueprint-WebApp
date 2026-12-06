import { PilotPreview } from "@/components/site/PilotPreview";
import { JobExampleTiles, PublicButton, PublicCards, PublicSection, PublicSteps } from "@/components/site/PublicParts";
import { SEO } from "@/components/SEO";
import {
  FIND_JOBS_PATH, FREE_FOR_BOTH, HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE, HOW_COMPANY_STEPS,
  HOW_FOR_COMPANIES, HOW_FOR_SITES, HOW_STEPS, HOW_VIDEO_ASIDE, I_DEPLOY_ROBOTS, POST_JOB, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { JOB_EXAMPLES, JOB_EXAMPLES_LEAD, JOB_EXAMPLES_TITLE } from "@/lib/jobExamples";
import { organizationJsonLd, webPageJsonLd, websiteJsonLd } from "@/lib/seoStructuredData";
import { captureRegionAheadLine } from "@/data/captureResidency";

/**
 * The home page (2026-12-06 redesign): a two-sided job board in one look. The hero says who it is for, with the site's
 * button and the company's way in; then six example jobs to start from, each side's three steps, three cards on privacy,
 * approval and cost, and the two buttons again. The example job card beside the hero is invented and says so.
 */
export default function Home() {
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
              <div className="pp-actions home-start">
                <PublicButton href={POST_PATH} describedBy="home-free">{POST_JOB}</PublicButton>
                <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>
              </div>
              <p className="pp-note" id="home-free">{FREE_FOR_BOTH}</p>
              {/* Before a site starts (owner, 2026-12-02): jobs are listed only from the United States for now. */}
              <p className="pp-note pp-note-quiet home-region">{captureRegionAheadLine}</p>
            </div>
            <PilotPreview />
          </div>
        </section>

        <PublicSection id="examples" label={JOB_EXAMPLES_TITLE} lead={JOB_EXAMPLES_LEAD}>
          <JobExampleTiles examples={JOB_EXAMPLES} label={JOB_EXAMPLES_TITLE} />
        </PublicSection>

        <PublicSection id="how-it-works" label="How it works" className="pp-how">
          <div className="pp-tracks">
            <div className="pp-track">
              <h3 className="pp-track-title">{HOW_FOR_SITES}</h3>
              <PublicSteps steps={HOW_STEPS} label={`How it works ${HOW_FOR_SITES.toLowerCase()}`} titleAs="h4" />
              <p className="pp-note pp-note-quiet">{HOW_VIDEO_ASIDE}</p>
            </div>
            <div className="pp-track">
              <h3 className="pp-track-title">{HOW_FOR_COMPANIES}</h3>
              <PublicSteps steps={HOW_COMPANY_STEPS} label={`How it works ${HOW_FOR_COMPANIES.toLowerCase()}`} titleAs="h4" />
            </div>
          </div>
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
