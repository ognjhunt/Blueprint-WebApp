import { useEffect, type ReactNode } from "react";
import { BareButton } from "@/components/bare/Bare";
import { LineIcon } from "@/components/site/BenchArt";
import { SEO } from "@/components/SEO";
import { COMPANY } from "@/data/company";
import { POSTING_OPEN } from "@/lib/client-env";
import type { QuestionsSection } from "@/lib/measurementContract";
import { EVERYDAY_ANSWERS, FREE_FOR_EVERYONE, HOME_US_ONLY, INTRODUCIBLE_ANSWERS, JOBS_THAT_FIT, SITE_ACTION, POST_PATH, QUESTIONS_PATH, QUESTIONS_SEO_DESCRIPTION } from "@/lib/publicCopy";
import { breadcrumbJsonLd, webPageJsonLd } from "@/lib/seoStructuredData";
import { ACCEPT_OFFER_LABEL, REQUEST_PILOT_LABEL } from "@/lib/pilotOffers";
import { simulationOn } from "@/lib/simulationRequest";

type Group = { id: QuestionsSection; title: string; rows: Array<{ key: string; label: string; value: ReactNode }> };

/**
 * Questions: the one details screen for the public pages, in short labelled rows: checking a task privately, what a site pays (nothing), the job
 * packet, how deployment companies respond, the video's privacy, and who we are. Bench's docs layout (2026-12-11): an
 * index of the groups on the left, each group's rows on the right; the footer's About lands on "Who we are".
 */
