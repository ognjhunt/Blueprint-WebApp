# The deployment record and a profile for each side: design

Date: 2026-12-09. Owner's word: "lets do B recorded facts - go ahead and
implement it in FULL from first principles/questioning everything and new
wording", then: "keep all info/datapoints that will be necessary but i think
everything just looks too similar/blends together with teh ui elements".

## Why

Blueprint covers a deployment up to the agreement: post, decide, meet, visit,
agree terms. After the agreement it holds three marks ("Robots on site",
"Doing the job", "Stopped") and three emailed questions. The owner's goal is
one place where a deployment runs start to finish. For now that means: every
step is either done on Blueprint or recorded there. This build is the back
half as a record, and a profile for each side made from that record.

Three faults in what exists today drive the details:

- "Stopped" has no reason. A deployment that ran its agreed eight weeks reads
  the same as one pulled in week one.
- The 14, 45 and 90-day emails go on a calendar, and keep going to a side that
  has already pressed a mark. Marketplaces that were checked ask at an event
  (contract end, clock-out) and hide each side's answer until both replied.
- Nothing records a breakdown, who stands behind the work, or whether the
  success rule was met.

## Goals

1. One deployment record per agreed deployment, on both sides' job pages:
   the agreed terms, who pressed which mark and when, problems reported and
   fixed, and how it ended.
2. "If it stops" as a term in final terms, and "Report a problem".
3. What a company states about insurance, risk assessment and what it does if
   a robot stops, shown as its own statements. A company that states nothing
   can still apply; its page and card say "Not stated".
4. Four more site facts: floor space, power, network, how a robot gets in.
   (People nearby and running hours already exist.)
5. A company profile and a site profile that read like a professional
   marketplace profile, made of recorded facts and counts. No star ratings.
6. Fewer emails, not more: ask at the event; skip a calendar question a side
   has in effect answered.
7. New wording for everything a side agrees to that this changes, drafted
   here for the owner to read before it goes live.

## Not in this build

- Star ratings, written reviews, any free text one side publishes about the
  other.
- Payments, technician dispatch, logistics, fleet software. Money still goes
  directly between the two sides and no price is stated anywhere.
- A new page or route for a deployment. The record is a section of the job
  page each side already has (`/capture-upload/:token`, `/jobs/:jobId`), so
  no new link, token or access rule exists.
- Any change to the posting statement, the fit rule, the job brief, the first
  look, the public job pages or the Pipeline. New site facts are never public.
- Uploading or checking an insurance certificate. A company states it; the
  label says Blueprint has not checked it.
- New outcome states. Reasons and answers attach to the existing marks.

## Must not happen

- A gate. Nothing here stops a company applying, a site asking to meet, or
  terms being sent.
- A label that vouches for more than was checked.
- A site's name, place or contact details anywhere new. A site profile is
  shown only to approved companies and never names the site.
- One side being shown the other's answer to "Would you work with them
  again?" on its own. Only a count is ever shown, and only once three have
  answered. Known limit, stated to the owner: a count where every answer is
  the same (3 of 3, 0 of 3) tells the counted side what each one said.
- A price or amount in any new page, label or email.
- A new email that the Terms do not describe.

## Approaches considered

- **A. Stars.** Each side rates the other 1 to 5; the average shows on the
  profile. Familiar, but blank until several deployments finish (Airbnb shows
  nothing until three reviews) and research finds nearly everyone ends near 5.
