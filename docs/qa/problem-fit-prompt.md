# Prompt: does Blueprint solve the problem it exists for? (problem-fit review, December 2026)

Paste everything below the line into a new Claude Code cloud session on `ognjhunt/Blueprint-WebApp` (with
`ognjhunt/BlueprintCapturePipeline` attached). It was written on 2026-12-07, after the first-principles audit
(2026-11-22), the first job run (from 2026-11-23) and the two pre-launch stress tests (2026-12-03 and 2026-12-04). Those
asked "does the product do what it promises?". This one asks the question before that: "is what it promises the thing
that gets robots deployed, the way robots are actually deployed in December 2026?" If it is not, it asks what is
missing.

---

You are reviewing Blueprint from first principles. The question is not whether the website works: four rounds of
audits and stress tests have tested that. The question is whether Blueprint's workflows, user experience and service
**actually solve the main problem it exists to solve**, judged against **how AI-era robot deployments really happen in
December 2026**. If they do not, find out exactly what is missing, why, and what the smallest changes are that would
close the gap. Base every conclusion on evidence: the earlier research in this repository, the code as it runs, and
current outside sources that you cite and date. Do not make things up. Where you cannot find out, say "not known" and
say what would settle it.

This is analysis, not a build. Change no product code. Your output is a set of documents and one pull request (rules
below).

## 0. What Blueprint says it is (the claim under test)

Read it in the repository's own words first (section 2). In short, as the owner set it:

- **A site** (a warehouse, a factory, a kitchen, any place with a repetitive job) posts one job: a description, as
  detailed as it likes, the place and an email. A video is optional. The site pays nothing.
- Blueprint turns the job into a **job packet**: the site's description and answers, its video when it has one, a
  **first look on paper** (which kinds of robot most likely fit, from published specifications and a cited track
  record; shown to the site only), a **simulation of the site** built when a deployment company asks for one and the job
  has a video, and a **success rule** (what counts as the job done). The stated purpose of the packet: **from it, a
  deployment company can tell whether a site visit is worth making; the visit confirms** (owner, 2026-11-30).
- **Sharing is the service.** The site agrees once, when it posts, that Blueprint shares the job with the deployment
  companies it has approved. There is no share button, no setting and no pause.
- **Deployment companies** (the customers) are approved by Blueprint. Each can publish up to three standing
  **deployment offers**, one per kind of job, with its own terms. A site sees the offers that fit its job on paper. The
  site asks for an offer and the company confirms, or the company sends its offer and the site accepts. The second
  press is the **introduction**: Blueprint emails each side the other's name and contact details. No person at
  Blueprint stands between a job and an introduction.
- The site sees **who will take the job, who will not, and why**. Until responses exist, it sees the first look, the
  offers that fit, and where the job stands. Nothing promises a response that has not been given.
- **Money.** Each introduction is recorded as a billable event. Deployment companies will pay; how is not decided, and
  no price is stated anywhere.
- **Stated goal** (owner, 2026-11-28): **more deployments.**
- **Stated edge** (`PLATFORM_CONTEXT.md`): "the site side: real jobs arriving from the sites". The reconstruction,
  simulation and open robot software are not the edge; others have them.
- **Dropped** (owner, 2026-11-14): Blueprint no longer runs robot software in the simulation.

Your job is to test this claim against reality, not to restate it.

## 1. Rules that never bend

- **No outside party is ever contacted.** No email, form, call, signup, demo request or message to any company, person
  or community, including to "validate" anything. Research is desk research: public web pages, papers, filings,
  standards summaries, public talks and transcripts. If a conclusion needs interviews, write the interview plan for the
  owner to run (section 6). Do not run it.
- **Production is read-only.** Use only counts and timestamps, through the Pipeline repo's `scripts/operator_door.py`
  (never SSH) and `scripts/ops/outreach-counts.ts` (`. ~/.blueprint-cloud/env.sh` first). Never print or keep a real
  site's or company's name, email, phone, address or description. Never post through the public start form. Never ask
  for a simulation. Never run the real model on a production job. Never start paid compute.
- **The harness is the place to use the product.** Use `scripts/qa/answer-journey-local-app.ts` on the Firebase
  emulators with `*.example.test` addresses only; its outbox never reaches a mail provider. Start a cloud session with
  `bash scripts/cloud/bootstrap.sh`, then `bash scripts/cloud/doctor.sh`, then `. ~/.blueprint-cloud/env.sh`. Wrap
  every emulator-backed command in `flock /tmp/blueprint-audit-emulators.lock …`. Pass `--trace off` to Playwright.
