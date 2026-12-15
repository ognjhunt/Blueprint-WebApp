# Fullshift's current framing and built mechanisms, read from the repository (as of 2026-12-15)

Scope and method: read-only reading of `/home/user/Blueprint-WebApp` at commit `bff56b876` (last commit dated 2026-12-15). No web access. Every citation is `path:line` in that repository. "(inference)" marks my own reading. The product was "Blueprint" until 2026-12-14, briefly "Mechlist" the same day, and is now "Fullshift" (`client/src/data/brand.ts:4,15,17`). Many recorded legal statements still say "Blueprint" on purpose (`docs/decisions/owner-decisions.md:32-34, 267-276`).

## 1. In the site's own words, what is the service?

### Takeaway
Fullshift frames itself as a free, two-sided **job board / introduction service**: a site describes one repetitive job, approved robot-deployment companies see it and apply, ask a question or send an offer, and Fullshift swaps contact details when both press. It runs no robot, tests nothing, moves no money and promises no outcome. The company-facing pitch is "know from the job packet whether a site visit is worth it".

### Cited Findings
- Root guide: "A site posts a job for robots, approved deployment companies answer, and Fullshift introduces the two when both have pressed." — `AGENTS.md:3-4`
- Home headline: "Post a job for robots." — `client/src/lib/publicCopy.ts:19`. Sub-line (since 2026-12-14): "Describe one repetitive job. See which companies are interested and what they can offer." — `client/src/lib/publicCopy.ts:25`. The comment says "Fullshift tests no robot, it lists the job." — `publicCopy.ts:23`
- Search description: "Describe one repetitive job. Companies that deploy AI robots can apply or send you their offer. See responses and choose who to meet. Free for everyone." — `publicCopy.ts:303-304`
- Home closing band: "Have a job that repeats, or robots to deploy?" with buttons "Post a job" and "I deploy robots" — `publicCopy.ts:286-287, 41`; `client/src/pages/Home.tsx:75-78`
- Home page described in code as "a two-sided job board in one look" (2026-12-06 redesign) — `client/src/pages/Home.tsx:28-35`
- Site's three steps: "Describe the job: Your own words, a site address and an email." / "Approved companies look: They see your job and can apply, ask a question or send an offer." / "Choose who to meet: When you both agree, we email you each other's contact details. You take it from there." — `publicCopy.ts:248-253`
- Trust cards: "Your identity stays private — Your name and contact details go only to companies you agree to meet." / "Every company is approved — Only companies we approve see the full job." / "Free for sites and for deployment companies. — No account needed to post." — `publicCopy.ts:268-275`. "U.S. sites only for now" — `publicCopy.ts:277`
- What jobs fit: "Any job someone does over and over, like moving boxes, loading a cart or sorting items." (Fullshift "takes every job", owner 2026-11-17) — `publicCopy.ts:297-298`
- Find jobs page (company side) title: "Find jobs for the robots you deploy." — `publicCopy.ts:59`. Lead: "Know from the job packet whether a site visit is worth it; the visit confirms." (`VISIT_WORTH_IT_LINE`, owner 2026-11-30) — `publicCopy.ts:53-57`; also shown on the company's job page `client/src/pages/CompanyJob.tsx:534`
- Company's three steps: "Request access — Four fields. Your name, work email, company and website." / "We verify your company — Once. We check that your company deploys robots. Then you can see every job." / "Answer jobs — Apply, Not a fit or Need more details. Use the job packet to decide if a site visit is worth making. You meet when the site agrees." — `publicCopy.ts:254-260`
- Find jobs search description: "For robot deployment companies: get access to real jobs that sites want robots to do, described by the site, some with a video. When you and a site agree to meet, we email you each other's contact details." — `publicCopy.ts:314`
- Example jobs on Find jobs are invented and say so: "These are made up to show what you can learn from a job packet." — `publicCopy.ts:224`; seven examples (order packing, pharmacy picks, night restock, hospital carts, café drinks, fibre patch cords, tomato harvest) — `publicCopy.ts:82-216`
- Companies directory: "Deployment companies" / "Companies that deploy robots, approved on Fullshift. See what each one does, then post your job." Empty state: "Deployment companies appear here once they are approved and publish a deployment offer." — `client/src/lib/companyProfiles.ts:296-302`
- Posting statement (current, v11, 2026-12-15): "By posting, you agree to our Terms and Privacy Policy and confirm you're allowed to share this job for the site. We share your job, your answers and the city and state it is in with robot deployment companies we've approved. We also list your job on our public jobs page, without your business's name, address or contact details." — `client/src/lib/siteStartConsent.ts:57-59, 76-77`
- The job packet as framed in code: "the site's sentence for the job and its answers, a first look on paper at which robots could fit, any video the site adds, and a simulation of the site, built when a deployment company asks for one on a job with a video" — `publicCopy.ts:7-14`
- Emails: the offer email footer: "You get this email because you published a deployment offer. You can pause your offer in Settings." — `client/src/lib/pilotOffers.ts:1009`. Final-terms statements (still "Blueprint"): "Blueprint is not a party to them, does not check or guarantee them, and takes no fee or percentage. Any payment goes directly between you and the site." — `client/src/lib/finalTerms.ts:39-45`; site version "…and charges nothing." — `finalTerms.ts:65-69`
- The rename's meaning: the owner chose Fullshift "with research on how deployment companies use the phrase 'full shift' for the difference between a demonstration and a robot that is commercially useful" (2026-12-14) — `docs/decisions/owner-decisions.md:158-163`; the decision notes "The home page already leads with 'Post a job for robots.', which is the robotics descriptor the research asks for." — `owner-decisions.md:191-194`

