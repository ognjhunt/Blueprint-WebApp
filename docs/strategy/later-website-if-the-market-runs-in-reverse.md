# Fullshift later: the website if the market runs in reverse

Written 2026-12-16 with the owner. Not for now.

> **For agents (any):** this keeps one day's ideas for changing the website,
> so they can be implemented later without being worked out again. It is a
> record, not a plan, a decision, a rule or a task. Nothing in it changes how
> Fullshift works today; `AGENTS.md` does. Do not build anything from it
> unless the owner asks for that item. Read "Where the evidence is" before
> starting new research on this topic.

## What the owner asked

On 2026-12-16 the owner asked for the marketing and outreach ideas to go into
Notion, and ended:

> and then can we save the ideas in like a PR for later implementation on how
> to change our website

The ideas come from a conversation the owner pasted, held the same day with
an assistant in another tool. The owner had told it to assume the hypothesis,
not judge it:

> i didnt ask what you thought of my hypothesis - i wanted a report BASED on IF
> my hypothezsis was correct...then what would happen...

Then the owner asked, word for word:

> so if this is the case/becomes the case - should we make it very simple to
> have a 'calculator' of some sort per task/job that you implement a robot for
> (and have some hardcoded templates or something) - basically where we have to
> convince/provide data on HOW/WHY Blueprint operators are better for their
> business? - and overall how would our website/service change to run 'in
> reverse'? and how do they find rates? who sets the rate? the operator/deploy
> co or the site? like should part of our outreach be that here below is an
> example (could be custom to that site - pick a job they prob have) - this is
> what we estimate how much more throughput/how much you can save, etc. based
> on real deployments going through our site - i feel like that's a strong
> selling point - and we can already say we have X amount of deploy co's nearby
> that can get started within 1 week (we can also compare this to a job
> opening(s) they have):
>
> ex: JOB A
>
> currently pay: $25/hr
> estiamted pay on Blueprint operator: $18/hr
>
> shift items counted (current): 300
> shift items counted (estimated w/ Blueprint - based on real data/deployments
> either thru Blueprint or just industry data): 350
>
> PER SHIFT - we estimate ______
>
> IF you run this multiple shifts_______
>
> wording can be a lot better

> but in this case - sure, its great that you can post your job...but the real
> value is actually havingthe SITES come to the platform to FIND the deploy co's
> they'd want/meet their standards - otherwise its very fragmented and they'd
> have to indiviudally find/contact them

> we can even post jobs from sites that we kinda already ESTIMATE via AI/other
> deployments what equipment is needed - we can even kinda do this by just
> knowing the job (job post) - but its even better if job is validated and site
> SAYS they want robot here

The same day the owner adopted one of the other assistant's lines as what they
think they want Fullshift to become: "The company that makes that entire
experience possible could become the default distribution channel for
independent robot ownership."

A word used here: an **independent operator** is a person or a team of one to
five that owns or leases AI robots and puts them to work at sites, a small
deployment company. It is not the "Site (operator)" of the Notion glossary,
which means the site.

## Where the evidence is