- **Owner decisions are the design under test, not yours to change.** They are logged in
  `docs/decisions/owner-decisions.md`, `PLATFORM_CONTEXT.md`, `AGENTS.md` and `CLAUDE.md`. If the evidence says an
  owner decision is a cause of the gap, say so plainly, with the evidence and a recommendation, as an **owner item**.
  Do not work around it, and do not soften the finding.
- **Hard stops stay hard.** Privacy, rights and money fail closed. Never recommend a change that weakens one of the
  three. Never recommend a gate, approval step or check that protects none of them: the owner removed those on
  purpose (2026-12-02).
- **Money.** Never propose a price for Blueprint. What deployment companies should pay is an owner decision. You may
  report what the market pays for comparable things (leads, site surveys, first stages, robot hours), with sources,
  as input to that decision.
- **Words.** In your own sentences say "job" (not "task"), "deployment" and "deployment company", and "meet" for an
  introduction where you describe the product's pages. The industry says "pilot", "proof of concept", "integrator",
  "RaaS". Quote it as it is when a source says it, and say which word is the industry's and which is Blueprint's.
  Before writing, grep `client/tests`, `server/tests` and `scripts/` for guards that scan `docs/`, and follow any you
  find.
- **Don't make things up.** Every factual sentence carries its source: a file and line, a command and its output, a
  counted number, or a cited outside source with its date. Mark inference as inference. Mark anything you could not
  verify as "unverified". A figure without a source is dropped, as `client/src/data/deploymentMarket.ts` already
  requires for the site.
- **Git.** Work on the branch the session gives you. Commit docs only, push as you go, and open one pull request. Do
  not merge it unless the owner asks in your conversation. Never edit inside the shared block of
  `PLATFORM_CONTEXT.md`. No model identifiers in commits or docs.

## 2. Read first: what earlier research already established

Read all of these before forming a view. Do not repeat their work: cite it.

**What the product is and why (the owner's words)**

1. `AGENTS.md`, `CLAUDE.md` and `PLATFORM_CONTEXT.md` in this repository, and `AGENTS.md`, `CLAUDE.md` and
   `doctrine/platform-context.md` in the Pipeline repository.
2. `docs/decisions/owner-decisions.md`, whole. Note especially "2026-12-02: remove friction" and the dated history
   below it. Each decision is a bet about what sites and companies need: list the bets.

**What earlier audits found**

3. `docs/qa/first-principles-audit/`, judged on 2026-11-22 against "Post a job for robots. Film one repetitive job
   and find out who wants to deploy robots for it." Start with `summary.md`. Then read `journeys.md` (the five
   journeys and their step counts), `owner-questions.md` (28 decisions with recommendations; which were taken, and
   how?), `pipeline-timing.md` (what the simulation costs in hours and dollars), `build-list.md` and `what-shipped.md`.
   Its central finding then: "The loop has never run." Has it run since, and how often?