### Inferences
- (inference) The name "Fullshift" already points at the "commercially useful robot, not a demo" end of the market, which fits a world where capability is no longer the question; the copy under it still frames the service as a matching step before a site visit.
- (inference) Nothing in the public copy says robots are limited, but the unit of work is "one repetitive job" and the company's decision is framed as "is a visit worth it", both of which are pre-deployment, low-volume framings.

### Gaps
- I did not read every email template body in full (`server/utils/introductionSiteEmail.ts`, `newJobAlerts.ts`, `jobDigest.ts`); only their framing comments and the lines quoted above.

## 2. What each side is asked for and promised, and what each sees of the other, when

### Takeaway
A site gives three fields (description, address, email) and optional taps; a company gives four fields, is approved once, and then sees every job (city/state, screened words, answers, soundless video). Neither side's contact details move until both press. All terms, figures and statements a company gives are labelled as its own and unchecked.

### Cited Findings
- Site required at posting: 3 fields (description, address, email); optional "Add details" and taps after posting; no Fullshift person in the path — `docs/strategy/friction-review-2026-12/README.md:889`
- Company to get in: 4 fields (name, work email, company, website), then approval and Terms — `friction-review README:891`; `publicCopy.ts:255-257`. Companies at a reference-list domain (groups A, B, C; 27 domains) are approved at once — `owner-decisions.md:1039-1052`
- Company to apply: one required answer plus optional fields ("a note, how it charges, a figure, similar jobs, earliest start, what a visit must confirm, a question for the site") — `friction-review README:892`; since 2026-12-14 "A proposed approach is required to apply. 'How would you handle this job?'" — `owner-decisions.md:320-323`; `client/src/lib/companyResponses.ts:223-225`
- Answers a company can give: "Apply", "Not a fit", "Need more details"; "Tested it: can do / cannot yet" exist only as stored legacy states ("no company can give it now") — `companyResponses.ts:170-176`; `publicCopy.ts:28-38`
- What companies see before an introduction: "The site sees your company's name. You get its contact details when you both agree to meet." — `publicCopy.ts:231`; job, answers, city and state (`siteStartConsent.ts:58-59`); site's words with names, addresses and contacts taken out — `client/src/lib/companiesRead.ts:47`
- What a site sees of an offer: "Each offer is the company's own, made before a site visit. Fullshift does not check or guarantee it." — `client/src/lib/pilotOffers.ts:452`; under any dollar figure: "Company's figure, not a quote" — `pilotOffers.ts:457`
- Offer statement companies agree to (v5, 2026-12-15): "Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Sites whose job fits see this offer's terms. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Fullshift does not check them." — `pilotOffers.ts:77-81`
- Company self-statements (insurance, risk assessment, "If a robot stops", remote operation, camera footage): "The company's own statements. Fullshift has not checked them." and sites see "Not stated" until filled — `client/src/lib/standsBehind.ts:22-23, 88-91`
- Site's button on a sent offer: "Agree to meet", with "You haven't committed to a deployment." beside it — `owner-decisions.md:300-303`
- After meeting: optional site-visit scheduling (no gate) — `owner-decisions.md:846-878`; final terms sent by the company and agreed by the site on Fullshift; money outside — `owner-decisions.md:901-945`
- Site's privacy promise: "We share your name, address and contact details only with a company you agree to meet." — `siteStartConsent.ts:90-91`

### Inferences
- (inference) The promise to a site is access and privacy, not an outcome; the promise to a company is reach to vetted jobs at no cost. Neither promise depends on how capable robots are, which is a strength under fast capability change.

### Gaps
- No promise of response time to a site exists; the only time signal is a per-company "answer speed" label (section 4).

## 3. What the product says or assumes about robot capability today

### Takeaway
The product avoids capability claims in public copy, but the site's job page shows a dated, sourced snapshot ("This kind of job today", checked 2026-12-06), the first look covers only pick-and-place of one object, and the offer/final-terms model is built around a time-boxed "first stage"/"pilot" before a deployment, a minimum rate of 60 cycles an hour, and a site visit as the confirming step.

### Cited Findings
- `client/src/data/jobKindToday.ts` (note: in `data/`, not `lib/`): "What is publicly known today about AI robots doing each kind of job at a customer's site … Static and sourced: no model call" — `jobKindToday.ts:1-17`; checked date "2026-12-06" — `:45`. States per kind:
  - `at_sites_today`: pick and place (Tutor), palletizing (Tutor, Standard Bots), machine tending (Standard Bots), transport (Cobot; Agility "65,000 hours of real production experience"), cleaning (Dyna, hotel housekeeping), laundry folding (Weave), sorting (Ultra), packing/kitting (Ultra, Dyna, Robot.com "working live as a packer at a golf course"), food portioning (Chef Robotics, Dyna) — `jobKindToday.ts:58-110`
  - `none_found`: unloading ("Trailer unloading appears on the list only in group E") — `jobKindToday.ts:81-82`
  - Shown only on the site's own page, count only by default — `client/src/components/site/JobKindToday.tsx:2-18`
