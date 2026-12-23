import { useLandingExample } from "@/lib/useLandingExample";
import { adLanding } from "@/lib/adLanding";
import { useMemo, useState } from "react";
import { HeroJobBox } from "@/components/site/HeroJobBox";
import { ExampleClipCard } from "@/components/site/ExampleClips";
import { HowItWorks } from "@/components/site/HowItWorks";
import { SHOW_OPEN_JOBS } from "@/lib/publicJobs";
import { OpenNowStrip } from "@/components/site/OpenNowStrip";
import { PublicButton, PublicCards, PublicSteps } from "@/components/site/PublicParts";
import { AssemblyPlate } from "@/components/site/BenchArt";
import { SEO } from "@/components/SEO";
import { Helmet } from "@/lib/helmet";
import {
  FIND_JOBS_PATH, FREE_FOR_BOTH, HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE,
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
const campaignSteps = [
  { key: "describe", title: "Describe one job", line: "Tell us what your team handles, how often, and what makes some items harder." },
  { key: "check", title: "See your results", line: "See what a robot arm could do today and what still needs testing at your site." },
  { key: "updates", title: "Hear when there’s a match", line: "Leave your email and we’ll let you know when we find a team for your task." },
];
const campaignExamples = [
  { key: "work", title: "What do you do by hand?", line: "We pick bagged shirts from shelves and pack them in mailers." },
  { key: "volume", title: "How often?", line: "We pack about 300 orders per shift." },
  { key: "exceptions", title: "What changes?", line: "The bags vary in size. We have to spot a torn bag and set it aside." },
];

export default function Home() {
  const example = useLandingExample();
  const paid = !!example;
  const landing = useMemo(() => example && example !== "generic" ? adLanding(example) : undefined, [example]);
  const clips = landing?.clips ?? HOME_CLIPS;
  const summaries = {
    pack: "See if a robot could pack your mix of orders and where it may need help. Free. No email needed.",
    pick: "See if a robot could pick items from your shelves and where it may need help. Free. No email needed.",
    fold: "See if a robot could fold and stack towels in your laundry and where it may need help. Free. No email needed.",
    palletize: "See if a robot could stack cases from your line and where it may need help. Free. No email needed.",
  };
  const [typing, setTyping] = useState(false);
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Fullshift", description: HOME_SEO_DESCRIPTION })]} />
      {/* The hero card's first poster is the page's largest paint: ask for it from the head, before the scripts reach the card. */}
      <Helmet>
        <link rel="preload" as="image" href={clipPoster(clips[0].slug)} {...{ fetchpriority: "high" }} />
      </Helmet>
      <div className="pp home">
        <section className={paid ? "pp-hero home-hero paid-landing" : "pp-hero home-hero"} aria-labelledby="home-title">
          <div className="home-width home-hero-grid">
            <div className="home-hero-left">
              <div className="home-headline">
                <h1 id="home-title"><Broken text={HOME_TITLE} before="handle this" /></h1>
                <p id="home-summary" className="pp-hero-sub">{example && example !== "generic" ? summaries[example] : paid ? "See what a robot could handle today. Free check. No email needed." : <>{HOME_SUB_LINE} <span id="home-free">{FREE_FOR_BOTH}</span></>}</p>
              </div>
              <HeroJobBox paid={paid} starters={landing?.starters} onTypingChange={setTyping} />
            </div>
            <ExampleClipCard key={clips[0].slug} clips={clips} showAnswers={false} estimates={HOME_CLIP_ESTIMATES} holdMotion={typing} />
          </div>
        </section>

        {/* The newest open job, read once the page is idle; its box keeps one height either way (2026-12-11). */}
        {SHOW_OPEN_JOBS && <OpenNowStrip />}

        <div className="home-width">
          {paid ? <section className="home-feature pp-how" id="how-it-works" aria-labelledby="how-it-works-heading">
            <h2 id="how-it-works-heading">How it works</h2>
            <PublicSteps steps={campaignSteps} label="How it works for sites" />
          </section> : <HowItWorks />}

          <section className="home-feature home-trust" id="trust" aria-labelledby="trust-heading">
            <div><h2 id="trust-heading">{paid ? "Example description" : <>What you can <br />count on</>}</h2></div>
            <PublicCards cards={paid ? landing?.cards ?? campaignExamples : TRUST_CARDS} label={paid ? "Example description" : "What you can count on"} />
          </section>
        </div>

        <section className="pp-section pp-band home-end" id="get-started" aria-labelledby="get-started-heading">
          <div className="home-width home-end-row">
            <div>
              <h2 id="get-started-heading">{paid ? <Broken text="What does your team do every shift?" before="do every" /> : <Broken text={HOME_CLOSING_TITLE} before="or " />}</h2>
              <div className="pp-actions">
                <PublicButton href={POST_PATH}>{SITE_ACTION}</PublicButton>
                {!paid && <PublicButton href={FIND_JOBS_PATH} quiet>{I_DEPLOY_ROBOTS}</PublicButton>}
              </div>
            </div>
            <AssemblyPlate />
          </div>
        </section>
      </div>
    </>
  );
}
