# Blueprint-WebApp Agent Guide

This guide applies to everyone working here, human or agent (Claude, Codex,
Hermes). `CLAUDE.md` is a pointer to it.

It holds the rules that stand today, in short. The owner's dated decisions
behind them, and the reasoning, are in `docs/decisions/owner-decisions.md`:
read the entries for the area you touch before changing it. When a rule
changes, add a dated entry there and change the sentence or two here. Do not
add dated narrative to this file.

## Mission

A site posts one recurring job by describing it; a video is optional.
Blueprint turns it into a **job packet** from which any robot deployment
company can tell whether a site visit is worth making, and the visit confirms
(company-facing words say so, `VISIT_WORTH_IT_LINE`). Blueprint shows it to the
deployment companies it has approved and tells the site who will take the job
and on what evidence.

- The service is free for sites and for deployment companies (owner,
  2026-12-05). The business model is decided later, and no price is stated
  anywhere. Each introduction is recorded once (`billableEvents.ts`, the
  count of introductions made).
- The packet: the site's own description, answers and constraints; the video
  when the site adds one, sound-free, with the site's rights recorded; the
  first look on paper (which kinds of robot most likely fit, from published
  specifications and a cited track record; it stays with the site, companies
  never see it); the simulation of the site with the job's object in it, built
  when a company asks and the job has a video; the success rule.
- Blueprint runs no robot software in the simulation. A scripted run only
  checks our own simulation.

## The site

- **Posting.** A description (up to 5,000 characters,
  `JOB_DESCRIPTION_MAX_LENGTH`), the site's address and an email, then "Post my
  job". Pressing it is the agreement: the statement under the button, recorded
  with its version. Sharing is the service: no share button, no share setting,
  no pause. The intake keeps per-network, per-address and 15-minute limits and
  no platform-wide daily cap; `BLUEPRINT_INTAKE_DAILY_LIMIT=0` closes intake.
  After a successful post the site's email is kept in this browser
  (`rememberedJobEmail.ts`, key `bp-last-job-email`) and the start form
  prefills it when the field is empty, so a second job asks for no email.
  Under "Add details" the site may give a start and an end date (ISO
  YYYY-MM-DD, end not before start; `client/src/lib/jobDates.ts`), editable in
  Job settings; companies read them as "Dates: 5 Jan 2027 to 2 Feb 2027".