- Its sentences: "Companies that deploy AI robots say on their own websites that their robots do this kind of job at customer sites today. We found {n}." / "We have not found companies that deploy AI robots doing this kind of job at a customer site yet." / source line "From public sources, checked {date}. These are not companies on Fullshift, and this is not a promise that one will take your job." — `JobKindToday.tsx:22-31`
- Offer job kinds (10 plus "Other hands-on jobs"): pick and place, palletizing, machine tending, moving things between places, unloading, cleaning, folding laundry and linens, sorting, packing and kitting, food portioning — `pilotOffers.ts:140-148`. Robot kinds: fixed arm, cobot, arm on mobile base, AMR, autonomous forklift, humanoid, humanoid on wheels, four-legged, cleaning, gantry, other — `client/src/lib/robotKinds.ts:13-17`
- First look (Pipeline projection) limited scope: "The first look covers picking up and placing one object so far. This job is a different kind." and "The first look covers moving one object so far." — `client/src/components/site/RobotFit.tsx:41,43`; "We add a first look at which robots could fit when we have enough detail." — `publicCopy.ts:47`
- "On paper" matching: "Deployment offers that fit your job" / "Matched on paper to what you told us." / "No deployment offer fits your job on paper yet." — `pilotOffers.ts:447-451`
- Pilot structure in the offer: the term tile "First stage" in weeks (1 to 26), "Earliest start", "After that" (purchase, subscription, per hour, per task) — `pilotOffers.ts:205-206, 523-538`; "What a site may be asked to provide for a pilot" (floor space, power, Wi-Fi, a person to help, storage, sample items, loading access) — `pilotOffers.ts:150-156`; "You pay only once it runs at the agreed rate" — `pilotOffers.ts:279-280, 545`
- Capability-shaped limits on an offer: heaviest item (0.1 to 100,000 kg), largest side, shortest working day ("at least one shift a day", "two shifts", "around the clock"), smallest job by rate ("at least 60 times an hour" or "more than 300") — `pilotOffers.ts:158-182, 207-209, 261-270`
- How a robot runs, per robot on an offer: "With an operator on site", "On its own", "Remote help when stuck", "Operated remotely" — `pilotOffers.ts:239-245`
- Terms: "A simulation is a bounded estimate. It is not a physical test … Any physical pilot is agreed directly between the site and the deployment company." — `client/src/pages/Terms.tsx:56`; "Do not present a simulation result as a physical test result or a safety certification." — `Terms.tsx:106`
- Outcome ladder: no contact yet, we met, site visit booked or done, deployment agreed (`pilot_agreed`), robot on site, robot doing the job, robot stopped, not going ahead — `client/src/lib/jobOutcomeStates.ts:15-29`
- Site-facing tracker: Posted, Companies looking, Applications, Accepted, Site visit, Deployment agreed; "nothing promises a response, a visit or a deployment" — `client/src/lib/jobTracker.ts:17-20`; `client/src/components/site/SiteAnswer.tsx:421-428`
- The packet's purpose for companies: "Know from the job packet whether a site visit is worth it; the visit confirms." — `publicCopy.ts:57`

