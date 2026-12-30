import { Shield, SlidersHorizontal, SquareStack, Waypoints } from "lucide-react";
import { SEO } from "@/components/SEO";
import { openCookieSettings } from "@/components/CookieConsent";
import { PreviousLegalVersionNote } from "@/components/site/LegalVersionNotes";
import { COMPANY } from "@/data/company";
import { PREVIOUS_PRIVACY_URL, PREVIOUS_PRIVACY_VERSION, legalEffectiveDate } from "@/lib/legalAcceptance";

/**
 * The sharing promises (owner, 2026-11-12), written out here so this page's digest pins its own words. They match the
 * Terms word for word (`client/tests/pages/privacy-promise-consistency.test.ts`).
 */
export const SHARING_SENTENCE = "Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound. If you tell us what counts as the job done, we share that too.";
export const CONTACT_DETAILS_SENTENCE = "We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.";
export const COMPANY_USE_SENTENCE = "A deployment company may use your job only to decide whether it can do it. It may not pass it on, use it to train software, or keep it after we ask it to delete it.";
export const WITHDRAWAL_SENTENCE = "You can withdraw your job at any time from its page. It then leaves every company's view at once, and we ask any company that saved a copy to delete it. We cannot take back a copy a company has already saved.";
export const OLDER_JOB_SENTENCE = "A job started before November 12, 2026 is shared with companies only after you agree to share it on the job's page.";
export const COMPANY_APPLICATION_SENTENCE = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.";
export const NO_VIDEO_JOB_SENTENCE = "We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.";
export const OTHER_JOBS_SENTENCE = "When a deployment company looks at one of your listed jobs, we tell it how many other listed jobs you have, and how many of them are at the same place, and show them to it, without your name or your address.";

