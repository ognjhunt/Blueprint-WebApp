# Friction review, December 2026

Does Blueprint, as built, reach its goal? Does it make getting a robot
deployed easier for both sides than the way it happens today, with no step
either side does not need?

Written 2026-12-07 against `main` at `6ad263b`. That commit is live on the
website and its worker. The live Pipeline release is `e933d821`.

How it was done:

- **Read.** The guides, the owner's decisions from "2026-12-02: remove
  friction" on, the first-principles audit and both stress tests
  (`docs/qa/stress-2026-12-03/`, and `docs/qa/stress-2026-12-04/` on branch
  `claude/confident-tesla-ea6ohd`). Their findings are cited by id, not redone.
- **Desk research.** Public pages only; nobody was contacted.
- **The harness walk.** Both sides on the local harness:
  `*.example.test` addresses, scripted model passes, and an outbox that
  never reaches a mail provider. The site's paths were measured with a new
  walk, `e2e/qa-stress/friction-2026-12-site.spec.ts`, which asserts
  nothing (section 3).
- **Production.** Read-only, counts and timestamps only. The door's
  `status` gave spend and health. The Firestore counts came from
  `scripts/ops/outreach-counts.ts`, which uses only get, count and select;
  the door has no command for them. No name, email, address or
  description was printed.
- **Not changed.** No product code.

Inference is marked "(inference)". Public sources are numbered [n] and
listed at the end. Repository facts are `file:line`. Production readings
are from 2026-12-07 20:10Z unless dated otherwise.

## 1. The goal

**In one sentence.** More robot deployments, with fewer steps
(owner, 2026-11-28, `docs/decisions/owner-decisions.md:423`): a site
describes one repetitive job, and Blueprint turns it into a job packet.
From the packet an approved deployment company can tell whether a site visit
is worth making, and the visit confirms. Blueprint shares the packet and
tells the site who will take the job and on what evidence (`AGENTS.md:14-19`).
The owner's later aim, recorded in code on 2026-12-06 and not quoted, is "as
large a share as possible of robot deployments start on Blueprint"
(`server/utils/goalCounts.ts:2`).

**"Achieved" at launch, in numbers Blueprint already reads.** Every line
below is printed by `scripts/ops/outreach-counts.ts`, or answered in the
outcome questions (`client/src/lib/jobOutcomeStates.ts:17-18`). The
thresholds are this review's proposal; the owner sets them.

| # | Reading | Today (2026-12-07) | At launch: proposed bar | Why that bar |
|---|---|---|---|---|
| 1 | `companies_that_may_see_jobs`: outside deployment companies, not the internal test one | **0** (0 since 2026-12-04 20:06Z) | at least 5, most from groups A and B of the reference list, with offers covering the kinds of job sites post | (inference) Below a handful, a site does better filling in one company's own form (section 2) |
| 2 | Real US site jobs under the current statement that are listed | **0 of 63** real jobs listed | every one, within minutes of posting | The design lists at posting (`AGENTS.md:48-51`) |
| 3 | `share_to_first_answer`: share of shared jobs with an answer, and the median hours to it | 1 of 2 shared, 1.8 h median (inference: the internal test company) | at least half answered; median within one business day | Formic, Robot.com and Weave promise a reply "within one business day" to a direct enquiry [R] |
| 4 | Meetings on real jobs (`introductions_by_furthest_state`) | 1, furthest state "no answer" | at least 1 a week in the first month | At least one real chain is needed to show the loop works at all |
| 5 | Outcome answers: "Site visit booked or done" at 14 days; "Robot on site" or "Robot doing the job" at 45 or 90 days | 1 answer in all: "No contact yet" | at least one job reaches "Robot doing the job" | That is the goal itself: a deployment that started on Blueprint |

Bars 4 and 5 are the real test. The first four only show the loop can run.

## 2. Today, without Blueprint

How a site with one repetitive job gets an AI robot (a robot run by a
learned policy) deployed in December 2026, and how a deployment company finds
and qualifies such a site. The companies are those of
`docs/reference/ai-robot-deployment-companies.md` [R]. Traditional
automation (an integrator quoting a hand-programmed cell) appears only as the
baseline.

### 2a. The site's path today

