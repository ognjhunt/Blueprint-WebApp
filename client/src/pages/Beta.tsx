import { useEffect, type ReactNode } from "react";
import { BareButton } from "@/components/bare/Bare";
import { LineIcon } from "@/components/site/BenchArt";
import { SEO } from "@/components/SEO";
import { COMPANY } from "@/data/company";
import { EVERYDAY_ANSWERS, FREE_FOR_EVERYONE, INTRODUCIBLE_ANSWERS, JOBS_THAT_FIT, POST_JOB, POST_PATH, QUESTIONS_PATH, QUESTIONS_SEO_DESCRIPTION } from "@/lib/publicCopy";
import { breadcrumbJsonLd, webPageJsonLd } from "@/lib/seoStructuredData";
import { ACCEPT_OFFER_LABEL, REQUEST_PILOT_LABEL } from "@/lib/pilotOffers";

type Group = { id: string; title: string; rows: Array<{ key: string; label: string; value: ReactNode }> };

/**
 * Questions: the one details screen for the public pages, in short labelled rows: what a site pays (nothing), the job
 * packet, how deployment companies respond, the video's privacy, and who we are. Bench's docs layout (2026-12-11): an
 * index of the groups on the left, each group's rows on the right; the footer's About lands on "Who we are".
 */
export default function Beta() {
  const groups: Group[] = [
    { id: "scope", title: "For sites", rows: [
      { key: "cost", label: "Cost", value: FREE_FOR_EVERYONE },
      { key: "jobs", label: "Jobs", value: JOBS_THAT_FIT },
      { key: "where", label: "Where", value: "We post jobs from sites in the United States." },
    ] },
    { id: "job-packet", title: "Your job packet", rows: [
      { key: "packet", label: "What's in it", value: "Your job description and answers, a first look, any video you add, and a simulation of your site if you add a video and a company asks for one." },
      { key: "first-look", label: "First look", value: "An estimate of which robots could fit, based on published specs and prior use." },
      { key: "limits", label: "Simulation", value: "A simulation helps companies review your job. It does not certify performance or safety." },
    ] },
    { id: "deployment-companies", title: "Deployment companies", rows: [
      { key: "responses", label: "Responses", value: `A company can choose ${EVERYDAY_ANSWERS}. We can't promise any will say yes.` },
      { key: "meet", label: "Applicants", value: `You see each company's name and website with its answer. To meet a company that ${INTRODUCIBLE_ANSWERS}, press Accept beside it. We email the company your email address and the place you gave us, and email you theirs.` },
      // A deployment offer that fits, and its two presses (owner-approved words, stress test J-22).
      { key: "offers", label: "Offers", value: `A company's offer that fits your job shows on your job page. Press ${REQUEST_PILOT_LABEL}, or ${ACCEPT_OFFER_LABEL} if the company sent it.` },
      { key: "company", label: "Setting it up", value: "You agree any work and its terms with the company directly." },
    ] },
    { id: "job-and-video", title: "Your job and video", rows: [
      { key: "video", label: "Video", value: "Optional. Add one any time from your job page. A company can ask you for one." },
      { key: "private", label: "Who sees it", value: "We share your job, your answers and its city and state, and any video without its sound, with the deployment companies we approve. Your name, address and contact details go to a company only if you accept it." },
      // The older-statement case is said on the job page that asks, not here (owner, 2026-12-01: no "super depth").
      { key: "sharing", label: "Sharing", value: "Posting a job means we share it. You agree to that once, when you post." },
      { key: "stop", label: "Stopping", value: "You can withdraw your job, or stop us using your video, at any time from your job page. Your job then leaves every company's view at once. We ask any company that saved a copy to delete it, but we cannot take that copy back." },
    ] },
    { id: "who-we-are", title: "Who we are", rows: [
      { key: "company", label: "Company", value: COMPANY.legalName },
      { key: "address", label: "Address", value: COMPANY.mailingAddress },
      { key: "email", label: "Email", value: <a href={`mailto:${COMPANY.emails.hello}`}>{COMPANY.emails.hello}</a> },
      { key: "privacy", label: "Privacy", value: <a href={`mailto:${COMPANY.emails.privacy}`}>{COMPANY.emails.privacy}</a> },
    ] },
  ];
  // The footer's About opens this page at "Who we are" (`/questions#who-we-are`). The page is drawn after the browser has
  // looked for that section, so it is found here, once, and focused, as Bench draws it (outlined).
  useEffect(() => {
    let id = "";
    try { id = decodeURIComponent(window.location.hash.slice(1)); } catch { id = ""; }
    const section = id ? document.getElementById(id) : null;
    if (!section || !section.matches(".b-docs-body > section")) return;
    section.tabIndex = -1;
    section.scrollIntoView?.({ block: "start" });
    section.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <SEO title="Questions | Blueprint" description={QUESTIONS_SEO_DESCRIPTION} canonical={QUESTIONS_PATH} jsonLd={[
        webPageJsonLd({ path: QUESTIONS_PATH, name: "Blueprint questions", description: QUESTIONS_SEO_DESCRIPTION }),
        breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Questions", path: QUESTIONS_PATH }]),
      ]} />
      <div className="bench-page bench-width b-pad b-docs">
        <div className="b-index">
          <a className="b-back" href="/#how-it-works"><LineIcon name="prev" />Back</a>
          <h1>Questions</h1>
          <nav className="b-index-links" aria-label="On this page">
            {groups.map(group => <a key={group.id} href={`#${group.id}`}>{group.title}</a>)}
          </nav>
        </div>
        <div className="b-docs-body">
          {groups.map(group => <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`}>
            <h2 id={`${group.id}-title`}>{group.title}</h2>
            <dl className="b-facts">{group.rows.map(row => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
          </section>)}
          <BareButton href={`${POST_PATH}?source=beta`}>{POST_JOB}</BareButton>
        </div>
      </div>
    </>
  );
}