| What | Where | What it holds |
|---|---|---|
| The report | `docs/strategy/fullshift-2029/Fullshift-2029.pdf` | 13 pages by the other assistant from the seven premises; claims labelled C, I or A |
| The report, interactive | `docs/strategy/fullshift-2029/Fullshift-2029.html` | The same report with editable forecasts |
| The prototype | `docs/strategy/fullshift-2029/Fullshift-Compare.html` | A working calculator: Find a company, Operator view, Outreach draft |
| About the files | `docs/strategy/fullshift-2029/README.md` | Who wrote them, and their limits |
| The marketing playbook | Notion: Fullshift HQ / Team handbook / Team guides, ["Marketing & outreach playbook · if the hypothesis plays out"](https://app.notion.com/p/43880154161d81f7b7c7f7ec7c140aec) | The videos, posts and outreach side of the same day |
| Whether the premises hold | `docs/strategy/later-if-small-operators-run-through-fullshift.md` | Research of 2026-12-15 |
| The earlier ideas | `docs/strategy/later-if-robots-get-easy-to-deploy.md` | Ten options from 2026-12-08 |
| The companies we mean | `docs/reference/ai-robot-deployment-companies.md` | 46 companies, checked 2026-12-06 |

What each part rests on:

- **"What the website does today"** was read from this repository's code on
  2026-12-16, with file references.
- **"The ideas"** and **"A build order that was suggested"** are the other
  assistant's, from the pasted conversation and the prototype. What exists
  today and what each would take were added from the code.
- **The calculator's arithmetic** is the prototype's own script. Every figure
  in this memo was recomputed with a short script.

Not checked here. Everything the other assistant said about the outside world
is its claim: that Manifest, an Austin fulfilment company, reported its two
Ultra robots each packed 800 to 1,000 orders per operating day; Taskrabbit's
filters; HowToRobot's side-by-side proposals and fees; the other providers on
the report's pages 10, 12 and 13; and the 2027 to 2029 counts of companies,
robots and revenue, which the report labels as its own assumptions. The
exception is Tutor Intelligence ($14–18 per robot-hour, an 80-hour monthly
minimum, an $8K refundable deposit, $10K implementation, about forty days from
signing to live), which the reference list confirmed on its site on
2026-12-06.

## The premise, taken as given

The seven premises (report, page 1): broad arm capability by June 2028; costs
fall at least 10x by June 2029; a severe hardware shortage; application
specialists emerge; thousands of small operators join; makers sell direct to
large accounts, so small operators need a hub; operating becomes as easy as
hosting.

What follows, in the report's reading: robots are scarce, so the market first
runs in reverse. Deployment companies choose among sites, and sites compete
for robots. Someone can secure a paying customer on Fullshift before buying a
first robot, and that commitment helps them get financing. Thousands of
independent owners then need shared services: financing and leasing,
installation and maintenance, insurance, remote help, counting the work,
finding customers, and the next job when a contract ends.

Whether the premises hold is in the 2026-12-15 memo; this one does not reopen
it.

## The three visitors

| Visitor | The question they bring |
|---|---|
| A site | "I have a job. Who can automate it, how much will it cost, and how much better off will I be?" |
| An existing robot operator | "I have robots. Where can I put them to work profitably?" |
| Someone considering becoming an operator | "I want to start a robotics business. What work is available near me, what equipment do I need, and how much could I earn?" |

In the other assistant's reading the third matters most under the hypothesis:
if someone with no robot can leave with a customer, an equipment plan, an
earnings estimate and a way to finance, Fullshift helps create its own supply
side.

## What the website does today

Read from the code on 2026-12-16.

- **The home page leads with posting a job:** "Post a job for robots." and
  "Describe one repetitive job. See which companies are interested and what
  they can offer." (`client/src/lib/publicCopy.ts`). The hero's "Describe the
  job" box has six example buttons (Pack orders, Fold towels, Stack cases,
  Portion food, Move totes, Sort items); then the newest open job, How it
  works, three points (identity private, every company approved, free) and
  "Post a job" or "I deploy robots" (`client/src/pages/Home.tsx`).
- **A site can browse companies before posting.** `/companies` lists approved
  companies that published an offer under a statement that lists them,
  filtered by kind of job, robot and state (`client/src/pages/Companies.tsx`,
  `server/routes/public-companies.ts`). It is linked from the footer only,
  and only while one company is listed
  (`client/src/components/site/navigation.ts`). Whether any is listed today
  was not checked.
- **A company's public page** shows its name, website and icon, jobs, states,
  robots, past work in its own words, its own unchecked statements (insurance,
  risk assessment, if a robot stops, remote operation, camera footage;
  `client/src/lib/standsBehind.ts`) and its record on Fullshift: meetings,
  site visits, deployments agreed, reached "Doing the job", working past 90
  days, and, once three sites have answered, success rule met and would work
  with it again (`client/src/components/site/CompanyProfile.tsx`). Its one
  button is "Post a job". It shows no terms or prices
  (`client/src/pages/CompanyPublicPage.tsx`).
- **A standing offer** (up to three per company) holds the kinds of job, the
  heaviest item and largest size, the shortest working day it takes (one
  shift, two, around the clock), the smallest job by how often it is done, the
  states, a first stage of 1 to 26 weeks, the earliest start, what the site
  provides, and what the site pays: nothing, "determined after reviewing the
  job", the company's own range once, a month or per item, or each robot's
  rates by the hour, day, week or month with a minimum booking in days, plus
  an optional set-up amount (`client/src/lib/pilotOffers.ts`). There is no
  minimum of billed hours a month. A site sees an offer's terms only after
  posting, and only when its job fits the offer on paper.
