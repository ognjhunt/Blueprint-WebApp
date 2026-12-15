# Fullshift later: if many small operators run through it

Written 2026-12-15 with the owner. Not for now.

> **For agents (any):** this keeps one day's research and conversation so the
> owner can come back to the topic without the research being done again. It
> is not a plan, a decision, a rule or a task. Nothing in it changes how
> Fullshift works today; `AGENTS.md` does. Do not build anything from it
> unless the owner asks for that item. Read the section "Where the evidence
> is" before starting new research on this topic.

## What the owner asked

On 2026-12-15 the owner asked four things, in this order.

1. Tweets after OpenAI's Skydive release say robotics will be solved in 6 to
   18 months, and Jack Clark said 2027 will bring breakthroughs like coding's.
   If that is true, how should Fullshift operate, is it framed correctly, and
   what happens when the software is ready and the robots are not?
2. What about many small deployment companies, and some individuals, who buy
   arms themselves and set up at sites near them? The owner's view: Fullshift
   would matter most to them, less to the makers that deploy their own robots.
3. If thousands of people and companies run through Fullshift and depend on it
   almost wholly, what does it not support yet (integrators, insurance and the
   rest)?
4. What would it take to make operating a small fleet as simple as renting out
   a home on Airbnb, or offering a GPU to a GPU cloud?

## Where the evidence is

| What | Where | What it holds |
|---|---|---|
| The report | `reports/Robotics timelines and Fullshift strategy.md` | The full argument for questions 1 and 2, about 6,900 words, 85 links |
| The notes | `research_notes/Robotics timelines and Fullshift strategy/` | Eight files, each with sources, inferences and gaps |
| The earlier memo | `docs/strategy/later-if-robots-get-easy-to-deploy.md` | Ten options from 2026-12-08; this memo builds on it |
| The platform counts | `docs/strategy/friction-review-2026-12/README.md` | Who was on the platform on 2026-12-07 |

The eight notes:

- `skydive_release_and_timeline_claims.md`: what Skydive is, who said
  "solved", and Jack Clark's words.
- `robot_learning_state_of_the_art.md`: what robots do today and what looks
  likely by 2028.
- `robot_hardware_supply_and_cost.md`: how many robots exist, what they cost,
  and the trade rules.
- `site_adoption_limits_and_economics.md`: why sites do not use robots, wages
  against robot-hours, and the safety standard.
- `marketplace_precedents_scarce_supply.md`: what happened to middlemen in
  other markets when supply ran short.
- `small_robot_deployment_operators.md`: small operators and individuals in
  China and the US, their arithmetic, and precedents.
- `fullshift_current_framing.md`: what Fullshift says and has built, read from
  this repository, with file references.
- `how_deployment_companies_get_paid.md`: how sites pay deployment companies
  today: invoices, terms, lenders, and what the bill is counted from. It was
  researched after the report, so the report does not cite it.

What each part of this memo rests on:

- **"Short answers"** rests on the report.
- **"What depending on Fullshift in whole would need"**, **"Integrators"** and
  **"The decision underneath"** are the agent's reading of the same notes,
  given in conversation. They were not researched separately.
- **"As simple as hosting"** is the agent's own thinking. Its comparisons with
  solo truckers under a carrier and with ATM routes come from general
  knowledge and have no source in the notes. Vending has figures in the
  earlier memo (about 14,800 US operators).
- **"How the work gets counted"** and **"How the site pays"** rest on
  `how_deployment_companies_get_paid.md` for what companies do today. The
  options in them are the agent's reading, given in conversation.

Not researched. Start here if more is needed:

- Which insurers, lenders, leasing firms or safety assessors could be
  partners, and on what terms.
- Whether standard liability policies have excluded generative AI since
  January 2026. This was read only as a search summary.
- The official texts of the FCC order on Chinese robots and of China's export
  notice.
- How many posts on X made the "solved" claim; prediction markets; the Sky
  News video of Jack Clark.
- How solo truckers work under a carrier, how ATM and vending route operators
  work, and what GPU-hosting marketplaces ask of and pay their hosts.
- A count of US installers, small integrators or individuals deploying AI
  robots.

What goes stale first: the platform counts (2026-12-07), which robot models
anyone can get, US trade rules (a Commerce report is due about late April
2027), prices, and whether a named lab leader has put a date on the claim.

## Short answers

- **The claim is half real.** Skydive (2026-12-14) lets ChatGPT operate a Mac.
  Its robot link is one outside demo that put one block in a box in about 66
  seconds by clicking on-screen buttons. No named lab leader was found putting
  a 6-to-18-month date on "solved". Jack Clark's quote is real ("AI is about
  to do to science and robotics what it has done within coding") and gives no
  date.
