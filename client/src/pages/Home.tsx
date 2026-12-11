import { HeroJobBox } from "@/components/site/HeroJobBox";
import { ExampleClipCard } from "@/components/site/ExampleClips";
import { HowItWorks } from "@/components/site/HowItWorks";
import { OpenNowStrip } from "@/components/site/OpenNowStrip";
import { PublicButton, PublicCards, PublicSection } from "@/components/site/PublicParts";
import { SEO } from "@/components/SEO";
import { Helmet } from "@/lib/helmet";
import {
  FIND_JOBS_PATH, FREE_FOR_BOTH, HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE,
  I_DEPLOY_ROBOTS, POST_JOB, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { HOME_CLIPS, clipPoster } from "@/lib/exampleClips";
import { organizationJsonLd, webPageJsonLd, websiteJsonLd } from "@/lib/seoStructuredData";

/**
 * The home page (2026-12-06 redesign, hero 2026-12-10): a two-sided job board in one look. The hero says who it is for and
 * holds the "Describe the job" box, six example buttons (each with its line drawing) that fill it, Continue and the company's
 * way in; then the site's three steps (the company's are on Find jobs since 2026-12-09), three points on privacy, approval and cost as a plain list,
 * and the two buttons again. The example job card beside the hero plays six computer-made clips with example company answers (owner, 2026-12-10: the clips in the hero card, six here and six on /jobs); it is invented and says so. The box's placeholder types itself out and is not tied to the clip (owner, 2026-12-11).
 */
export default function Home() {
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Blueprint", description: HOME_SEO_DESCRIPTION })]} />
      {/* The hero card's first poster is the page's largest paint: ask for it from the head, before the scripts reach the card. */}
      <Helmet>
        <link rel="preload" as="image" href={clipPoster(HOME_CLIPS[0].slug)} {...{ fetchpriority: "high" }} />
      </Helmet>
      <div className="pp">
        <section className="pp-hero home-hero" aria-labelledby="home-title">
          <div className="pp-wrap pp-hero-grid">
            <div className="pp-hero-copy">
              <h1 id="home-title">{HOME_TITLE}</h1>
              <p className="pp-hero-sub">{HOME_SUB_LINE}</p>
              <HeroJobBox />
            </div>
            <ExampleClipCard clips={HOME_CLIPS} showAnswers />
          </div>
        </section>

        {/* The newest open job, read once the page is idle; its box keeps one height either way (2026-12-11). */}
        <OpenNowStrip />

        {/* The site's three steps, or a deployment company's three (owner, 2026-12-10: replaces 2026-12-09's item 3). */}
        <PublicSection id="how-it-works" label="How it works" className="pp-how" split>
          <HowItWorks />
        </PublicSection>

        <PublicSection id="trust" label="What you can count on" split>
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