- **Place.** Jobs are shown to companies only from sites in the United States
  for now; the home page and the start form say so before the site types, and
  a site elsewhere can still save its job. The address is picked from the
  suggestions; when no provider answers, a typed address ending in a ZIP code
  in a US state (any state typed beside it must match) is taken
  (`typedUsAddress.ts`). With suggestions showing, a typed address with a US
  state beside a ZIP code that agrees is also taken when at least one
  suggestion is known to be in the US, and a typed address that names another
  country is not (2026-12-09; the owner asked for it, the detail is the agent's call). Companies see the city and state of a picked
  address and only the state of a typed address, never the street (2026-12-09;
  the detail is the agent's call).
- **Listed when posted.** A described job reaches approved companies as soon as
  it is posted and its words pass the screening (`describedJob.ts`,
  `teamJobAccess.ts`). Companies read whether the poster's email is verified
  ("Poster's email verified" / "Poster's email not verified yet").
- **AI agents (owner, 2026-12-08).** Blueprint is pro-AI-agent. v1 offers search:
  `/jobs.json` filters by `robot`, `state` and `kind`, is readable from any origin,
  and `llms.txt` says how. Applying or posting by agent, agent keys and an MCP
  connector are options for later (`docs/decisions/owner-decisions.md`).
- **Public pages (owner, 2026-12-08).** A job posted under description statement
  `2026-12-08.v10` (v7's line plus "We also list your job on Blueprint's public jobs
  page, without your business's name, address or contact details.") has a public page
  at `/jobs/j-<reference>`, server-rendered, in the sitemap and in `/jobs.json`
  (`publicJobPages.ts`): the screened summary, kind of robot, state, a few fact
  values and the posting day, plus "Apply to see the full job". Never the site's
  name, a person's name, a street, a city, contact details, a link, the video or an
  id, and only once the words read "shown" under the free-text screening. A job
  under an older statement has no page. A closed or withdrawn job's page answers
  410, noindex.
- **Proof.** Only a browser that opened a link we emailed to the job's address,
  or typed the 6-digit code from such an email, may press what shares contact
  details or records an introduction: Accept, "Ask to meet", "Accept this
  offer" (`siteProof.ts`; codes single use, at most 24 hours, five wrong tries
  per job an hour, `posterEmailCode.ts`). A job saved to a verified account
  needs no such browser. The code is asked for beside a refused press, with
  "Email me a code", which any browser without proof may press, within the
  per-address and per-job limits (`siteLinkEmail.ts`). After the code is typed,
  the press the site had made is carried out; there is no second press
  (`ProofRefusal` `retry` in `ProofCode.tsx`). While the poster is
  unproven, "Wrong address? Change it" stays on the page the job was posted
  from; once proven the address cannot change.
- **First email.** A receipt: the code and link first, and that the site is
  emailed when a company applies. No reminder follows.
- **Quick questions.** Right after posting the site is asked, in "A few taps":
  first at most three fit facts offer matching reads that are still unknown
  (weight, rate, hours, size; `postingTapKeys` in `adaptiveTaps.ts`); then ONE
  screen of the business questions still unanswered (when, approved to go
  ahead, the site's part in the decision, people on a shift, a rough budget to
  get started; "when" is not asked once a start date is given and its answer is
  worked out from that date by plain code; the budget is the site's own figure
  in fixed bands, shown as "Site's rough budget", and states no Blueprint
  price;
  `BUSINESS_JOB_FACT_KEYS`), each choice saved at once and one "Next"; then,
  when the brief is ready and never waited for, up to two of its own questions
  (`postingBriefTapQuestions`; a brief that lands later is asked on the job
  page). At most six screens; "Skip for now" ends the step in one press.
  The job page shows open at most three questions: those the live offers that
  fit the job could not check (`questionsThatMatter.ts`), else the first
  unanswered fit questions; every other question waits in one optional fold
  (`JobQuestions.tsx`), and the open list changes only when the set of
  fitting offers changes. The
  job brief's one model call (`jobBrief.ts`) also names the words of the description that
  state the fit facts and the four business facts; plain code keeps a value only
  when the words are in the description and the value parses from them
  (`descriptionFacts.ts`), and the page shows it as "We read" with Change and
  Remove. The business answers are the site's own and nothing else: never in
  the brief's rows or title, the Pipeline, the first look or the fit rule. A
  company reads each once given, or on the "Not stated yet" line when skipped,
  and the Find jobs card shows the answered ones after its fit facts. Choices
  only, never free text.
- **What companies read.** The description whole under "The job, in the site's
  words", folded after about six lines (`FoldedDescription`), with the summary
  line's four chips beside it ("Summary by Blueprint, from the site's words"),
  picked from the site's words and checked by plain code and a second small
  pass (`jobSummaryLine.ts`, `jobSummaryReview.ts`); "Wrong? Remove it" removes
  them for every company. A job has one title wherever a company reads it
  (`companyJobTitle.ts`).
- **Name check.** Nobody reads a described job's words until a model pass takes
  names out, under the job's cap (`describedJobModelScreening`). With
  `BLUEPRINT_DESCRIBED_JOB_NAME_CHECK` set to exactly `off`, the rule-based
  screening alone runs: it misses a name typed in lower case, a name in a
  script written without capitals and a lone name first in a sentence, and it
  takes out German nouns and words in capitals as if they were names. That
  stays the fallback, since a missed name is the worse error.
- **The job page** leads with what waits on the site (an application to
  Accept, a company that sent its offer, a question to Reply to), then the
  stepper, the comparison and the companies met. Until responses exist it shows
  the first look (one sentence, the rest behind "Why"), the offers that fit and
  where the job stands. Nothing promises a response that has not been given.
  When the site opens its own job page after a deployment company's application
  and before any introduction with that company, Blueprint records it once
  (`siteSeenAtIso`, `siteSawApplication.ts`) and tells the company once: its
  job page says "The site saw your application on <date>.", its overview marks
  the job "Seen", and one email goes to its own address unless suppressed. Not
  for Not a fit or Need more details, and nothing that identifies the site.
  A described job whose kind is known also shows "This kind of job today":
  what companies that deploy AI robots say about that kind of job, from the
  sourced list (`client/src/data/jobKindToday.ts`), for the site only.
- **Emails to the site.** An answer's email says in its subject what the answer
  is and, once the poster is proven, which company; its link opens that
  company's card first. Answers in the 15 minutes after the first go as one
  email (`siteAnswerDigest.ts`). An application left 3 days gets one reminder
  (`siteApplicationReminders.ts`). An offer that first fits gets one email per
  job, naming no company (`siteOfferNotice.ts`).
- **Older jobs.** A job under an older statement is shown only as far as its
  own agreement went (`olderJobCard.ts`): where that covered an anonymized job
  card (the card clause of Terms 2026-11-02.1 or 2026-11-25.1 with its card
  authorized and not hidden, or description statement v5), as that card alone:
  its name-screened description, its kind and the country; no video,
  simulation or answers. A site whose older job is not shown, or is shown
  without its video, is emailed once to accept the current statement
  (`olderJobAgreementEmail.ts`), once a company can see jobs.
- **A video** can be added any time under its own agreement ("Agree and
  continue"), up to 1 GB, checked in the browser (`captureVideoLimit.ts`).
- **Many jobs.** Two jobs are the same site's only with the same proven poster
  (`sitePoster.ts`); never a place, a video or a name. "Your jobs" emails a
  sealed 30-day link to the list (`posterJobsToken.ts`).
- **Withdrawal** removes the job from every company's view at once. A copy a
  company already saved cannot be taken back; it is asked to delete it.
- **Private research.** When a listed job's poster is proven and has a work
  email, the company's public home page is read once (`siteCompanyResearch.ts`),
  stored encrypted, shown to staff only, never to companies or the Pipeline.
  `SITE_COMPANY_RESEARCH_ENABLED` is on unless set to 0, false, no or off.
- **Text alerts** are dark unless Twilio is configured and
  `BLUEPRINT_TEXT_ALERTS=on` (`textAlerts.ts`). A phone number is a contact
  detail: stored encrypted, never given to the other side.

## The deployment company

- **Who we mean** (owner, 2026-12-06): companies that put AI robots to work at
  a site, meaning robots run by a learned policy: fixed arms, wheeled arms,
  humanoids, wheeled humanoids. The checked list is
  `docs/reference/ai-robot-deployment-companies.md`; use it for research,
  examples and criteria. Traditional automation is contrast. This is a focus
  for our own work, not a rule about who may apply.
- **Approval,** once, by a published rule checked automatically
  (`companyCheck.ts`): approved at once when its work email is tied to its
  website (the same registrable domain, or the website's own home page names
  the email's domain or sends visitors to it) and the website shows it deploys
  robots (a model reads the page; plain code checks the tie, the quote and the
  daily caps), or when its work email and its website are both at the domain of
  a company in the reference list of AI-robot deployment companies (groups A, B
  and C of `docs/reference/ai-robot-deployment-companies.md`, kept in
  `server/data/aiRobotDeploymentDomains.json`, 27 domains; no page is read and
  no model is asked; tie `reference_list`; personal email providers never
  qualify; `referenceCompanyDomains.ts`). An email domain that only redirects to the website is shown to
  the owner, never approved by the rule; nor is a technology partner. The owner
  decides every other application with one press, on the approvals page or
  from the Approve/Decline links in the owner's email
  (`company-application.ts`), reminded each working day it waits, at most ten
  times. Momentary failures are checked again after an hour.
- **Approved means in.** The approval email's link opens one screen
  (`RobotTeamSignUpFlow.tsx`): the company, the approved email, name and company
  prefilled and editable, and one button, "Accept and see jobs". It creates the
  passwordless account, records the Terms, signs in and opens Find jobs.
  "Continue with Google" stays. The sentence beside the button reads "By pressing
  Accept and see jobs or Continue with Google, you agree to the Terms and
  Privacy Policy and confirm you are authorized to create this company's
  account."; there is no tick box (the same `TERMS_VERSION` and
  `PRIVACY_VERSION` are recorded). A lapsed or used link offers "Email me a new
  link" (`requestAccountInvitationAgain`, `accountInvitations.ts`): it goes only
  to the invitation's own address, only while that address is still approved,
  at most one per address in 5 minutes, with no owner press.
- **Applicants** get a receipt with a private status link
  (`applicationReceipt.ts`, `/partners/application/:token`); the form answers
  the same for every address. A declined company may apply again. A company
  sees jobs once it has accepted the current Terms and Privacy Policy.
- **Deployment offers.** Up to three standing offers, one per kind of job
  (`pilotOffers.ts`), each with the kinds it takes, its limits and its own
  terms (not a quote; Blueprint does not check or guarantee them). For one job
  a site sees, per company, the one offer that fits, from what the site said
  and what the company says it takes (`pilotOfferFit.ts`): an answer the site
  has not given never rules an offer out, and an offer that lists no robots is
  unknown on robots ("Robots not listed"). An offer whose company answered "Not
  a fit" cannot be requested. A site's offer card and applicant card show one
  label of how fast that company answers an "Ask to meet": "Usually answers
  within a day", "within 3 days" or "within a week", from Blueprint's records of
  the last 90 days (median of answered requests; at least 3 answered; at least
  half of settled requests answered; slower than a week, the internal test
  company and a company that agrees to meet at once get none;
  `companyAnswerSpeed.ts`). A label only, never a count of companies, views or
  responses.
  Under an offer's terms, on the site's cards and the company's job page,
  "Why it fits" and "What to check on the visit" are built by plain code from
  the fit rule's own checks (`offerFitLines.ts`): no model, score or rank, and
  a company reads the site's words only where its screened text holds them.
  A company with a published offer and no booking link sees one nudge on /app
  and on its offer form, linking to the field (`BOOKING_NUDGE`).
- **"Agree to meet as soon as a site asks"** sits right under "Jobs you take":
  the company's Apply given in advance, so the site's press is the
  introduction (`autoIntroduceAgreement`). Saving a changed offer asks "Keep
  agreeing to meet as soon as a site asks", checked; unchecked turns it off.
- **Answering.** Apply, Not a fit or Need more details, with or without the
  simulation. A company can ask for a video, and on a job with a video for a
  simulation (`simulationRequest.ts`); one request builds it for every company.
  The page says "ready by <date> at the latest" only where the job's grant sets
  that bound, says when the video could not be prepared, and each company that
  asked is emailed once if the simulation cannot be built.
- **Job emails.** Every approved company is emailed each new job unless it
  turned them off, with the job's first lines from the screened text; it may
  choose only jobs that fit its offer and one email a day (`jobDigest.ts`).
- **/jobs, open now.** Beside the public "Live jobs" list
  (`public-live-jobs.ts`), a section of counts only (`GET /api/public/open-now`,
  `openNowDemand.ts`, `OpenNow.tsx`): each kind of job with its count, US jobs
  only. A state is named under a kind only where that kind has at least 3
  listed jobs; the rest show as "Elsewhere in the US". No words of a site, city,
  date or id; no section when there are none; a withdrawn job leaves at the next
  read (`private, no-cache`).
- **Company pages.** A company that publishes under an offer statement after
  `.1` is listed for anyone at `/companies` (`companyProfiles.ts`), its claims
  labelled as its own. No contact detail of a company appears before an
  introduction. Its page shows its "Track record on Blueprint", counted from
  what both sides pressed and present only where it was counted, with the
  deployments agreed on Blueprint (kind of job, length, robots, month and
  latest mark, never anything of the site), and what it states about
  insurance, safety, repairs, remote operation and camera footage, as its own
  statement, "Not stated" where it said nothing (`companyProfiles.ts`,
  `standsBehind.ts`; 2026-12-09; the owner asked for it, the detail is the agent's call).
- **A site's record and profile.** After the job and "Your response", a
  company's job page shows the site profile (`SiteProfile.tsx`): the kind of
  place and where, the site's own answers and who decides (the place and
  decision answers move from At a glance to the profile), and, only for a job covered by Terms 2026-12-10.1 or
  later, the site's record
  (`siteRecord.ts`): jobs posted to companies, the month of the first,
  companies met, site visits, deployments agreed and "Usually looks at an
  application within ..." from `siteSeenAtIso`, never a name, address, job,
  company or one company's answer. No "would work with them again" count is
  computed for a site.

## Introductions

- Two agreements: the site's press under the introduction sentence, and the
  company's Apply under its response line (or the switch above). Whoever
  presses second, `requestIntroduction` makes it (nowhere else): one
  introduction on record, and each side is emailed the other's name and
  contact details. A
  company may give a booking link with its offer; the site gets it only
  through an introduction, as "Book a call with <Company>" in the introduction
  email and on the job page (`bookCallLabel`). Blueprint hosts no meeting and keeps no calendar of anyone's availability; it records a
  site visit's agreed time, sends both sides a calendar invite, one reminder the day
  before and one question the day after (owner, 2026-12-08).
- At send time the job must still be listed and not withdrawn, the company
  still approved and its answer still Apply. A Terms version lapsing in between
  does not cancel it.
- A site's "Ask to meet" left unanswered gets one reminder to the company at 3
  days and ends at 14; the site is then told it can ask another company
  (`pilotRequestWaits.ts`).
- After an introduction both sides are asked at 14, 45 and 90 days what
  happened, and the answer is recorded on the job (`jobOutcomes.ts`). A date's
  question is skipped once final terms are agreed, or for a side that recorded
  an answer or a mark since the previous date (`jobOutcomeGate.ts`).
- After an introduction the company may send final terms (dates or weeks,
  robots, work, success rule, what the site provides, its own figure, what
  follows), with no gate on a visit; the site agrees, asks for a change or says
  it is not going ahead on its job page, and either side then marks robots on
  site, doing the job, stopped (`finalTerms.ts`). Blueprint records it and
  emails it; money goes directly between the two sides, never through
  Blueprint, and no price is stated. Once terms are agreed, both job pages
  show the deployment record: the marks, the problems either side reports,
  and one question to each side on how it went when it stops or its agreed
  length ends (`deploymentRecord.ts`; 2026-12-09; the owner asked for it, the detail is the agent's call).
- Pages and emails say "meet" ("Ask to meet", "Agreed to meet"), never
  "introduction"; code and records keep "introduction".

## Statements and wording

- Nobody but the owner changes the wording of anything a site or company
  agrees to. Each press records the version of the words it was shown, never
  rewritten to the current one.
- A press under an earlier version is accepted while that version's words still
  cover what happens now; it is refused only when the current behaviour shares
  or commits more than those words said. The in-force sets live beside each
  family (`INTRODUCTION_STATEMENTS_IN_FORCE`,
  `COMPANY_RESPONSE_FORM_STATEMENT_VERSIONS`,
  `PILOT_OFFER_STATEMENT_VERSIONS_IN_FORCE`, `DESCRIBED_JOB_AUTHORITY_VERSIONS`,
  the Terms' `acceptedVersionsAreCurrent`). A wording-only change adds a version
  to its family's set; it never breaks a page that is already open.
- Batch wording changes. Each new statement version means pinned tests, and
  each new Terms or Privacy version a frozen archive page
  (`client/tests/legalPages.pinned.test.ts`).

## Spending

- One cap per job: $40 for everything a job spends across every provider and
  every retry (`contracts/pipeline/website-job-spend-cap.v1.json`, mirrored from
  the Pipeline), and the account's monthly limit on top. Nothing raises a job's
  cap; at the cap the job ships what it has, flagged. Internal budgets are
  Blueprint's controls, never a step for the site.
- A described job spends only on the name check, the job brief (with its
  daily limit for unproven posters, `BLUEPRINT_JOB_BRIEF_UNPROVEN_DAILY_LIMIT`),
  the summary line and its review, and the private research, each under its
  cap. A simulation is built only when a company asks on a job with a video.
- Switches that are on unless set to exactly `off`:
  `BLUEPRINT_JOB_BRIEF_AT_POSTING`, `BLUEPRINT_JOB_SUMMARY_LINE`,
  `BLUEPRINT_JOB_SUMMARY_REVIEW`, `BLUEPRINT_DESCRIBED_JOB_NAME_CHECK`.

## The Only Hard Stops

Fail closed only for:

- **Privacy:** the site's consent is respected, including its withdrawal.
  Faces are blurred in the frames sent to World Labs only for a job started
  under an earlier Privacy Policy. Footage of a job started under the current
  policy is not blurred. People in captures are not otherwise screened or
  blurred. A site's name, street address and contact details are never shared
  without the site's press.
- **Rights:** capture permissions, revocation, and licenses.
- **Money:** spending stays inside its budget (above).

Everything else keeps going. If something is missing, ambiguous or
unverified, flag it where the person can see it and continue the same job;
ask at most one question at a time, inside that job. Fixing a failure means
fixing its cause; do not add a gate, approval step, review stage or readiness
check unless it protects privacy, rights or money. Delete checks that protect
none of the three.

No person at Blueprint stands between a site's job and an introduction. People
act only where their own decision is the point: a site posts, confirms, asks
to meet and can withdraw; a company publishes and sends its offer, applies and
answers; Blueprint approves a company once.

Contacting a company that Blueprint has not approved is outreach and needs the
owner's word first. Ask the owner first before sending email by hand to
outside people, charging money, or deleting retained data.
`docs/architecture/command-safety-matrix.md` lists commands with live side
effects.

## Two Truths

- Don't make things up: no invented figures, customers, results, durations or
  readiness. Public figures carry their source (for example
  `client/src/data/simulationAccuracy.ts`, `client/src/data/jobKindToday.ts`).
- Simulation results are bounded estimates; they never certify physical
  performance or safety.

## Words

Say "deployment company" (not vendor, integrator or OEM), "job" (keep "task"
for the technical robot action and its contract), "job packet", "first look",
"simulation of your site", "responses", "deployment offer" (never "pilot" on a
page; the code keeps `pilotOffers`), and "meet".

## Shared doctrine

`PLATFORM_CONTEXT.md` (read its preamble). The shared block is generated from
`BlueprintCapturePipeline/doctrine/`; never edit inside it here.

## Stack

Firebase, Firestore, Render, Redis, Resend, Notion and Paperclip. Don't add a
new primary service without the owner's OK.

## Repo Map

- `client/src/pages/`, `client/src/components/`, `client/src/lib/`: the site
- `server/`: backend routes and integrations
- `scripts/`: checks, smoke tests, launch tooling
- `e2e/`: Playwright coverage
- `docs/decisions/owner-decisions.md`: why the rules above are what they are
- `docs/strategy/later-if-robots-get-easy-to-deploy.md`: the owner's ideas
  for later, if AI robots become quick to deploy; not for now, and nothing in
  it changes the rules above

## Commands

```bash
npm install
npm run dev
npm run check            # typecheck
npx vitest run <paths>   # tests for what you changed
npm run test:e2e         # Playwright
npm run build
```