- **Likely by mid-2027 to mid-2028:** arms doing bounded pick, place, pack,
  sort, kit and palletize jobs, about 95–97% on their own, with remote help
  for the rest. **Uncertain:** "nearly any job", unattended, at 99.9%.
  **Unlikely in that window:** fine finger work, humanoids among people, and
  fleets with no remote operators. Almost every number is a company's own.
- **Framing.** The core fits: no capability claims, free, the site private
  until it presses, a record of outcomes. The visit, pilot and one-job wording
  reads dated. Nothing covers supply: robots free, dates, distance, a place in
  line.
- **Shortage.** Arms are plentiful worldwide (603,307 installed in 2025) and
  scarce for US sites (38,428). The US runs short of importable robots,
  installers and fleet capital. Robot-hours ($12–18) already sit at or below
  the wage they replace ($17.44 for a hand packer), so prices to sites stay
  near wages while robots are scarce.
- **Small operators.** The big humanoid makers will not need Fullshift. A US
  crowd of small operators doing real work is not visible yet; China has one,
  almost all doing events, and its day rate fell more than 70% in a year. On
  the research's own arithmetic (an assumed $50,000 a robot, $15 an hour), one
  operator needs about two robots at two shifts, or six to nine at one shift,
  to match a trucker's $70,000.
- **Today's constraint is neither.** On 2026-12-07, 0 outside companies could
  see jobs, 0 of 63 real jobs were listed, and there had been 1 meeting.

## What depending on Fullshift in whole would need

Fullshift's part ends when the two sides agree terms. Most of an operator's
business happens after that.

| What an operator needs | Fullshift today | Missing | The agent's read |
|---|---|---|---|
| A way in as one person | A personal email address waits for the owner's press (`docs/decisions/owner-decisions.md`) | A path that works at hundreds of applicants | Build |
| Nearby jobs, enough hours per robot | Every approved company sees every job | Distance, dates, robots free, several jobs for one robot | Build |
| A site's trust | The outcome record; five lines the company states itself, unchecked (`client/src/lib/standsBehind.ts`) | Anything checked, such as a certificate on file | Build |
| Insurance | One self-stated line | Cover a one-person operator can buy | Partner |
| Safety sign-off | One self-stated line | Someone qualified to assess each job | Partner |
| Robots and financing | Nothing | A lender or leasing firm | Refer |
| Cover if the operator drops out | The "If it stops" term in final terms | A second operator to take over; repairs | Build the takeover |
| Getting paid | Terms recorded; money moves outside | An agreed count of hours; payment | The owner's decision, below |
| Robot AI | Nothing, by choice | The newest models are by invitation | Leave; watch |

- **Insurance looks like the hardest gate.** Sites require it by contract.
- **The takeover has to respect the site's privacy.** The site presses again
  before its name, street address or contact details reach a new operator.
  That is a hard stop.
- **Also missing on the site side:** checking who the person walking into the
  building is, and site readiness (power, floor space, network).
- **Fullshift's own exposure grows.** The Terms get tested the first time a
  robot hurts someone at a site Fullshift introduced.

## Integrators

Coding agents and robot models take over the programming half. New tasks now
take minutes of demonstrations, and the Skydive demo used no robot code.

The physical and accountable half stays: mounting, grippers, guarding, the
safety assessment and on-site repair. The 2025 arm safety standard puts a risk
assessment of each application on the integrator and the site. Tutor
Intelligence still quotes about 40 days from signing to production.