- **B. Recorded facts (the owner's pick).** One record per deployment;
  profile numbers computed from what both sides pressed; one private question
  at the end shown as "4 of 5" once three have answered.
- **C. Fix only today's faults** and wait for a first real deployment.
  Least to build, but a profile is what a company or site reads before it
  joins.

B was picked on 2026-12-09. It includes C's fixes.

## Constraints from the repo

- Only the owner changes the wording of what a site or company agrees to.
  The owner gave the go-ahead for new wording on 2026-12-09. Every sentence
  is in "New wording" below and is reported to the owner before any merge.
- Each press records the version of the words shown. New words mean a new
  version, an entry in the in-force list and a pinned test. A new Terms or
  Privacy version needs a frozen page of the one it replaces
  (`client/src/lib/legalAcceptance.ts`, the comment above `TERMS_VERSION`).
- Consent follows the record: a thing is shown or counted only where the
  press it rests on was made under words that say so (rules under "Which
  words cover what").
- Server contracts and Firestore field names stay as they are; new fields are
  added beside them. No new collection.
- Words: "deployment company", "job", "deployment", "meet". Never "pilot",
  "vendor", "integrator", "OEM" on a page.

## Data

All new fields are optional and sit on documents that exist today.

### Shared lists (new client lib files, read by client and server)

`client/src/lib/ifItStops.ts`

```ts
type IfItStops = {
  answer: "within_2_hours" | "same_working_day" | "next_working_day";
  onSite: "same_working_day" | "next_working_day" | "within_3_working_days" | "remote_only";
  pay: "not_for_stopped_days" | "unchanged";
};
```

Sentences, joined in this order:

| Field | Code | Sentence |
|---|---|---|
| answer | within_2_hours | A person answers within 2 hours on working days. |
| | same_working_day | A person answers the same working day. |
| | next_working_day | A person answers by the next working day. |
| onSite | same_working_day | On site the same working day. |
| | next_working_day | On site by the next working day. |
| | within_3_working_days | On site within 3 working days. |
| | remote_only | Fixed remotely; no visit is promised. |
| pay | not_for_stopped_days | The site does not pay for days the robot is stopped. |
| | unchanged | What the site pays does not change while the robot is stopped. |

Any of the three may be left out; a part left out has no sentence, and an
object with none is dropped. (No form error for a part left empty.)

`client/src/lib/deploymentRecord.ts`

- `STOPPED_ENDINGS`: `agreed_length` "It ran its agreed length";
  `early` "It stopped early".
- `STOPPED_EARLY_REASONS` (one list for both sides): `not_good_enough` "The
  robot could not do the job well enough"; `broke_down` "It broke down too
  often"; `site_conditions` "The site could not give the robot what it
  needed"; `needs_changed` "The job or the site's needs changed"; `cost`
  "Cost"; `safety` "A safety concern"; `other` "Something else". "Rather not
  say" records no reason (the existing `RATHER_NOT_SAY_LABEL`).
- `PROBLEM_KINDS`: `stopped` "The robot stopped"; `not_meeting_rule` "It is
  not meeting the success rule"; `damage` "It damaged something"; `safety` "A
  safety concern"; `site_conditions` "It is not getting what it needs here
  (space, power, network, access)"; `other` "Something else".
- `RISK_ASSESSMENT`: `own_staff` "Done before the robot runs, by the
  company's own staff."; `outside_assessor` "Done before the robot runs, by
  an outside assessor the company brings in."; `left_to_site` "Left to the
  site."
- `SUCCESS_RULE_ANSWERS`: `yes` "Yes"; `partly` "Partly"; `no` "No".
- `MIN_ANSWERS_SHOWN = 3`, `REVIEW_REVEAL_DAYS = 14`.

### Final terms

`FinalTerms.ifItStops?: IfItStops` (`client/src/lib/finalTerms.ts`, and the
allow-list in `sanitizeFinalTerms`; server validation in
`server/utils/finalTerms.ts`). The company's form prefills it from its
standing statement (below) and can change it per deployment. Shown as a row
"If it stops" in `FinalTermsFacts`.

### A company's standing statements

`standsBehind?: { insurance?: { validTo: "YYYY-MM" }, riskAssessment?:
RiskAssessment, ifItStops?: IfItStops, remoteOperation?: RemoteOperation,
footage?: Footage, statementVersion, savedAtIso, savedByUid }` on the company's own record
(`ROBOT_TEAM_ACCESS_COLLECTION/{companyId}`, the document approval and
`companyMayOffer` read), so a company with no offer can state them and an
applicant's card can show them.

- Saved with its own press, `PUT /api/site-worlds/company-statements`, under
  its own short statement (`company-statements-2026-12-09.1`, below). It is
  not part of any offer: saving it re-sends no offer, changes no
  `pilotOfferRevision`, no pending request and no "agree to meet as soon as
  a site asks" setting. The offer statement stays at `.4`.
- Shown only when `statementVersion` is one in force.
- Insurance sentence: "Says it carries general liability insurance, valid to
  June 2027." A `validTo` month that has passed reads as "Not stated".

### Marks

`markDeployment` (`server/utils/finalTerms.ts`) takes, with `robot_stopped`,
an optional `ending` and, with `early`, an optional `stoppedReason`. Both
are kept on the outcome record the mark writes, as two new fields
(`OutcomeRecord.ending?`, `OutcomeRecord.stoppedReason?`); the existing
`reason` keeps its type (`NotGoingAheadReason`) and its readers. `outcomesOf`
keeps the two only on a `robot_stopped` record.

The ending is asked only where both sides agreed the terms under the `.2`
statements. There, pressing "Stopped" on the page offers the two endings and
the press of an ending is the mark, so a page mark always has one; the
emailed "Robot stopped" answer asks the same on its confirm page, as "Not
going ahead" asks its reason today, and can be recorded without. Under `.1`
terms, or with no agreed terms, "Stopped" is recorded exactly as today.

How a stopped deployment reads, from each side's latest stopped mark:

| What was recorded | Reads as |
|---|---|
| Every recorded ending is `agreed_length` | Finished as agreed |
| Every recorded ending is `early` | Stopped early, then "The site recorded: …" and "The company recorded: …" for each side that gave a reason |
| The two sides disagree, or no ending recorded | Stopped, then what each side recorded |

A later "Doing the job" mark still wins, as today: a robot that stopped may
start again.

### Problems

`problems?: Problem[]` on the introduction document
(`inboundRequests/{jobId}/introductions/{companyId}`).

```ts
type Problem = { id: string; by: "site" | "company"; kind: ProblemKind; note?: string; // at most 300 characters
  atIso: string; seenAtIso?: string; fixedAtIso?: string; fixedBy?: "site" | "company" };
```

- Either side can report once terms are agreed. At most 30 per deployment.
- The other side can press "We're on it" (sets `seenAtIso`, once).
- Either side can press "Mark as fixed" (once).
- A report emails the other side once: what kind, the note, a link to the
  job page. The two sides already hold each other's contact details, so the
  note is not screened. "We're on it" and "fixed" send no email.
- Problems are seen only by the two sides. No count of them is shown to
  anyone else.

### How it went (the end questions)

`deploymentReviews?: { site?: { successRule: "yes" | "partly" | "no"; again:
"yes" | "no"; atIso }, company?: { again: "yes" | "no"; atIso } }` and
`reviewAskedAtIso?: { site?: string; company?: string }` on the introduction
document.

- Open to a side once terms are agreed and either side's latest mark is
  `robot_stopped`, or the agreed end date has passed (`endDate`, else
  `startDate` plus `weeks`).
- Only where both sides agreed the terms under the `.2` statements.
- One answer per side per deployment, not editable. Each answer records the
  version of the words under the question (`statementVersion`).
- `again` never leaves the server except inside a count.
- One reveal rule for every answer: it is revealed once both sides have
  answered, or 14 days after the first answer. Until then the company does
  not see the site's `successRule` answer and no count takes either side's
  answer in (a count that moved the moment one side answered would tell the
  other side what was said).
- One email per side per deployment, when the questions open and that side
  has not answered: to the other side at once when a side marks "Stopped";
  to both from the existing 15-minute sweep when the agreed end date passes.
  Agreeing terms writes the job's due time (`OUTCOME_QUESTIONS_DUE_FIELD`)
  for the agreed end, also when the 90-day question is already past, so the
  sweep reads the job again then.
- After a site withdraws its job nothing new is queued, as today (owner's
  G-11): no email goes to either side, the site's presses are refused as its
  marks are, and the questions still open on the company's page.

### Site facts

Four keys in `SITE_JOB_FACT_KEYS` (`client/src/lib/jobFacts.ts`), so they are
never in the brief, the fit rule, the Pipeline or a public page, and cost no
model call. Each also offers the list's existing "not sure" answer.

| Key | Question | Choices |
|---|---|---|
| `floorSpace` | How much clear floor is there by the work? | `under_parking_space` Less than a parking space; `parking_space` About a parking space; `two_parking_spaces` About two parking spaces; `more` More than that |
| `power` | What power is near the work? | `wall_outlet` Ordinary wall outlets; `higher_voltage` Higher-voltage power too (240-volt or three-phase); `none_near` None nearby |
| `network` | Can a robot get on a network there? | `wifi_open` Wi-Fi a visitor's device can join; `wifi_it` Wi-Fi, but IT must approve each device; `wired_only` Wired only; `none` No network there |
| `conditions` | What is it like where the work is? | `ordinary` An ordinary indoor room, dry; `cold` Chilled or frozen; `wet` Wet or washed down; `hot_dusty_outdoor` Hot, dusty or outdoors |

Asked in "About your site" on the site's job page (`SiteFacts.tsx`), not
during posting. Read by companies in the site block of the job.

## Computed views

### A company's record (`server/utils/companyProfiles.ts`)

One block replaces today's two ("On Blueprint" and "Deployments agreed on
Blueprint").

| Number | From |
|---|---|
| Meetings agreed, Site visits | as today (`onBlueprintCounts`) |
| Deployments agreed | agreements both sides pressed on Blueprint (today's "Deployments agreed on Blueprint" count). The count of sites' emailed "Deployment agreed" answers is no longer shown beside it: two numbers under one name |
| Reached "Doing the job" | agreements with a `robot_working` mark |
| Working past 90 days | latest mark `robot_working`, first such mark at least 90 days ago |
| Finished as agreed, Stopped early | the table under "Marks" |
| Success rule met: n of m | sites' revealed `successRule` answers that are `yes`, of those revealed; shown when m is 3 or more |
| Sites would work with them again: n of m | sites' revealed `again` answers; shown when m is 3 or more |

Each deployment in the list keeps today's line (kind, length, robots, month
agreed) and gets one status: Agreed, Robots on site, Doing the job, Finished
as agreed, Stopped early or Stopped, with each side's recorded reason under a
stopped one. Test agreements stay out, as today.

### A site's record, for a company reading its job (`server/utils/sitePoster.ts`, `server/utils/companyJobPage.ts`)

Shown on a job whose site agreed to Terms 2026-12-09.1 or later on that job
(`terms_acceptance.terms_version`, which moves up when an older job's site
accepts the current statement). It counts the jobs of the same proven poster
that are under those Terms too, each on its own agreement: listed, withdrawn
and closed jobs alike, test jobs out, at most 60. On any other job the
company sees today's line only (how many deployments the site has agreed).

| Shown | From |
|---|---|
| Jobs posted | the counted jobs |
| On Blueprint since (month, year) | the first counted job; shown only when every job of the poster is counted, so the month is never wrong |
| Companies met | companies with a meeting on record on a counted job, not cancelled |
| Site visits | visits recorded on counted jobs |
| Deployments agreed | as today (`siteAgreedCount`) |
| Doing the job now, Finished as agreed | as for a company, from agreements the site pressed under `.2` |
| Companies would work with them again: n of m | companies' revealed `again` answers; shown when m is 3 or more |

> **As built, 2026-12-09** (plan tasks 10 and 12; round-2 fixes in `3ef6980`;
> the agent's calls, not the owner's). The design text here is kept; these
> parts differ:
>
> 1. **"Companies would work with them again" is not built.** The server
>    computes and sends no such count and reads no company's answer for it.
>    The type's optional field and the screen's row stay in the code; the
>    screen shows no row and no placeholder ("Shown once 3 companies have
>    answered." is gone). A site's set of jobs grows, shrinks and joins, so an
>    order worked out on each read could move older answers into the group
>    shown and show one company's answer; it needs a stored order that only
>    grows, a design of its own. The Terms, the Privacy Policy and
>    `deployment-review-company-2026-12-10.1` keep their sentences about it.
> 2. **No `siteFirstSeenAtIso`.** "Usually looks at an application within …"
>    reads the existing `siteSeenAtIso` (`server/utils/siteSawApplication.ts`)
>    or, where the site asked to meet first, the introduction's
>    `requestedAtIso`, whichever is earlier. Nothing new is written.
> 3. **The start form's status poll is not a look.** `CaptureLiveStatus.tsx`
>    sends `view=progress`, and the status route then stamps no
>    `siteSeenAtIso` and queues no "The site saw your application" email.
> 4. **"Jobs posted" counts a job only once its automatic send to companies
>    has started** (`company_auto_send`); a draft or a job held by the
>    screening is not counted. The job being read always counts.
> 5. **Empty before 08:00 UTC on 2026-12-10**, when Terms `2026-12-10.1` take
>    effect; only jobs covered by those Terms count. A job is covered by its
>    first recorded acceptance (the earliest `accepted_at` among the current
>    one and those kept earlier; where a time cannot be read, the oldest by
>    position), decided once: a job posted under an older version that later
>    records `2026-12-10.1` is not covered, and one posted under
>    `2026-12-10.1` that later records an older version stays covered. This is
>    the agent's reading of the Terms' words "the jobs you post under these
>    Terms" (fix wave 2; it replaced "any acceptance covers").
> 6. **All four numbers count the same jobs.** Deployments agreed counts only
>    agreements on the jobs counted for "Jobs posted" (fix wave 2). The note
>    under the record says since when: "Counted since December 10, 2026, from
>    what this site and the companies it met pressed on Blueprint. Blueprint
>    has not checked what happened on site.", the date read from the Terms
>    version's own date.
> 7. **"For your offer" shows only what the site has** ("<thing>: has it").
>    What the site does not have or has not said is said under the offer's
>    terms, in the visit checks, with the site's own answer (fix wave 2).
> 8. **A card-only job has no visit checks.** On an older job listed as its
>    card only, "Why it fits" keeps only the kind of job, on the company's
>    page and on the site's offer card; its answers were not shared (fix
>    wave 2). A limit the site answered "Not sure" is said as not sure.
> 9. **The job page's own poll is not a look on a view that lists no
>    applicants** (the taps step, the posted step, Job settings, Details): it
>    sends `view=progress` there too (fix wave 2).

"Usually answers within …" is left out of this build. A site's only answer to
an application is Accept; there is no site "no" and an application never
ends, so the rule in `companyAnswerSpeed.ts` has nothing to read and a label
from accepted applications alone would flatter a site that ignores most.

One more line, for the company's own offer that fits the job: which of the
things the offer asks the site for (`SITE_PROVIDES`: floor space, power,
Wi-Fi) the site says it has, from the new facts. It is
read-only and never part of the fit rule. "Has" means: floor space is a
parking space or more; power is wall outlets or higher voltage; network is
either Wi-Fi answer. Anything
unanswered or "not sure" reads "not sure".

> **As built, fix wave 2:** the profile names only what the site has ("has
> it"); the rest is said in the visit checks with the site's own answer.

## Which words cover what

| Shown or counted | Only where |
|---|---|
| A company's standing statements, on its page and cards | saved under the company-statements statement |
| Marks, the statuses Agreed, Robots on site, Doing the job and Stopped, "Reached 'Doing the job'", "Working past 90 days", on a company's page | any listable agreement, as today (`.1` says "how it went") |
| A deployment's ending and each side's reason, the end questions and every count made from them | both sides pressed under final-terms statements `.2` |
| A site's record: jobs posted, since, companies met, site visits | the job being read, and each job counted, is under Terms 2026-12-09.1 or later |
| A site's record: doing the job now, finished as agreed | also, the site pressed that agreement under `.2` (`.1` promised companies a count of deployments only) |
| A site's count of deployments agreed | as today |
| Problems | the two sides only |

Terms 2026-12-09.1 does not ask companies to accept again
(`LEGAL_VERSIONS_THAT_ASK_AGAIN` stays empty): it changes nothing a company
may do with a job, and everything new that is shown about a company rests on
a press it makes afterwards.

## Emails

- **Fewer calendar questions.** A 14, 45 or 90-day question is not sent to a
  side when final terms are agreed on that introduction (the record takes
  over), or when that side has recorded an answer or a mark since the
  previous question's date (for day 14: since they agreed to meet).
- **The 180-day question is removed** (`laterOutcomeQuestionOn`,
  `BLUEPRINT_OUTCOME_QUESTION_DAY_180`, `DEPLOYMENT_UNDER_WAY_STATES` where
  nothing else reads it). It was built, never switched on and never decided.
  The end questions do its job.
- **New:** "a problem was reported" to the other side; "how did it go?" once
  per side per deployment.
- No amount in any email. Follow the final-terms emails for form.

## Pages

The owner's note on the first mock: keep every data point; the fault is that
every block looks the same. So these screens use six block types, each for
one kind of content, inside the product's own colours and type. The mock is
`docs/superpowers/specs/2026-12-09-profiles-mock-v2.html`; the owner is
reading it, and its CSS is the reference for the build.

1. **Identity band**: who the page is about. One per screen.
2. **Blueprint's record**: numbers and events recorded from what both sides
   pressed. A scoreboard with a "Recorded on Blueprint" tag; headline numbers
   large, the rest smaller; status chips in clearly different colours.
3. **Their own statement**: anything a side says about itself, with a "Their
   own statement" tag and a different card treatment from the record.
4. **Terms**: the offer and the agreed terms, as a document-like card.
5. **Action**: one primary button per screen, in its own card.
6. **Alert**: a reported problem, in its own colour.

Each section has a plain heading and a one-line subtitle saying what it is.

### Company profile (`client/src/components/site/CompanyProfile.tsx`, `CompanyPublicPage.tsx`)

Identity band (name, website, "Approved by Blueprint", "Work email on this
website's domain", jobs taken, states) · Track record on Blueprint (the
record above, then the deployments list) · Insurance, safety and repairs
(the three standing statements; "Not stated" where empty; note: "The
company's own statements. Blueprint has not checked them.") · Robots (as
today) · Past work (as today, with its own-claim note) · Their deployment
offer (site view only, as today).

On the site's offer and applicant cards, one line: "Insurance: stated to Jun
2027 · If a robot stops: stated · Risk assessment: not stated".

In the company's offer settings (`PilotOfferSettings.tsx`), one block
"Insurance, safety and repairs" with the three inputs, its own statement and
its own Save button, apart from the offers. In `CompanyHome.tsx`
beside `BOOKING_NUDGE`, one line while any of the three is empty: "Sites see
'Not stated' for insurance, risk assessment and repairs until you fill them
in."

### Site profile (top of the site block on `client/src/pages/CompanyJob.tsx`)

Identity band ("A cold-storage warehouse in Columbus, OH" from the kind of
place, city and state; "Poster's email verified"; "On Blueprint since …" when shown;
the line "Name, street address and contact details are shared only when you
both agree to meet.") · This site on Blueprint (the site's record) · The
site (its own answers: the four new facts with people nearby, hours, may
record, kind of place; "Not answered" where empty; the offer line) · How a
decision gets made here (as today) · This site's other jobs (as today).

### The deployment record (both job pages, once terms are agreed)

It leads the company's entry on the site's job page (`SiteAnswer.tsx`,
`CompanyEntries`) and the job on the company's page (`CompanyJob.tsx`).

- **Where it stands**: Terms agreed, Robots on site, Doing the job, Stopped;
  each with its date and who pressed it.
- **What has happened**: marks, problems (kind, who reported, the note,
  "said it is on it" with the time after the report, "marked fixed" with the
  time after the report), in date order.
- **Buttons**: the next mark (as today); "Report a problem".
- **Report a problem** panel: "What happened? Press one." · the kinds · "A
  note" (optional, up to 300 characters) · "Send to {other side}" · "This
  goes to the other side by email and stays on this page. If someone is hurt
  or in danger, call emergency services first."
- **What you agreed**: `FinalTermsFacts` with "If it stops".
- **How did it go?** (when open). The site: "Was the success rule met?" Yes ·
  Partly · No; "Would you work with {company} again?" Yes · No; under them
  the site's review words (below). The company: "Would you work with this
  site again?" Yes · No; under it the company's review words.
- The older deployment sheet (`PilotSheet.tsx`) is not shown once terms are
  agreed, if everything on it is then shown by the record. If it holds
  something the record does not, leave it and say what.

## New wording (drafted for the owner; nothing here is live)

Versions: Terms `2026-12-09.1`, Privacy Policy `2026-12-09.1` (the day it
ships, per the comment above `TERMS_VERSION`), final-terms statements
`final-terms-company-2026-12-09.2` and `final-terms-site-2026-12-09.2`, and
three new short statements: `company-statements-2026-12-09.1`,
`deployment-review-site-2026-12-09.1`, `deployment-review-company-2026-12-09.1`.
The posting statement and the offer statement (`.4`) do not change.

**Terms, section 1**, last paragraph, replacing its final sentence:

> After a site and a company agree to meet, we ask both sides what happened,
> up to three times (14, 45 and 90 days later), and record their answers on
> the job. When they agree a deployment on Blueprint, each of them can mark
> how it is going and report a problem on the job's page, which we send to
> the other by email, and we ask each of them once how it went, when it
> stops or its agreed length ends.

**Terms, section 3**, a new item after the sentence about a site's other
jobs:

> A deployment company looking at one of your jobs also sees your record on
> Blueprint, without your name or your address: how many jobs you have
> posted and the month of the first, how many companies you have agreed to
> meet, how many site visits and deployments followed and how those
> deployments went, how quickly you usually look at a company's
> application, and, once three companies have answered, how many said they
> would work with you again. The record counts the jobs you post under
> these Terms or later ones, and a job you withdraw stays in the counts.

**Terms, section 4**, the item on a published offer, from "If you publish it
under the current offer statement" to "fits your offer.":

> If you publish it under the current offer statement, we also list your
> company on Blueprint for anyone to see: your name, your website and its
> icon, the jobs you take, where you work, the robots you use and the past
> work you enter, shown as your own claim, with your record on Blueprint: the
> number of jobs on which you agreed to meet a site, the site visits and
> deployments that followed, how each deployment went as you and the site
> recorded it, and, once three sites have answered, how many said the
> success rule was met and how many said they would work with you again.
> What you state about insurance, safety, repairs, remote operation and
> camera footage is shown on your page and to a site with your offer or your
> application, as your own statement. Your terms are shown only to a site
> whose job fits your offer.

**Privacy Policy.** "What we collect", after "…and keep their answers.":

> When they agree a deployment on Blueprint, we keep the terms they agreed,
> what each of them marks and reports about it, including any problem either
> reports, and their answers about how it went.

and, after "…and we fetch the icon from its website and keep a copy.": "A
company may also state whether it carries liability insurance, who does the
risk assessment, what it does if a robot stops, whether a person operates
the robot from off site and what it does with camera footage." And, after
"…so we know the job is yours.": "We also record when a site first looks at
a company's application." "How we use it", after
"…and ask both sides afterwards what happened;":

> to show a deployment company looking at a site's job that site's record on
> Blueprint, without its name, and to show on a company's page its record on
> Blueprint and what it states about itself;

"After agreeing to meet", replacing its first sentence:

> We ask the site and the deployment company what happened, up to three
> times (14, 45 and 90 days after they agreed to meet), and record their
> answers on the job. If you agree a deployment on Blueprint, each side can
> mark how it is going and report a problem, which we send to the other side
> by email, and we ask each side once how it went, when it stops or its
> agreed length ends. We do not show the other side your answer to whether
> you would work with them again on its own: their page shows only a count,
> once three have answered.

"Deployment companies" and "Sites" (the two role paragraphs) take the Terms
section 4 list and the Terms section 3 sentence, in the policy's own voice.

**Company statements (`company-statements-2026-12-09.1`)**, beside Save in
"Insurance, safety and repairs":

> By pressing Save, you state that these are true today. They are shown on
> your company page for anyone to see, and to a site with your offer or your
> application, as your own statement. Blueprint does not check them.

**Review words, site (`deployment-review-site-2026-12-09.1`)**, under the
site's two questions:

> ${company} sees your answer about the success rule once it has answered
> too, or after 14 days, and its page counts it. We do not show ${company}
> your answer about working with it again on its own: its page shows only a
> count, such as "4 of 5", once three sites have answered.

**Review words, company (`deployment-review-company-2026-12-09.1`)**, under
the company's question:

> We do not show the site your answer on its own. Companies reading its
> later jobs see only a count, such as "4 of 5", once three companies have
> answered. You see the site's answer about the success rule once you have
> answered, or after 14 days.

**Final terms, company `.2`:**

> By pressing Send final terms, you offer these terms to the site as your
> own. Blueprint is not a party to them, does not check or guarantee them,
> and takes no fee or percentage. Any payment goes directly between you and
> the site. If the site agrees, Blueprint records it, and your Blueprint page
> may list this deployment by kind of job, length, robots and how it went,
> including whether it finished as agreed or stopped early and the reason
> each of you recorded, never with the site's name, place or contact
> details. When it stops or its agreed length ends, we ask each of you how it
> went.

**Final terms, site `.2`:**

> By pressing Agree to these terms, you record that you agree these terms
> with ${company}. They are ${company}'s own terms: Blueprint is not a party
> to them, does not check or guarantee them, and charges nothing. Any payment
> goes directly between you and ${company}. If you also sign a contract with
> ${company}, that contract governs. ${company}'s Blueprint page may list
> this deployment by kind of job, length, robots and how it went, including
> whether it finished as agreed or stopped early and the reason each of you
> recorded, never with your name, place or contact details, and companies
> reading your later jobs see how many deployments you have agreed through
> Blueprint, never with whom. When it stops or its agreed length ends, we ask
> each of you how it went.

## Checks

- Tests first for every lib and server change (vitest), component tests for
  each new block.
- `npm run check`; `npx vitest run client/tests`; the server tests touched;
  the pinned and guard tests (`finalTerms.pinned`, `recordedStatements.guard`,
  `legalPages.pinned`, `legalAcceptance.*-current`, `meetWords.guard`,
  `publicClaims.guard`, the money guards); `e2e/job-outcomes.spec.ts`,
  `e2e/site-answer.spec.ts`, `e2e/privacy-pages.spec.ts` and any other spec
  whose page changed; `npm run build`.
- Before the Privacy version changes, read what the comments in
  `legalAcceptance.ts` say the Pipeline needs for a new version
  (`artisan_provider_choice.py`) and do what they say, or record that
  nothing is needed.

## After the build

- A dated entry in `docs/decisions/owner-decisions.md` and the matching
  sentences in `AGENTS.md`. Never inside a shared block of
  `PLATFORM_CONTEXT.md`.
- Commit and push to `claude/cool-hypatia-yq094u`. No pull request unless
  the owner asks.

## Left to the builder

File and component boundaries, prop shapes, CSS class names, route paths for
the new presses (beside the existing final-terms and deployment-mark
routes), email subjects and bodies within the limits above, how the sweep
reads the agreed end date, and test layout.

## Calls made by the agent, not the owner

- The record is a section of the existing job pages, not a new page.
- Both sides' fixed-choice reasons are shown for a stopped deployment; there
  is no free-text reply, because free text on a public page could name a
  site.
- A site's record rests on a Terms sentence, not on a longer posting
  statement, so posting stays as short as it is.
- "What you do if a robot stops" is one company-level statement, prefilled
  into each final terms, not a term on each of the three offers.
- Insurance is stated, not uploaded.
- The 180-day question is deleted.
- Left alone, though the audit listed them: text alerts, the home page
  example's "6 views · 3 responses", the first look's robot list, the
  optional application details.

### After the builder check (2026-12-09)

A reviewer read this document against the code. Two things it assumed were
wrong (a job holds no Terms version fixed at posting; the site side holds no
answer time for the answer-speed rule) and the rest are settled as follows,
each on the cautious side where privacy is touched:

- A company's standing statements are saved with their own press, under their
  own statement, on the company's record. There is no offer statement `.5`.
- A site's record reads the Terms version the site last agreed to on each
  job, and counts only jobs under Terms 2026-12-09.1 or later. Withdrawn
  jobs under those Terms still count, and the Terms sentence says so.
- "Usually answers within …" for a site is left out.
- The minimum of three stays. The promise under the question is worded as
  what is true: an answer is never shown on its own. A unanimous count still
  tells the counted side what each one said; the owner is told.
- One number is called "Deployments agreed" on a company's page: agreements
  both sides pressed on Blueprint.
- A site's "Doing the job now" and "Finished as agreed" need the `.2` site
  statement; `.1` promised companies only a count of deployments.
- Terms 2026-12-09.1 does not ask companies to accept again.
- Agreeing terms writes the sweep's due time for the agreed end. After a site
  withdraws, nothing new is queued, as today.
- "Stopped" asks for an ending only under `.2` terms. A "Robot stopped"
  answer on a meeting with no agreed terms is an outcome answer, as today.
- The ending and its reason are two new fields on the outcome record; the
  existing `reason` field keeps its type.
- Every end-question answer waits for the same reveal rule before any count
  takes it in, and records the version of the words under the question.

### After the owner's notes and the research (2026-12-09)

The owner asked whether everything asked, shown and collected is what a
deployment team and a site usually need before a visit or a meeting, and
said the workflow must stay "as streamlined and least friction possible".
A research pass read what the companies in
`docs/reference/ai-robot-deployment-companies.md` ask and publish, and what
buyer guides tell a site to ask (notes:
`what_each_side_needs_before_meeting.md` in the session's research notes).
What changed, at no more presses for a site:

- **Site facts.** `access` ("How would a robot get in?") is replaced by
  `conditions` ("What is it like where the work is?"). No source asks how a
  robot gets in; Agility and Chef publish temperature and washdown limits.
  Power (4 of 9 requirement pages), network (4 of 9) and floor space (2 and
  a press report) stay. Still four taps, in their own short group "The
  space", each saved as it is tapped. The offer line covers floor space,
  power and Wi-Fi.
- **Company statements.** Two more optional rows: remote operation and
  camera footage. Five companies on the list use remote operators and only
  one says what its cameras are used for; buyer guides tell sites to ask who
  owns the data and whether it trains models; the site is already asked
  whether a robot may record and whether recordings may train. The block is
  headed "Insurance, safety, repairs and cameras".
  - `REMOTE_OPERATION`: `none` "The robot runs on its own. No one operates it
    from off site."; `setup_only` "A person may operate it from off site
    during set-up only."; `when_stuck` "A person off site steps in when the
    robot is stuck."; `part_of_work` "A person off site operates it for part
    of the work."
  - `FOOTAGE`: `not_kept` "Camera footage is used only to run the robot and
    is not kept."; `kept_for_job` "Camera footage is kept to run and fix this
    deployment, and is not used for training."; `may_train` "Camera footage
    may be used to train the company's robots."
- **A company's record** gains one counted number, asked of nobody:
  "Typically working N days after terms are agreed" (the middle value, from
  the agreement to the first "Doing the job" mark), shown once three
  deployments have it. Seven companies on the list publish a time from
  signing to working.
- **A site's record** gains "Usually looks at an application within a day /
  3 days / a week", from a time recorded when the site first sees each
  application on its job page, by the company answer-speed rule (90 days, at
  least 3 applications, at least half looked at in the window).
- **Left as they are, with the finding reported to the owner:** no source
  asks a site whether the job is approved and funded, the poster's part in
  the decision, how many people do the job, who is nearby or what a mistake
  costs. These were the owner's own decisions and stay; whether sites answer
  them and companies read them is the thing to watch.
- **Not added, offered to the owner as follow-ups:** minimum hours, deposit
  and set-up fee as their own offer fields (today they fit only in the terms'
  note or contract); who bears the loss if the robot is damaged; what happens
  at the end of the term; uptime as a number.
- **How it is built**, from the owner's note on friction: every new answer is
  one tap from fixed choices; nothing is required; nothing is added at
  posting or at sign-up; "If it stops" is prefilled; one main button shows
  at a time; each screen is checked at phone width.

## AI speed-ups (owner, 2026-12-09)

The owner: "is there any way we can use AI/LLMs to make this overall process
more swift/much quicker? … i wouldnt want to ever reduce accuracy, but i also
want to make getting all this sensitive/necessary info in as streamlined a way
possible", then, on the order C, A, B: "yes lets do and implement and then test
these".

One principle carries all three, taken from the description facts the product
already reads: **a model may point at words; it may not supply a fact.** Plain
code keeps a reading only when the quoted words are in the text and the value
parses from those words alone. Where a model does guess (B), the guess is kept
apart from the answers, is shown only to the person it is about, and becomes an
answer only when that person presses.

### C. Draft a company's offer from its website

- Where: the company's offer page (`PilotOfferSettings.tsx`), for an offer
  that has not been saved yet. One button, `Draft my offer from our website`.
- One press: the server reads the public website on the company's record (the
  home page and up to two more pages of the same domain that the home page
  links to and whose address names robots, products, solutions, the platform
  or the technology), through the fetch guard the company check already uses.
  One model call (a new lane, small tier, low effort) names, for each thing it
  can support, the listed choice and the exact words on the page it rests on.
- Plain code keeps an item only when its words are in the fetched text and the
  item checks against those words: a kind of job needs one of that kind's own
  words in the quote; a robot's name must be in its quote; a payload is parsed
  from the quote; a place is read from state names or "nationwide" in the
  quote. A quote that carries an amount of money is dropped whatever it was
  quoted for.
- Drafted: kinds of job, robots (name, and kind where the words say it), the
  heaviest item it handles, where it works.
- Never drafted, and absent from the draft's type: any amount, what the site
  pays, rates, minimums, weeks, what the site provides, earliest start, what
  follows, past work, the booking link, and the company's own statements
  (insurance, safety, repairs, remote operation, cameras).
- The draft only fills the form. Each drafted line shows its source words.
  Nothing is stored (but the daily count) and nothing is published until the
  company presses its existing publish button under its existing statement.
- Limits: twice a day per company, thirty a day in all, counted just before
  the model call, closed when the count cannot be read.
- The offer form starts with "the site pays nothing" until the company sets
  it. A draft makes a one-press publish more likely, so the page says, beside
  the draft note, that what the site pays is never drafted.

### A. Read three site facts from the description

- `power`, `network` and `conditions` join the facts read in the job brief's
  one model call, the same way: the model names the words; a reader per fact
  keeps a code only when exactly one of that fact's phrase lists matches the
  words. "Higher-voltage power too" wins when the words state both an ordinary
  outlet and a higher voltage, as its label says.
- Nothing is read where two answers are possible: plain "Wi-Fi" (open or
  IT-approved), plain "no Wi-Fi" (wired or nothing), "hot" (a kitchen is not
  outdoors), "frozen" said of the goods and not of the room.
- `floorSpace` is never read. Descriptions give a room's size, not the clear
  floor by the work, and "parking space" in a description is as likely to be
  the job as the measure.
- The clause guard today rejects any clause with "no", "not" or "never", so
  "no outlet near the table" could never be read. Each fact may name the
  negative phrases that are themselves its value; the guard sets those aside
  before it looks for a negation. Funding's "not approved yet" is blocked by
  the same guard today; that is left as it is and reported to the owner.
- A read fact is stored as the site's answer with its source words, as today's
  read facts are. The site sees it wherever it sees today's readings, and on
  the job page under the question: `Read from your description: "…"`, the
  choice shown as pressed, one tap to change it.
- The three stay out of the brief's rows, questions and input, the fit rule
  and the public page, and out of the list the brief's digest covers, so no
  existing job's brief runs again.

### B. Likely answers for "The space", tried against plain taps

- In the same model call the model may give, for each of the four facts of
  "The space", the listed choice it judges most likely for a job like this
  one, or nothing. Code keeps a guess only when it is one of that fact's
  listed codes, is not "not sure", and the fact has no answer.
- Each job is put in one of two groups by a fixed function of its id: `plain`
  (the four questions as plain taps) or `likely`. The guess is stored for both
  groups in its own field, `site_facts_trial`, never in `job_facts`. Only a
  `likely` job's own site is ever sent it.
- A `likely` job's site sees, above the four questions, its guesses written
  out in words, `Our guess for a job like yours. Nothing is saved until you
  press.`, and one button, `These look right`, which saves the guesses shown
  as the site's answers. In each question the guessed choice comes first with
  a `Likely` tag; a tap on any choice saves it as today. The server saves a
  guess only when the pair the page sends equals the stored guess and the
  fact is still unanswered.
- A guess never reaches a company, the fit rule, the brief, a public page or
  the Pipeline.
- The owner's numbers page shows the two groups side by side: jobs, jobs that
  saw the questions, answers per job and how each was given, and, for
  `likely`, guesses kept and changed; for `plain`, how often the site's own
  tap equals the guess it never saw. That last number is the check on the
  first: if sites keep far more guesses than they would have chosen unshown,
  they are pressing without reading, and the button should go.
- Known limit: an answer saved by the button looks to a company like any
  other answer.

### Testing

- Unit and component tests prove the rule for each: whatever the model
  returns, only checkable words come through; a guess is in no payload but
  the site's own; a draft writes nothing.
- An evaluation script runs a fixed set (ten job descriptions; five company
  pages written for the purpose) through the real checking code with recorded
  model answers, good and hostile, and prints what was kept against what was
  expected. With `--live` it calls the model instead; that needs provider
  keys and the owner's word, and is not run in the build.
- B's comparison needs real sites; the numbers page is its test.

### Wording added for these (drafted for the owner; not live)

- Offer page: `Draft my offer from our website` · `We read your public
  website and fill in what it states. Nothing is saved or shown to anyone
  until you publish.` · `Drafted from your website. Check each line.` ·
  `What the site pays is never drafted. Set it yourself before you publish.`
  · `From your website:` · and one sentence per failure (in Task 15).
- Job page: `Read from your description:` · `Likely` · `Our guess for a job
  like yours. Nothing is saved until you press.` · `These look right`.
- Terms §4, after `We fetch the icon from your website and keep a copy.`:
  `If you ask us to, we read your public website to draft your offer for you
  to check; nothing is published until you publish it.`
- Privacy, "How we use it": `to read answers to our questions about the site
  out of the words a site wrote, and to suggest likely answers for the site
  to keep or change;` and `to read a deployment company's public website,
  when it asks us to, to draft its offer for it to check;`
- Privacy, "What we collect": `When we suggest answers to a site, we record
  which it kept and which it changed.`
- Privacy, the OpenAI row: `reading a deployment company's website when it
  applies` becomes `reading a deployment company's website when it applies or
  asks us to draft its offer`.

### Calls made by the agent for these, not the owner

- Floor space is not read from the description (accuracy over coverage).
- The draft reads up to three pages of the company's own site, not one.
- Two groups, not three; the hidden guess is kept for the plain group so the
  two can be compared honestly.
- Funding's blocked "not approved yet" reading is reported, not changed.
- Company pages used in the repo's tests are written for the purpose; real
  companies' pages are read once for a check outside the repo and not stored
  in it.

## AI in the middle, and a door for agents (owner, 2026-12-09)

The owner asked whether Blueprint uses AI "to the fullest extent of their
capabilities as of Dec 2026 … from our goal of actually becoming the platofrm
that we want", was shown the gaps, and said of four of them: "lets implement,
enable and test all of these gaps". The four: other people's agents can read
jobs but not act; nothing says why an offer fits or what to check on the
visit; the middle of a deployment is typed by hand and nobody notices a
stall; the owner presses for every company outside the known list with
nothing prepared.

Two rules decide each design. From the owner (2026-11-17): "utilize ai/agents
where possible when logic or decisions are needed. Privacy, rights and money
stay plain code that no model decision can move". And from this build: a
model may point at words; it may not supply a fact. So a model is used only
where judgment is needed and its output can be checked, and where a rule
already knows the answer the rule is used, because it is exact and free.
"Enable" means on by default in the code, each new model lane on unless its
switch is set to exactly `off`, as the described-job lanes are. Nothing is
live until the owner merges and deploys.

### D. Why it fits, and what to check on the visit (plain code)

- For a job and an offer the fit rule matches, a separate pure function says
  which of the rule's checks passed and builds one line for each: the offer's
  side in the words the offer card already uses, and the job's side in the
  site's own words where the job holds them (a fact's stored source words),
  else the label of its answer.
- A company sees the site's words only where they are in the screened text
  it already reads; otherwise the answer's label.
- One more line may follow, the company's own claim: the newest of its
  past-work lines for the same kind of job, word for word, shown only where
  its past work is already public.
- "What to check on the visit": each of the offer's limits whose job fact is
  unanswered or "not sure", and each thing the offer asks the site to provide
  that the site has not said it has, from a fixed list of lines.
- No score, no rank, no "best", no count of matches. The fit rule itself is
  untouched.
- No model. The planner's check showed a model would only choose among at
  most six of the company's own lines that code can already filter by kind
  of job.

### E. Final terms open filled in (plain code)

- The company's final-terms form opens filled in from its own offer for that
  job (weeks, robots, what the site provides, what follows), from the job
  (the work, the success rule) and from its standing statements ("If it
  stops").
- Nothing about money is filled in, and the offer's pay line is not repeated
  beside the field. A note says what was filled in and that what the site
  pays is left to the company.
- A version already sent wins over the offer.

### F. Facts in a site's reply, offered back to the site (a model points)

- When a site answers a company's question in words, one small model call
  names, for each of the job's facts the site has not answered, the words of
  the reply that state it. The readers that check the description's words
  check these.
- A fact found is not saved. The site's job page shows, under its reply, the
  words and what they say, with one button, `Add to my job`. That press
  stores the answer with its source. Until then no company sees it, and the
  reply's words themselves are never shown to another company.
- Stored apart (`reply_fact_offers` on the job, read only by the site's own
  page), so nothing that reads the company's answer document can carry it.

### G. Stalls after the meeting (plain timers)

- Four waits are noticed by the existing sweep and nudged once each, to the
  side whose move it is: no visit time planned 7 days after the meeting;
  final terms unanswered by the site for 5 days; an agreed start date 3 days
  past with nothing marked; a reported problem not acknowledged for 2 days.
- Never twice for one wait, never for a withdrawn job, a meeting called off,
  a job marked not going ahead or the internal test job, and each email is
  checked again just before it is sent.
- The owner's numbers page lists what is stuck after a meeting.
- No model: a timer knows when a week has passed.

### H. A brief for the owner's approval press (a model points)

- For an application that is not approved automatically, a lane reads up to
  four pages of the applicant's own website and fills six fixed lines, each
  with the exact words and the address of the page they are on: what it
  deploys; kinds of robot; whether the robots are run by a learned policy;
  where it works; customers or sites it names (its own claim); signs it is
  operating. A line whose words are not on that page reads `Not found on its
  website`.
- Beside them, what code already knows: the email-to-website tie, the
  reference list, the existing check's verdict.
- Staff only, stored apart from the company's record. The approve and
  decline presses do not change. Nothing beyond the company's own site is
  read.

### I. A door for other people's AI agents

- **Keys.** A signed-in, approved company creates up to five agent keys,
  each with a name and one of three scopes it chooses: read jobs; read and
  leave a draft answer; read and send answers. A key is shown once, kept
  only as a hash, tied to the company's approval, and dead when revoked or
  when the company's approval changes. The press is made under a statement,
  recorded with its version, that says an application sent with the key is
  the company's agreement to meet the site if the site asks.
- **What a key reaches.** An allow-list of the text its company's own job
  page already shows: the job's title and kind, the screened description,
  the facts, the site block, the success rule, the fit lines, the response
  statement and the company's own answer. Never the site's contact details
  after a meeting, a video or thumbnail, a simulation link, visit details or
  final terms. Never staff access.
- **Consent follows the record.** A site's job is readable through a key
  only when the Terms the site last agreed to on that job say a company may
  use its own AI agent. Other jobs stay readable only on the public feed.
- **Acting.** A draft is found by a person, filled into the answer form on
  the job page, and sent by that person. An answer sent by a key goes
  through the same checks, name screening, statement version and records as
  a press on the page, is recorded as sent with that key, and shows the site
  a tag. No key can agree terms, ask for or accept a meeting, propose a
  visit, mark a deployment, answer the end questions or manage keys.
- **Limits.** Requests per key and answers per key per day are capped. An
  answer that changes nothing no longer starts the background model passes
  (today it spends the site's job budget each time).
- **MCP.** One endpoint over HTTP with public tools (search open jobs, read
  a public job, list companies, prepare a job) and, with a key, the tools
  for that key's scope.
- **A site's agent** prepares a job as a link. The person opens it, finds
  the posting page filled in, and presses "Post my job" under the statement
  as today. Nothing is stored or emailed by the tool, and it never carries
  an email address.

### Wording added for these (drafted for the owner; not live)

All of it is in Tasks 19 to 27 and in Task 8's list. The ones a person agrees
to or that change a promise:

- The agent-key statement (version `agent-key-2026-12-09.1`): `By pressing
  Create key, you let software you run use Blueprint's agent interface as
  your company. Anything sent with this key is sent by your company, as if
  you had pressed it yourself, and an application sent with it is your
  agreement to meet the site if the site asks. Your agent, and the AI
  service it runs on, may use a job only as you may: to decide whether you
  can do it. Keep the key secret, and revoke it if it may have been seen.`
- Terms §3, for sites, after the sentence on what a company may do with a
  job: `A deployment company may let its own AI agent read your job and
  answer it. The agent, and the AI service it runs on, are held to the same
  limits as the company, and an answer sent by an agent is marked for you as
  sent by the company's AI agent.`
- Terms §4, for companies: `You may let your own AI agent read jobs and
  answer them for you with an agent key you create. Your agent is held to
  the same limits as you, anything sent with your key is sent by you, and
  the AI service your agent uses may process a job only to do that for you.`
- Terms §5: `Do not attack, probe, overload or reverse engineer the Service,
  or access it by automated means other than the public jobs feed and the
  agent interface described on our AI agents page, within their limits.`

### Calls made by the agent for these, not the owner

- D and E use no model; G uses none. Said plainly to the owner.
- An application may be sent by a key (the widest scope), because the owner
  asked for agents that act and the company chooses the scope; the key
  statement says what that means. The narrower reading (a key may only say
  "not a fit" or ask a question, and an application is always a draft) is a
  one-line change.
- Agent reading follows the site's own Terms version, so jobs posted before
  the new Terms are not readable by key. Opening every job to keys is a
  one-line change, and the owner's to make.
- The agent packet is text only.
- F uses a model to point at the reply's words; a code-only reader would
  offer wrong facts too often (any weight in a reply is not the item's).
- H reads the applicant's own site only, never the wider web.
- The offer's pay line is not shown beside the final-terms money field.
- Stall waits of 7, 5, 3 and 2 days.

## Less to answer, and a typed address (owner, 2026-12-09)

The owner asked whether posting a job and answering one are "as simple as
possible/as easy/streamlined as any service", was shown the counts from the
code (three fields and one or two presses to post; then up to about 10
optional taps after posting and about 23 optional questions on the job page;
a typed address refused until one is picked from the list) and the options,
and said: "yes lets do 1, 2 and 3". Option 1 is the AI speed-ups above and a
recount of every flow at phone and desktop width (Task 14). Options 2 and 3
are J and K below. Neither removes a question, adds a required field or uses
a model.

### J. The questions that matter, open; the rest folded (plain code)

- The questions that matter are the ones the deployment offers that fit the
  job could not check: a limit an offer has that the job has not answered
  (weight, rate, hours, size), and a thing an offer asks the site to provide
  that the site has not said it has (floor space, power, Wi-Fi). The place,
  the kind of robot and the kind of job are never asked this way: no tap
  answers them.
- At most three, the one most offers are waiting on first. With no fitting
  offer: the first three unanswered fit questions, as today.
- On the job page these are open, under one line that says why. Every other
  question (the business questions, the brief's own, the rest about the site
  and the space) is under one line that says how many there are and that
  they are optional. Nothing is removed, and an answer, a skip or a
  half-typed number in a folded question is not lost.
- In the taps after posting only the order of the fit questions changes:
  still at most three, and the business screen and the brief's two questions
  are untouched.
- This amends the 2026-12-07 line that on the job page the business
  questions are "always asked, one at a time, after the fit questions". They
  are still asked in the taps after posting; on the job page they are one
  press away.

### K. A typed US address (plain code)

- A typed address is taken without a pick when it gives a US state and a ZIP
  code that agree, at least one suggestion offered is known to be in the
  US (unknown does not count: the check fails closed; a Google suggestion
  is known to be in the US when its text ends in "USA" or "United States",
  or in a US state's two-letter code, because both requests ask Google to
  format for the US and Google then leaves the country off a US place and
  keeps it on any other; this was not checked against a live Google
  response in the build session), and
  the text did not change while it was being looked up. Otherwise the site
  is asked, as today, to choose from the list, and the message now names the
  other way: add the state and ZIP code.
- The server reads a typed address itself, as it does today. A company still
  sees only the city and state, never the street or the ZIP code.
- Found while mapping this: with no address provider answering, "Paris,
  France 75001" is read today as a US address, because 75001 is a ZIP code
  in Texas, and the job would be listed as a US job with "France" as its
  city. A typed address that names another country is now refused on both
  paths. This protects the rule that only a US site's job is listed.
  A US state typed beside a ZIP code that agrees with it settles the
  address as a US one, so a city or a state whose name is also a country's
  ("Lebanon, PA 17042", "Albuquerque, New Mexico 87102") is taken; a country
  named after the ZIP code is still refused.
- This amends the 2026-12-02 line that a typed address is "taken when no
  provider answers".

### Calls made by the agent for these, not the owner

- Three questions open, the taps' own cap.
- The five business questions are folded on the job page with the rest. The
  owner approved "only the few questions that matter for the offers that
  fit, with the rest folded away"; keeping the business questions open after
  the ones that matter is a small change and the owner's to make.
- The taps after posting are only reordered.
- With suggestions showing, a ZIP code alone is not enough: a state must be
  typed beside it and agree with it.
- The other-country check is a fix to today's rule, made here because this
  task changes the same reader.

## Scope cut: only what the core needs first (owner, 2026-12-09)

The owner, mid-build: "i dont want to overbuild/overcomplicate our
website/service - only exactly what is needed to solve our core problem/niche
at first". Then, on the three piles the agent put forward: "yes park those and
finish the deployment record screens".

This section overrides every earlier section where they differ. It is a choice
about this build's scope, not a rule about later work.

The test the piles were sorted by (the agent's wording, put to the owner with
the piles): does it help a site post a job, a company answer it, or the two
decide whether to meet, today, with few users?

**Built.** The deployment record after terms are agreed (terms with "If it
stops", marks with an ending, problems, the end questions) and its screens on
both job pages; a company's statements and a company's record, on its page and
on its card; four more site facts; a company's offer drafted from its own
website (C); three site facts read from the description's own words (A); why
an offer fits and what to check on the visit (D); the questions that matter
open and the rest folded (J); a typed US address without a pick (K). Plan
tasks 1 to 9, 11, 13, 14, 15, 16, 18 (only what tests 15 and 16), 19, 28, 29.

**Parked: designed above, kept in the plan, not built.**

- A site's record shown to companies, and the site profile (plan tasks 10, 12).
- Likely answers for the space, tried against plain taps (B; task 17).
- Final terms that open filled in (E; task 20).
- Facts in a site's reply, offered back to the site (F; task 21).
- Reminders for the waits after the meeting (G; task 22).
- A brief for the owner's approval press (H; task 23).
- A door for other people's AI agents: keys, the interface, the MCP endpoint,
  the page that tells agents how (I; tasks 24 to 27).

Nothing is built for a parked part: no stub, no switch, no model lane, no
sentence in the Terms or the Privacy Policy. Taking one up again starts from
its section above, and its sentences go into a new version of the Terms and
the Privacy Policy then.

**Not decided, not built.** After a plain "Apply", one press that opens the
offer form filled in from what the company typed. "Send my offer" as the one
main press when a company's offer fits. Watching real sites and companies use
the flows once they are live.

### What the cut changes in what is already built

- **Terms and Privacy Policy 2026-12-09.1 describe only what exists.** The
  version is not live, so it is amended in place. Out come
  `SITE_RECORD_SENTENCE` and `AGENT_READING_SENTENCE` (both pages) with
  `termsCoverSiteRecord` and `termsCoverAgentReading`; the agent-key item in
  Terms §4 and the change to Terms §5; and, in the Privacy Policy, the
  sentences on first looking at an application, on suggested answers, on agent
  keys, on facts from a site's reply, on reading four pages of an applying
  company's website, on reminders, and the words about a site's record. The
  exact list is the amendment at the top of the plan's Task 8. The guards
  against "first look" in the Privacy Policy go back to their earlier form.
- **The company's end question stays, and its words change.** A company is
  still asked once, when a deployment stops or its agreed length ends, whether
  it would work with the site again: the site's answer about the success rule
  is shown to the company once the company has answered too, or after 14 days,
  and that rests on the company having a question. With the site's record
  parked, the company's answer is shown to nobody, so the words under the
  question say exactly that. Statement `deployment-review-company-2026-12-09.1`
  is not live and is reworded in place:

  > We do not show your answer to the site or to anyone else. You see the
  > site's answer about the success rule once you have answered, or after 14
  > days.

  An answer given under these words is never counted on a site's record. If
  the site's record is built later, it counts only answers given under a later
  statement that says so.
- **The site's final-terms words** (`final-terms-site-2026-12-09.2`, not live,
  reworded in place) no longer say that companies reading the site's later
  jobs see how its deployments went. They say what `.1` says, which is what a
  company sees today: how many deployments the site has agreed through
  Blueprint, never with whom. `finalTermsSiteShowsRecord` is not built. If
  the site's record is built later, it rests on a later statement.
- **The Privacy Policy's sentence on that answer** becomes: "We do not show
  the other side your answer to whether you would work with them again on its
  own: a company's page shows only a count of what sites answered, once three
  have answered, and a company's answer about a site is shown to nobody."
- **A company's record is present only where it was counted.**
  `CompanyProfileView.record` is optional: absent on a profile that is not
  listed, on a payload from before this build, and when the read behind it
  failed. A zero in a record always means "counted, and there were none". The
  company page shows the fuller record only when it is present; without it,
  the page shows the three numbers it shows today and nothing else.
- **The evaluation sets (plan task 18)** cover the description readings and
  the offer draft only.
- **The questions that matter (J)** use no likely answers.

### The agent's calls in this section, not the owner's

- Keeping the company's end question while its answer is shown to nobody, and
  the reworded sentence under it. The other way is not to ask the company at
  all, which also changes when a company sees the site's answer.
- The reworded Privacy Policy sentence above.
- Taking "and how they went" out of the site's final-terms words `.2`.
- Making a company's record optional rather than zero-filled (a reviewer's
  finding on plan task 9).
- Keeping `server/utils/ownSitePages.ts` as its own module although the
  parked brief (H) was its second user.

### Two merges (owner, 2026-12-09)

The owner: "can we merge all the work we've done? why is this taking
forever?", and, offered three ways: "yes lets do A". A is two merges. The
first holds what is on the branch: the deployment record and its screens on
both job pages, the four site facts, a company's statements and record, the
typed US address, and Terms and Privacy Policy 2026-12-09.1. Two pieces were
built, reviewed, found not clean and taken out of it by revert commits that
keep them in history: the offer draft (C; `47a44f5`) and the reading of three
site facts from the description (A; `0ab4add`). The second, smaller merge
brings those two back once clean, with the evaluation sets (plan task 18),
why an offer fits and what to check on the visit (D; task 19) and the folded
questions (J; task 28).

## The site profile comes back (owner, 2026-12-09)

After the first merge went live the owner asked whether the live website has
the new site profile page, was told it was parked, and answered: "yes build
the site profile page in the second merge". Plan tasks 10 and 12 are taken up
again, with a new task 30 before them. This section overrides "A site's
record", "Which words cover what", "Site profile" and "Scope cut" wherever
they differ. It is a choice about this build, not a rule about later work.

### What changed since it was designed

Terms and Privacy Policy 2026-12-09.1 are live without the sentence about a
site's record. The words under the company's end question
(`deployment-review-company-2026-12-09.1`) say its answer is shown to nobody.
The words a site agrees final terms under (`.2`) say companies see how many
deployments the site agreed, and nothing about how they went. So no part of a
site's record is covered by words anybody has agreed to. Each part rests on
new words:

| Shown on the site's record | Only where |
|---|---|
| Jobs posted, since, companies met, site visits, how quickly the site looks at an application | the job being read, and each job counted, is under Terms 2026-12-10.1 or later |
| Deployments agreed | as today |
| Companies would work with them again: n of m | also, the company answered under `deployment-review-company-2026-12-10.1` or later |

> **As built, 2026-12-09:** the last row is not built, and the first row's
> jobs count only from 08:00 UTC on 2026-12-10, only once posted to companies,
> and a job is covered by its first recorded acceptance, decided once (fix
> wave 2). See the note under "Counting 'would work with them again'" below.

A site's record therefore starts empty: on a job posted before the new Terms
the company sees what it sees today, and the record panel is not shown.

### Left out of this build (the agent's calls)

- **"Doing the job now" and "Finished as agreed" on a site's record.** They
  would rest on a third version of the words a site agrees final terms under,
  and the pairing of those versions was the part of the first merge that
  needed the most fixing. A company still sees how many deployments the site
  has agreed. `finalTermsSiteShowsRecord` is not built.
- **Showing a site its own record.** The Terms tell the site what companies
  see.

### Kept as designed

Jobs posted, the month of the first, companies met, site visits, deployments
agreed (as today), "Usually looks at an application within …" (the stored time
`siteFirstSeenAtIso`, as plan task 10 describes it) and "Companies would work
with them again". The identity band, the site's own answers with "Not
answered" where empty, and the line for the reading company's own offer
("For your offer:") are as in "Site profile" above.

> **As built, 2026-12-09:** not as kept here: `siteFirstSeenAtIso` is not
> built (the looks line reads `siteSeenAtIso`), and "Companies would work with
> them again" is not built. See the note below.

### Counting "would work with them again"

The rule the first merge settled for a company's page, mirrored: one answer
per company (its first revealed answer on a counted job), in the order the
answers were revealed, counted only in whole groups of three companies, so a
single new answer never moves the count. An answer given under
`deployment-review-company-2026-12-09.1` is never counted.

> **As built, 2026-12-09** (plan tasks 10 and 12; round-2 fixes in `3ef6980`;
> the agent's calls, not the owner's). The design text here is kept; these
> parts differ:
>
> 1. **"Companies would work with them again" is not built.** The server
>    computes and sends no such count and reads no company's answer for it.
>    The type's optional field and the screen's row stay in the code; the
>    screen shows no row and no placeholder ("Shown once 3 companies have
>    answered." is gone). A site's set of jobs grows, shrinks and joins, so an
>    order worked out on each read could move older answers into the group
>    shown and show one company's answer; it needs a stored order that only
>    grows, a design of its own. The Terms, the Privacy Policy and
>    `deployment-review-company-2026-12-10.1` keep their sentences about it.
> 2. **No `siteFirstSeenAtIso`.** "Usually looks at an application within …"
>    reads the existing `siteSeenAtIso` (`server/utils/siteSawApplication.ts`)
>    or, where the site asked to meet first, the introduction's
>    `requestedAtIso`, whichever is earlier. Nothing new is written.
> 3. **The start form's status poll is not a look.** `CaptureLiveStatus.tsx`
>    sends `view=progress`, and the status route then stamps no
>    `siteSeenAtIso` and queues no "The site saw your application" email.
> 4. **"Jobs posted" counts a job only once its automatic send to companies
>    has started** (`company_auto_send`); a draft or a job held by the
>    screening is not counted. The job being read always counts.
> 5. **Empty before 08:00 UTC on 2026-12-10**, when Terms `2026-12-10.1` take
>    effect; only jobs covered by those Terms count. A job is covered by its
>    first recorded acceptance (the earliest `accepted_at` among the current
>    one and those kept earlier; where a time cannot be read, the oldest by
>    position), decided once: a job posted under an older version that later
>    records `2026-12-10.1` is not covered, and one posted under
>    `2026-12-10.1` that later records an older version stays covered. This is
>    the agent's reading of the Terms' words "the jobs you post under these
>    Terms" (fix wave 2; it replaced "any acceptance covers").
> 6. **All four numbers count the same jobs.** Deployments agreed counts only
>    agreements on the jobs counted for "Jobs posted" (fix wave 2). The note
>    under the record says since when: "Counted since December 10, 2026, from
>    what this site and the companies it met pressed on Blueprint. Blueprint
>    has not checked what happened on site.", the date read from the Terms
>    version's own date.
> 7. **"For your offer" shows only what the site has** ("<thing>: has it").
>    What the site does not have or has not said is said under the offer's
>    terms, in the visit checks, with the site's own answer (fix wave 2).
> 8. **A card-only job has no visit checks.** On an older job listed as its
>    card only, "Why it fits" keeps only the kind of job, on the company's
>    page and on the site's offer card; its answers were not shared (fix
>    wave 2). A limit the site answered "Not sure" is said as not sure.
> 9. **The job page's own poll is not a look on a view that lists no
>    applicants** (the taps step, the posted step, Job settings, Details): it
>    sends `view=progress` there too (fix wave 2).

### Wording (drafted for the owner; nothing here is live)

Versions: Terms and Privacy Policy `2026-12-10.1` (the day it ships; if the
second merge lands on another day the id changes with it), and
`deployment-review-company-2026-12-10.1`. Nobody is asked to agree again.

**Terms, section 3**, a new item after the sentence about a site's other
jobs; the same sentence is appended to the "Sites" paragraph of the Privacy
Policy:

> A deployment company looking at one of your jobs also sees your record on
> Blueprint, without your name or your address: how many jobs you have posted
> and the month of the first, how many companies you have agreed to meet, how
> many site visits and deployments followed, how quickly you usually look at a
> company's application, and, once three companies have answered, how many
> said they would work with you again. The record counts the jobs you post
> under these Terms or later ones, and a job you withdraw stays in the counts.

**Privacy Policy, "What we collect"**, after "…so we know the job is yours.":

> We also record when a site first looks at a company's application.

**Privacy Policy, "How we use it"**, in place of "to show on a company's page
its record on Blueprint and what it states about itself;":

> to show a deployment company looking at a site's job that site's record on
> Blueprint, without its name, and to show on a company's page its record on
> Blueprint and what it states about itself;

**Privacy Policy, "After agreeing to meet"**, its last sentence becomes:

> We do not show the other side your answer to whether you would work with
> them again on its own: a company's page shows only a count of what sites
> answered, and a site's record shows only a count of what companies
> answered, each once three have answered.

**Words under the company's end question
(`deployment-review-company-2026-12-10.1`):**

> We do not show the site your answer on its own. Companies reading this
> site's jobs see only a count, such as "4 of 6", once three companies have
> answered. You see the site's answer about the success rule once you have
> answered, or after 14 days.

**On the page** (not agreed to by anybody): heading "This site on Blueprint";
under the record, "Counted from what this site and the companies it met
pressed on Blueprint. Blueprint has not checked what happened on site.";
"Name, street address and contact details are shared only when you both agree
to meet."; "Usually looks at an application within a day" (or "within 3
days", "within a week"); "Shown once 3 companies have answered."
