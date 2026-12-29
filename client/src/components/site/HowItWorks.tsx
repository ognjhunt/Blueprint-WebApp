import { PublicSteps } from "@/components/site/PublicParts";
import { HOW_STEPS, HOW_VIDEO_ASIDE } from "@/lib/publicCopy";

export function HowItWorks() {
  return <section className="home-feature pp-how" id="how-it-works" tabIndex={-1} aria-labelledby="how-it-works-heading">
    <div>
      <h2 id="how-it-works-heading">How it works</h2>
      <p className="how-intro">Start with a private job check today. If there’s a fit, here’s how a managed service could work.</p>
    </div>
    <PublicSteps steps={HOW_STEPS} label="How it works for sites" after={{ describe: <span>{HOW_VIDEO_ASIDE}</span> }} />
  </section>;
}