So the integrator's job shrinks and merges into the operator's. Today's small
integrators already have the insurance, the safety skills and the local
customers. They are probably the first small operators, so they are supply to
recruit (the agent's inference).

## The decision underneath

| Option | What it means | Trade-off |
|---|---|---|
| A. Stay at introductions and the record | Today | Free and neutral; repeat work goes direct |
| B. Record the work, not the money | Both sides confirm hours each week on Fullshift | No money moves through Fullshift; insurers and lenders get something to read |
| C. Carry the money | Fullshift bills the site and pays the operator | Strongest hold; brings credit risk and liability |

The agent's pick was B as the next step. The owner has not chosen.

Evidence behind it: Xometry, which sets the price and stands behind the part,
keeps a margin near 36%. Going around a marketplace is rarer than feared
(about 1 in 83 relationships on one app), and a commission doubled it in one
market. Angi's pay-per-lead model loses about 6% of its professionals a month.

One caution on "depend in whole": Amazon's delivery contractors depend wholly
on one buyer, and one told Bloomberg that Amazon "wants a bunch of pawns".
Letting operators keep their own record keeps Fullshift on the neutral side.

## As simple as hosting

An Airbnb host or a GPU host does one job: own the thing and keep it plugged
in. A robot operator today does about ten. Making it that simple means
Fullshift, or partners reached through it, takes the other nine.

| Service | Airbnb or GPU-cloud version | Robot version |
|---|---|---|
| Demand | Guests arrive | Jobs by distance and hours; "what a robot would earn near you" before anyone buys |
| A standard unit | A GPU reports its own specs | A short list of robot kits that roll in and need one outlet |
| Booking without negotiating | Instant book | Standard terms: an hourly rate and a first-week test |
| Proof of work | Nights; GPU-seconds | Hours and picks counted, confirmed weekly by both sides |
| Money | Collects and pays out | An invoice from that count |
| Protection | Host damage cover | Insurance that switches on per job; a second operator takes over if one drops out |
| Trust | ID check, reviews | ID check on the person entering the site; the outcome record |
| Setup and safety (new) | None | A safety assessment done once per kit and job kind, plus a short site checklist |
| The brain (new) | None | Which AI model runs the job, and a person who can step in remotely |
| A business in a box (new) | None | Company, insurance and a safety course in one sign-up |

The last three exist because a robot goes to the customer's building. A guest
comes to the home, and a GPU's work arrives over a wire.

Three ideas that go further:

- **Split the operator into three people.** One owns the robot, one does the
  local install and repair, and one helps remotely. A GPU host is only the
  owner. The earlier memo judged passive income not plausible; this split is
  what would change that, and it needs local technicians to exist first.
- **Let solo operators work under an umbrella.** Many solo truckers work
  under a carrier that holds the insurance and paperwork and takes a cut. That
  removes the insurance gate in one step. Whoever is the umbrella answers when
  something goes wrong.
- **Look at ATM and vending route operators.** Individuals own machines in
  other people's buildings and service them locally, while a network counts
  and settles the transactions. That is closer to this than Airbnb.

One caution from the research: easy hosting floods supply. That is good for
sites and hard on hosts.

## How the work gets counted

The owner asked how a deployment team knows how much its robot was used each
day and what it is owed.

**On Fullshift today, nothing is counted.** Final terms record the price and
its unit: per hour of work, per task or item, a monthly subscription or a
purchase, and rates per robot by the hour, day, week or month with a minimum
number of days (`client/src/lib/companyResponses.ts`,
`client/src/lib/pilotOffers.ts`). How many hours the robot ran, and the
invoice, stay between the two sides.

**In the industry, most companies do not count at all.** They bill a flat
fee: Formic "one flat monthly rate" (it billed by the hour in 2021), Chef
Robotics a flat yearly fee, Locus Robotics per robot per year, Agility a
subscription. Tutor Intelligence is the one found that bills by use. Its
billable hours start when the site's own operator starts a job on the robot's
tablet, are counted to a fraction of a second, and stop after up to an hour
idle. It also has an 80-hour monthly minimum. No published audit rights or
rules for disputing a count were found.

What is owed depends on the unit in the terms:

| Unit | What is counted | Who can check it | Trade-off |
|---|---|---|---|
| Flat, by the day, week or month | Days on site | Both sides | Simplest; the site pays for idle time |
| Per hour | Hours the robot ran | The robot's log; at Tutor the site's operator starts the count | Needs a rule for idle time and for time stopped |
| Per task or item | Boxes, pallets, parts | Both: the robot's log and the site's own count | Fairest; needs a rule for what counts as done |

Ways Fullshift could give both sides one count, side by side:

| Option | What it means | Trade-off |
|---|---|---|
| A. Count nothing | Steer new operators to flat rates | Works today; nothing to build |
| B. Weekly confirmation | The operator enters hours or items; the site agrees or disputes | No software on the robot; a count both sides pressed |
| C. Read the robot's log | The operator connects the robot's or model provider's system | Exact; works only where a log can be read |
| D. Check against the site | Per-item terms, with the site's production count as the check | The site must share a number each week |

The agent's pick was B, with flat or per-item units. The owner has not chosen.

## How the site pays, and why the money would not stay on Fullshift

The owner asked how a site pays the operator, and doubted that hourly pay
would keep running through Fullshift after the first weeks or months: "why
wouldnt they just pay the operator/deployco directly in that case".

**Today the site pays the operator directly.** Fullshift's final-terms wording
says so.

**How real deployment companies are paid** (researched 2026-12-15; few publish
it, and the detail comes from the customer agreements of Bear Robotics and
Standard Bots):

- The site signs an agreement plus an order form.
- Invoices come monthly or in advance. Payment is by bank transfer, wire or
  card, often charged automatically. Late payments cost 1.5% a month.
- The contract holds the site. Bear charges 25% of the remaining value to
  cancel early; Standard Bots charges the present value of the remaining
  payments. Tutor is month to month.
- The money often ends up with a lender. Standard Bots may pass the agreement
  to a lender without notice, and Formic has had an agreement with Mitsubishi
  HC Capital America since 2024. One lessor said month-to-month deals are hard
  to finance.

What that means for Fullshift (the agent's reading): the payment path is
already taken by a term contract, an automatic charge and often a lender. A
small operator can copy the billing form easily. It cannot easily copy the
lender.

**The owner's doubt matches the research.** Going around a marketplace grows
with repeat business and with commissions
(`marketplace_precedents_scarce_supply.md`). A robot deployment is about the
most repeated business there is: the same two sides, the same job, every week.
Upwork treats paying outside it as going around and charges a fee to take a
relationship off the platform. That is what requiring it looks like.

| Option | What it means | Trade-off |
|---|---|---|
| A. Stay out of the payment | The site pays the operator directly, as today | Nothing to enforce; Fullshift earns nothing from the work itself |
| B. Offer pay-through as a service | Optional, and only where it gives something each month | People use it because they need it; each part needs a partner |
| C. Require it | A rule against paying outside, with a fee to leave | Hard to enforce; pushes the longest relationships away |

What option B could give each month:

- The operator is paid weekly while the site pays monthly.
- Insurance that is on while the job is paid through.
- A lender repaid from the job's receipts, which is the lender's reason to ask
  for it, not Fullshift's.

Ways to earn that do not need the money to pass through:

- **A subscription from operators.** In the research, theory suggests
  subscriptions hold up better than fees per transaction, and the robot
  marketplaces that exist earn from subscriptions, advertising or financing,
  not from commission.
- **A fee when a robot starts doing the job**, counted from the record. The
  earlier memo suggested counting that instead of introductions.
- **Referral fees** from insurance and financing partners.

The agent's pick was A now and B later through partners, not C. The owner has
not chosen.

## Current decisions these ideas would change

The owner, 2026-12-15, on the four lines below: "these are current decisions,
but not RULES that we wont change/break in the future".

| Current decision | What would change it | A lighter version that leaves it as it is |
|---|---|---|
| No money through Fullshift | Collecting and paying out | An invoice; the site pays the operator directly |
| No robot software | Counting the work on the robot | The site confirms the hours |
| Fullshift tests no robot | A list of approved kits | The maker's own statements, labelled as such |
| Fullshift only introduces | Protection | Cover through an insurance partner |

These are different from the three hard stops in `AGENTS.md`, which stay:
privacy (a site's name, street address and contact details are never shared
without the site's press), rights, and money (a job's spending stays under its
cap). The earlier memo's "What to keep" list holds one hard stop, the site's
privacy, next to decisions of this kind.

Two things to know before changing the first line:

- **The money hard stop is about Fullshift's own spending.** The cap is the
  $40 Fullshift may spend on AI and cloud calls for one job
  (`server/utils/jobLaneSpend.ts`). It is not a limit on what a site pays a
  deployment company, and it says nothing about money between the two sides.
- **"No money through Fullshift" is also in words both sides agree to.** The
  final-terms statements say "Any payment goes directly between you and the
  site" and that Fullshift "takes no fee or percentage"
  (`client/src/lib/finalTerms.ts`). Changing the decision means new versions
  of those statements, approved by the owner.

## The open question, and a design nobody has approved

The question that changes the design most is who the host is. The owner had
not answered when this was written.

- **Owner only**, like a GPU host. This needs the three-way split, so
  Fullshift becomes a three-sided market.
- **Owner who does the local work**, like a host who cleans. This stays
  two-sided, with services added. The agent would start here, because local
  technicians have to exist before anyone can be a passive owner.

The agent's proposed first version changes none of the four decisions above:

1. Three listed robot kits.
2. Jobs shown by distance, with an earnings estimate built from counts only
   (no site's name, street address or contact details).
3. Standard terms with a first-week test.
4. Weekly hours confirmed by both sides, turned into an invoice the site pays
   directly.
5. One insurance partner with per-job cover.

It would come after both sides are present on the platform.

## Signs to look again

The report ends with twelve, and the earlier memo lists seven. The ones that
bear most on this memo:

- Applications from sole traders or people with personal email addresses.
- A maker opens a dealer or operator programme for AI arms in the US.
- A current robot model ships with open weights or a public price list.
- An insurer offers a small-fleet robot policy.
- Robots rent by the day or week in the US for real work, not events.
- Signing-to-production falls from about 40 days to days.
- Approved companies tell sites they are full.
