import { SEO } from "@/components/SEO";
import { CurrentLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { COMPANY } from "@/data/company";
import { TERMS_VERSION, legalEffectiveDate } from "@/lib/legalAcceptance";

type Section = { title: string; paragraphs?: readonly string[]; items?: readonly string[] };

/** Sharing is the service (owner, 2026-11-12): the sentences every page and email say the same way. */
export const SHARING_SENTENCE = "Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound, and any simulation we build from it. If you tell us what counts as the job done, we share that too.";
export const CONTACT_DETAILS_SENTENCE = "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.";
export const COMPANY_USE_SENTENCE = "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.";
export const WITHDRAWAL_SENTENCE = "You can withdraw your job at any time from its page. It then leaves every company's view at once, and we ask any company that saved a copy to delete it. We cannot take back a copy a company has already saved.";
export const OLDER_JOB_SENTENCE = "A job started before November 12, 2026 is shared with companies only after you agree to share it on the job's page.";
/**
 * A job posted from its description, with no video (owner, 2026-11-29): when it is shared (`server/utils/describedJob.ts`:
 * description authority 2026-11-29.v7, a site in the United States, a proven poster, a description with no contact detail
 * or street address). The same constant on both pages.
 */
export const NO_VIDEO_JOB_SENTENCE = "We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.";
/**
 * A site with several jobs (owner, 2026-11-28; `server/utils/sitePoster.ts`): what a company looking at one of them is
 * shown. The same constant on both pages.
 */
export const OTHER_JOBS_SENTENCE = "When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address.";
/**
 * A site's record on Blueprint (owner, 2026-12-09): what a deployment company reading one of the site's jobs is shown of
 * the site, without its name or address. The same constant on both pages; `termsCoverSiteRecord` in
 * `client/src/lib/legalAcceptance.ts` lists the Terms versions that say it.
 */
export const SITE_RECORD_SENTENCE = "A deployment company looking at one of your jobs also sees your record on Blueprint, without your name or your address: how many jobs you have posted and the month of the first, how many companies you have agreed to meet, how many site visits and deployments followed and how those deployments went, how quickly you usually look at a company's application, and, once three companies have answered, how many said they would work with you again. The record counts the jobs you post under these Terms or later ones, and a job you withdraw stays in the counts.";
/**
 * A deployment company's own AI agent (owner, 2026-12-09): it may read a site's job and answer it with a key the company
 * creates, held to the company's limits. The same constant on both pages; `termsCoverAgentReading` in
 * `client/src/lib/legalAcceptance.ts` lists the Terms versions that say it.
 */
export const AGENT_READING_SENTENCE = "A deployment company may let its own AI agent read your job and answer it. The agent, and the AI service it runs on, are held to the same limits as the company, and an answer sent by an agent is marked for you as sent by the company's AI agent.";
/**
 * What a site can do when a company it agreed to meet drops out (owner, 2026-11-21; "agreed to meet" since 2026-12-01.1).
 * Written out here, not imported, so this page's digest covers it; `pilotReplacementPolicy` in
 * `client/src/lib/evaluationPricing.ts` says the same.
 */
export const REPLACEMENT_SENTENCE = "If a company you agreed to meet drops out, you can accept another company that applied.";
/**
 * What a company's answer shows a site, and when its contact details go. Since 2026-11-25.2 (owner, 2026-11-25) a company
 * answers Apply, Not a fit or Need more details; a "Tested it: can do" stored before still reads and can be accepted
 * (`INTRODUCIBLE_RESPONSE_STATES`, `client/src/lib/companyResponses.ts`), so this sentence keeps it in a short clause.
 * Since 2026-11-29.1 it also names the introduction a deployment offer makes (owner, 2026-11-28: the site asks and the
 * company confirms, or the company chose to be introduced as soon as a site asks; `autoIntroduceAgreement`). Since
 * 2026-12-01.1 it says "agree to meet" for an introduction, with the same meaning (owner, 2026-12-01).
 */
export const COMPANY_APPLICATION_SENTENCE = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.";
/**
 * The Pipeline is starting to put models from public libraries (Google Scanned Objects, NVIDIA SimReady) into the
 * simulation a deployment company downloads. They are under CC BY 4.0, which forbids adding terms that restrict a
 * recipient's use (section 2(a)(5)(B)), and Blueprint does not own them (owner, 2026-11-23). It sits in section 6, right
 * after what Blueprint owns, so it covers everyone, the section for deployment companies included.
 */
export const LIBRARY_MODEL_SENTENCE = "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it.";

export const termsSections: readonly Section[] = [
  {
    title: "1. The Service",
    paragraphs: [
      "Blueprint helps a site find a deployment company for one of its recurring jobs. A site posts a job by describing it: a sentence about the job, the place, an email and answers to a few questions. A video is optional: the site can add one at any time, and can change its description. From what the site gives us we make a job packet: the site's description of the job and its answers, its video without its sound if it adds one, our first look at which kinds of robot most likely fit, a simulation of the site with the job's object in it when one is built, and what counts as the job done if the site tells us. A deployment company can ask for a simulation on a job that has a video. Blueprint does not test any robot in the simulation. Once the simulation can be downloaded, a deployment company may test its own robot in it, using its own tools.",
      `${SHARING_SENTENCE} An approved deployment company can answer Apply, Not a fit or Need more details. The site sees each answer. On a job with no video, a company can ask for one: the first time a company asks, we email the site once, without naming the company.`,
      "An approved deployment company can publish up to three standing deployment offers, one for each kind of job it takes: each with the kinds of job, its limits and its own terms. A site whose job fits an offer on paper, from what the site told us and what the company says it takes, sees it on its job's page and can ask for it. A company can also send its offer to a job that fits. When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press means the site and the company have agreed to meet.",
      "The Service is in beta. Features may change, be limited, or be withdrawn, and we may pause or stop work on a job, for example to protect a site's privacy or the integrity of a result.",
      "A simulation is a bounded estimate. It is not a physical test, a safety assessment, or a guarantee of how a robot will perform at a real site, and it does not certify physical performance or safety. Any physical pilot is agreed directly between the site and the deployment company. The deployment company is responsible for installation and operation, and the site and the others responsible for the work approve the safety plan. After a site and a company agree to meet, we ask both sides what happened, up to three times (14, 45 and 90 days later), and record their answers on the job. When they agree a deployment on Blueprint, each of them can mark how it is going and report a problem on the job's page, which we send to the other by email, and we ask each of them once how it went, when it stops or its agreed length ends.",
      "Other providers help us run the Service; our Privacy Policy lists them. Their own terms apply to the services they provide.",
    ],
  },
  {
    title: "2. Accounts",
    items: [
      "Give accurate information and keep it current. You must be at least 18 and able to enter a contract.",
      "Keep your password secure. You are responsible for activity under your account.",
      "Tell us promptly at " + COMPANY.emails.support + " if you think your account has been misused.",
    ],
  },
  {
    title: "3. For sites: your authority, your footage and who sees your job",
    items: [
      "When you submit a job description, you confirm that you are authorized to share it on behalf of the site. When you send a video, you confirm that you are authorized to record the site and to let Blueprint use the recording as these Terms describe.",
      "Job footage may show people, including hands or arms doing the job, and a phone video can also record what people nearby say. Share only footage you are authorized to share. Before recording, tell the people in the work area that you are recording and that the video will be shared with Blueprint and with the robot deployment companies we approve. Get any permission the law or your own policies require from people who can be seen or heard. Some laws require everyone's consent before a conversation is recorded, so avoid recording conversations and turn sound off where your camera allows. Do not submit footage if you cannot meet these conditions.",
      "Blueprint keeps your original upload as received for the uses and retention periods in our Privacy Policy. We remove its sound before any automated review, before sending footage to an AI or 3D-processing provider, and before a deployment company sees it, and we do not analyze speech. Blueprint and the providers listed in our Privacy Policy may process the recording and derived frames to draft the job description and build the simulation. We do not remove people from the footage or from frames taken from it, and we do not blur them. For a job started under a version of our Privacy Policy published before November 17, 2026, we still blur faces in the frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound.",
      "Avoid recording screens, documents and restricted areas where you can.",
      "You grant Blueprint a non-exclusive license to use your footage, photos and job details to provide the Service for your job: to make the job packet and the simulation, show you companies' responses, and share your job with the deployment companies we approve as this section describes. We do not license your recording to anyone for training without your written agreement.",
      SHARING_SENTENCE,
      NO_VIDEO_JOB_SENTENCE,
      `${CONTACT_DETAILS_SENTENCE} A deployment company's answer reaches you with its name and website, with its contact details taken out. An answer given before November 23, 2026 reaches you under an alias. An estimate a deployment company gives with its answer is its own, given before a site visit. It is not a quote, and Blueprint does not check or guarantee it. When you accept a company that applied, or you and a company agree to meet through a deployment offer, we give the company your email, the place you gave us and any name you gave us for the site or for yourself, and give you its name and contact details, and its booking link if it gave one. We send both by email.`,
      "A deployment offer you see is the company's own, given before a site visit. Its terms are not a quote, and Blueprint does not check or guarantee them. A company may choose to agree to meet as soon as a site asks for its offer: then your request is all it takes to meet.",
      "Beside your description, companies may see a short summary of your job that an automated step picks from the words of your description after that check. You see it on your job's page and can remove it there.",
      OTHER_JOBS_SENTENCE,
      SITE_RECORD_SENTENCE,
      COMPANY_USE_SENTENCE,
      AGENT_READING_SENTENCE,
      WITHDRAWAL_SENTENCE,
      OLDER_JOB_SENTENCE,
      "Free for sites and for deployment companies.",
      "Blueprint charges no fee for and takes no percentage of any pilot or deployment. If the site goes ahead, the site and the deployment company agree the physical pilot's dates, scope and any price directly, and the deployment company or its integrator contracts for the physical work.",
      REPLACEMENT_SENTENCE,
    ],
  },
  {
    title: "4. For deployment companies",
    items: [
      "A deployment company applies for an account, and Blueprint approves each company. An approved company signs in, sees the jobs sites have shared, and can answer each one: Apply, Not a fit or Need more details.",
      `${COMPANY_APPLICATION_SENTENCE} If you give an estimate with your answer, the site sees it as an estimate before a site visit, not a quote.`,
      "If you publish a deployment offer, a site whose job fits it on paper sees your company's name, your website and its icon, and your terms. If you publish it under the current offer statement, we also list your company on Blueprint for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, shown as your own claim, with your record on Blueprint: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again. What you state about insurance, safety, repairs, remote operation and camera footage is shown on your page and to a site with your offer or your application, as your own statement. Your terms are shown only to a site whose job fits your offer. We fetch the icon from your website and keep a copy. If you ask us to, we read your public website to draft your offer for you to check; nothing is published until you publish it. A booking link you give with your offer reaches a site only once you both agree to meet.",
      "You may use a job only to decide whether you can do it. You may not pass it on, use it to train software, or keep it after we ask you to delete it.",
      "You may let your own AI agent read jobs and answer them for you with an agent key you create. Your agent is held to the same limits as you, anything sent with your key is sent by you, and the AI service your agent uses may process a job only to do that for you.",
      "Blueprint does not charge companies today, and no price has been set.",
    ],
  },
  {
    title: "5. Acceptable use",
    items: [
      "Do not record a site or submit data you are not authorized to share.",
      "Do not break the law, infringe others' rights, or misuse other people's personal information.",
      "Do not attack, probe, overload or reverse engineer the Service, or access it by automated means other than the public jobs feed and the agent interface described on our AI agents page, within their limits.",
      "Do not present a simulation result as a physical test result or a safety certification.",
    ],
  },
  {
    title: "6. Ownership",
    paragraphs: [
      `You keep ownership of the content you give us. Blueprint owns the Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms give you, including a site's right to withdraw its job. ${LIBRARY_MODEL_SENTENCE} If you send us feedback, we may use it without obligation to you.`,
    ],
  },
  {
    title: "7. Disclaimers",
    paragraphs: [
      "The Service is provided “as is” and “as available”, as a beta. To the fullest extent the law allows, Blueprint disclaims all warranties, express or implied, including merchantability, fitness for a particular purpose, accuracy and non-infringement. We do not warrant that the Service will be uninterrupted or error-free, or that a result will predict how a robot performs at a real site.",
    ],
  },
  {
    title: "8. Limitation of liability",
    paragraphs: [
      "To the fullest extent the law allows, Blueprint is not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or goodwill, arising from or related to the Service. Blueprint's total liability for all claims related to the Service is limited to the greater of the amounts you paid Blueprint in the 12 months before the claim arose and $100.",
      "Some places do not allow these limits, so they may not all apply to you.",
    ],
  },
  {
    title: "9. Indemnity",
    paragraphs: [
      "You will defend and indemnify Blueprint against third-party claims arising from content you submit, including recordings you were not authorized to make, or from your breach of these Terms or of the law.",
    ],
  },
  {
    title: "10. Suspension and termination",
    paragraphs: [
      "You can stop using the Service and close your account at any time. We may suspend or end your access if you breach these Terms, if your use creates a security or legal risk, or if we stop offering the Service. The license in section 3 for jobs you already sent, and sections 6, 7, 8, 9 and 12, survive termination.",
    ],
  },
  {
    title: "11. Changes to these Terms",
    paragraphs: [
      "We may update these Terms. We post each new version here with its effective date, and email account holders before a material change takes effect. A change that asks something new of you applies to you only once you agree to it.",
    ],
  },
  {
    title: "12. Governing law and general terms",
    paragraphs: [
      "These Terms are governed by the laws of the State of Delaware, without regard to conflict-of-law rules, and disputes will be heard in the state or federal courts located in Delaware. These Terms, together with any written agreement you sign with us, are the entire agreement about the Service; a signed agreement controls where it differs. If a provision is unenforceable, the rest remains in effect. You may not assign these Terms without our consent. We may send notices to your account email.",
    ],
  },
];

export default function Terms() {
  return <>
    <SEO title="Terms of Service | Blueprint" description={`The terms for using Blueprint, from ${COMPANY.legalName}.`} canonical="/terms" />
    <article className="ms-legal ms-container">
      <h1>Terms of Service</h1>
      <p>Effective {legalEffectiveDate(TERMS_VERSION)}</p>
      <CurrentLegalVersionNote document="terms" />
      <p>
        These Terms are an agreement between you and {COMPANY.legalName} (&ldquo;Blueprint&rdquo;, &ldquo;we&rdquo;),{" "}
        {COMPANY.mailingAddress}. They apply to tryblueprint.io, the private job links we send and Blueprint
        accounts (the &ldquo;Service&rdquo;). If you use the Service for a company, you accept these Terms on its
        behalf and confirm you are authorized to. If you do not agree, do not use the Service.
      </p>
      {termsSections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          {section.items && <ul>{section.items.map((item) => <li key={item}>{item}</li>)}</ul>}
        </section>
      ))}
      <section>
        <h2>Contact</h2>
        <p>
          Questions about these Terms: <a href={`mailto:${COMPANY.emails.legal}`}>{COMPANY.emails.legal}</a>.
          By post: {COMPANY.legalName}, {COMPANY.mailingAddress}.
        </p>
      </section>
    </article>
  </>;
}