export default function Beta() {
  // Simulation is switched off (owner, 2026-12-24): the packet's rows name none.
  const simulation = simulationOn();
  const postedJobGroups: Group[] = [
    { id: "job-packet", title: "Your job packet", rows: [
      { key: "packet", label: "What's in it", value: `Your description and answers, a first look and any video you add.${simulation ? " With a video, a company can ask for a simulation." : ""}` },
      { key: "first-look", label: "First look", value: `An estimate of which robots could fit, based on published specs and prior use.${simulation ? "" : " It does not certify performance or safety."}` },
      ...(simulation ? [{ key: "limits", label: "Simulation", value: "A simulation helps companies review your job. It does not certify performance or safety." }] : []),
    ] },
    { id: "deployment-companies", title: "Deployment companies", rows: [
      { key: "responses", label: "Responses", value: `A company can choose ${EVERYDAY_ANSWERS}. We can't promise any will say yes.` },
      { key: "meet", label: "Applicants", value: `You see each company's answer. To meet one that ${INTRODUCIBLE_ANSWERS}, press Accept and we email you each other's details.` },
      // A deployment offer that fits, and its two presses (owner-approved words, stress test J-22).
      { key: "offers", label: "Offers", value: `A company's offer that fits your job shows on your job page. Press ${REQUEST_PILOT_LABEL}, or ${ACCEPT_OFFER_LABEL} if the company sent it.` },
      { key: "company", label: "Setting it up", value: "You agree any work and its terms with the company directly." },
    ] },
    { id: "job-and-video", title: "Your job and video", rows: [
      { key: "video", label: "Video", value: "Optional. Add one any time from your job page. A company can ask you for one." },
      { key: "private", label: "Who sees it", value: "Deployment companies we approve see your job and any video, without sound. Your name and contact details go only to companies you agree to meet." },
      // The older-statement case is said on the job page that asks, not here (owner, 2026-12-01: no "super depth").
      { key: "sharing", label: "Sharing", value: "Posting a job means we share it. You agree to that once, when you post." },
      { key: "stop", label: "Stopping", value: "Withdraw your job or video any time from your job page. It leaves every company's view at once." },
    ] },
  ];
  const groups: Group[] = [
    // Site audit, 2026-12-17: the private check first. Each answer is what the code and the notice do: checking needs no
    // email or account and posts nothing (`SiteCaptureStart`, "Post my job"); private requests are read only by verified
    // staff after signup, and each update email is one staff-approved match (docs/legal/private-task-updates.md);
    // the job check sends screened task text on the visitor’s press (`ADVICE_VERSION`);
    // a stop code from any email at /post#stop-updates deletes the request; active requests last 365 days.
    { id: "checking", title: "Checking a job", rows: [
      { key: "posts", label: "Does checking post my job?",
        value: `No. Checking is private and needs no email or account.${POSTING_OPEN ? " A job is posted only if you later press “Post my job”." : ""}` },
      { key: "private-request", label: "Who sees my private request?",
        value: "Only Fullshift staff can see your private request. We don’t post it or pass it to deployment companies." },
      { key: "ai", label: "What goes to AI?",
        value: "When you check a job, we send the description and any follow-up response to OpenAI, and any video to Google. Pay entered only in the calculator stays in your browser unless you choose to include it in your private review. Leave out names, contact details and confidential information." },
      { key: "check-storage", label: "What does Fullshift save when I check a job?",
        value: `Even without an account or email, we privately keep the submitted description, any video, result and technical details for one year, including failed checks. Authorized staff use them to understand demand and improve job checks. Companies cannot see them. Deleting an email request leaves the check in place. For help deleting a check, contact ${COMPANY.contacts.privacy} with the approximate time and a description of the work.` },
      { key: "invitation", label: "What if I use an email invitation?",
        value: "If you submit a check from a personalized link, authorized staff can see which message and original recipient it came from. Staff can also see when the link was opened, and whether someone started typing, pressed the check button, saw a result or signed up. They never see what you type before you send it. This includes forwarded links. We keep the invitation details for one year. Turning off website analytics stops us recording these steps. A check you submit is still linked to the invitation. Opening a link alone creates no job check and signing up for updates is optional." },
      { key: "emails", label: "What will trigger an email?",
        value: "Requesting a review or a setup alert sends an email code. A confirmed review lets Fullshift follow up about this job. A setup alert lets us email you once when an approved setup meets your requirements." },
      { key: "stop", label: "How do I stop updates?",
        value: <>Every email has a stop code. Enter it at <a href={`${POST_PATH}#stop-updates`}>{`${POST_PATH}#stop-updates`}</a> to stop progress reports, leave the monthly roundup or delete the request. We keep active requests for one year unless you delete them sooner.</> },
    ] },
    { id: "scope", title: "For sites", rows: [
      { key: "cost", label: "Cost of a job check", value: FREE_FOR_EVERYONE },
      { key: "ownership", label: "Could Fullshift manage a robot for me?",
        value: "We’re exploring a service where you buy or finance the robot and Fullshift sets it up, monitors its work and coordinates repairs. The free check doesn’t apply for financing, place an order or book a trial. Usage and management are separate from the equipment. Service starts after both sides accept the agreed production shifts." },
      { key: "jobs", label: "Jobs", value: JOBS_THAT_FIT },
      POSTING_OPEN ? { key: "where", label: "Where", value: "We post jobs from sites in the United States." }
        : { key: "where", label: "Where", value: `${HOME_US_ONLY}.` },
      ...(POSTING_OPEN ? [] : [{ key: "posting", label: "Can I post my job?",
        value: "No. You can request a private review with Fullshift." }]),
    ] },
    // What a posted job holds, who answers it and who sees it: only while a job can be posted.
    ...(POSTING_OPEN ? postedJobGroups : []),
    { id: "who-we-are", title: "Who we are", rows: [
      { key: "company", label: "Company", value: COMPANY.name },
      { key: "address", label: "Address", value: COMPANY.mailingAddress },
      { key: "email", label: "Email", value: <a href={`mailto:${COMPANY.contacts.hello}`}>{COMPANY.contacts.hello}</a> },
      { key: "privacy", label: "Privacy", value: <a href={`mailto:${COMPANY.contacts.privacy}`}>{COMPANY.contacts.privacy}</a> },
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
      <SEO title="Questions | Fullshift" description={QUESTIONS_SEO_DESCRIPTION} canonical={QUESTIONS_PATH} jsonLd={[
        webPageJsonLd({ path: QUESTIONS_PATH, name: "Fullshift questions", description: QUESTIONS_SEO_DESCRIPTION }),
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
          <BareButton href={POST_PATH}>{SITE_ACTION}</BareButton>
        </div>
      </div>
    </>
  );
}
