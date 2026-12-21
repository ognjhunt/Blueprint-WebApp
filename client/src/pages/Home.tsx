import { useState } from "react";
import { HeroJobBox } from "@/components/site/HeroJobBox";
import { ExampleClipCard } from "@/components/site/ExampleClips";
import { HowItWorks } from "@/components/site/HowItWorks";
import { SHOW_OPEN_JOBS } from "@/lib/publicJobs";
import { OpenNowStrip } from "@/components/site/OpenNowStrip";
import { PublicButton, PublicCards } from "@/components/site/PublicParts";
import { AssemblyPlate } from "@/components/site/BenchArt";
import { SEO } from "@/components/SEO";
import { Helmet } from "@/lib/helmet";
import {
  FIND_JOBS_PATH, HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE,
  I_DEPLOY_ROBOTS, SITE_ACTION, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { HOME_CLIPS, HOME_CLIP_ESTIMATES, clipPoster } from "@/lib/exampleClips";
import { organizationJsonLd, webPageJsonLd, websiteJsonLd } from "@/lib/seoStructuredData";

/** A title's closing full stop in the accent colour, as the Fullshift concept screen sets it. The text is unchanged. */
function Stop({ text }: { text: string }) {
  return /[.?]$/.test(text) ? <>{text.slice(0, -1)}<span className="pp-stop">{text.slice(-1)}</span></> : <>{text}</>;
}

/** A title broken before its last words on a wide screen (Bench's `<br>`): the space stays in the text, so it reads as one line. */
function Broken({ text, before }: { text: string; before: string }) {
  const at = text.lastIndexOf(before);
  if (at <= 0) return <Stop text={text} />;
  return <>{text.slice(0, at).trimEnd()} <br /><Stop text={text.slice(at)} /></>;
}

/**
 * The home page (2026-12-06 redesign, hero 2026-12-10, Bench look 2026-12-11): a two-sided job board in one look. The hero
 * says who it is for and holds the description box ("What do you do, and what would you like to improve?"), six example buttons (each with its drawn task) that fill it,
 * Continue and the company's way in; the example job card beside it plays six computer-made clips (owner, 2026-12-10)
 * and, under the pack-orders clip, the example estimate (owner, 2026-12-16), invented and saying so. Then the newest open job, How it works (the site's three steps or a
 * deployment company's three), three points on privacy, approval and cost, and the closing band with the two buttons again.
 * The box's placeholder types itself out and is not tied to the clip (owner, 2026-12-11). While the box has focus or holds
 * words the card stands still (site audit, 2026-12-17: "Pause motion while the user types"); see `holdMotion`.
 */
export default function Home() {
  const [typing, setTyping] = useState(false);
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Fullshift", description: HOME_SEO_DESCRIPTION })]} />
      {/* The hero card's first poster is the page's largest paint: ask for it from the head, before the scripts reach the card. */}
      <Helmet>
        <link rel="preload" as="image" href={clipPoster(HOME_CLIPS[0].slug)} {...{ fetchpriority: "high" }} />
      </Helmet>
      <div className="pp home">
        <section className="pp-hero home-hero" aria-labelledby="home-title">
          <div className="home-width home-hero-grid">
            <div className="home-hero-left">
              <div className="home-headline">
                <h1 id="home-title"><Broken text={HOME_TITLE} before="do your" /></h1>
                <p className="pp-hero-sub">{HOME_SUB_LINE}</p>
              </div>
              <HeroJobBox onTypingChange={setTyping} />
            </div>
            <ExampleClipCard clips={HOME_CLIPS} showAnswers={false} estimates={HOME_CLIP_ESTIMATES} holdMotion={typing} />
          </div>
        </section>

        {/* The newest open job, read once the page is idle; its box keeps one height either way (2026-12-11). */}
        {SHOW_OPEN_JOBS && <OpenNowStrip />}

        <div className="home-width">
          {/* The site's three steps, or a deployment company's three (owner, 2026-12-10). */}
          <HowItWorks />

          <section className="home-feature home-trust" id="trust" aria-labelledby="trust-heading">
            <div><h2 id="trust-heading">What you can <br />count on</h2></div>
            <PublicCards cards={TRUST_CARDS} label="What you can count on" />
          </section>
        </div>

        <section className="pp-section pp-band home-end" id="get-started" aria-labelledby="get-started-heading">
          <div className="home-width home-end-row">
            <div>
              <h2 id="get-started-heading"><Broken text={HOME_CLOSING_TITLE} before="or " /></h2>
              <div className="pp-actions">
                <PublicButton href={POST_PATH}>{SITE_ACTION}</PublicButton>
                <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>
              </div>
            </div>
            <AssemblyPlate />
          </div>
        </section>
      </div>
    </>
  );
}