### Inferences
- (inference) Would become wrong or too cautious if capability jumps within 6 to 18 months:
  - `jobKindToday.ts` is a snapshot dated 2026-12-06 from a list of 46 companies; the "none found" for unloading and the counts of one or two companies per kind would understate reality quickly. It stays literally true because it is dated, but it would read as cautious.
  - The first look covering only "picking up and placing one object" (`RobotFit.tsx:41,43`) would lag far behind.
  - The "visit worth it; the visit confirms" frame (`publicCopy.ts:57`) assumes an engineering visit precedes deployment; the strategy doc itself says the visit may become the first day of work (section 7).
  - "First stage" in weeks, the pilot vocabulary in code (`PILOT_*`), and "Any physical pilot" in the Terms assume a trial phase; with fast setup this may shrink to hours or a day (the offer's minimum is 1 week, `pilotOffers.ts:205`).
  - "Smallest job you take: at least 60 times an hour" and "at least one shift a day" assume robots need high-volume single tasks to pay; a general robot covering many tasks would break the "one repetitive job" unit (strategy doc item 8, section 7).
  - "Remote help when stuck" / "Operated remotely" labels are neutral and would simply be chosen less often.
- (inference) Already written so it stays true: "not a promise that one will take your job"; every offer/figure/statement labelled as the company's own and unchecked; "Fullshift tests no robot"; the open job-kind list with "Other hands-on jobs"; "Any job someone does over and over"; the outcome ladder (which already reaches "Robot doing the job"); and the absence of any Fullshift claim about speed or accuracy.

### Gaps
- I found no copy that tells a site what robots cannot do in general; the only limits are per-offer limits set by companies and the dated snapshot. I did not audit every page for the words "trial" or "pilot" in rendered copy; the code identifiers use "pilot" widely while site-facing labels mostly say "deployment".

## 4. What the product assumes about supply (companies, robots, capacity)

### Takeaway
The product is built for a world short of jobs and companies on the platform, not short of robots: every approved company sees every job, any number can apply, offers can be paused and carry per-robot rates and minimum days, but there is no capacity, "robots free", waitlist, queue, priority or allocation mechanism. A site that gets no answer sees "No responses yet." and is not told how many companies saw the job.

### Cited Findings
- Every approved company sees every job: "We check that your company deploys robots. Then you can see every job." — `publicCopy.ts:256-257`
- No cap on applicants found in client or server code (search for applicant caps returned nothing relevant). When two or more apply, a compare table shows "how each would handle the job and what a visit needs to confirm" — `owner-decisions.md:320-323`
- Offers: up to three standing offers per company, "each published, edited or paused on its own" — `client/src/pages/PilotOfferSettings.tsx:283`; `pilotOffers.ts:288-289`; status "Your deployment offer is paused. No site sees it." — `pilotOffers.ts:821`; button "Pause the offer" — `PilotOfferSettings.tsx:661`
- Fleet on an offer: up to 5 robots, each with rates per hour/day/week/month, minimum booking in days (max 365), and how it runs — `pilotOffers.ts:230-257`; earliest start window and states served (or "not stated") — `pilotOffers.ts:258-277`
- Job preferences (2026-12-14): "What jobs should we send you?" (jobs you take, where you deploy, minimum workload, item limits, "when you can start"); new-job emails can be limited to matching jobs — `owner-decisions.md:308-313`
- "Agree to meet as soon as a site asks" switch (auto-introduce) — `pilotOffers.ts:294-300`; `owner-decisions.md:1336-1338`
- Answer-speed label: "Usually answers within a day / 3 days / a week", the 90-day median, shown only with at least 3 answered requests — `owner-decisions.md:1062-1070`
- What a site sees with nobody: "Your job is ready for deployment companies, but no approved company can see it yet." — `SiteAnswer.tsx:147`; tracker "No approved company can see it yet." — `jobTracker.ts:23, 59`; with no response the line is only "No responses yet."; "how many companies the job went to and how many opened it are Fullshift's, not the site's (owner, 2026-12-01)" — `SiteAnswer.tsx:421-428`; "No deployment offer fits your job on paper yet. Approved companies can still see your job and answer." — `pilotOffers.ts:449`
- Site visits: "Blueprint keeps no calendar of anyone's availability and syncs none." — `owner-decisions.md:876`
- Real supply on the platform at the last measure (2026-12-07): `companies_that_may_see_jobs` = 0; 2 approved companies not yet in; 0 of 63 real site jobs listed; 1 meeting on a real job — `friction-review README:50-56, 486-501, 525-530`. Changes since (one-screen sign-in, auto-approval of reference-list domains, open-now counts) were not re-measured in production — `friction-review README:697-707, 730-733`
- Volume limits seen only in stress tests: intake email cap of 40 a day, fifty answers in one second — `friction-review README:601-612`

### Inferences
- (inference) The model assumes the scarce thing is attention and matching, and that any willing company can take a job it fits. If hardware and deployment crews are scarce, nothing here lets a company say "full until March", lets a site see "3 companies have robots free in your state this quarter", or lets Fullshift rank or allocate scarce capacity across jobs. Pausing an offer is the only lever, and it is binary.
- (inference) The fleet fields (robots, per-day/week rates, minimum days) are the closest existing structure to a dispatch/rental model and could carry availability later.

### Gaps
- No field for number of robots available, crew capacity, lead time beyond "earliest start", travel radius, or a waitlist was found. The strategy doc lists "when it has robots free" and "how far the company travels" as unbuilt options (section 7).

## 5. Cost and price

### Takeaway
Fullshift states no price of its own and charges nothing to either side; all prices are the company's own, unchecked, and paid directly. Introductions are still recorded as "billable events" with no price, and the owner said pricing will later rest on outcome answers.

### Cited Findings
- "No price is stated anywhere: 'Free for sites' and 'Nothing is charged today' are the only money sentences." — `publicCopy.ts:13-14`
- Owner 2026-12-05: "this will be completely free service at first while we figure out hte business model later"; the code "still writes one record for each introduction (`billableEvents.ts`, no price on any), which is how introductions made are counted" — `owner-decisions.md:1271-1283`
- Owner 2026-12-08: "i dont want to charge at all yet ... money doesnt need to go through us" — `owner-decisions.md:882-883, 903-908`
- Terms: "Fullshift charges no fee for and takes no percentage of any pilot or deployment. If the site goes ahead, the site and the deployment company agree the physical pilot's dates, scope and any price directly…" — `Terms.tsx:86`
- Offer pay options: nothing, "Determined after reviewing the job" (default since 2026-12-14; never reads Free unless the company picks Nothing), a range once / monthly / per item, per-robot rates, one-time set-up — `pilotOffers.ts:211-228, 515-518`; `owner-decisions.md:294-299`
- Site's "Rough budget to get started" bands: Under $10,000; $10,000–50,000; $50,000–250,000; Over $250,000; Not sure yet — shown to companies, not in the fit rule — `owner-decisions.md:894-899`
- Final terms carry "the company's own figure (labelled as paid directly to the company, not through Blueprint)" — `owner-decisions.md:910-916`
- Outcome answers: "Owner, 2026-11-25: the answers prove what an introduction led to, and pricing will rest on them" — `jobOutcomeStates.ts:5`
- Simulation spend has a per-job cap ($40) and an account cap ($300); money is a hard stop — `owner-decisions.md:1343`; `friction-review README:483`; `AGENTS.md:8-11`

### Inferences
- (inference) The product makes no assumption that robots are expensive; it leaves price entirely to companies. Falling hardware costs would not break any copy. The open question is the business model, which the strategy doc ties to "whoever holds the jobs and the record of who delivers" (section 7).

### Gaps
- No pricing for Fullshift has been designed in the repository after 2026-12-05; the earlier long-term model is only in another repository's git history (`owner-decisions.md:1277-1279`).

## 6. Data the service collects, consent and privacy hard stops

### Takeaway
Fullshift already collects the ingredients of a deployment record: screened job descriptions, structured job facts and business answers, optional video and simulations, introductions, outcome answers at 14/45/90 days, final terms, progress marks, problems, end-of-deployment reviews, and companies' self-statements. Use is bounded by recorded consent versions; footage is not used to train models without written agreement.

### Cited Findings
- Hard stops: "privacy (a site's name, street address and contact details are never shared without the site's press), rights, and money (a job's spending stays under its cap)" — `AGENTS.md:8-11`
- Packet contents per Terms: "the site's description of the job and its answers, its video without its sound if it adds one, our first look …, a simulation of the site with the job's object in it when one is built, and what counts as the job done" — `Terms.tsx:52`
- Footage license: "to use your footage, photos and job details to provide the Service for your job" — `Terms.tsx:75`; Privacy: "we do not use your footage to train AI models without your written agreement." — `client/src/pages/Privacy.tsx:37`; video collection includes "when and where they were taken, and the phone's motion and depth data where available" — `Privacy.tsx:31`
- Business questions after posting (when, approved to go ahead, who decides, people on the job, rough budget), hours a week, what counts as done, where else the job is done and how many, what the site is open to next — `owner-decisions.md:308-328, 894-899`; `friction-review README:708-710`
- "The space" site facts (floor space, power, network, conditions) — `owner-decisions.md:630-633`
- Outcome questions at 14, 45 and 90 days; marks "Robots on site", "Doing the job", "Stopped" with ending and reason; problems (six kinds); end questions (success rule met? work again?) revealed only after both answer or 14 days; company track record shown only after three answers — `Terms.tsx:56`; `owner-decisions.md:602-648, 924-926`
- Final terms (dates, robots, work and success rule, site provides, company's figure) recorded with statement versions — `owner-decisions.md:910-932`; deployment history on the company's public page, "never anything of the site" — `owner-decisions.md:936-942`
- Public job pages with identity removed (state, kind of robot, screened summary, a few fact values); search feed `/jobs.json` and `llms.txt` for AI agents (search only) — `owner-decisions.md:951-1006`
- Arrival-source tags for jobs and companies (counts only) — `server/utils/goalCounts.ts:1-60`

### Inferences
- (inference) The outcome record (which company reached "Robot doing the job", how long, why it stopped, whether the success rule was met) is the data asset most relevant to a world of many new deployment teams; it exists in code but production has almost no records yet (section 8).

### Gaps
- I did not verify retention rules beyond the open item "No job closes after 12 months with no activity, as the Privacy Policy says" — `friction-review README:482`.

## 7. `docs/strategy/later-if-robots-get-easy-to-deploy.md` (written 2026-12-08, status "Not for now")

### Takeaway
A dated, explicitly non-binding options memo. It accepts a narrower premise than "solved" (setup becomes cheap and fast; pace, reliability and touch stay uneven), argues value shifts to whoever holds the jobs, the sites and the record of who delivers, and names three first moves: make the packet answer "should we send the robot?", build an outcome-based track record per company, and give companies' agents access to the packet.

### Cited Findings
- Status: "Written 2026-12-08 with the owner. Not for now." and "It is not a plan, a decision, a rule or a task … Do not build anything from it unless the owner asks for that item." — `later-if-robots-get-easy-to-deploy.md:3-10, 14-21`
- Signs to reread (none a trigger): robots near human pace on public benchmarks (Oct 2026: ~30 minutes per task vs 20 seconds for a person); setup in hours or days (today Tutor ~40 days and $10K setup); rental by the day or week; companies asking for video/simulation instead of a visit; many small teams applying; ISO 25785-1 published; Tesla letting private cars earn in its network — `:23-41`
- Premise: "The evidence supports a narrower claim than 'solved': setting up and programming a robot for a new job is getting cheap, fast. It does not yet show robots doing jobs at working pace and reliability." — `:45-47`. Source: an X article quoting unnamed roboticists, "solved in 12 to 24 months", checked source by source on 2026-12-08 — `:49-53`
- Evidence for: Robocurve best score 9.5% to 97.3% (Apr to Nov 2026); coding agents beating demo-trained policies; Project Fetch setup in 9 min 35 s vs ~3–6 hours; Berkeley video-to-simulation; cost per subtask $2.36 to $0.38 in 55 days — `:55-71`
- Not shown yet: pace (5.6 min and $9.46 per attempt; "nearly two orders of magnitude worse than human baselines"), reliability over many cycles, lab to real (missed grasps 21% real vs 3.7% sim), touch and precision, self-checking (226 of 1,917 "done" claims wrong), safety (refusal 73% as text vs 18–25% on an arm; humanoid standard still a draft) — `:73-92`. "No source says 'solved in 12–24 months'." — `:97-100`
- Working assumption: "In about 18 months an agent sets up a robot for a new job in minutes to hours. The first visit can be the first day of work. Robots cost about as much as a car, so small teams and individuals can own them. Pace, reliability and touch improve but stay uneven." — `:102-105`
- Passive income: many small teams likely, passive income no, because "nothing does that work for a robot at a site" — `:107-142`. Where the money goes: "Once anyone can deploy, prices fall toward cost … The money goes to whoever controls the scarce input: the jobs, the sites, and the record of who delivers." — `:157-160`
- Bottleneck: "Every match between a job and a deployment team has to be judged, and today that costs a site visit." — `:164-167`. For teams: finding sites with enough robot-able hours, repairs (Formic 99.3% uptime as the bar), depreciation; for sites: trust and accountability, knowing what to ask for, pace and reliability — `:176-216`
- "When the visit becomes the deployment": engineering visits go away; site facts, earlier yes with less evidence, costlier wasted trips and a shorter warm-up remain; "the information a team has before it goes becomes the bottleneck"; "The market moves toward dispatch, and the more it looks like dispatch, the more the matching matters." — `:218-262`
- Ten options, ordered by importance (`:264-406`): (1) packet answers "should we send the robot?" (site readiness, hours per month first, success rule as first-week test, exceptions, guided filming); (2) API/MCP access for companies' agents; (3) evidence in the application (company's own sim run, clip); (4) second press agrees to the first week; (5) track record from outcomes, not claims; (6) trust labels (insurance, safety standard, repair speed, travel); (7) match on distance and dates ("when it has robots free"); (8) help fill a robot's hours (several jobs per site, nearby jobs); (9) concentrate in two or three metros; (10) shorten the 3-day reminder / 14-day expiry clocks.
- Keep: free for both sides; no person between job and introduction; site details private until it presses; no money through Fullshift; no robot software — `:413-423`. Start with options 1, 5 and 2 — `:425-432`. Business model note: "A deployment that reached 'doing the job' may be a better thing to count than an introduction; today Blueprint counts introductions. That isn't a price." — `:434-438`. Changing `VISIT_WORTH_IT_LINE` "would be the owner's call" — `:440-442`
- Appendix audits the article's claims against sources (several "Wrong as stated", "Misattributed", "from simulation") — `:444-481`

### Inferences
- (inference) The memo addresses the capability side thoroughly but treats hardware as cheap and plentiful ("about as much as a car"); it does not examine a world where software is solved and hardware or crews are the binding constraint, except indirectly through repairs, clustering (option 9) and availability dates (option 7).

### Gaps
- No later dated revision of the memo was found; it predates the 2026-12-14 rename and "first yes" changes.

## 8. Friction review, December 2026 (`docs/strategy/friction-review-2026-12/README.md`, written 2026-12-07)

### Takeaway
Verdict: "Today: not met… As built: partly met." The steps are lean; "The problem is not the steps. The other side is not there." G1 and G3, G5 and G7 have code changes since; G2, G4 and G6 are unchanged; production was not re-measured.

### Cited Findings
- Goal: "More robot deployments, with fewer steps (owner, 2026-11-28)"; later aim "as large a share as possible of robot deployments start on Blueprint" — `README:35-43`
- Bars (proposed by the review): ≥5 outside companies that may see jobs (was 0); every real job listed (0 of 63); half of shared jobs answered within one business day; ≥1 meeting a week; ≥1 job reaching "Robot doing the job" — `README:50-58`
- Verdict and "Untouched. The slow, costly part: the trial, the site's internal approval, the contract, the installation." — `README:418-472`
- G1 no outside company can see a job (0 since 2026-12-04; 2 approved not in; reminders off; 0 companies contacted) — `README:486-521`. G2 no job a company could read (63 real jobs, 0 listed, 41 under older statement, 20 with video) — `:523-541`. G3 commercial half after Apply — `:543-565`. G4 video round trip (measure first) — `:567-586`. G5 goal not readable in one place — `:588-599`. G6 frictions at volume (40 emails/day cap etc.) — `:601-612`. Open hard stops include an overdue account deletion request and spend-guard faults — `:476-484`
- Since: G1 (one-screen sign-in, reference-domain auto-approval, open-now counts), G3 (business questions right after posting), G7 (no second press), G5 (three lines added to the counts script 2026-12-15, "not yet been run against production"); no change for G2, G4, G6, G8, G9, G10; "Production has not been re-measured since." — `README:690-733`
- Recount 2026-12-09: posting 3 required fields and 1–2 presses; company gets in with 4 fields and 3 presses; publishing an offer needs only "a kind of job" — `README:877-901`

### Inferences
- (inference) The binding constraint as of the last measure was liquidity (no companies and no listed jobs), not capability or hardware.

### Gaps
- No production counts after 2026-12-07 are in the repository.

## 9. The supply side as the reference list knows it (`docs/reference/ai-robot-deployment-companies.md`, checked 2026-12-06)

### Takeaway
46 companies in five groups; 17 are judged most likely to answer a posted job (A 13, B 4). Published prices exist for only a handful, mostly hourly or monthly robot-as-a-service. Many reach sites through a contact form, often with a one-business-day reply, and several run pilots or trials before deployment. None has agreed to anything with Fullshift.

### Cited Findings
- "Counts: A 13, B 4, C 12, D 9, E 8. Total 46. Confirmed on its own site: 34." — `:39`. Groups A and B "most likely to answer a posted job today" — `:15-17`. "None of these companies has agreed to anything. Contacting one is outreach and needs the owner's word." — `:22-25`
- Group A (rents/sells single-job AI robots to sites): Tutor Intelligence, Dyna, Ultra, Weave, Chef Robotics, Cobot, Standard Bots, Avatar, Dexterity, Robot.com, CloudChef, Theseus, Eden — `:46-62`. Jobs: palletizing, picking, packing, sorting, kitting, laundry folding, food portioning, cart moving, machine tending, welding, trailer loading, kitchen prep, store restocking.
- Group B (deploys others' robots/models): Mecka AI ("We don't build robots — we're the integrator"; no deployment named), Formic (humanoid pilots "with select customers across 2026–2027"), Humanoid as a Service ("robotics staffing agency", from $2,500/month per robot, 1–3 year terms; no customer named), Asylon (Agility Digit for US Air Force) — `:64-71, 151-157`
- Group C (own humanoids, mostly large customers): Agility, Figure, Apptronik, Boston Dynamics ("select number of early adopters"), Humanoid (UK), Reflex, Hexagon, Walden, AgiBot, UBTECH, Galbot, Robotera — `:73-88`
- Group D (model makers through partners): Physical Intelligence, Skild AI, Generalist (waitlist), Gemini Robotics ("100+ trusted testers", waitlist), NVIDIA GR00T, Field AI, Sanctuary, RLWRLD, Mimic — `:90-102`
- Published prices: Tutor "$14–18 per robot-hour", 80 h/month minimum, $8K deposit, $10K implementation, ~40 days signing to live; CloudChef "Starts at $12 an hour"; Humanoid as a Service from $2,500/month; Agility filing ~$8,500/month + ~$25,000 deployment; Eden $10/hour only in a buyer's guide — `:50, 60, 70, 77, 123, 143, 147`
- Trials/pilots: Ultra "Try it out for 3 months"; Dyna "Explore a pilot"; Formic humanoid pilots and fee including "teleoperation intervention as necessary"; Mowito "90-Day Free Robot Pilot"; Robot.com process "site visit, lab data capture, onsite data capture with teleoperation, autonomy" — `:51-52, 127, 141, 153, 215`
- Reach: mostly contact forms; Weave, Robot.com and Formic reply "within one business day"; Ultra and Generalist forms ask for task video links; some have no form (Theseus, Mecka email only) — `:48-62, 127, 191`
- Remote operation is part of several offers: Avatar ("Trained remote operators" who "step in when AI isn't ready yet"), Reflex ("real-time supervision") — `:137, 171`

### Inferences
- (inference) The list shows supply that is concentrated, form-gated and pilot-heavy, with few public prices and several companies that name no customer. That is consistent with scarce deployment capacity: companies choose which sites to serve.

### Gaps
- No robot counts or fleet sizes are known for most companies ("Unknown: robot count" recurs, e.g. `:123, 127`).

## 10. Owner decisions in roughly the last three weeks bearing on positioning (newest first)

### Takeaway
The owner has steadily narrowed the service to a free, low-friction, two-sided job board for AI-robot deployments, added post-introduction deployment records, opened jobs to search engines and AI agents (search only), renamed to Fullshift, and explicitly deferred the business model.

### Cited Findings
- 2026-12-15: offer statement and company statements say Fullshift (versions `.5`, `.2`) — `owner-decisions.md:12-34`; posting statement says "our public jobs page" (v11) — `:36-48`
- 2026-12-14: Mechlist becomes Fullshift ("changing name again - this time maybe for good - fullshift"; site expected at fullshift.com) — `:158-194`; Blueprint becomes Mechlist (same day) — `:196-280`
- 2026-12-14: "first yes" recommendations: unstated terms never read free; "Agree to meet" with "You haven't committed to a deployment."; shorter posting form; company job preferences separate from offers; hours a week; what counts as done; required proposed approach; "where else the same job is done, and how many"; "what the site is open to next (a conversation, a demonstration, a visit, trying a robot, just exploring)"; new home line — `:282-358`
- 2026-12-10/11: home page How it works switches between sides; Find jobs shows one list of open jobs; "Bench" look — `:409-564`
- 2026-12-09: deployment record and company profiles ("Track record on Blueprint": meetings, visits, deployments agreed, reached "Doing the job", past 90 days, stopped early, success-rule answers after three) — `:593-682`; AI speed-ups never trading accuracy for speed (offer draft and description reading built then reverted for a second merge) — `:684-722`; "AI in the middle, and a door for agents" (agent keys, MCP endpoint designed and parked) — `:724-749`; "only what the core needs first": "i dont want to overbuild/overcomplicate … only exactly what is needed to solve our core problem/niche at first" — `:798-844`
- 2026-12-08: site visit between meeting and final terms; dates and rough budget; final terms and deployment history on the platform, money outside ("i dont want to charge at all yet"); AI agents can search open jobs ("Blueprint is pro-AI-agent … like Shopify, not Amazon"); public pages per job with identity removed — `:846-1009`
- 2026-12-07: eight changes from LinkedIn and Indeed (approved means in; auto-approval for reference-list domains; "the site saw your application"; answer-speed label; booking-link nudge; open-now counts) — `:1011-1095`; business questions after posting — `:1097`
- 2026-12-06: "the focus is AI robots"; reference list of 46 companies; not a rule about who may post or apply — `:1219-1242`
- 2026-12-05: "no rules for outreach" (A/B ways tried side by side) — `:1244-1269`; free for both sides, business model later — `:1271-1302`
- 2026-12-02: remove friction (jobs listed when posted, fewer questions, faster approval) — `:1304-1354`
- Earlier frame (cited in code): sharing is the service (2026-11-12); Fullshift "takes every job" (2026-11-17) — `publicCopy.ts:7-14, 297`

### Inferences
- (inference) No decision in this window addresses hardware scarcity, capacity allocation or a capability jump directly; the 2026-12-08 strategy memo is the only place it is discussed, and it is marked not for now.

### Gaps
- Entries before 2026-12-02 were not read in full.

## 11. Goals and measures the repository defines

### Takeaway
The stated goal is share of robot deployments that start on Fullshift; the measures are counts printed by a read-only ops script, from companies that may see jobs through introductions by furthest outcome state.

### Cited Findings
- Goal: "as large a share as possible of robot deployments start on Fullshift" (owner, 2026-12-06) — `server/utils/goalCounts.ts:2`; earlier "More robot deployments, with fewer steps" (2026-11-28) — `friction-review README:35-36`
- `scripts/ops/outreach-counts.ts` prints, among others: applications and their states; `approved_by_rule`; `companies_that_may_see_jobs`; site jobs (not test) and how many are listed; answers by state; `need_more_details`; introductions with an outcome answer; `billable_events`; `approved_not_yet_in`; jobs/applications by source; `share_to_first_answer`; `introductions_by_furthest_state`; `offers_published` by kind; `real_site_jobs_started` (7 and 30 days); `outcome_answers_by_day` — `scripts/ops/outreach-counts.ts:83-172`
- The review's proposed launch bars (owner sets them) — `friction-review README:50-58`

### Inferences
- (inference) The furthest-state count already measures deployments reaching "Robot doing the job", which matches the strategy memo's suggestion to count deployments rather than introductions; nothing measures robot-hours, capacity or time-to-start.

### Gaps
- No production output of the 2026-12-15 version of the script is recorded.

## 12. Summary lists for the strategist

### Takeaway
The privacy-first, free, agent-friendly, outcome-recording marketplace core fits a fast-capability world. The pilot/visit/one-job/on-paper framing and the capability snapshot assume robots are still limited. Capacity, availability and allocation for scarce hardware are absent.

### Cited Findings
(1) Framing that already fits a fast-capability, scarce-hardware world
- Capability-neutral promise: Fullshift tests nothing, claims nothing about robots, labels all terms as the company's own — `publicCopy.ts:23, 28-31`; `pilotOffers.ts:452, 457`
- Open job kinds and "Any job someone does over and over" — `pilotOffers.ts:140-148`; `publicCopy.ts:298`
- Outcome ladder to "Robot doing the job" plus deployment record, problems and track record — `jobOutcomeStates.ts:15-29`; `owner-decisions.md:593-648`
- Per-robot rates by hour/day/week/month and minimum days (rental-like) — `pilotOffers.ts:230-257`
- Job preferences with "when you can start"; auto-introduce; answer-speed label — `owner-decisions.md:308-313, 1062-1070`; `pilotOffers.ts:294-300`
- Search feed for AI agents and public job pages — `owner-decisions.md:951-1006`
- Video and simulation as pre-visit evidence — `Terms.tsx:52`
- Free for both sides; money outside (strategy memo says keep) — `later-if-robots…md:413-421`
- Name "Fullshift" itself signals "commercially useful, not a demo" — `owner-decisions.md:160-162`

(2) Framing or mechanisms that assume robots are limited, slow or niche
- "Know from the job packet whether a site visit is worth it; the visit confirms." — `publicCopy.ts:57`
- "First stage" in weeks (min 1 week), pilot vocabulary, "Any physical pilot" in Terms — `pilotOffers.ts:205, 530`; `Terms.tsx:56, 86`
- "Describe one repetitive job"; minimum workload "at least 60 times an hour", "at least one shift a day" — `publicCopy.ts:25`; `pilotOffers.ts:167-182`
- "This kind of job today" snapshot dated 2026-12-06, with unloading "none found" — `jobKindToday.ts:45, 81-82`
- First look limited to "picking up and placing one object so far" — `RobotFit.tsx:41, 43`
- "Matched on paper" — `pilotOffers.ts:448`
- 3-day reminder and 14-day end for "Ask to meet" (as described in the memo) — `later-if-robots…md:402-406`
- Outreach and the reference list centred on companies that sell pilots through forms — `ai-robot-deployment-companies.md:46-62`

(3) Simply absent
- Capacity, robots-free dates, crew size, lead time, travel radius on offers (memo option 7 unbuilt) — `later-if-robots…md:374-383`
- Waitlist, queue, priority, allocation or "first to confirm" (memo option 10 unbuilt) — `:400-406`
- Any signal to a site about scarcity (how many companies saw the job is hidden by design) — `SiteAnswer.tsx:421-428`
- Several jobs per site bundled for one robot (memo option 8 unbuilt) — `:385-391`
- Agent write access (apply/post by agent, keys, MCP) — parked — `owner-decisions.md:735-741, 963-964`
- First-week terms agreed at the second press (memo option 4 unbuilt) — `later-if-robots…md:328-341`
- Trust labels such as safety standard, repair speed — partly present as self-statements (insurance, risk assessment, "If a robot stops") — `standsBehind.ts:22-23, 88-91`
- A business model or Fullshift price — `owner-decisions.md:1271-1283`

### Inferences
- (inference) Every item in list (2) is a choice of wording or a default rather than deep architecture; most could be changed by new wording versions or field additions, but recorded statements (Terms, offer and final-terms statements) need owner-approved new versions.
- (inference) The gap that matters most for a "software solved, hardware scarce" world is list (3): Fullshift has demand-side structure (jobs, facts, outcomes) but no supply-side structure for capacity, so it could not yet tell a site who can actually come, or when.

### Gaps
- Nothing in the repository measures real company capacity or the hardware market; that would need outside research.