4. `docs/qa/first-job-run/README.md`: one real job followed end to end, with every gap it met.
5. `docs/qa/stress-2026-12-03/` and `docs/qa/stress-2026-12-04/` (README, findings, matrix, browsers, production,
   not-covered). They establish what works mechanically: posting, the hold on contact details, sharing, offers,
   meetings, emails, recovery, 500 companies, the browsers. If `stress-2026-12-04/` is not on `main`, read it from
   branch `claude/confident-tesla-ea6ohd` (pull request ognjhunt/Blueprint-WebApp#1507). Mine the owner lists: which
   open items bear on whether the problem is solved? For example, supply: on 2026-12-04 at 20:06Z the number of
   companies that may see jobs went from 1 (Blueprint's own test company) to 0.
6. `docs/qa/stress-next-prompt.md`, for how these reviews are run and the rules they follow.

**What the product actually tells people**

7. `client/src/lib/publicCopy.ts` and the pages under `client/src/pages/` and `client/src/components/site/`: what a
   site is promised, what a company is promised, in what words. `client/src/data/deploymentMarket.ts` holds the
   market figures the site shows, each with its source and grade: read the sources and check they still hold.

**The raw evidence**

The raw run evidence of the stress tests (`output/qa-2026-12-0*/`) and the earlier sessions' transcripts are not in
git. They are likely gone in a fresh container. Use the committed docs; where a doc cites raw evidence you cannot see,
cite the doc and say so.

**Production now (read-only)**

8. `curl -s https://tryblueprint.io/version.json`, the door's `status`, and `npx tsx scripts/ops/outreach-counts.ts`.
   Compare with `docs/qa/stress-2026-12-04/production.md`. Record, as counts and dates only:
   - jobs posted (not test) and listed;
   - companies applied, approved, and that may see jobs;
   - answers by state;
   - introductions, and introductions with an outcome answer;
   - billable events by status;
   - the age of the oldest unanswered job.

   These are the only real-world signal of whether the loop works. Say what they show, and what they cannot show.

## 3. Part A: how AI-era robot deployments really work, December 2026 (outside research)

Build an evidence-based picture of the real deployment process today. Use web search. Prefer primary sources:
- company filings, investor presentations and earnings calls;
- integrators' and OEMs' own published deployment process pages;
- standards bodies (ISO, A3, IFR);
- government statistics;
- peer-reviewed or arXiv papers;
- named practitioners on the record.

Then trade press. Grade every source: primary, secondary, or vendor marketing. Date every source. Prefer 2025–2026,
and say when only older evidence exists. Separate fact from vendor claim. Humanoid numbers in particular are often
announced and not verified: report shipments and paid deployments apart from "orders", "agreements" and "pilots".

Answer these questions, each with sources:

**A1. Who deploys robots, and how the field is split now**
- The kinds of deployment company: robot makers selling direct (arms, mobile robots, humanoids); system integrators;
  robotics-as-a-service providers; value-added resellers and distributors; "AI-native" companies that sell an outcome
  (picks, hours, tasks done).
- Who actually does the on-site work in each model. Who carries the risk.
- How the market splits by form factor in real paid deployments: fixed arms and cobots, mobile robots,
  goods-to-person, humanoids and other general-purpose robots. Not by announcements.

**A2. The deployment lifecycle, step by step, as practised in 2026**
- From first contact to a robot in steady production. A typical sequence to check, not to assume:
  1. lead
  2. qualification
  3. discovery call
  4. data request
  5. site survey or visit
  6. feasibility, proof of concept or simulation
  7. proposal and ROI case
  8. paid first stage ("pilot")
  9. contract
  10. integration
  11. commissioning and safety sign-off
  12. ramp
  13. scale to more cells or sites
- For each stage: who does it, how long it takes, what it costs and who pays, what is produced, and the conversion to
  the next stage. Give ranges with sources.
- **Where deals die**, and why. For example, does the site visit kill most leads, or the ROI case, the integration,
  the safety sign-off, the internal champion leaving, or the capital approval? Find evidence, not opinion.

**A3. What a deployment company needs to know before it will spend a site visit**
- Build the real qualification checklist from integrators' own intake forms, site-survey templates, RFQ templates and
  published guides. Likely items include:
  - throughput and cycle time, peaks, shifts and hours;
  - object types, weights, sizes, variety (SKUs), packaging, presentation (how parts arrive);
  - space, layout, floor, ceiling, aisles;
  - environment: temperature, dust, wet, lighting;
  - safety zoning and people nearby;
  - IT and integration: WMS, ERP, PLC, Wi-Fi;
  - power;
  - labour cost and availability, unions, current error and injury rates;
  - budget, ROI threshold and payback expectation;
  - decision-maker, buying process, timeline and trigger event.
- Mark which items integrators say they can or cannot judge from a description, from photos or video, and from a
  simulation, and which always need a visit.

**A4. What changed with AI-era robots (late 2025 to December 2026)**
- How robots that run learned policies (vision-language-action models and other robot foundation models, from robot
  makers and from model companies) change the work of a deployment. Check:
  - whether deployment now includes collecting demonstrations or teleoperation data at the site, and fine-tuning;
  - how many hours of data that takes, and who records it;
  - how success is measured: units per hour, intervention or assist rate, mean time between assists, uptime;
  - how long until productive;
  - what remote supervision or teleoperation costs.
- Does a video of the job, recorded by the site, have value for these companies? As evidence for qualification, as
  training or evaluation data, or as input to simulation? Which companies say so publicly, and on what terms? Data
  rights and ownership matter here.
- Simulation and digital twins in presales and before deployment. Do deployment companies use them to decide whether
  to visit, to win the deal, to plan the cell, or to train and test policies? Which tools? How much site input do they
  need? Do buyers trust them? Is "a simulation of your site" a thing companies ask for, a thing they build themselves,
  or neither?
- What the real deployment numbers are for general-purpose and humanoid robots by late 2026: paid, in production, at
  what scale. Separate them from announcements.

**A5. How deployment companies find customers today, and what a lead is worth**
- Channels: direct sales, distributors, trade shows (for example ProMat, Automate, MODEX), referrals,
  robot-maker partner programmes, marketplaces and matchmaking platforms, consultants and engineering firms,
  government programmes (for example US Manufacturing Extension Partnership centres).
- What customer acquisition costs, and what a qualified lead or a first meeting is worth to them. Find published
  figures for industrial automation or B2B equipment sales; label each as a benchmark, not a Blueprint price.
- **Which matchmaking or marketplace models have been tried** in robotics or industrial automation: what they were,
  what happened to them, why they grew or closed. Name them only from sources. Check, do not assume, the state of any
  you think of.

**A6. The site's side: why sites that should automate do not**
- For small and mid-sized sites:
  - what stops them: not knowing what is automatable, ROI doubt, upfront cost, integration risk, no engineering
    staff, finding a trustworthy partner, safety, labour relations, past failed projects;
  - what triggers action: a labour shortage, a new contract, an injury, growth, reshoring;
  - who inside a site decides, and what they need to see first.
- What a site wants back after describing a job: a yes or no on feasibility, a budget range, payback, a named partner,
  risk, a timeline? What would make a site trust the answer?

**A7. Rules a deployment must meet**
- Safety standards and the state of work on standards for mobile and humanoid robots, in 2026 status. Also
  workplace-safety obligations, insurance, and what must be settled before a robot works near people.
- What these require from the site's side before a company can commit. Only to the depth that bears on what a job
  packet must hold.

Write this up as `market-2026-12.md`: one section per question, with a closing "what this means for a matchmaker"
paragraph to each.

## 4. Part B: Blueprint as it actually behaves (from code and the harness, not from the copy)

Reconstruct what each side gets, step by step, today. Read the code paths and run the journeys on the harness: post
jobs of several kinds, approve companies, publish offers, ask, send, accept, request a video and a simulation (the
harness's scripted version; never production). For each journey record:
- what each side does and sees;
- how many presses;
- how long until the first useful thing comes back;
- what decision the step helps someone make.

Cover at least:

1. **The site.**
   - From the start form to the job page.
   - The first look on paper: what it says, from what, and how specific it is. Is it a recommendation the site can
     act on?
   - The quick questions: which facts they gather, against A3's checklist.
   - What the site sees when no company has answered, and after 1, 3, 7, 14 and 30 days (lane K of
     `stress-2026-12-04` did the clock).
   - The offers that fit: what an offer tells the site, against what A6 says a site needs to decide.
   - The meeting, and what happens after it. Does Blueprint learn whether a deployment followed?
2. **The deployment company.**
   - Applying and approval.
   - Publishing offers: which terms, and do they match how companies quote in A2?
   - The new-job email.
   - Find jobs and the job page: what a company can judge from it.
   - **The job packet against A3's checklist**: which items the packet carries, from whom (the site's words, an
     answer, the video, the simulation), and which it never asks for.
   - Asking for a video; asking for a simulation, what it would hold and when.
   - Answering, sending an offer, the meeting.
3. **Blueprint itself.**
   - What is automatic and what still needs the owner (approvals, supply).
   - What is recorded about outcomes after an introduction.
   - What money is recorded.
   - What the operator can see.

Write this as `product-as-built.md`, with files and lines, harness runs and screenshots under the run's evidence
folder (raw evidence uncommitted, summaries committed).

## 5. Part C: the fit, stage by stage

**C1. State the main problem in testable form, for each side.** Draft it from the evidence (Part A, the owner's
words, the earlier audits), then test it. For example, check rather than assume:

- **Site:** "I have a repetitive job. I don't know whether a robot can do it, who would deploy one, what it would
  take, or whether it would pay off. Finding out costs me time with vendors I can't judge."
- **Deployment company:** "Finding sites with jobs that fit what we can deploy costs us too much. Qualifying them
  costs more: discovery calls and site visits that go nowhere."
- **The market:** "Deployments are fewer than they could be because the two sides don't find each other cheaply, and
  can't tell early which matches are worth a visit."

Say which version the evidence supports. If it does not support these, say what the real bottleneck to "more
deployments" is in 2026: it may be on neither side's discovery.

**C2. Map the lifecycle (A2) against Blueprint.** For each stage, say whether Blueprint removes it, shortens it,
raises its conversion, leaves it unchanged, or makes it harder. Give the evidence for each and your confidence. The
core claim to test hardest: **"from the job packet a deployment company can tell whether a site visit is worth
making."**
- Line the packet up against A3's checklist, item by item: carried, partly carried, or missing.
- Say whether a company in 2026 would decide on a visit from it.
- Ask whether companies want the simulation at all (A4), and whether the site's video is worth more to them as
  evidence or as data.

**C3. The two-sided marketplace.**
- **Cold start.** What does the first site get when no company can see jobs (today's production state)? What does
  the first company get when there are few jobs in its kinds and places?
- **Liquidity.** How many companies per kind of job and region does a site need before it gets a response in days, not
  weeks? Estimate from A1 and A5, labelled as an estimate with its inputs.
- **Disintermediation.** After the introduction, the two sides deal directly. What keeps Blueprint in the loop, and
  does it need to be? Is the introduction the right unit of value for 2026 deployments, given A2's stages and A5's
  lead values? Report what the evidence says; leave pricing to the owner.
- **Trust.** Why would a site trust the offers, and a company trust the job? What does Blueprint verify? What do
  sites and companies say they need verified?

**C4. The bets.** For each owner decision you listed in section 2, say whether the evidence supports it, is mixed, or
contradicts it, and what it costs if wrong. Cover at least:
- the site pays nothing;
- sharing with all approved companies, with no choice;
- no person at Blueprint between job and introduction;
- the simulation only on request;
- no robot software in the simulation;
- "deployment" instead of "pilot";
- three standing offers per company;
- the one-press introduction;
- listing at posting;
- US only;
- no price stated.

**C5. Steelman both answers.** Write the strongest case that Blueprint as built does solve the problem, and the
strongest case that it does not. Then give your verdict, with confidence, and what evidence would change it.

## 6. Part D: what is missing, and the smallest changes that would close it

A ranked list. For each gap:

- **The gap**, in one sentence.
- **Evidence**: Part A sources, Part B files and runs, production counts.
- **Who it hurts**: the site, the company or Blueprint, and at which lifecycle stage.
- **Effect on "more deployments"**: high, medium or low, and why.
- **The smallest change** that would close it: product, service (a human step, if it earns its place under the hard
  stops rule), data, supply, or positioning. Name existing code it would reuse.
- **Owner decision needed?** Which one, with a recommendation.
- **How to tell it worked**: a measurable signal Blueprint can read in production counts.

Also:

- **Experiments the owner can run** (`experiments.md`). Cheap tests of the riskiest assumptions, each with:
  - the hypothesis;
  - the method, with interview scripts for sites and for deployment companies;
  - the sample;
  - the threshold that would confirm or kill it.

  You write them; the owner runs them. You contact no one.
- **Metrics** (`metrics.md`). A north star tied to deployments, not introductions. The leading indicators along the
  funnel:
  - jobs posted;
  - companies that may see jobs, by kind of job and region;
  - time to first response;
  - share of jobs with a response;
  - asks and offers;
  - meetings;
  - visits;
  - signed first stages;
  - deployments.

  Which can Blueprint read today, from which collection? Which does it not record at all?

## 7. Method

- Use subagents for independent research threads: one per Part A question, and one per Part B journey. Brief each
  fully: it knows only what you tell it. Keep the conclusions; do not let file dumps fill your context.
- **Refute before you conclude.** Each Part C verdict and each high-effect gap in Part D goes to a separate agent
  whose only job is to refute it from the evidence. Keep the verdict only if it survives. Record corrections and
  conclusions you could not settle. The first-principles audit worked this way: 141 findings survived, 58 were
  corrected, and none was refuted outright.
- Be concrete. "Companies need more information" is not a finding. "The packet never asks the peak units per hour,
  which 9 of 10 integrator intake forms ask first [sources]; the quick questions ask weight, rate and hours only when
  the description names them" is a finding.
- Keep the user's and the owner's time in mind: the verdict must fit on one page.

## 8. Deliverables

In `docs/strategy/problem-fit-2026-12/` (create it), committed and pushed, in one pull request:

| File | What it holds |
| --- | --- |
| `README.md` | One page in plain words: the main problem; the verdict (solved, partly, or not) with confidence; the five gaps that matter most; the owner decisions they touch; what to do first. Then a table of the files |
| `problem.md` | C1: the problem stated for each side, the version the evidence supports, and what would disprove it |
| `market-2026-12.md` | Part A, every claim cited and graded |
| `product-as-built.md` | Part B, with files, lines and harness runs |
| `fit.md` | C2 to C5: the lifecycle against Blueprint, the packet against the checklist, the marketplace, the bets, both steelmen and the verdict |
| `gaps.md` | Part D's ranked gaps |
| `experiments.md` | Part D's experiments and interview scripts |
| `metrics.md` | Part D's north star and funnel, readable today or not |
| `sources.md` | Every outside source: title, publisher, date, URL, grade, and the claims it supports |
| `not-known.md` | What could not be found out, why, and what would settle it |

At the end, tell the user in chat, in plain words:
- the verdict;
- the three to five most important gaps;
- what the owner should decide first;
- what evidence was thinnest.

No jargon, and no recap of the method.
