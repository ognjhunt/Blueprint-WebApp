import { useRef, useState, type KeyboardEvent } from "react";
import { PublicSteps } from "@/components/site/PublicParts";
import {
  COMPANY_APPLICATION_PATH, HOW_COMPANY_APPLY, HOW_COMPANY_STEPS, HOW_STEPS, HOW_TAB_COMPANIES, HOW_TAB_SITES, HOW_VIDEO_ASIDE,
} from "@/lib/publicCopy";

const TABS = [
  { key: "sites", label: HOW_TAB_SITES },
  { key: "companies", label: HOW_TAB_COMPANIES },
] as const;

/**
 * The home page's "How it works" (owner, 2026-12-10): a switch between the site's three steps (the default, with "Add a video
 * any time") and a deployment company's three (with a link to the application on Find jobs). A tab list, as the example jobs
 * on Find jobs have (`SampleJob.tsx`): arrow keys, Home and End move between the two. Both panels share one grid cell, so the
 * section keeps the taller one's height and nothing moves when it switches.
 */
export function HowItWorks() {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const select = (next: number, focus = false) => { setIndex(next); if (focus) tabs.current[next]?.focus(); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = TABS.length - 1;
    const to = event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0 : event.key === "End" ? last : null;
    if (to === null) return;
    event.preventDefault();
    select(to, true);
  };
  return <div className="how-switch">
    <div className="how-tabs" role="tablist" aria-label="How it works" onKeyDown={onKeyDown}>
      {TABS.map((tab, i) => <button key={tab.key} type="button" role="tab" id={`how-tab-${tab.key}`} ref={node => { tabs.current[i] = node; }}
        aria-selected={i === index} aria-controls={`how-panel-${tab.key}`} tabIndex={i === index ? 0 : -1} onClick={() => select(i)}>{tab.label}</button>)}
    </div>
    <div className="how-panels">
      <div className="how-panel" id="how-panel-sites" role="tabpanel" aria-labelledby="how-tab-sites" hidden={index !== 0}>
        <PublicSteps steps={HOW_STEPS} label="How it works for sites" />
        <p className="pp-note pp-note-quiet">{HOW_VIDEO_ASIDE}</p>
      </div>
      <div className="how-panel" id="how-panel-companies" role="tabpanel" aria-labelledby="how-tab-companies" hidden={index !== 1}>
        <PublicSteps steps={HOW_COMPANY_STEPS} label="How it works for deployment companies" />
        <p className="pp-note pp-note-quiet"><a className="how-apply" href={COMPANY_APPLICATION_PATH}>{HOW_COMPANY_APPLY} <span aria-hidden="true">→</span></a></p>
      </div>
    </div>
  </div>;
}