export const privacyPolicySections = [
  {
    title: "What we collect",
    body:
      "What you give us: your name, work email, company, role and phone number; the site and job you describe; your answers to our questions about the job; account details; and messages you send us. After a site and a company agree to meet, we ask the site and the deployment company what happened, and keep their answers. When they agree a deployment on Fullshift, we keep the terms they agreed, what each of them marks and reports about it, including any problem either reports, and their answers about how it went. If a site and a deployment company agree to share a physical pilot's outcomes with Fullshift, we may also receive its scope, milestones and operating measurements under those permissions. When you open a job from the link we email you, we record that you did, so we know the job is yours. Deployment companies give us their company's name, a contact name, email and website, and their answers about jobs; a company that publishes a deployment offer also gives us its terms, the kinds of job it takes, where it works, the robots it uses, the past work it enters and any booking link, and we fetch the icon from its website and keep a copy. A company may also state whether it carries liability insurance, who does the risk assessment, what it does if a robot stops, whether a person operates the robot from off site and what it does with camera footage. We keep a record of each time a site and a company agree to meet. Nothing is charged today; Stripe holds the records of payments made before the free beta. When you check a job on our website, we keep your description, the result and any video you add, without its sound. No deployment company sees a check. What we collect automatically: your IP address, browser and device type, pages you visit, and errors the website runs into. When we email you a personal link to our website, we keep the address we sent it to and record when the link is first opened, when someone first types, presses the check button, sees a result or signs up on that visit, and when the link was last used. Our staff see this, so they know whether the link was used and whether to write to you again. We do not record what is typed before it is sent. If you forward the link, or an email security tool opens it, that shows as your link being used. What we collect from public sources: when a site gives us a work email, we read the public website at that email's domain and keep a short private note of what it says about the business: its name, industry, what it makes or does, its rough size and the places it names.",
    icon: SquareStack,
  },
  {
    title: "Site footage",
    body:
      `A video on a posted job is optional and is for deployment companies to look at. When a site films its job, we receive the video and photos, when and where they were taken, and the phone's motion and depth data where available. A phone video can show people and can include sound, such as conversations nearby. We keep the original upload as received, including any sound, for the uses and retention periods in this policy. We remove the sound before any automated review of the footage, before sending it to an AI or 3D-processing provider, and before a deployment company sees it, and we do not analyze speech. We and our listed processing providers use the footage to check it, to draft and check the job description and to see which robots could fit. ${SHARING_SENTENCE} We do not remove people from job footage or blur them. Fullshift and the listed processing providers, Google included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in any frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. We ask sites to avoid screens and paperwork.`,
    icon: Waypoints,
  },
  {
    title: "How we use it",
    body:
      "To run the Service: to reply to you; to set up your job or account; to check a job you describe on our website, for which OpenAI reads your description and what your video shows, and Google Gemini reads the video; to learn from the job checks we keep what sites need, and to improve them; to draft the job description and see which robots could fit; to share each job with the deployment companies we approve; to take names and contact details out of what a site or a deployment company writes before the other side reads it, and to pick a short standard summary of a job from the site's words; to read answers to our questions about the site out of the words a site wrote; to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to Fullshift: we never show it to a deployment company; to show a site the deployment offers that fit its job, and to list on Fullshift the companies that publish an offer under the current offer statement; to read a deployment company's public website, when it asks us to, to draft its offer for it to check; to tell a deployment company looking at one of a site's listed jobs about that site's other listed jobs; to email a site when a company asks for its video, and, when a site asks, a link to the list of its jobs; to give a site and a company each other's contact details when they agree to meet, and ask both sides afterwards what happened; to show on a company's page its record on Fullshift and what it states about itself; to record a physical pilot's outcomes only under the parties' agreed permissions; to send the emails you need, such as a job update or a company's answer; to keep the Service secure and prevent fraud; to see how the website is used so we can improve it; to see whether the personal links we email are used; and to meet our legal obligations. We do not sell personal information, and we do not use your footage to train AI models without your written agreement. The only use that California law could treat as sharing for cross-context behavioral advertising is Meta advertising measurement, described below. It starts on for visitors in the United States, and you can turn it off at any time.",
    icon: Shield,
  },
  {
    title: "Your choices",
    body:
      `Depending on where you live, you can ask to access, correct, delete or get a copy of your personal information, object to or restrict how we use it, and withdraw consent you gave, including consent to use your footage. ${WITHDRAWAL_SENTENCE} You can also change your privacy choices for website analytics and advertising measurement at any time, and we treat a Global Privacy Control or Do Not Track signal from your browser as a choice to keep both off.`,
    icon: SlidersHorizontal,
  },
] as const;

export const capturePrivacyAnnex = [
  // Sharing is the service (owner, 2026-11-12): the video goes, without its sound, to the deployment companies Fullshift
  // approves, only so they can decide whether they can do the job. Name, address and contacts go only when the site and a
  // company agree to meet.
  ["Your video", `We and our listed providers use your recording to check it, to draft and check the job description and to see which robots could fit. It is shared, without its sound, only with the robot deployment companies we approve, and only so they can decide whether they can do the job. ${COMPANY_USE_SENTENCE}`],
  ["People in job footage", "We do not remove people from job footage or blur them. Fullshift and the listed processing providers, Google included, receive the footage, with its sound removed, or frames from it as recorded, which can show people. For a job started under a version of this policy published before November 17, 2026, we still blur faces in any frames we send to World Labs to rebuild the work area. Companies see your video as you filmed it, without its sound. You must have authority to submit the footage, tell people in the work area that you are recording and sharing the video with Fullshift and with the robot deployment companies we approve, and obtain any permission the law requires from people who can be seen or heard."],
  ["Sound", "Phone videos can record sound, including conversations; Fullshift's browser recorder films without it. We keep an uploaded original as received, remove the sound before any automated review, before sending footage to an AI or 3D-processing provider and before a deployment company sees it, and do not analyze speech. Avoid filming conversations, and turn sound off where your camera allows."],
  ["Simulations", "We no longer build simulations of sites, and we no longer offer or show them to sites or deployment companies. If we built one from your footage before January 2, 2027, we and the listed processing providers used the footage, with its sound removed, or frames from it, to do that. We keep it for 365 days after the job closes or the contract ends. If you withdraw your job, our deletion process removes it with the footage. A copy a deployment company saved earlier stays under the same limits as the rest of your job."],
  ["Screens and paperwork", "Avoid them when filming where practical: companies see your video as you filmed it."],
  ["Location", "Used to tie the job to the right site. A deployment company sees the city, state and country of the job, not the address you typed."],
  ["Deployment companies", `${SHARING_SENTENCE} ${NO_VIDEO_JOB_SENTENCE} ${CONTACT_DETAILS_SENTENCE} ${OTHER_JOBS_SENTENCE} ${OLDER_JOB_SENTENCE}`],
  ["Withdrawal", WITHDRAWAL_SENTENCE],
  ["After agreeing to meet", "We ask the site and the deployment company what happened, up to three times (14, 45 and 90 days after they agreed to meet), and record their answers on the job. If you agree a deployment on Fullshift, each side can mark how it is going and report a problem, which we send to the other side by email, and we ask each side once how it went, when it stops or its agreed length ends. We do not show the other side your answer to whether you would work with them again on its own: a company's page shows only a count of what sites answered, once three have answered, and a company's answer about a site is shown to nobody. If the site and the company also agree to share a pilot's records with us, that agreement sets what we receive, who may see it and how it may be used."],
];

