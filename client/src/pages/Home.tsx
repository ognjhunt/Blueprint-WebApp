import { BareBig, BareButton, BareGroup, BareScreen } from "@/components/bare/Bare";
import { BareSteps } from "@/components/bare/BareForm";
import { PilotPreview } from "@/components/site/PilotPreview";
import { SEO } from "@/components/SEO";
import { FREE_FOR_SITES, HOME_SEO_DESCRIPTION, HOME_SEO_TITLE, HOME_SUB_LINE, HOME_TITLE, HOW_STEPS, HOW_VIDEO_ASIDE, START_JOB } from "@/lib/publicCopy";
import { Camera } from "lucide-react";
import { organizationJsonLd, webPageJsonLd, websiteJsonLd } from "@/lib/seoStructuredData";
import { COMPANIES_HOME_LINK, COMPANIES_PATH } from "@/lib/companyProfiles";
import { captureRegionAheadLine } from "@/data/captureResidency";

export default function Home() {
  return (
    <>
      <SEO title={HOME_SEO_TITLE} description={HOME_SEO_DESCRIPTION} canonical="/" jsonLd={[organizationJsonLd(), websiteJsonLd(),
        webPageJsonLd({ path: "/", name: "Blueprint", description: HOME_SEO_DESCRIPTION })]} />
      <div className="bare-page">
        <div className="bare-home">
          <BareScreen>
            <div className="bare-home-intro">
              <BareBig as="h1" sub={HOME_SUB_LINE}>{HOME_TITLE}</BareBig>
            </div>
            <BareGroup className="bare-home-start">
              <BareButton href="/contact/site-operator" helper={FREE_FOR_SITES}>{START_JOB}</BareButton>
              {/* Before a site starts (owner, 2026-12-02): jobs are listed only from the United States for now. */}
              <p className="bare-helper bare-home-region">{captureRegionAheadLine}</p>
            </BareGroup>
            <BareGroup>
              <BareSteps id="how-it-works" label="How it works" steps={HOW_STEPS.map(step => ({ ...step }))} />
              <p className="bare-home-aside"><Camera size={15} aria-hidden="true" />{HOW_VIDEO_ASIDE}</p>
              <p className="bare-home-companies"><a className="bare-link" href={COMPANIES_PATH}>{COMPANIES_HOME_LINK}</a></p>
            </BareGroup>
          </BareScreen>
          <PilotPreview />
        </div>
      </div>
    </>
  );
}