- **An application** says how the company charges (one-time purchase, monthly
  subscription, per hour of work, per task or item, not decided), an optional
  estimate range "before a site visit, not a quote", how many similar jobs it
  has done, and what a visit has to confirm
  (`client/src/lib/companyResponses.ts`). Final terms record robots, start,
  length, work, success rule, what the site pays in the same shapes, and "If
  it stops" (`client/src/lib/finalTerms.ts`).
- **The first look estimates fit, not cost:** robot by robot, "Fits", "Does
  not fit", "Fits if" (a weight, for example) or "Not rated yet"
  (`client/src/lib/firstLookWords.ts`). It stays on the site's own pages.
- **Nothing computes a cost, a saving or a break-even;** a search of the
  client and server code found none. The site's labour cost is not asked. A
  site may give a rough budget in four bands, which companies read as "Site's
  rough budget", and whether the job is approved to go ahead
  (`client/src/lib/jobFacts.ts`).
- **A company cannot see jobs by distance.** No distance is computed. A
  company reads the job's country, state, or city and state, depending on the
  statement the site accepted (`server/utils/companyJobPage.ts`). Its list is
  sorted newest first, filtered by words, "fits my offer", "has a video", one
  site and its own standing (`client/src/components/site/TaskBrowse.tsx`).
  Its private job preferences (kinds, states, hours a week, heaviest item,
  earliest start) narrow its emails (`client/src/lib/jobPreferences.ts`). A
  job may carry start and end dates.
- **For outreach,** `/post?job=<words>` opens the posting form with the words
  filled in (`client/src/lib/jobLink.ts`). The admin outreach page was removed
  on 2026-12-11 (`client/src/app/routes.tsx`).

Where the pasted conversation differs from the code:

| The conversation said or implied | The code |
|---|---|
| Sites have no way to find and compare companies | A public directory with three filters and a profile per company exists; it has no prices, output or savings |
| "preliminary equipment assessments" | The first look rates which robots could fit on paper; no equipment list, no cost |
| A profile would show "verified history" | The record counts what both sides pressed; Fullshift checks none of it, and it holds no output figures |
| The site's labour cost and budget stay private | Labour cost is not asked; the budget band is shown to companies that read the job |
| Filters for earliest start, human help and insurance | The fields exist (offer, company statements); none is a filter |
| An hourly offer with a monthly minimum | Offers have a minimum booking in days per robot, not hours a month |
| "we have X amount of deploy co's nearby" (the owner) | On 2026-12-07, 0 outside companies could see jobs, 0 of 63 real jobs were listed, and there had been 1 meeting (`docs/strategy/friction-review-2026-12/README.md`; historical, verify before citing) |

## The ideas

Each idea: what it is, what exists, what it would take, and what has to be
true before it can show a real number.

### 1. Lead with finding a company

Change the home page's lead to "Find a company to do your job with robots",
with two fields, what job and where, and keep posting a job as one way in. A
site gets something useful before it is asked for an email, a video or a call.

- **Today:** the hero box posts a job; `/companies` is footer-only.
- **Would take:** a search that lands on `/companies` filtered by kind and
  state; a city or service area on offers to go finer than a state.
- **Before a real number:** enough listed companies that a search is not
  empty.

### 2. Browse common jobs

A grid of common jobs a site can open at once, each leading to the companies
that take it and its calculator.

- **Today:** six example buttons on the home page; eleven kinds of job on
  offers (`PILOT_OFFER_JOB_TYPES` in `client/src/lib/pilotOffers.ts`).
- **Examples that fit our focus**, tested against the reference list: packing,
  kitting, sorting and polybagging (Ultra, Avatar Robotics); palletizing,
  depalletizing, case and each pick (Tutor Intelligence); folding towels and
  linens (Weave Robotics, Dyna Robotics); meal assembly and portioning (Chef
  Robotics); machine tending (Standard Bots); tote and box moving (Agility
  Robotics); restocking (Theseus Robotics).