export const rolePrivacyAnnex = [
  {
    title: "Deployment companies",
    body: `Your account holds your company's name, the contact details you give us, your answers about jobs and any deployment offer you publish. ${COMPANY_APPLICATION_SENTENCE} When you and a site agree to meet, we give you the site's email, the place it gave us and any name it gave us. If you publish your offer under the current offer statement, we list your company on Fullshift for anyone to see: your name, your website and its icon, the jobs you take, where you work, the robots you use and the past work you enter, with your record on Fullshift: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed, how each deployment went as you and the site recorded it, and, once three sites have answered, how many said the success rule was met and how many said they would work with you again. What you state about insurance, safety, repairs, remote operation and camera footage is shown on your page and to a site with your offer or your application, as your own statement. Your terms are shown only to a site whose job fits your offer on paper.`,
  },
  {
    title: "Sites",
    body: "Your job holds your contact details, the place or address you gave us, the job description, your answers to our questions, your footage if you added it, the answers deployment companies gave, the deployment offers you asked for or accepted, the companies you agreed to meet and what each side told us happened after.",
  },
];

/** What starts the retention clock for a job's records. */
export const jobClosedDefinition =
  "A job closes on the earliest of: the site owner asking us to close or delete the job; the site owner withdrawing permission to use the recording (for the footage, from that moment); or 12 months passing with no activity on the job from the site, a deployment company or Fullshift.";

/**
 * The one retention schedule. It replaced a second, vaguer list that sat above
 * it and disagreed with it.
 *
 * Storage configuration describes implementation, not permission to extend
 * the earlier site-facing promise. A later account acceptance never changes
 * the terms of existing footage. The remaining notice/legal review and
 * scheduled-deletion gap are tracked in the counsel packet.
 */
