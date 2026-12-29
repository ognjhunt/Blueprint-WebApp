import { useLandingExample } from "@/lib/useLandingExample";
import { adLanding } from "@/lib/adLanding";
import { useMemo, useState } from "react";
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
  HOME_CLOSING_TITLE, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE,
  SITE_ACTION, POST_PATH, TRUST_CARDS,
} from "@/lib/publicCopy";
import { HOME_CLIPS, clipPoster } from "@/lib/exampleClips";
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

// Campaigns keep the task and prompt from the ad. The service and steps are the same for every visitor.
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
  const [typing, setTyping] = useState(false);
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Fullshift", description: HOME_SEO_DESCRIPTION })]} />
      {/* Where the card sits beside the headline, its first poster is the page's largest paint: ask for it from the head.
          On a phone the card is below the fold and the poster would share the link with the scripts. */}
      <Helmet>
        <link rel="preload" as="image" media="(min-width: 801px)" href={clipPoster(clips[0].slug)} {...{ fetchpriority: "high" }} />
      </Helmet>
      <div className="pp home">
        <section className={paid ? "pp-hero home-hero paid-landing" : "pp-hero home-hero"} aria-labelledby="home-title">
          <div className="home-width home-hero-grid">
            <div className="home-hero-left">
              <div className="home-headline">
                <h1 id="home-title"><Broken text={HOME_TITLE} before="handle this" /></h1>
                <p id="home-summary" className="pp-hero-sub">{landing?.summary ?? HOME_SUB_LINE}</p>
              </div>
              <HeroJobBox paid={paid} starters={landing?.starters} onTypingChange={setTyping} />
            </div>
            <ExampleClipCard key={clips[0].slug} clips={clips} showAnswers={false} holdMotion={typing} />
          </div>
        </section>

        {/* The newest open job, read once the page is idle; its box keeps one height either way (2026-12-11). */}
        {SHOW_OPEN_JOBS && <OpenNowStrip />}

        <section className="home-ownership" id="ownership" tabIndex={-1} aria-labelledby="ownership-heading">
          <div className="home-width home-feature">
            <div>
              <p className="ownership-label">A service we’re exploring</p>
              <h2 id="ownership-heading">You own the robot. <br />We manage it.</h2>
            </div>
            <div className="ownership-copy">
              <p>You’d buy the equipment outright or apply for financing. Fullshift would handle setup, manage the robot’s software, monitor its work and coordinate repairs.</p>
              <p><strong>Prefer to pay for service only?</strong> You can tell us on your results page, along with whether you’d like to test the robot on your own work first.</p>
            </div>
          </div>
        </section>

        <div className="home-width">
          <HowItWorks />

          <section className="home-feature home-trust" id="trust" aria-labelledby="trust-heading">
            <div><h2 id="trust-heading">{paid ? "Example description" : <>What you can <br />count on</>}</h2></div>
            <PublicCards cards={paid ? landing?.cards ?? campaignExamples : TRUST_CARDS} label={paid ? "Example description" : "What you can count on"} />
          </section>
        </div>

        <section className="pp-section pp-band home-end" id="get-started" aria-labelledby="get-started-heading">
          <div className="home-width home-end-row">
            <div>
              <h2 id="get-started-heading"><Broken text={HOME_CLOSING_TITLE} before="do every" /></h2>
              <div className="pp-actions">
                <PublicButton href={POST_PATH}>{SITE_ACTION}</PublicButton>
              </div>
            </div>
            <AssemblyPlate />
          </div>
        </section>
      </div>
    </>
  );
}