- **An observation, not a rule:** the prototype's "count items into trays"
  template says "A vision counter or checkweigher may be sufficient". That is
  traditional automation, so contrast for our focus.

### 3. A calculator per job

Hardcoded templates for common jobs, every assumption editable, with better
data as deployments happen. The prototype's arithmetic, from its script (h
hours a shift, s shifts a day, d days a month, n = d × s shifts a month, w
labour cost an hour, q required good units a shift, x payroll hours avoided a
shift, e extra site help in hours a shift):

| Quantity | How the prototype works it out |
|---|---|
| One shift today | h × w |
| Retained site labour a shift | (h − x + e) × w |
| Hourly offer, bill a month | max(n × h, monthly minimum hours) × rate |
| Per-unit offer, bill a month | q × n × rate per unit |
| Proposed cost a shift | bill ÷ n + setup ÷ months ÷ n + retained labour |
| Capacity a shift | floor(output per 8 hours × h ÷ 8) |
| Meets target | capacity ≥ q; the per-unit sample company covers at most two shifts a day |
| Short of target | q − capacity; no saving shown until the company prices the rest |
| Spare capacity | capacity − q, "if demand exists"; not counted as savings |
| Private break-even rate | (x × w × n − e × w × n − setup ÷ months) ÷ billed hours, or ÷ (n × q) per unit |
| First month | bill + retained labour × n + setup, against h × w × n today |

JOB A, with one 8-hour shift, 22 days a month, the whole $25 an hour position
avoided, and no setup or extra staffing. Illustrative:

| | Today | With a company on Fullshift | Difference |
|---|---|---|---|
| Cost per hour | $25 | $18 | |
| Cost per shift | $200 | $144 | $56 less |
| Items per shift | 300 | 350 | 50 spare; not counted as savings |
| Cost per item at the required 300 | $0.67 | $0.48 | |
| Cost per month, 1 shift | $4,400 | $3,168 | $1,232 less |
| 2 shifts a day | | | $2,464 less a month |
| 3 shifts a day | | | $3,696 less a month |

A year at one shift is $14,784 less. The other assistant also showed $0.41 an
item "at full output"; that divides by 350 items the site does not need, so
$0.48 is the comparable figure. The prototype's per-unit Company B ($0.46 an
item, $1,500 setup over 12 months) costs $3,036 + $125 = $3,161 a month,
$1,239 less, but its first month, setup paid, costs $4,536 against $4,400. At
these defaults the private break-even is $25 an hour, or about $0.65 an item.

Every estimate would carry where it came from:

| Evidence | What the site would read |
|---|---|
| Fullshift deployment records | "Based on N comparable shifts confirmed by customers" |
| The company's own data | "Reported by this company" |
| A published deployment elsewhere | "Based on a published deployment elsewhere" |
| An AI estimate | "Preliminary estimate based on your job description" |
| Unknown | "Performance unknown" |

- **Would take:** templates per kind of job; the calculator on the site's job
  page or a public page; wording that passes the price guard.
- **Before a real number:** a company's own published rate and output for the
  job, or Fullshift's own confirmed shifts. Today there are neither.

### 4. Compare companies side by side

A results page for one job and one place: each company's pricing, output a
shift, setup, comparable deployments, earliest production, whether it meets
the target, and the estimated saving. Suggested filters: job and area, minimum
output, maximum cost, earliest start, comparable deployments, human help,
contract length, insurance and service cover.

- **Today:** the directory and profile above; after posting, the site's job
  page shows fitting offers' terms and each applicant's estimate.
- **Would take:** an output figure on offers, and filters over fields that
  mostly exist (earliest start, remote operation, insurance).
- **Before a real number:** companies willing to publish output and price.

### 5. Who sets the rate

The other assistant's split: the company sets its rate, minimums, cover and
terms; Fullshift works out a comparable cost for the site's actual workload;
the site gives workload, schedule and, if it likes, a budget; both agree the
contract. The site's labour cost and budget stay private. The pricing unit
follows the job: per accepted order for packing, per garment for laundry, per
hour or pallet for palletizing, per sorted item, per accepted part, per
robot-hour or month for general work.