| # | Step | Who | Time | Cost | Where it stalls | Sources |
|---|---|---|---|---|---|---|
| S1 | Sees that the job could be done by a robot | Site | not sourced | free | 27% of buyers in a vendor-paid survey say their operation was not ready when they invested | [11] |
| S2 | Finds which companies could do it | Site: web search, trade shows, peers, integrators | not sourced | free | No buyer-side source says how sites shortlist AI-robot companies. (inference) The site has to know the companies exist: the reference list holds 46, each with its own site and form | [R] |
| S3 | First contact: fills in each company's own form | Site | form: minutes; reply promised "within one business day" by Formic, Robot.com, Weave | free | Each form asks its own things. Beyond who you are, 6 of 15 AI-robot forms ask the task; 2 of 15 ask for task videos | [R] |
| S4 | Discovery call | Site and company | Tutor: "A thirty-minute call is usually enough to know" | free | Large humanoid makers pick "a select number of early adopters"; a small single-job site may not get a call | [1], [R] |
| S5 | Shares the job's details: volumes, sizes, weights, videos; prepares the floor | Site | not sourced | site staff time | Agility asks for "your dull, dirty, and dangerous workflows" with "their cost" quantified, Wi-Fi, floor mapping and a named owner before it shows up | [2], [6] |
| S6 | Site visit or assessment | The company | Formic: "about 60 minutes on your floor", a written plan "the same visit". Tutor and Ultra work from a call, video and simulation of volume | Formic: "at no cost and with no obligation" | A job that does not fit after the visit. Agility "may point prospects to an AMR or fixed arm" when the work does not suit its robot | [2], [1], [6] |
| S7 | Proposal or quote, business case | The company | Integrator baseline: custom quotes in 2 to 6 weeks (weak source) | Tutor: "$14-18 per robot-hour", "Minimum 80 hours per month, $8K refundable deposit and $10K flat implementation". Agility: about $8,500 a month plus a $25,000 deployment fee | 65% of surveyed buyers say total cost ran above expectations | [1], [8], [11], [13] |
| S8 | Trial deployment (the industry's "pilot") | The company, at the site | Formic humanoids: "roughly 60 to 90 days from scoping to first production cycles". Ultra: 3 months. Tutor: no trial, "month to month, at will" | Formic: inside the fixed monthly fee. Agility's acceleration program: about $500,000 (filing; the fee's wording is paraphrased in [7]) | GXO: "We have done 45 pilots on humanoids so far" and "have not achieved ROI on humanoids yet". Gartner: fewer than 20 companies in production with humanoids in supply chain and manufacturing through 2028. Agility: "no assurance" a participant goes on to a commercial deployment | [3], [R], [1], [9], [10], [7] |
| S9 | Internal approval: budget, IT, safety, staff | Site | not sourced | renting removes the capital cost (Formic "Fixed monthly price, no CapEx") | Agility: "The companies that struggle most are the ones where workforce communication is reactive". The humanoid safety standard ISO 25785-1 is still a committee draft | [6], [3], [14] |
| S10 | Contract | Site and company | Tutor: month to month | as S7 | 94% say switching vendors is "prohibitively expensive" (lock-in fear) | [1], [11] |
| S11 | Installation, data capture, training the robot's policy | The company | Tutor: "The median is about forty days from signing to robots in production". Robot.com: visit, lab data capture, on-site capture with remote operators, then autonomy, "weeks" | Tutor: freight $1,000-3,500 | Floor, power and network not ready; integration with the site's own systems | [1], [5], [7] |
| S12 | Live, then more robots and sites | Site and company | Formic: "another 30 to 60 days" of build-out after the trial | per robot, recurring | Tutor advises starting with one process in one facility | [3], [1] |

Integrator baseline: Formic says a traditional project takes 12 to 18 months
[4]. The integrators' guide lists 9 stages and gives no durations [12].

What this means (inference): for the AI-robot companies most likely to
answer, the front of the path (S2 to S4) is already short. A form gets a
reply within a business day, and a 30-minute call decides fit. The time and
the stalls sit after the visit: the trial (60 to 90 days, and up to about
$500,000 for a humanoid program), the site's internal approval, and
installation (about 40 days at Tutor). The hard part of S2 is that a site
has to know which of dozens of young companies does its kind of job.

### 2b. The deployment company's path today

| # | Step | Who | Time | Cost | Where it stalls | Sources |
|---|---|---|---|---|---|---|
| C1 | Gets leads: an inbound form, account executives, partners | Sales | not published | not published | No company named its lead sources. Robot.com sends automation buyers to Formic. Tutor hires account executives to run "the full sales cycle" into operations managers, plant managers and owners | [R], [15] |
| C2 | Screens for fit | Sales and a solutions engineer | Tutor: a 30-minute call | free | Agility first asks whether the work is repetitive and dull, dirty or dangerous; poor fits go to other robots | [1], [6] |
| C3 | Asks the site to prepare: workflow and its cost, network, floor map, an owner | The company asks; the site does it | not stated | site staff time | Missing data, no network, no named owner at the site | [6] |
| C4 | Visits: workflows, volumes, layouts, materials, shift patterns | Solutions or field engineer | Robot.com: from visit to robot on the floor in "weeks" | free in the three that say | (inference) Every visit that ends in "not a fit" is a cost the company paid for nothing | [16], [5], [2] |
| C5 | Business case and price | Solutions engineer | not stated | priced below the site's labour cost; Tutor quotes picks "10-50% below your cost per pick" | The site must disclose its labour cost | [1], [16] |
| C6 | Trial | Deployment engineers | Agility: "over an extended multi-month period, often before we have any binding commitment" | Agility: about $500,000 a program | "no assurance" of a commercial deployment | [7] |
| C7 | Contract and go-live | Deployment manager | Tutor: about 40 days after signing | as S11 | Integration with the site's IT and warehouse systems | [1], [7] |

Numbers: Tutor's account executive post names sales cycles "of 2 to 6
months" and deals of $50K to $250K [15]. No AI-robot company publishes its
cost of acquiring a customer or its rate of turning trials into contracts.

### 2c. What deployment companies ask before a visit

This is the checklist that section 4 tests the packet against. It counts
the 15 AI-robot contact forms in the reference list [R], 7 AI-robot process
pages and job posts ([1], [5], [6], [15], [16], [17], [18]), and 4 integrator or Formic sources
([2], [19], [20], [21]).

| Question | AI-robot forms (of 15) | AI-robot process pages and job posts (of 7) | Integrator and Formic (of 4) |
|---|---|---|---|
| Who you are: name, work email, company | 15 | n/a | n/a |
| The task or use case | 6 | 6 | 3 |
| Location | 3 | 0 | 0 |
| Job title, decision maker, a named owner | 3 | 2 | 0 |
| Video or links of the task | 2 | 0 | 0 |
| Size of the need (team size, how many robots) | 2 | 0 | 0 |
| Labour cost or headcount | 1 | 2 | 1 |
| Timeline | 1 | 0 | 0 |
| Space, layout, floor | 0 | 4 | 3 |
| Rate or volume | 0 | 2 | 3 |
| Objects: size, weight, variety | 0 | 1 | 2 |
| What comes before and after the job | 0 | 2 | 2 |
| Success criteria | 0 | 2 | 1 |
| Power, network, Wi-Fi | 0 | 1 | 2 |
| Shifts and hours | 0 | 1 | 1 |
| Safety: who shares the space | 0 | 1 | 1 |
| Budget | 0 | 1 (assessed by the seller, not asked on a form) | 0 |

(inference) AI-robot companies ask very little on the form. The physical
details come in the 30-minute call or at the visit. Integrators ask for them
up front.

## 3. Today, with Blueprint

### How the harness walk was measured

Both sides were walked on the local harness on 2026-12-07, at `6ad263b`
(`scripts/qa/reliability-local-app.ts`, through
`scripts/qa/run-qa-stress-lanes.sh`). It used `*.example.test` addresses,
the emulators and an outbox that never sends.

- **The two audit walks ran first.**
  - The company walk (`e2e/qa-stress/audit2-co-walk.spec.ts`) made two of
    its three meetings. The third failed on a renamed button.
  - The site walk (`e2e/qa-stress/audit2-site-walk.spec.ts`) is stale. Its
    "Start a job" link, its proof step and its "Accept" button no longer
    match the pages, and it made no meeting.
  - The runner reported both as passed (gap G10).
- **A new walk for the site.** The site's paths were measured with
  `e2e/qa-stress/friction-2026-12-site.spec.ts`, added in this pull
  request. It logs every step and asserts nothing.
- **How things were counted.** A press is a click or tap on Blueprint's
  pages. A tap on a link in an email is counted apart. A field is something
  the person types or picks.
- **Waits.** The walks sleep a fixed time between steps (`QA_PACE` is read
  nowhere), so their wall times are not a person's. The machine waits given
  below come from a server response or from a row appearing in the outbox.
  Every other wait is a person deciding.

### 3a. The site, from the home page to a meeting

Three paths:

- **A, typical.** The site answers the taps, proves its email with the
  6-digit code, asks a company to meet, and the company confirms.
- **B, shortest.** The site skips the taps and opens the link in its first
  email, which proves the email. It then presses "Ask to meet" on an offer
  whose company agreed in advance to meet any site that asks.
- **C, a company applies first.** The site opens the emailed link and
  presses "Accept this offer" on the application.

| # | Step | Presses | Fields | Email to the site | Wait | What the site knows here |
|---|---|---|---|---|---|---|
| 1 | Home page, "Post a job" | 1 | | | | "Describe one repetitive job. Companies that deploy AI robots can tell you if they would take it." It is free for sites and for companies, needs no account, and takes US sites only for now. Companies see the city and state, never the name, street or contact details |
| 2 | The form: the job in the site's words, the address picked from suggestions, an email. "What counts as done" is optional, behind "Add details" | 1 (the suggestion) | 3 required, 1 optional | | | The line under the button: posting agrees to the Terms, and to sharing the job, its answers and its city and state with approved companies |
| 3 | "Post my job" | 1 | | "Your job is posted": the job's link and a 6-digit code | 0.4 to 0.8 s to the next screen | "Approved companies can see it. Offers that fit show on your page." |
| 4 | Quick taps: up to three facts, each with "Not sure" (in A: the heaviest item, items a minute, hours a day). Or "Skip for now" | A: 3. B, C: 1 or 0 | optional | | | "Companies see your answers with your job." |
| 5 | The job page: "See my job" (A), or the emailed link (B, C) | A: 1. B, C: 1 tap on the email | | "A deployment offer fits your job", naming no company, when one fits | | Each offer that fits: the company's name, its website and its own terms (first stage, cost to the site, earliest start, after that, what the site provides). "Agrees to meet at once" where it does. There is no count of companies that opened the job (owner, 2026-12-01; `client/src/components/site/SiteAnswer.tsx:732-734`) |
| 6 | A only: the first "Ask to meet" is refused for proof. The site types the code from its first email, presses "Use code", and reads "Code accepted. Press the button again." | A: 2 | A: 1 (six digits) | | | The page says a code is needed only at this press. The first email said it ("To accept a company, enter it on your job page", `client/src/lib/jobLinkEmail.ts:85`) |
| 7 | "Ask to meet" (A, B) or "Accept this offer" (C) | 1 | | | A: the company's Confirm. B and C: none | A: "Asked to meet on Dec 7, 2026. Waiting for the company." |
| 8 | The meeting | 0 | | "Meet <company>": the contact's name, email and website | From the last press to the email row: 385 ms (B), 360 ms (C). A: 45 ms from the Confirm's answer to the email row; the Confirm request itself was not timed, so A is not comparable with B and C | The company and how to reach it. The company's email goes first, and the site's waits for it (`server/utils/captureOutbox.ts:143`) |

Totals, from the home page to the meeting email:

| Path | Presses on Blueprint | Taps on an email | Fields required / optional | Emails that reach the site | Waits on a person |
|---|---|---|---|---|---|
| B, shortest | 4 | 1 | 3 / 0 | 3: posted, an offer fits, "Meet" | none at that moment. It needs a company that agreed in advance |
| C, the company applied | 5 | 1 | 3 / 0 | 4: posted, an offer fits, "<company> applied to your job", "Meet" | the company's Apply, before the site acts |
| A, typical | 10, 3 of them optional taps | 0 | 4 / 3 taps | 3: posted, an offer fits, "Meet" | the company's Confirm. Unanswered, the company is reminded at 3 days and the request ends at 14 (`server/utils/pilotRequestWaits.ts:1-8`) |

**One row in A and B is never sent.** The outbox also held "<company>
applied to your job. To meet them, press 'Accept this offer'". It was
written when the company's Confirm, or its advance agreement, recorded an
application. At dispatch, an application email is dropped once the site
and that company are being introduced (`server/utils/jobCompanies.ts:294-300`).
The harness does not run the dispatch, which is why the row shows. So the
site gets three emails, not four.

**Not walked; read from the code.**
- An application the site leaves for 3 days gets one reminder
  (`server/utils/siteApplicationReminders.ts:33`).
- After a meeting, both sides are asked what happened at 14, 45 and 90
  days.

### 3b. The company, from the first page to a meeting

These steps come from the company walk (`audit2-co-walk`), with one company
and five jobs.

| # | Step | Presses | Fields | Email to the company | Wait | What the company knows here |
|---|---|---|---|---|---|---|
| 1 | `/jobs`: "Apply to see jobs" | 1 | | | | Sample jobs. The home page: "Apply: Four fields ... Get approved: Once ... Once you accept the Terms, you see every listed job" |
| 2 | Apply | 1 | 4 required: name, work email, company, website | "Your application to see jobs on Blueprint", with a status link | | "Your application is saved." Nothing says how long approval takes or what is checked. The form stopped printing the rule on the owner's word (2026-12-01, `server/utils/companyCheck.ts:4`) |
| 3 | Approval | 0 | | "Your company is approved to see jobs on Blueprint", with a set-up link that works 7 days | In production, the rule approves at once when the work email is tied to the website and the website shows the company deploys robots. Anything else goes to the owner's press (`server/utils/companyCheck.ts:2-6`). All four production decisions so far were the owner's (section 3c). On the harness the rule cannot read a `*.example.test` website, so approval always falls to the owner's press | Nothing until the email |
| 4 | Open the link, tick Terms and Privacy, "Create account" | 2, and 1 tap on the email | 1 tick | a sign-in link | 3.2 s to create the account | The tick is the Terms acceptance that opens the jobs. There is no password |
| 5 | Find jobs | 1 per job ("View job") | | "New job on Blueprint: <title>", one per job. Settings can limit this to jobs that fit its offer, or send one email a day | | Each card: title, kind, city and state, "Poster's email verified", how many questions were answered, chips (weight, rate, hours) and the description's first lines |
| 6 | Read the job packet | 0 to 2 (unfold the description, open the visit list) | | | | The packet: the table in section 4 |
| 7 | Optional: "Ask for a video" | 1 | | when the video lands | the site films | "You asked on December 7." The site gets one email on the first ask. Later asks show as a count on its page (`client/src/lib/videoAsk.ts:13`, `:31`) |
| 8 | Answer: Apply, Not a fit or Need more details, then "Send" | 2 | 1 choice required. 5 optional: a note, how it charges, similar jobs, earliest start, what a visit must confirm. Two of them are filled from its offer | | | "The site decides. We remind it after three days and email you if it accepts." |
| 9 | Optional, once: publish an offer with at least one kind of job. If it likes, "Agree to meet as soon as a site asks" | 3, and 1 more for the toggle | 1 required. The rest have defaults | | | The offer is public on its company page. Sites whose job fits see its terms |
| 10 | When a site asks for its offer: open the email link, then "Confirm" | 1, and 1 tap on the email | | "A site asked for your offer: <title>" | the site's press | The terms it offered when the site asked |
| 11 | The meeting | 0 | | "A site accepted your application" or "You agreed to meet a site that asked for your offer": the job, the site's email and the place it gave | under 0.4 s from the second press | The site's email and place. It has nothing else of the site before this email |

Totals:

| Path | Presses on Blueprint | Taps on an email | Fields required | Emails | Waits on a person |
|---|---|---|---|---|---|
| Once, to the first Apply | 7: Apply to see jobs, Apply, tick, Create account, View job, the answer, Send | 1 (approval) | 6: four on the application, the tick, the answer | 3 before the first job: application, approval, sign-in. Then one per new job | the approval (the rule, or the owner) |
| Each further job | 3: View job, the answer, Send | 0 or 1 (the new-job email) | 1 | 1 per job | none |
| Agreeing in advance to meet | 4 more, once: Publish your offer, a kind, the toggle, Publish. Then 0 for each site that asks | 0 | 1 (a kind) | the meeting email | the site's press |
| A site asks; no advance agreement | 1 (Confirm) | 1 | 0 | "A site asked for your offer", then the meeting | its own press: reminded at 3 days, ended at 14 |

### 3c. Production: does the loop run for real?

Read 2026-12-07 at 20:10Z. Each line is compared with the read of
2026-12-04 at 20:18Z (`docs/qa/stress-2026-12-04/production.md`).

| Reading | Value | Since 2026-12-04 |
|---|---|---|
| Companies that may see jobs | **0** | was 1 (the internal test company) until a person declined an application at 20:06:08Z on 2026-12-04 |
| Applications | 4: approved 3, declined 1; none waiting | unchanged |
| How they were decided | all 4 by a person: approved 2026-11-25 and 2026-11-30, declined 2026-12-04; 0 by the automatic rule | unchanged |
| Approved but not in (`approved_not_yet_in`) | 2, both approved 2026-11-30 at 14:15Z, 7 days ago | new reading |
| Real site jobs | 63 | +1 |
| Listed for companies | **0** | was 1 |
| Real jobs not listed, by why | older statement 41 (20 with a video, 21 without); ended 14; closed by the site 2; held 1; consent withdrawn 1; the rest cut off in the read | about the same |
| Real jobs started today | 0 | 0 on 2026-12-03 and 2026-12-04 too |
| Answers, all jobs | 8: interested 5, needs something 2, declined 1 | interested +1 |
| Shared jobs answered | 1 of 2, median 1.8 hours | new reading |
| Company job views | 9 | new reading |
| Meetings | 5. Four are on internal test jobs. On the one real job the furthest step is "no answer" | +1 |
| Outcome answers | 1, "No contact yet" | new reading |
| Billable events | 5: void 1, `test_no_charge` 4; none has a price | `test_no_charge` +1 |
| Outreach log | contacted 0 | unchanged |
| Deletion request | 1, open **48 days** (the line is 30); its overdue alert was delivered | 45 days on 2026-12-04 |
| Month's spend | $30.90 of the $300 line; admission allowed | was $15.79 |
| Capacity | warning: `gcp_spend_unverifiable` (back) and `account_spend_reconciliation_outside_tolerance`; `blueprint-gpu-spend-guard.service` failed | the GCP warning had cleared on 2026-12-04 |

**The loop does not run for real.** No outside company can see a job. No
real job is listed. The one real meeting got no answer to its outcome
question beyond "No contact yet". (inference) The interested answer and the
meeting added since 2026-12-04 sit beside a `test_no_charge` event, so they
are most likely another internal test run.

## 4. Before and with Blueprint, step by step

For each step of today's path (section 2), what Blueprint does to it. The
effect is one of: removed, shortened, moved (to the other side or later),
added, or untouched.

| Today's step | With Blueprint | Effect |
|---|---|---|
| S1 Sees a robot could do the job | Blueprint starts once the site already thinks so. | untouched |
| S2 Finds companies | One post reaches every approved company (`AGENTS.md:48-51`). The job page shows the offers that fit (`AGENTS.md:154-161`). Even with no company in, the job page names AI-robot companies that do that kind of job, from the sourced list ("This kind of job today", `client/src/data/jobKindToday.ts`: 14 examples naming 9 companies). | **removed** for the site while companies are in; **moved** to Blueprint, which must bring the companies |
| C1 Company gets leads | Blueprint is one more lead source: the new-job email (`AGENTS.md:172-176`), and Find jobs once the company is in. | **added** (a source), at a one-time cost: apply, approval, sign-in, Terms |
| S3 / C2 First contact | One post with three fields instead of one form per company. The company triages nothing; it reads a packet in one format. | **shortened** for both |
| S4 / C2 Discovery call, screening for fit | The packet carries the task, the city and state, and the sizes, rate and hours when the site gave them (table below). The company answers with one press: Apply, Not a fit or Need more details (`AGENTS.md:166-171`). Four questions are asked of the site only after a company applies, all optional: when, approved to go ahead, the site's part in the decision, people on the job (`client/src/lib/jobFacts.ts:43-56`). The call itself still happens after the meeting email (Blueprint hosts no meeting, `AGENTS.md:188`). | **shortened**; the commercial half **moved** after Apply |
| S5 / C3 Sharing details and videos; preparing the site | Facts by one tap each, or read from the description ("We read", `AGENTS.md:64-79`). Video is optional. A company that wants one presses "Ask for a video"; the site gets one email and films; the company is emailed when it lands (`server/utils/videoAsks.ts:60-80`). Each offer says up front what the site must provide (floor space, power, Wi-Fi, a person, storage, sample items, loading access; `client/src/lib/pilotOffers.ts:137-138`). | facts **shortened**; video **moved** later (a round trip when a company needs one); site preparation **moved** earlier, into the offer |
| S6 / C4 Site visit | Blueprint aims to make it worth making ("Know from the job packet whether a site visit is worth it; the visit confirms", `client/src/lib/publicCopy.ts:57`). | **untouched**, by design |
| S7 / C5 Proposal, quote, business case | A company's offer shows its own terms before anyone meets: how long the first stage runs, the cost to the site, the earliest start, and how it charges after. These are "not a quote", and Blueprint does not check them (`client/src/lib/pilotOffers.ts:26-30`, `:488-496`). | part **moved** earlier |
| S8 / C6 Trial deployment | Nothing. The outcome questions record "Deployment agreed" when it happens (`jobOutcomeStates.ts:17-18`). | **untouched** |
| S9 Site's internal approval | Nothing. | **untouched** |
| S10 Contract | "The site and a deployment company agree any work directly" (doctrine, `BlueprintCapturePipeline/doctrine/vision.md:13`). | **untouched** |
| S11 / C7 Installation and training | A simulation of the site is built if a company asks and the job has a video (`AGENTS.md:166-171`). (inference) It could help plan the install. | **untouched** (optional help) |
| S12 Live and scale | Outcome questions at 14, 45 and 90 days record "Robot on site", "Robot doing the job" or "Robot stopped" (`AGENTS.md:195-196`). | **untouched**; measured |
| new | The site proves its email (an emailed link or a 6-digit code) before the press that shares contact details (`AGENTS.md:52-61`). | **added** (privacy) |
| new | The site waits for companies to answer. No answer is promised (`AGENTS.md:94-101`). | **added**; today the wait never ends (section 3c) |
| new | Both sides get up to three outcome questions after a meeting. | **added** (Blueprint's measure) |

**Where the time goes (inference from section 2).** Blueprint works on S2 to
S5 and part of S7. For the AI-robot companies most likely to answer, those
steps are already short: a reply within a business day, then a 30-minute
call. The months, the money and the stalls are in S8 to S11 (trials of 60
to 90 days, humanoid programs of about $500,000, about 40 days of
installation), and Blueprint leaves those alone. So even working perfectly,
Blueprint's lever is **reach**, not speed. The site no longer has to know
which young companies do its job. The company sees sites it would not have
heard from. That lever works only when several companies are in.

### Does the job packet let a company decide whether a visit is worth making?

The checklist of section 2c, against what a company can read before it
answers. "If given" means the site answered a tap, or the description
stated it and the brief read it.

| Question companies ask before a visit | Asked by (of 15 forms / 7 pages / 4 integrators) | In Blueprint's packet before the company answers | Where |
|---|---|---|---|
| The task | 6 / 6 / 3 | **yes**: the site's words whole, the summary line's four chips, one title | `AGENTS.md:80-86` |
| Location | 3 / 0 / 0 | **yes**: city and state, never the street | `AGENTS.md:46-47` |
| Decision maker, a named owner | 3 / 2 / 0 | **after Apply only**, optional ("the site's part in the decision") | `jobFacts.ts:43-56` |
| Video of the task | 2 / 0 / 0 | **if the site added one**; otherwise "Ask for a video" | `AGENTS.md:116-117`, `:166-171` |
| Size of the need | 2 / 0 / 0 | no question as such; people on the job after Apply | `jobFacts.ts:43-56` |
| Labour cost or headcount | 1 / 2 / 1 | headcount **after Apply only**; labour cost never ("never a figure") | `jobFacts.ts:43-48` |
| Timeline | 1 / 0 / 0 | **after Apply only** ("when the site wants it") | `jobFacts.ts:51-56` |
| Space, layout, floor | 0 / 4 / 3 | partly: a moving job is asked its route and what is on the way; the video or the simulation if any | `jobFacts.ts:22-24`, `:318-336` |
| Rate or volume | 0 / 2 / 3 | **if given** (a tap after posting, or read from the words) | `jobFacts.ts:65`, `AGENTS.md:64-79` |
| Objects: size, weight | 0 / 1 / 2 | **if given** (as rate) | as rate |
| Before and after the job | 0 / 2 / 2 | partly, by kind (incoming loads, where the load is picked up) | `jobFacts.ts:22-24` |
| Success criteria | 0 / 2 / 1 | **if given**: "What counts as success?", optional | `AGENTS.md:25-30`; stress S-48 |
| Power, network | 0 / 1 / 2 | not asked of the site; the company's offer says what the site must provide | `pilotOffers.ts:137-138` |
| Shifts and hours | 0 / 1 / 1 | **if given** (as rate) | `jobFacts.ts:65` |
| Safety: who shares the space | 0 / 1 / 1 | **if given**: an optional block on the job page (who is near the work, what a mistake costs) | `jobFacts.ts:28-38` |
| Budget | 0 / 1 / 0 | "approved to go ahead" **after Apply only**; never a figure | `jobFacts.ts:43-50` |
| (no company asks) May record at the work area; may use the recordings to train | not asked by any form read | **if given**: the same optional block | `jobFacts.ts:28-38` |

**Answer.** On paper, yes for the job itself. A described job with its taps
answered holds more about the work itself than any of the 15 AI-robot
forms asks (at most the task and, on 2 of them, a video). It also holds most of what the
30-minute call collects about the work: task, place, objects, rate and hours.
It also asks two things that matter to a robot run by a learned policy and
that no form asks: may the company record, and may it train on what it
records.

The commercial half comes later: approved to go ahead, who decides, when,
how many people. A company has none of it when it answers, and all of it is
optional after that. (inference) The meeting then does what today's
discovery call does, so a company should still learn these before it
travels. In evidence, unknown: no outside company has read a packet
(section 3c).

## 5. Every Blueprint step, from first principles

The test for each step: it protects privacy, rights or money, or it gives
one side something that side needs. If it does neither, it is friction.

### The site's steps

| Step | Protects | Gives a side | Verdict |
|---|---|---|---|
| Describe the job, pick the address, give an email | privacy: the street stays with Blueprint | the company: the task and the city and state; the site: a way back and a way to be reached | keep |
| "Post my job" is the agreement to share, its version recorded | rights | both: the job goes out | keep |
| Name check before any company reads the words (minutes; stress S-03) | privacy | none | keep. The company page should say the words are still being checked (S-03, owner list) |
| Up to three fact taps, then up to two of the brief's questions, all optional | none | the company: sizes, rate, hours; offer matching | keep (optional; "Not sure" on each) |
| Five optional site facts (recording, training, people near, mistake cost, kind of place) | none | the company: what a learned-policy robot needs to know | keep |
| Four questions after a company applies (when, approved, who decides, people) | none | the company: the commercial half | keep; see gap G3 |
| Proof of the email before Accept, "Ask to meet", "Accept this offer" | privacy: contact details go only to the address's owner | none | keep |
| Separate agreement to add a video ("Agree and continue") | rights | the company: the video | keep |
| "Ask to meet", one press per company | privacy: the site chooses who gets its details | both: the meeting | keep |
| Answer emails, a 15-minute digest, one reminder at 3 days | none | the site: who answered and why | keep |
| Outcome questions at 14, 45 and 90 days | none | neither side; Blueprint learns what happened | **friction by the test**, small (two presses, optional). Keep: it is the only reading of the goal (bar 5) |
| Withdraw at any time | privacy, rights | the site | keep |

### The company's steps

| Step | Protects | Gives a side | Verdict |
|---|---|---|---|
| Apply to Blueprint once | privacy: only approved companies read sites' words | none | keep |
| Approval: by rule, or by the owner's press from an email | privacy | none | keep. In production all 4 decisions were a person's; the rule approved none |
| Approval email with a set-up link that works 7 days (`server/utils/request-review-auth.ts:48`) | privacy: account security | none | keep the link |
| No reminder when an approved company does not come in: off unless `BLUEPRINT_APPROVED_COMPANY_REMINDER=on`, and even then only for approvals made after it is switched on (`server/utils/approvedCompanyLinks.ts:10-14`) | none | none | **friction**: a missing nudge, not a step. Two approved companies have been out for 7 days; see gap G1 |
| Sign in and accept the current Terms and Privacy Policy before seeing any job or job email (`server/utils/companyTerms.ts:1-20`, `server/utils/newJobAlerts.ts:90-91`) | rights, privacy: the company promises to use a job only to decide whether it can do it | none | keep |
| Publish up to three offers, optional | none | the site: terms before meeting; the company: sites that fit can ask it | keep (optional) |
| "Agree to meet as soon as a site asks" | none | removes the company's second press | keep (it removes a step) |
| New-job emails, or a daily digest | none | the company: jobs | keep |
| Answer a job: Apply, Not a fit, Need more details | rights: Apply is the agreement to share contact details | the site: who will take the job and why | keep |
| "Ask for a video" | none | the company: the video | keep; it costs the site one task (gap G4) |
| Ask for a simulation (with video only) | money: under the job's $40 cap | the company: measure the site without travelling | keep (optional; value not shown yet) |
| Confirm a site's "Ask to meet" (when not agreed in advance); reminder at 3 days, ends at 14 | rights | the site: an answer | keep |
| Outcome questions | none | neither side | as for the site |

### Friction found in the stress tests, still open

| Finding | Side | Why it is friction |
|---|---|---|
| S-03: a company opening a job in its first minutes sees no words and nothing saying why | company | the hold is right (privacy); the silence is not |
| S-55: fifty companies answering one job in the same second; most told "The job changed", though it had not | company | protects nothing; only at volume |
| S-58: a job past the day's 40th brief for an unproven poster has one title in the email and another on the page | company | protects nothing; only past 40 jobs a day |
| S-10, S-26: past the 40th first email of a day, an unproven site gets no emailed link | site | the email plan, not a hard stop; only at volume (owner list 3) |
| S-07: one case where the email says "press Accept" and the card shows "Accept this offer" | site | protects nothing |

### Friction found in the harness walk

| Finding | Side | Protects | Evidence | Verdict |
|---|---|---|---|---|
| After the code, the site must press "Ask to meet" again ("Code accepted. Press the button again.") | site | The code protects privacy. The second press protects nothing, because the site has already chosen the company | `client/src/lib/jobLinkEmail.ts:61`, `client/src/components/site/ProofCode.tsx:101`; path A | **friction**: one press (gap G7) |
| The code field appears only once a press is refused | site | none | path A, step 6 | small: the first email says the code is for accepting a company |
| With no company able to see jobs, the tracker's current step reads "Companies looking" and the line under it "No responses yet". The tracker has its own line for that case, "No approved company can see it yet." (`client/src/lib/jobTracker.ts:22`, `:59`), but "No responses yet" replaces it (`client/src/components/site/SiteAnswer.tsx:426`). The line above the tracker does say that no approved company can see the job | site | none | site walk, `walk.log:35` | wording (gap G8) |
| The home page's example job shows "6 views · 3 responses" (`client/src/components/site/PilotPreview.tsx:94`). A real job page shows no count of views (owner, 2026-12-01) | site | none | home page | wording (gap G8) |
| A new-job email said "Poster's email not verified yet", while the page, read seconds later, said "verified". The email is written when it is queued | company | none | company walk: the outbox against `job.jsonl` | small |
| "What counts as done" shows only when the site filled in the optional field. A description that says what success is does not fill it | company | none | `server/utils/companyJobPage.ts:386-387`, `client/src/pages/CompanyJob.tsx:444` | small: the company still reads it in the site's words (gap G9) |
| A second offer on the same kind of job as the first was saved, though the page says "One offer per kind of job, up to three." | company | none | company walk, `offer.jsonl` "offer 2 same kind" | no effect on a site. A site sees one offer per company: the one whose kinds include its job's kind (`server/utils/companyOffers.ts:69-76`) |
| The first look names the closest robot on paper: "Universal Robots UR10e. No robot clearly fits." It picks from a catalog that starts with conventional arms (`client/src/lib/robotSuggestions.ts:4-5`, `:15-25`) | site | none | site walk, `walk.log:35` | Only the site sees it, never a company. (inference) It can read as advice to buy a cobot rather than to wait for a deployment company |

The walk also flagged an extra "applied" email beside "Meet". It is not
friction: it is dropped at dispatch (section 3a).

## 6. Verdict

**Today: not met.** Confidence high, because it rests on counts: no outside
company can see a job, no real job is listed, no real job has an answer
from an outside company, and no meeting has led to a site visit or a robot
(section 3c).

**As built: partly met.** Confidence medium, because no outside company has
used it.

- **The site.** The design removes finding companies and filling in a form
  for each. It shortens first contact and screening to one post of three
  fields plus optional taps (section 4). Every step it adds protects privacy
  or rights, except the outcome questions, which are Blueprint's measure.
- **The company.** It pays once (apply, approval, sign-in, Terms; each
  protects privacy or rights). After that each job is a read and three
  presses (section 3b), and a meeting can need no press of its own at all.
- **Untouched.** The slow, costly part: the trial, the site's internal
  approval, the contract, the installation. That is where today's deals
  stall (section 2).
- **Unshown.** Nothing yet shows that a company finds the packet enough to
  decide on a visit.

**Easier than today?** For a site, only when several companies that fit
are in and answer about as fast as a direct enquiry, which is one business
day (bar 3). With none in, a site that posts today gets no answer. A site
that fills in one company's form gets a reply within a business day. The
job page does name AI-robot companies that do that kind of job, so the site
is not stuck (`client/src/data/jobKindToday.ts`). For a company, Blueprint
is easier than its own inbound only if the jobs come in volume; today there
are none.

**No step either side does not need?** Nearly. Two steps fail the test.
The outcome questions are kept on purpose, as the only reading of the goal.
The second press after the code is one press too many (G7). One nudge is
missing: approved companies that do not come in are not reminded. The other
frictions show only at volume, or are matters of wording (section 5).

**The harness puts numbers on "nearly".**

- **The site.** The shortest path, from the home page to a meeting, is 4
  presses, 1 tap on an email and 3 fields. The typical one is 10 presses,
  3 of them optional taps.
- **The company.** It pays once: 7 presses, 1 tap on an email and 6
  fields. After that it is 3 presses a job, or none for a site that asks,
  if it agreed in advance to meet.
- **Waits.** Every machine wait after a press was under a second. The only
  waits are people deciding.
- **What fails the test.** One press, the second press after the code (G7),
  and a few lines that say less, or more, than is true (G8, G9). None of
  them stops a deployment.

The problem is not the steps. The other side is not there. Blueprint's
value is reach, and reach needs companies and jobs on both sides at once.
Today it has neither.

## 7. The gaps, ranked by their effect on deployments

### Hard stops still open (they come before any ranking)

| Item | Stop | State |
|---|---|---|
| An account deletion request open 48 days, past the 30-day line; its overdue alert was delivered (stress S-01) | privacy | open since the 2026-12-03 owner list; 45 days on 2026-12-04 |
| Map coordinates in a site's reply to a company's question, and a street named without its number (S-42, S-59) | privacy | owner items, open |
| No job closes after 12 months with no activity, as the Privacy Policy says (S-43) | rights | owner item; due before September 2027 |
| Spend: `account_spend_reconciliation_outside_tolerance`, `gcp_spend_unverifiable` back, `blueprint-gpu-spend-guard.service` failed (door `status`, 20:10Z) | money | the guard reads less than it should; spend is $30.90 of $300 |
| The host side of a withdrawal: Pipeline [ognjhunt/BlueprintCapturePipeline#3774](https://github.com/ognjhunt/BlueprintCapturePipeline/pull/3774) | privacy, rights | **merged 2026-12-05**; a withdrawal has not been run end to end through the host since (not read here) |

### G1. No outside company can see a job

- **Evidence.** `companies_that_may_see_jobs` is 0, and has been since
  2026-12-04 20:06Z.
  - Two companies were approved on 2026-11-30 at 14:15Z and have not come
    in (`approved_not_yet_in` 2).
  - Their set-up links work 7 days (`server/utils/request-review-auth.ts:48`).
    (inference) Both links lapsed at about 14:15Z today, unless a new one was
    sent; the outbox was not read per company.
  - No reminder goes: it is off unless `BLUEPRINT_APPROVED_COMPANY_REMINDER=on`,
    and even then it skips approvals made before the switch unless
    `BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM` is set earlier
    (`server/utils/approvedCompanyLinks.ts:10-14`).
  - A company gets no job email before it is in
    (`server/utils/newJobAlerts.ts:90-91`).
  - The outreach log says 0 companies contacted.
- **Side.** Both. Every site job reaches no one, and the site's page says
  "Your job is ready for deployment companies, but no approved company can
  see it yet" (`client/src/components/site/SiteAnswer.tsx:128`).
- **Smallest fix.** Nothing to build.
  1. Press "Send a new link" for the two approved companies (built,
     `approvedCompanyLinks.ts:8-9`).
  2. Set `BLUEPRINT_APPROVED_COMPANY_REMINDER=on` with
     `BLUEPRINT_APPROVED_COMPANY_REMINDER_FROM=2026-11-30`. The reminder goes
     a day before a company's latest link lapses, so these two get one only
     after (1); later approvals get it on their own. Both are environment
     values; no code changes.
  3. Keep Blueprint's internal test company approved, so a posted job
     reaches someone who can check it (stress 2026-12-04, owner list 4).
  4. Approach the AI-robot companies of groups A and B of the reference
     list, the ones most likely to answer a posted job.
- **Owner decision.** Yes: (1) is the owner's press, (2) a setting, (4)
  outreach, which needs the owner's word (`AGENTS.md:257-258`).
  **Recommendation:** (1) to (3) today. Then (4) in the ways the owner's
  playbook tries side by side. A company is worth most when its offers cover
  the kinds sites post.

### G2. No job a company could read

- **Evidence.** 63 real site jobs, 0 listed. 41 are under an older
  statement (20 of them with a video). The one email that asks such a site
  to accept the current statement is built, and waits "only once at least
  one approved deployment company under the current Terms can see jobs"
  (`server/utils/olderJobAgreementEmail.ts:12`, `:109-110`). 14 have ended.
  No real job was started on 2026-12-03, 2026-12-04 or 2026-12-07.
  (inference) A company that came in today would find an empty list. It is
  not known how many of the 41 sites still want a robot.
- **Side.** The company (nothing to read), and every site with an older
  job.
- **Smallest fix.** No code. Fixing G1 sends the older-job email on its
  own. New jobs come from site outreach, with the link that carries a job
  (`/contact/site-operator?job=`, owner 2026-12-05).
- **Owner decision.** Outreach, yes.
  **Recommendation:** start company and site outreach in the same week, so
  that neither side meets an empty room. The 20 older jobs with a video are
  the only ones that could get a simulation soon.

### G3. The commercial half of a job comes after Apply

- **Evidence.** When the site wants it, whether it is approved to go
  ahead, the site's part in the decision and how many people work the job
  are asked only once a company has applied, and are optional
  (`client/src/lib/jobFacts.ts:43-56`; owner, 2026-12-02, "fewer
  questions"). A company reads each only once given, so before the site
  answers it does not see that they are missing. Deployment companies screen
  on exactly these before a visit:
  - Agility asks for the workflow's cost and "a named owner" [6];
  - Tutor's sellers judge "budget alignment" [15];
  - Standard Bots asks the timeline on its form [R].
- **Side.** The company: it may travel to a site that is not approved to
  go ahead.
- **Smallest fix.** No new question for the site. On the company's job
  page, list the four that are not answered yet ("Not answered yet: when,
  approved to go ahead, who decides, people on the job"), so the company
  knows to ask at the meeting. This is a page's words, not anything either
  side agrees to.
- **Owner decision.** No, for the line on the company's page. Moving the
  questions before posting would reverse 2026-12-02, so yes for that.
  **Recommendation:** add the line, keep the decision, and count how often
  the four are answered before a meeting.

### G4. A video takes a round trip

- **Evidence.** Video is optional (owner, 2026-11-29). The AI-robot
  companies that ask for more than the task ask for video: Ultra and
  Generalist, 2 of 15 forms [R]. Tutor and Ultra decide without a visit,
  from a call, video and a simulation of volume [1], [R]. With Blueprint a
  company presses "Ask for a video". The site gets one email and has to film
  and upload, and the company is emailed when the video lands
  (`server/utils/videoAsks.ts:60-80`).
  On the harness the ask is one press. The company's page then says "You
  asked on December 7.", and the site's page counts the companies that
  asked. A simulation cannot be asked for until the video is there. The
  time to a video was not measured: it is the site's.
- **Side.** The company waits; the site has one more task.
- **Smallest fix.** None in the design. Measure first: count video asks
  and the hours to the video.
- **Owner decision.** Only if the measure shows companies wait on video
  often. Then the options are the owner's, for example a line in the posted
  state saying companies often ask for one.
  **Recommendation:** measure; change nothing yet.

### G5. The goal cannot be read in one place

- **Evidence.** `scripts/ops/outreach-counts.ts` does not print how many
  offers are published, nor how many real jobs were started in the last 7
  and 30 days (the read had to fall back to creation times, which include
  test jobs). Outcome answers are not split by day.
- **Side.** The owner: bars 1 to 5 (section 1) cannot all be read.
- **Smallest fix.** Three lines in the counts script: offers published by
  kind of job, real jobs started in the last 7 and 30 days, and outcome
  answers by state and day. It is tooling, read-only.
- **Owner decision.** No. **Recommendation:** add them before outreach
  starts, so that the first week can be read.

### G6. Frictions that appear only at volume

S-10 and S-26 (the intake email cap of 40 a day), S-58 (two titles past the
40th brief), S-55 (fifty answers in one second) and S-50 (a send waits up
to about four minutes after a restart).

- **Side.** Both, only at more than 40 jobs a day or tens of companies
  answering at once.
- **Smallest fix.** As each stress test recommends.
- **Owner decision.** Yes for the email plan (owner list 3).
  **Recommendation:** decide the email plan before outreach brings more
  than 40 new sites in a day. The rest can wait for volume.

### Found in the harness walk, each smaller than G1 to G5

### G7. One press too many after the code

- **Evidence.** A site whose browser is not yet proven presses "Ask to
  meet" or "Accept this offer" and is asked for the code. It types the
  code, presses "Use code", and reads "Code accepted. Press the button
  again." (`client/src/lib/jobLinkEmail.ts:61`; path A in section 3a). By
  then the site has already chosen the company and the proof is done.
- **Side.** The site: one more press, and one more place to stop.
- **Smallest fix.** After a correct code typed beside a refused press, make
  the press the site already made. The proof stays exactly as it is, so
  the privacy stop is unchanged.
- **Owner decision.** No, unless the second press was meant as a last look
  before contact details go out. Nothing in the code says so.
  **Recommendation:** make the press.

### G8. Lines that say more, or less, than is true

- **Evidence.**
  - While no company can see the job, the tracker's current step reads
    "Companies looking", and the line under it says "No responses yet". The
    line written for that case, "No approved company can see it yet.", is
    replaced (`client/src/components/site/SiteAnswer.tsx:426`,
    `client/src/lib/jobTracker.ts:59`).
  - The home page's example job shows "6 views", a count that a real job
    page does not show (owner, 2026-12-01;
    `client/src/components/site/PilotPreview.tsx:94`).
- **Side.** The site: it may think companies are looking when none can.
- **Smallest fix.** These are changes to words only:
  - Under the tracker, show "No approved company can see it yet." when
    that is so.
  - Take the views count off the example, or label it as an example.
- **Owner decision.** No for the tracker line. The example card is home
  page copy, and the owner may want to keep it.
  **Recommendation:** fix the tracker line, and ask the owner about the
  example.

### G9. The success rule comes only from the optional field

- **Evidence.**
  - The company page shows "What counts as done" only from the site's "Add
    details" field (`server/utils/companyJobPage.ts:386-387`,
    `client/src/pages/CompanyJob.tsx:444`).
  - In the company walk, none of the three jobs had it, though one
    description said what success was.
  - 2 of 7 AI-robot process pages and 1 of 4 integrator sources ask about
    success (section 2c), and a simulation needs a success rule.
- **Side.** The company. It reads the success in the site's words, if the
  site wrote it, but not under its own heading.
- **Smallest fix.** The job brief already reads weight, rate and hours from
  the words ("We read", `AGENTS.md:64-79`). Let it also read a stated
  success into that heading, marked as read from the words.
- **Owner decision.** No: it adds no question for the site.
  **Recommendation:** low priority. First count how many descriptions state
  a success.

### G10. The audit walks pass when they fail

- **Evidence.**
  - Both audit walks finished as "passed" (5 and 1). Meanwhile the site
    walk failed 9 steps and made no meeting, and the company walk failed
    one.
  - The site walk looks for words the pages no longer have: "start a job",
    a code field that appears only after a refused press, and "Accept"
    (`e2e/qa-stress/audit2-site-walk.spec.ts`, lines 233-236, 337-341 and
    411-426).
  - `QA_PACE` is read nowhere, so walk times are the specs' own sleeps.
- **Side.** The owner. A stress test that trusts the runner's pass line
  gets a wrong picture.
- **Smallest fix.** This is test code only. Either:
  - make each walk fail on a failed step and update the three lookups; or
  - replace the site walk with `friction-2026-12-site.spec.ts`.
- **Owner decision.** No. **Recommendation:** fix this before the next
  stress test.

## Since the review (2026-12-07)

The findings above are as written on 2026-12-07 against `6ad263b`. This section
maps what was built afterwards to the gaps. Entry in
`docs/decisions/owner-decisions.md`: "2026-12-07: eight changes from LinkedIn
and Indeed's workflows".

- **G1, no outside company can see a job.** Three changes. Approved means in:
  one screen from the approval email, no password and no tick box, and "Email me
  a new link" for a lapsed link (`client/src/pages/RobotTeamSignUpFlow.tsx`,
  `server/utils/accountInvitations.ts`). More approved on arrival: a company at
  a reference-list domain is approved at once
  (`server/utils/referenceCompanyDomains.ts`,
  `server/data/aiRobotDeploymentDomains.json`, `server/utils/companyCheck.ts`).
  Open now on /jobs: counts a visiting company can see before it applies
  (`server/utils/openNowDemand.ts`, `client/src/components/site/OpenNow.tsx`).
  The environment settings and outreach in "Smallest fix" 2 and 4 above are
  not part of this work and were not re-read.
- **G3, the commercial half after Apply.** The four business questions are asked
  right after posting and read from the description (commit e7b9870; see
  `docs/decisions/owner-decisions.md`).
- **G7, one press too many after the code.** The press is carried out once the
  code is typed (`client/src/components/site/ProofCode.tsx`, used by
  `client/src/components/site/PilotOffers.tsx` and
  `client/src/components/site/SiteAnswer.tsx`).
- **Not from the review's list, built in the same pass.** The site saw your
  application (`server/utils/siteSawApplication.ts`); the answer-speed label
  (`server/utils/companyAnswerSpeed.ts`); the booking-link nudge
  (`client/src/lib/pilotOffers.ts`); a second job keeps the email
  (`client/src/lib/rememberedJobEmail.ts`).
- **No change for these gaps:** G2 (no job a company could read, with 41 jobs
  under an older statement), G4 (a video takes a round trip), G5 (the goal
  cannot be read in one place), G6 (frictions at volume), G8 (lines that say
  more or less than is true), G9 (the success rule), G10 (the audit walks), and
  the hard stops in the table above. These are not reported as built here; their
  state was not re-read.
- **Production has not been re-measured since.** None of the counts in sections
  3c and 7 (companies that may see jobs, jobs listed, applications approved)
  was re-read after these changes, so the verdict in section 6 stands as of the
  review: not met today, partly met as built.

## 8. Sources

Read 2026-12-07. Public pages only; nothing was submitted and nobody was
contacted. "Checked" means a second agent opened the page and found the
words quoted here. Pages that refused the fetch were read from a search
summary and say so.

- [R] AI-robot deployment companies: reference list,
  `docs/reference/ai-robot-deployment-companies.md`, each company read on its
  own site on 2026-12-06. Form fields and terms are as recorded there.
- [1] Tutor Intelligence, Pricing, https://tutorintelligence.com/pricing,
  undated. Checked: "$14-18 per robot-hour"; "Minimum 80 hours per month,
  $8K refundable deposit and $10K flat implementation."; "The median is about
  forty days from signing to robots in production"; "A thirty-minute call is
  usually enough to know."; "Terms are month to month, at will."
- [2] Formic, On-site automation assessment,
  https://formic.co/onsite-automation-assessment, undated (2026). Checked:
  "Plan for about 60 minutes on your floor ... hand you a written plan the
  same visit"; "at no cost and with no obligation".
- [3] Formic, Humanoids, https://formic.co/solutions/humanoids, undated
  (2026). Checked: "Pilot timelines run roughly 60 to 90 days from scoping to
  first production cycles ... typically another 30 to 60 days for cell
  build-out and training"; "(one task, one cell, one shift)"; "Fixed monthly
  price, no CapEx".
- [4] Formic, FAQ, https://formic.co/faq, undated. A traditional project
  takes 12 to 18 months, by Formic's own claim (marketing). Not checked.
- [5] Robot.com, R-noid, https://www.robot.com/r-noid, undated (2026).
  Visit, lab data capture, on-site capture with remote operators, autonomy;
  "weeks". Not checked.
- [6] Agility Robotics, "Agility's Humanoid Deployment Process",
  https://agilityrobotics.com/content/agilitys-humanoid-deployment-process,
  2026-08-04. Checked: "We can't effectively find your best use case if you
  can't show us where the pain is"; Wi-Fi, floor mapping and "a named owner
  before Agility shows up" are in its list of things to consider. Object
  weights are in its proof-of-technology section.
- [7] Agility Robotics, Form S-1/A (Amendment No. 1), SEC,
  https://www.sec.gov/Archives/edgar/data/0002074973/000121390026120832/ea0312345-s1a1_agility.htm,
  filed 2026-11-16; listed on Nasdaq as AGLT. Checked through a fetch tool's
  summary of the long filing, not verbatim: the acceleration program runs
  "through a proof of technology, an on-site proof of concept and a
  commercial Robot-as-a-Service deployment" for a program fee of about
  $500,000 (the fee's wording is paraphrased); "There can be no assurance
  that CAP participants will elect to proceed to a commercial deployment";
  "over an extended multi-month period, often before we have any binding
  commitment".
- [8] The Robot Report, "Agility Robotics reports $18M revenue ahead of
  humanoid SPAC",
  https://www.therobotreport.com/agility-robotics-reports-18m-revenue-ahead-of-humanoid-spac/,
  2026-09-07. Checked: "charges customers about $8,500 per month ... plus a
  $25,000 deployment fee"; "more than 65,000 operating hours across 9
  customer sites".
- [9] BERI, GXO and Agility's Digit,
  https://www.beri.net/article/gxo-agility-digit-humanoid-expansion-statesville-lebanon-raas-no-roi-yet-45-pilots-warehouse-automation,
  2026-10-27, quoting GXO's call of 2026-08-05 through FreightWaves. Checked:
  "We have done 45 pilots on humanoids so far"; "We have not achieved ROI on
  humanoids yet. I think we are a couple of years away from that". The same
  page says Digit has run at GXO under a robots-as-a-service deal since June
  2024.
- [10] Robotics 24/7, Gartner on humanoids,
  https://www.robotics247.com/article/gartner-fewer-than-20-companies-will-scale-humanoids-for-manufacturing-and-supply-chain-by-2028,
  2026-01-23. Checked: "Through 2028, fewer than 100 companies will progress
  humanoid robot proofs of concept beyond experimentation, with fewer than 20
  companies going live in production for supply chain and manufacturing use
  cases".
- [11] Robotics 24/7, Exotec survey,
  https://www.robotics247.com/article/report-exotec-says-25-of-supply-chain-leaders-regret-warehouse-automation-decision,
  2026-10-31. A vendor-paid survey of 250 buyers: 1 in 4 regret their choice,
  65% say total cost ran above expectations, 27% were not operationally
  ready, 94% say switching vendors is prohibitively expensive. Not checked.
- [12] Automation World, the integrators' association's 9-step project
  guide,
  https://www.automationworld.com/control/article/55307156/control-system-integrators-association-csia-manufacturing-automation-project-guide-9-essential-steps-from-discovery-to-success,
  2025-08-04. Nine stages, no durations. Not checked.
- [13] Qviro blog, custom automation quotes in 2 to 6 weeks,
  https://qviro.com/blog/?p=33115, undated. Search summary only; weak.
- [14] ISO/CD 25785-1 (safety of legged and balancing industrial robots),
  https://www.iso.org/standard/91469.html. Committee draft; search summary
  only.
- [15] Tutor Intelligence, Account Executive (Built In),
  https://builtin.com/job/account-executive/6629046, undated, removed
  2026-11-21. Cycles "of 2 to 6 months", deals of $50K to $250K, "budget
  alignment". Not checked.
- [16] Humanoid, Head of Solutions Engineering (Built In London),
  https://builtinlondon.uk/job/head-solutions-engineering/11620811, undated,
  removed 2026-12-03. Site visits and assessments of workflows, volumes,
  layouts, materials, shift patterns; business cases. Not checked.
- [17] Agility Robotics, Pre-Sales Solutions Engineer (DCVC job board),
  https://jobs.dcvc.com/companies/agility-robotics/jobs/50232590-pre-sales-solutions-engineer,
  "posted 6+ months ago". Not checked.
- [18] Apptronik, Solutions Engineer (Capital Factory job board),
  https://jobs.capitalfactory.com/companies/apptronik/jobs/50220586-solutions-engineer,
  "posted 6+ months ago". Not checked.
- [19] Formic, case-packing scoping checklist,
  https://formic.co/lp/case-packing-scoping-checklist, undated (2026). Ten
  questions; conventional cells. Not checked.
- [20] Knox Labs, "Robotic Work Cell: What's Included and What to Define
  Before You Buy",
  https://www.knoxlabs.com/blogs/articles/robotic-work-cell-guide,
  2026-11-10. "the part range, rate, shifts and layout the quote is based
  on". Not checked.
- [21] RobotLAB, support page, https://www.robotlab.com/support/topic/vr,
  undated (2026). A free floor walk measuring doorways, floors and Wi-Fi.
  Not checked.

Not found by the research: a sales cycle in months for an AI-robot company
other than Tutor's job post; any rate of trials turning into contracts; any
company's cost of acquiring a customer; how sites shortlist AI-robot
companies; union, safety-review or IT-review timings.

### Repository and production

- Production readings: `scripts/ops/outreach-counts.ts` and the operator
  door's `status` (Pipeline `scripts/operator_door.py`), 2026-12-07 20:10Z to
  20:11Z, counts and timestamps only; the earlier reads are
  `docs/qa/stress-2026-12-03/production.md` and, on branch
  `claude/confident-tesla-ea6ohd`, `docs/qa/stress-2026-12-04/production.md`.
- Earlier findings cited by id: `docs/qa/first-principles-audit/` (2026-11-22; in git history at 7f37471),
  `docs/qa/stress-2026-12-03/findings.md` (S-01 to S-36),
  `docs/qa/stress-2026-12-04/findings.md` on `claude/confident-tesla-ea6ohd`
  (S-37 to S-62).
### The harness walk

- Run on 2026-12-07 at `6ad263b`. Each command ran after
  `. ~/.blueprint-cloud/env.sh`:
  - `QA_AUDIT2_EVIDENCE=<dir> bash scripts/qa/run-qa-stress-lanes.sh audit2-site-walk`:
    628 s. The runner said "5 passed", but 9 steps failed and no meeting was
    made.
  - `QA_AUDIT2_EVIDENCE=<dir> bash scripts/qa/run-qa-stress-lanes.sh audit2-co-walk`:
    867 s, "1 passed". 36 steps ran and 1 failed.
  - `FRICTION_EVIDENCE=<dir> bash scripts/qa/run-qa-stress-lanes.sh friction-2026-12-site`:
    85 s, 4 tests (paths A, B and C).
- The evidence stayed in the session's scratch folder, not in the
  repository: each step as a JSON line, the outbox rows with link tokens
  masked, and screenshots at 390 and 1280 px. The walks, their runner
  and the stress-lane configs were removed on 2026-12-09 (owner's choice),
  so the commands above no longer run. It is cited here by log and step:
  - `walk.log:<line>` for the site walk;
  - `offer.jsonl`, `job.jsonl` and `apply.jsonl` for the company walk;
  - paths A, B and C for the new walk.
- Every finding the walk reported was read against the code before it was
  used here. One was dropped: the extra "applied" email (section 3a).

## Counted again, 2026-12-09

After the build of the deployment record and profiles (branch
`claude/cool-hypatia-yq094u`, first merge). Counted from the code as built:
the typed US address is in; the folded questions on the job page are not
built, so the job page still asks its questions one at a time as before. A
press is a click or tap on Blueprint's pages; a field is something a person
types or picks; "at Blueprint" means a person at Blueprint must act before
the flow can go on. The 2026-12-07 counts are those of sections 3a and 3b.

| Flow | Required fields | Optional fields | Presses | Waits on a person at Blueprint | 2026-12-07 | How it was checked |
|---|---|---|---|---|---|---|
| A site posts a job | 3: the description, the address, an email | under "Add details": what counts as success, a start date, an end date, the kind of robot; once the box has text, the kind's few detail fields; after posting, the optional taps (at most three fit taps, one screen of the business questions, up to two of the brief's own) | 2: a suggestion and "Post my job"; 1 when the typed address carries a US state and a ZIP code that agree. "Skip for now" ends the taps in 1 | none | 3 required, 1 optional; 2 presses (the suggestion, "Post my job") | code; browser at 390 px (iPhone 13) and 1440 px, not 1280 (`e2e/description-first-intake.spec.ts`); the typed address taken without a pick only in component tests |
| A site agrees to meet | none, or 1 (the 6-digit code) when the browser has no proof | none | 1 ("Ask to meet" or "Accept this offer"); 2 with the code ("Use code", and the press is carried out) | none | path A: 3 presses and 1 field for the code and the press; B and C: 1 press | code; browser at 1440 px (Accept on an application) and 390 px (the job page) (`e2e/site-answer.spec.ts`) |
| A company gets in | 4: name, work email, company, website | name and company on the approval screen, prefilled | 3: "Apply to see jobs", "Apply", "Accept and see jobs"; 1 tap on the approval email | the approval, when the rule does not approve at once: the owner's press | 4 required and 1 tick; 3 presses (Apply to see jobs, Apply, Create account) and the tick, and 1 tap on the email | code only: no spec mocks this screen with the API |
| A company applies | 1: the answer (a note where the answer asks for one) | a note, how it charges, a figure, similar jobs, earliest start, what a visit must confirm, a question for the site, as the answer shows them; some filled from its offer | 3: "View job", the answer, "Send" | none | 1 required, 5 optional; 3 presses (View job, the answer, Send) | code; browser at 1280 and 390 px (`e2e/job-companies.spec.ts`) |
| A company publishes an offer | 1: a kind of job | the rest folded, each with its default; new: its own statements in their own block, 8 optional fields (insurance and its month, risk assessment, three parts of "If a robot stops", remote operation, camera footage) | 3 to publish, 1 more for "Agree to meet as soon as a site asks"; the statements, if it wants, 1 "Save" of their own | none | 1 required; 3 presses and 1 for the toggle | code only: no spec mocks the offer page |
| A company sends its offer | none | none | 1 ("Send my offer"); then the site's 1 ("Accept this offer") | none | no row of its own; the nearest, "a site asks", 1 press (Confirm) | code only |

- **What this build changed in these counts:** posting needs one press fewer
  when the typed address carries its state and ZIP code, and a company's offer
  page has one optional block more. Nothing else in these six flows gained a
  required field or a press. The other changes since 2026-12-07 in the table
  (one screen to get in, no press again after the code) came before this
  build.
- **What comes after these flows, not counted above:** once terms are agreed,
  every press on the deployment record is optional: a mark, "Report a
  problem" (one of six kinds and "Send"), "We're on it", "Mark as fixed", and
  one question to each side when it stops (the site: two taps; the company:
  one; then "Send"). The four questions of "The space" are optional taps on
  the site's job page, never at posting.
- **Seen in a browser,** through Playwright specs that answer the API with
  `page.route` and no database, on 2026-12-09: the flows marked so in the
  table, the deployment record on both job pages at 1280 and 390 px
  (`e2e/job-companies.spec.ts`), and a company's page with and without a
  record at 390 and 1280 px (`e2e/company-profile-record.spec.ts`). The
  rest is measured from the code only. The specs check what they assert;
  presses were counted from the code, not timed in a browser.

## Counted again, 2026-12-09, later: the job page's questions as built

After the second merge's folded questions (plan task 28, spec part J), on
branch `sm/questions` at `35a6c18`. Counted from the code only
(`client/src/components/site/JobQuestions.tsx`,
`client/src/lib/questionsThatMatter.ts`, `client/src/lib/adaptiveTaps.ts`,
`client/src/lib/jobFacts.ts`, `client/src/lib/jobBrief.ts`); nothing was
timed or watched in a browser for this count. The section above said the
folded questions were not in its counts because they were not built; these
are their counts.

| On the site's job page | Count | From |
|---|---|---|
| Required questions | 0 | every question is optional (`JobQuestions.tsx`: "Nothing is removed and nothing is required") |
| Questions open | at most 3 (`TAPS_MAX`) | `adaptiveTaps.ts:41`, `questionsThatMatter.ts` |
| What can be open | the fit questions (4 facts: weight, rate, hours, size; each asked one way) as the kind asks them, and 3 about the space (floor space, power, Wi-Fi) when a live offer asks for one the site has not answered | `FIT_FACT_GROUPS` (`adaptiveTaps.ts:50`), `SPACE_KEY_OF_ITEM` (`questionsThatMatter.ts`) |
| Business questions, in the fold | 5 (when, approved to go ahead, the site's part in the decision, people on a shift, rough budget); 4 when a start date is given | `BUSINESS_JOB_FACT_KEYS` (`jobFacts.ts:81`), `businessKeysAsked` (`adaptiveTaps.ts:94`) |
| Questions about the site, in the fold | 9 (recording, using recordings, people near the work, what a mistake costs, kind of place, and the 4 of "The space"), less any open | `SITE_JOB_FACT_KEYS` (`jobFacts.ts:61`) |
| The brief's own questions, in the fold | up to 5, and up to 2 follow-ups, when the job brief has questions; otherwise the kind's own list | `JOB_BRIEF_QUESTIONS_MAX`, `JOB_BRIEF_FOLLOW_UPS_MAX` (`jobBrief.ts:58-60`), `jobPageQuestions` (`adaptiveTaps.ts:142`) |
| The kind's own questions | not counted: the list differs by kind of job and by the video reading's kind (`jobFactKeysFor`, `jobFacts.ts:443`) | |
| Presses | 1 tap per answer; a typed number and its Save; 1 press to open the fold, which a save inside opens by itself; none to leave | `JobQuestions.tsx`, `JobFacts.tsx` |

- **What changed for the site:** before, the job page asked every question
  one at a time, fit first. Now at most three are open and the rest are behind
  one press. The number of questions a site may answer did not change, and no
  question became required.
- **The taps after posting** keep their counts (section above): at most three
  fit taps, one screen of the business questions, up to two of the brief's own,
  at most six screens, "Skip for now" in one press. When offers are waiting,
  the fit taps follow the offers' order (`DescribedJob.tsx`, `QuickTaps`).