export const betaRetentionSchedule = [
  {
    record: "Site footage and capture data",
    defaultWindow: "Existing recordings keep their original retention terms; longer retention requires separate authorization",
    notes: "The video, photos, timestamps, motion and depth data, the frames and any blurred copies we make from them and store with them, and the record of the site's authority and privacy review. Recordings collected under the version of this policy effective October 13, 2026 keep its 180 days after the job closes schedule, subject to applicable legal holds. Publishing this update, reaching its effective date, or accepting it later does not extend that period for existing recordings. A proposed period of at least 7 years for newly collected recordings requires legal review and the notice and authorization applicable to those recordings before it can apply. Our storage does not currently delete originals automatically on a schedule; that configuration does not override the applicable retention terms. Withdrawal and verified deletion requests use our deletion process, after we confirm the request and check for any legal hold. When a site withdraws permission, we stop using the recording from that moment.",
  },
  {
    record: "Temporary processing files",
    defaultWindow: "14 days after they are created",
    notes: "Scratch files from processing footage that sit in our temporary processing storage, unless a legal hold applies. Frames and any blurred copies stored with the capture are kept like the capture.",
  },
  {
    record: "Simulations, company answers, agreements to meet and reports",
    defaultWindow: "365 days after the job closes or the contract ends",
    notes: "Any simulation we built before January 2, 2027, the answers deployment companies gave, agreements to meet, what each side told us happened after, and reports. Physical pilot records are included only under a separate agreement, which may set a different retention period and permitted use.",
  },
  {
    record: "Account and contact details",
    defaultWindow: "While your account or job is open",
    notes: "Deleted or anonymized after you close your account, your job closes, or we complete a verified deletion request, unless a record below still needs them.",
  },
  {
    record: "Personal links we email",
    defaultWindow: "365 days after we made the link",
    notes: "The address we sent the link to, our own label for the message, and when the link was opened and used. We delete it sooner if you ask.",
  },
  {
    record: "Job checks on our website",
    defaultWindow: "One year after the check",
    notes: "The description, the result, technical details and any video the check used, without its sound. A video no check used is deleted after one day. We delete a check sooner if you ask and we can find it.",
  },
  {
    record: "Support and privacy requests",
    defaultWindow: "90 days after the request is closed",
    notes: "The messages and the record of what we did.",
  },
  {
    record: "Payment, tax, security and legal records",
    defaultWindow: "As long as the law requires",
    notes: "Includes records of payments made before the free beta. US tax records are typically kept for up to 7 years. Records under a legal hold, or needed to investigate fraud or a security incident, are kept until the matter is resolved.",
  },
] as const;

export const privacyRightsRequestSteps = [
  `Email ${COMPANY.emails.privacy} from the address on your account, or include enough detail for us to find your records and confirm they are yours. Tell us what you would like us to do.`,
  "We acknowledge your request within 10 business days and complete it within 30 calendar days of confirming your identity. If we need longer, we tell you why.",
  "We may keep some information when the law requires it, or when it is needed for a payment record, a legal claim, fraud prevention or security. If so, we tell you what we kept and why.",
  "We do not charge for a request, and we do not treat you differently for making one. An authorized agent can make a request for you with your written permission.",
] as const;

/** California (CCPA as amended by the CPRA). */
export const californiaPrivacyRows = [
  ["Selling", "We do not sell personal information, and we have not sold it in the past 12 months. We do not knowingly sell or share the personal information of anyone under 16."],
  ["Sharing for advertising", "While Meta advertising measurement is on, the Meta Pixel tells Meta about visits to our public pages and steps such as a completed job check, so we can see which ads work. California law can treat that as sharing personal information for cross-context behavioral advertising. It starts on for visitors in the United States. You can turn it off at any time in your privacy choices, linked in the footer of every page."],
  ["Global Privacy Control", "If your browser sends a Global Privacy Control or Do Not Track signal, we treat it as your request to opt out of sale and sharing: website analytics and Meta advertising measurement stay off for as long as it sends one."],
  ["Sensitive information", "We do not use sensitive personal information to infer characteristics about you, and we use it only as needed to provide the Service."],
  ["Your rights", "California residents can ask to know, access, correct or delete their personal information and to opt out of sale or sharing, as described above, without being treated differently for asking."],
] as const;