- **Today:** the company already sets every figure, and the units exist: per
  hour, per task or item, monthly, one-time, and robot rates by the hour,
  day, week or month (`companyResponses.ts`, `pilotOffers.ts`,
  `finalTerms.ts`). Fullshift states no price of its own.
- **Would take:** a "cost for your workload" that turns any unit into a
  monthly cost at the site's own volume; named units per kind of job.
- **Before a real number:** the site's volume, and rates from completed
  deployments for benchmarks.

### 6. The independent operator's own calculator

The prototype's Operator view. Inputs: fixed costs a month (lease, insurance,
service, overhead), variable cost a staffed hour, one-time unreimbursed setup,
months of committed work, the paid share of scheduled hours, a target margin.
Break-even = (fixed + setup ÷ months + hours × variable) ÷ paid hours; target
rate = break-even ÷ (1 − margin). Illustrative: $1,700 fixed and $2 an hour
over 176 hours is $11.66 to break even, $14.58 at a 20% margin, and $1,116 a
month at $18 an hour. The site does not see this.

- **Today:** nothing like it.
- **Would take:** a private page for signed-in companies; later, rates from
  comparable completed deployments.

### 7. The reverse view: jobs ranked for one free robot

An operator with one robot free next month sees nearby jobs ranked by
distance, hours a month, rate, monthly revenue, term, setup, budget approved
and equipment fit. The conversation's sample: 176 hours at $20 is $3,520 a
month, 352 at $17 is $5,984, 264 at $19 is $5,016; the lowest rate can be the
best job. Fullshift could tell a site what attracts an operator: a longer
commitment, two shifts, a confirmed budget, a video, a minimum volume, a site
assessment.

- **Today:** a job carries hours a week, dates, whether it is approved to go
  ahead, the budget band and an optional video; the list sorts by newest.
- **Would take:** distance from the operator's base, or a distance band; a
  rate the site states or accepts; a sort by monthly revenue.
- **Before a real number:** sites stating hours and a rate, and more than one
  job near any operator.

### 8. A private estimate page for one prospect