/** Every provider that can receive personal information, by what it does. */
export const privacySubprocessorCategories = [
  {
    category: "Hosting and storage",
    providers: [
      ["Google Cloud and Firebase", "Accounts and sign-in, database, file storage, hosting"],
      ["Render", "Application and API hosting and background jobs"],
      ["Backblaze B2", "Storage for uploaded footage"],
      ["DigitalOcean", "Hosting for our internal operations tools, which can receive the company and job details from a request"],
    ],
  },
  {
    category: "Payment records",
    providers: [["Stripe", "Records, receipts and refunds of payments made before the free beta. No new charges are made during the beta."]],
  },
  {
    category: "Email and communication",
    providers: [
      ["Resend", "Sending the emails the Service sends you"],
      ["Google Workspace", "Our email and documents"],
      ["Slack", "Internal alerts to our team, which can include your name, email and job"],
      ["Notion", "Internal operations and support records"],
      ["Twilio", "Text messages that send a filming link to a phone number you give us"],
    ],
  },
  {
    category: "Analytics, advertising measurement and error monitoring",
    providers: [
      ["Google Analytics", "Website analytics, only while website analytics is on"],
      ["PostHog", "Website analytics, only while website analytics is on"],
      ["Meta Pixel", "Measuring which of our ads on Meta work, only while Meta advertising measurement is on. Meta receives the event name and time, a measurement page address, your IP address and browser information, and may connect them to its own accounts and ads"],
      ["Sentry", "Error reports from the website, which can include your browser, IP address and the page you were on"],
    ],
  },
  {
    category: "Maps and content delivery",
    providers: [
      ["Google Maps Platform", "Address suggestions when you type a site's location"],
      ["Photon (Komoot)", "Address suggestions when Google's are unavailable"],
      ["Google Fonts and Cloudflare (cdnjs)", "Deliver fonts and open-source scripts to your browser, which receive your IP address"],
    ],
  },
  {
    category: "Abuse prevention",
    providers: [["Google reCAPTCHA Enterprise, through Firebase App Check", "Confirming that a job submission or footage upload comes from our website rather than an automated script"]],
  },
  {
    category: "AI, 3D processing and compute",
    providers: [
      ["OpenAI", "Reading what the site wrote about the job and frames from its video to draft the job description and see which robots could fit, taking names and contact details out of what sites and deployment companies write, picking a short summary of a job from the site's words, turning a company's question into one we ask sites with similar jobs, reading a deployment company's website when it applies or asks us to draft its offer, reading the public website of the company a site's work email names, drafting replies, and sorting incoming requests"],
      ["Google Gemini", "Watching site footage, with its sound removed, and frames from it, together with what the site wrote about the job, to check the footage, to draft and check the job description and to see which robots could fit"],
      ["Meta", "Only for simulations started before January 2, 2027: outlining objects and areas in site footage, with its sound removed"],
      ["Anthropic", "May read what the site wrote about the job and frames from its video to draft the job description and see which robots could fit, draft replies, and sort incoming requests, for jobs started and requests sent under the version of this policy effective November 13, 2026, or a later one. For earlier jobs: only drafting the job description from video frames, when the site chose that option. Also reading the public website of the company a site's work email names, and drafting and sorting internal work where we configure it"],
      ["DeepSeek", "Drafting and sorting internal work, where we configure it"],
      ["World Labs", "Only for simulations started before January 2, 2027: rebuilding a work area as a 3D scene from site footage, with its sound removed"],
      ["Vast.ai", "Only for simulations started before January 2, 2027: cloud GPU servers that build and check them"],
    ],
  },
] as const;

export const betaResidencyTransferRows = [
  {
    label: "Where we operate",
    detail:
      "Fullshift's beta serves sites and deployment companies in the United States, and our providers process data mainly in the United States.",
  },
  {
    label: "Outside the United States",
    detail:
      "If you contact us from outside the United States, your information is transferred to and processed in the United States. We work with a site or company outside the United States only under signed transfer terms, such as standard contractual clauses.",
  },
  {
    label: "Provider limits",
    detail:
      "Each provider receives only what it needs for the function listed above, under contract, and may not use it for its own purposes. The one exception is Meta advertising measurement, where Meta also uses what the Meta Pixel sends under its own privacy policy. We do not send site footage to any provider as general training data.",
  },
] as const;

export default function PrivacyPrevious() {
  return <>
    <SEO title="Privacy Policy, previous version | Fullshift" description={`The previous version of how ${COMPANY.registeredName} collects, uses and protects information.`} canonical={PREVIOUS_PRIVACY_URL} noIndex />
    <article className="ms-legal ms-container">
      <h1>Privacy Policy</h1>
      <p>Previous version, effective {legalEffectiveDate(PREVIOUS_PRIVACY_VERSION)}</p>
      <PreviousLegalVersionNote document="privacy" />
      <p>
        This policy explains how {COMPANY.registeredName}, doing business as Fullshift (&ldquo;Fullshift&rdquo;, &ldquo;we&rdquo;), {COMPANY.mailingAddress},
        handles personal information on the Fullshift website, at tryblueprint.io or any address we move it to, in the private job links we send and in Fullshift accounts.
        Fullshift is responsible for that information.
      </p>
      {privacyPolicySections.map((section) => <section key={section.title}><h2>{section.title}</h2><p>{section.body}</p></section>)}

      <section>
        <h2>Site footage in detail</h2>
        <LegalRows rows={capturePrivacyAnnex} />
        {rolePrivacyAnnex.map((item) => <div key={item.title}><h3>{item.title}</h3><p>{item.body}</p></div>)}
      </section>

      <section>
        <h2>Cookies and similar technologies</h2>
        <p>
          Essential cookies and browser storage keep you signed in, protect forms from forgery, remember your privacy
          choices and keep an unsent job draft on your device. They are always on, because the website does not work without them.
        </p>
        <p>
          Website analytics counts visits, time on a page, scrolling, selected actions and the ad or link that brought you
          here, so we can improve the website. We keep those records on our own servers, and may also use Google Analytics
          and PostHog. Meta advertising measurement uses the Meta Pixel to tell Meta when you visit a public page or take a
          step such as finishing a job check, so we can see which ads work. Website analytics and Meta advertising
          measurement leave out what you type, your email address, your video and private links. We do not record sessions.
        </p>
        <p>
          A personal link we email to one address is separate. While website analytics is on in the browser that opens it,
          we record the steps taken with that link, as &ldquo;What we collect&rdquo; says, beside the address we sent it
          to. We keep those records on our own servers and do not send them to Google Analytics, PostHog or Meta.
          &ldquo;Turn all off&rdquo; stops this. A job check you send from that page is still linked to the email the link
          came in.
        </p>
        <p>
          From January 2, 2027, while website analytics is on, we use your IP address to work out roughly where a visit comes from: the country,
          the state and the city, never your exact location. We look this up on our own servers. We keep the country, state
          and city with the visit record for 30 days, and we do not keep the IP address with it. We also use the address to
          tell people from automated visits.
        </p>
        <p>
          If your device is set to a United States time zone, website analytics and Meta advertising measurement start on
          when you visit, and you can turn them off at any time. Everywhere else they stay off until you allow them. We
          read your device&rsquo;s time zone in your browser to tell which applies, and do not save or send it for this.
          If your browser sends a Global Privacy Control or Do Not Track signal, we keep both off.
        </p>
        <p>
          You can change your choice at any time:{" "}
          <button type="button" className="ms-inline-link" onClick={openCookieSettings}>open your privacy choices</button>
          {" "}(also in the footer of every page). &ldquo;Turn all off&rdquo; stops both in that browser. What we count is
          described under &ldquo;Optional website analytics and Meta advertising notice&rdquo; on this page.
        </p>
      </section>

      <section>
        <h2>Who we share it with</h2>
        <p>
          We share personal information with the providers below, only for the function listed and under contract. Meta also
          uses what the Meta Pixel sends under its own privacy policy.
          We also share each job with the robot deployment companies we approve. They receive the site&rsquo;s
          description of the job after an automated check that is designed to take names, addresses and contact details
          out of it, its answers, the kind of job, the city and state, its video without its sound if it has one, and what counts as the job done if
          the site told us, only to decide whether they can do the job. They are not our providers. A site sees a
          company&rsquo;s name and website with each answer the company gives (an answer given before November 23, 2026
          stays under an alias), and the name, website, icon and terms of each deployment offer that fits its job. A
          site&rsquo;s details go to a company only when they agree to meet: when the site accepts the company, or a
          deployment offer is asked for and confirmed, or sent and accepted. The company then receives the site&rsquo;s
          email, the place it gave us and any name it gave us, and the site receives the company&rsquo;s contact details.
          What a company publishes for anyone to see is listed on Fullshift as described above; a company&rsquo;s terms
          are not.
          We may also disclose information when the law requires it, to protect people&rsquo;s safety or our rights, or
          as part of a merger or sale of the business, in which case this policy continues to apply to it.
        </p>
        {privacySubprocessorCategories.map((group) => (
          <div key={group.category}>
            <h3>{group.category}</h3>
            <LegalRows rows={group.providers} />
          </div>
        ))}
      </section>

      <section>
        <h2>AI in the Service</h2>
        <p>
          AI providers working for us read frames from a site&rsquo;s video, with what the site wrote about the job, to
          draft the job description. That is OpenAI, or Anthropic for jobs started and requests sent under the version of
          this policy effective November 13, 2026, or a later one, with Google Gemini checking the footage. For an earlier
          job, Anthropic receives frames only if the site chose that option. Before a deployment company reads what a
          site wrote, or a site reads what a company wrote, an AI provider listed above runs a check that is designed to
          take out the names and contact details our rules did not, for a job with or without a video. It also picks a short standard summary of a job,
          using only words from the site&rsquo;s description once those have been checked; the summary is shown beside
          the site&rsquo;s words, and the site can remove it. It also turns a company&rsquo;s question or reason, after that
          check, into a question we may ask sites with similar jobs, and reads a deployment
          company&rsquo;s own website when it applies, and the public website of the company a site&rsquo;s work email
          names, for Fullshift&rsquo;s own notes. We also use the providers listed above to
          sort incoming requests. Each provider gets only what its step needs and receives footage
          without its sound. No provider may use it for its own purposes, and none receives your footage as training data.
        </p>
      </section>

      <section>
        <h2>How long we keep it</h2>
        <p>{jobClosedDefinition}</p>
        <LegalRows rows={betaRetentionSchedule.map((item) => [item.record, `${item.defaultWindow}. ${item.notes}`])} />
      </section>

      <section>
        <h2>Your rights and how to use them</h2>
        <p>
          To delete your account and personal data, open <a href="/settings?privacy=1">account deletion in Settings</a>, where
          you can follow your request. Deletion is not immediate: we first check your jobs or company records, copies our
          providers hold and backups, then confirm what we deleted and anything we must keep. If you have no account or
          cannot sign in, email us.
        </p>
        {privacyRightsRequestSteps.map((step) => <p key={step}>{step}</p>)}
      </section>

      <section>
        <h2>California privacy rights</h2>
        <p>
          This section applies to California residents under the California Consumer Privacy Act, as amended by the
          California Privacy Rights Act.
        </p>
        <LegalRows rows={californiaPrivacyRows} />
      </section>

      <section><h2>Where your information is processed</h2><LegalRows rows={betaResidencyTransferRows.map((item) => [item.label, item.detail])} /></section>

      <section>
        <h2>Security</h2>
        <p>
          We encrypt information in transit and at rest, additionally encrypt contact details in our database, and limit
          access to the people who need it. No system is perfectly secure; if a breach affects your
          information, we will tell you as the law requires.
        </p>
        <p>
          When you submit a job or upload footage on our website, we use Firebase App Check with Google reCAPTCHA
          Enterprise to confirm the request comes from our site rather than an automated script. reCAPTCHA collects
          hardware and software information, such as device and browser data and your IP address, and sends it to Google,
          whose use of it is governed by Google&apos;s Privacy Policy and Terms of Service.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>The Service is for businesses and is not directed to anyone under 18. We do not knowingly collect information from children.</p>
      </section>

      <section>
        <h2>Changes to this policy</h2>
        <p>We will post any update here with its effective date, and show a notice on the website before a material change takes effect.</p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Privacy questions and requests: <a href={`mailto:${COMPANY.emails.privacy}`}>{COMPANY.emails.privacy}</a>.
          By post: {COMPANY.registeredName}, {COMPANY.mailingAddress}.
        </p>
      </section>
    </article>
  </>;
}

function LegalRows({ rows }: { rows: ReadonlyArray<ReadonlyArray<string>> }) {
  return <dl className="ms-legal-rows">{rows.map(([label, detail]) => <div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}</dl>;
}