For outreach: a page made for one company's likely job, with the calculator
filled in and a link to compare companies. The other assistant's draft opened
on a job opening at $25 an hour and asked one question back ("Roughly how many
orders does someone pack on a typical shift?"). Its advice: available to talk,
to install and to produce are three different commitments; Tutor quotes about
40 days from signing to production.

- **Today:** the `?job=` link that fills the posting form.
- **Would take:** an unlisted page per prospect, with the prospect named on no
  public page.
- **Before a real number:** see idea 3. New outreach wording or a new list
  needs the owner's yes before anything is sent.

### 9. Jobs estimated from a public job opening

An internal pipeline reads public job openings, pulls out the repetitive task,
and estimates equipment and a cost range (for packing: a fixed arm, gripper,
mailer opener, sealer; $15–20 an hour, illustrative). The prototype's four
stages:

| Stage | What it is | Who sees it |
|---|---|---|
| Private lead | Source, date, possible task, unknowns | Fullshift only; not counted as a posted job |
| Site interested | Volume, shifts, area and willingness to consider robots confirmed | Fullshift only |
| Site posted | An authorised person agrees to share the job | Approved companies, as any job |
| Terms agreed | Minimums, acceptance test, dates, equipment or financing conditions | The two sides; only a signed commitment counts as contracted demand |

A public job opening is a clue that a site needs labour, not a posted job and
not a wish for a robot. The site's name, street address and contact details
are never shared without the site's press. That is a hard stop today and
stays one.

### 10. A site's conditional commitment

A site agrees to something like "We will pay $18 per hour for up to 352 hours
per month for 24 months, provided the deployment meets our agreed production
requirements." That is up to $18 × 352 × 24 = $152,064 of possible contract
revenue, more with a guaranteed minimum. An operator could take it to an
equipment supplier or a lender before buying a robot.

- **Today:** final terms record a start, a length (weeks, up to 156, or an
  end date) and what the site pays; nothing is conditional or read by a
  lender.
- **Would take:** a commitment the site presses, conditional on a success
  rule; an export a lender agrees to read; a partner who lends on it.

### 11. The third visitor's path

Someone with no robot sees work near them, the equipment each job needs, an
earnings estimate (idea 6) and a way to finance. This is where the marketing
videos in the Notion playbook would send people.

- **Today:** nothing for this visitor. An application from a personal email
  address waits for the owner's press (see the 2026-12-15 memo).
- **Would take:** ideas 6, 7, 9 and 10, plus partners for financing,
  installation and insurance, none of which Fullshift offers today.
- **Before a real number:** the report "could not independently verify a solo
  operator with recurring paid outside-site work" (page 13), so there is
  nobody to highlight yet.

## A build order that was suggested

The other assistant's order; the owner has not chosen. (1) A searchable
directory of deployment companies. (2) Structured offers: rates,
capabilities, limits, availability. (3) Calculators per kind of job. (4)
Personal prospect pages. (5) AI extraction from job openings. (6) Comparable
deployment records. (7) The operator's profitability calculator. (8)
Equipment recommendations. (9) Conditional customer commitments. (10)
Financing, insurance and service through partners.

It would keep the free posting flow, the privacy protections and the mutual
introductions throughout. Items 1, 2 and part of 6 exist in some form today.

## Current decisions these ideas would change

The owner, 2026-12-15, on decisions of this kind: "these are current
decisions, but not RULES that we wont change/break in the future".

| Current decision | What would change it | A lighter version that leaves it as it is |
|---|---|---|
| Free for both sides, no price stated anywhere (2026-12-05; `VISION.md`, "Business model"; `scripts/qa/price-statements.ts`) | Ideas 3, 4 and 8 print dollar figures in Fullshift's words | Show only the site's own inputs and a company's own figures, each labelled as theirs; the guards allow third-party figures by name |
| A company's terms go only to a site whose job fits; the public page and list do not carry them (offer statements since 2026-11-28, now `deployment-offer-2026-12-15.5`) | Public prices in the directory and comparison | The pricing unit in public, the amount after posting; or a new statement a company opts in to |
| Every approved company sees every ready job (`PLATFORM_CONTEXT.md`) | Idea 9's leads; jobs shown only to nearby operators | Leads stay internal and are not jobs; sorting changes nothing about who sees a job |
| A company reads the job's country, state or city by the site's statement, not its address (`server/utils/companyJobPage.ts`) | Idea 7's distance | A distance band worked out on the server; the place itself not shown |
| Fullshift tests no robot; public words claim only what the code does (`client/tests/publicClaims.guard.test.ts`) | Shown output a shift and "verified history" | Output as "reported by this company"; the record as "what both sides pressed" |
| Fullshift only introduces and is not a party to the terms (`AGENTS.md`; `client/src/lib/finalTerms.ts`) | Ideas 10 and 11: financing, insurance, commitments a lender reads | A referral to a partner; the commitment kept as the two sides' own record |
| Public figures carry their source (`PLATFORM_CONTEXT.md`) | Template numbers before any Fullshift record exists | Every figure labelled with its evidence, as in idea 3 |

- `docs/decisions/owner-decisions.md` cites the public figures rule with
  `client/src/data/deploymentMarket.ts`, which no longer exists; current
  examples are `client/src/data/simulationAccuracy.ts` and
  `client/src/data/jobKindToday.ts`.
- These differ from the three hard stops in `AGENTS.md`, which stay: privacy
  (a site's name, street address and contact details are never shared without
  the site's press), rights, and money (a job's spending stays under its cap).

## Open questions for the owner

- Prices in public, only to a signed-in site, or only after posting?
- Is a company's listing with prices opt-in, by a new offer statement?
- Do template numbers show before any Fullshift record exists, and how are
  they labelled?
- Who does the directory list before more companies are approved?
- Which visitor does the home page serve first: the site, the operator with
  robots, or the person with none?
- Does the site's rough budget stay visible to companies, or become private as
  the other assistant suggested?

## Signs to look again

The report's eight signals (page 11):

1. Over two approved positions per available machine.
2. Half of operators secure an order before buying.
3. At least two brands win the same type of job.
4. Owner effort falls below one hour per robot per month.
5. Lead times under 30 days and idle share over 10%.
6. Customer prices fall below $5.68/hour at 176 hours (a $50 fee would then
   exceed 5% of sales).
7. Half of paying sites still confirm at 90 days.
8. Two independent partners actually use the same export.

The 2026-12-15 and 2026-12-08 memos each end with their own list.
