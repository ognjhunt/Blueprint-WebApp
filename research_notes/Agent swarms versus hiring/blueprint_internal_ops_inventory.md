# Blueprint internal operations inventory (from the two code repos)

Scope and method. Read-only pass over `/home/user/Blueprint-WebApp` (WebApp, "W") and `/home/user/BlueprintCapturePipeline` (Pipeline, "P"), 2026-12-08. Sources are repo file paths (line numbers where useful), not URLs. Both clones are shallow: WebApp history starts 2026-11-25 and holds 513 commits, so the old org registry itself is NOT retrievable here. The outreach playbook was retrievable from git (`git show ac40f7a:docs/runbooks/outreach-playbook.md`, 1,034 lines). Nothing was edited, committed or sent. Personal emails, phone numbers and private site or customer names are left out. Reference-list companies are public companies and are named only where the repo names them as reference examples.

Conventions. "Owner" = the founder; every repo document uses "owner" and sometimes "founder/CEO" for the same single decision-maker. Dated "(owner, YYYY-MM-DD)" tags are the repos' own.

---

## 1. Operating functions: what exists, what is automated, what needs a person, current state

### Takeaway
Blueprint's live operation is almost entirely code: intake, name-screening, job brief, listing, company-approval rule, emails, reminders, introductions, outcome questions, monitoring and spend caps run without a person. A person (the single founder/owner) is still the actor for: approving non-reference-list companies, every outbound outreach decision and send, legal wording, money limits, account-deletion completion, host-level root steps, and incident customer comms. Supply (outside approved companies that can see jobs) and demand (listed real jobs) were both 0 at the last reading (2026-12-07), so the loop had not yet run with outside parties.

### Cited Findings

Function-by-function inventory. "State" uses: live (in production per repo), in build, retired, unknown.

**A. Supply acquisition (deployment companies)**
- What exists: reference list of 46 AI-robot deployment companies in five groups (A 13, B 4, C 12, D 9, E 8; 34 confirmed on their own site), each "checked on its own website on 2026-12-06", none has agreed to anything (`W docs/reference/ai-robot-deployment-companies.md:1-45`). Note the decisions log says "13 group A, 3 group B and 12 group C" on 2026-12-07 (`W docs/decisions/owner-decisions.md`, 2026-12-07 sample-jobs entry), while the list file shows 4 in group B (Asylon row dated 2026-12-03); minor internal inconsistency. Older research records: `robotTeams` collection, 114 records (107 prospect, 7 self-registered), "mostly traditional automation" and stale (107 last updated in October) (`W docs/decisions/owner-decisions.md` 2026-12-06 entry; old playbook section 2). Seed file `server/data/robotTeamSeed.ts` (11 entries).
- Public pages: `/companies` list for companies publishing an offer (`companyProfiles.ts`), "Open now" demand counts on /jobs (`server/utils/openNowDemand.ts`), six sample real deployments on Find jobs (`client/src/lib/publicCopy.ts`, `SAMPLE_JOBS`; researched by agents "researchers went through the 13 group A, 3 group B and 12 group C companies", decisions 2026-12-07).
- Automated: none of the contacting. Outreach to a company Blueprint has not approved "is outreach and needs the owner's word first" (`W AGENTS.md` "The Only Hard Stops", last paragraph; same sentence in `P AGENTS.md`).
- State: in build/early. Outreach log: 0 companies contacted as of 2026-12-07 (`W docs/strategy/friction-review-2026-12/README.md:265`, 501).

**B. Demand acquisition (sites)**
- What exists: public start form (describe job, place, email), "Post my job" (agreement recorded with statement version), US-only listing, remembered email (`client/src/lib/rememberedJobEmail.ts`), a link that carries a job: `/contact/site-operator?job=<words>` with optional `ref` to tag the message (`client/src/lib/jobLink.ts`, owner 2026-12-05), arrival-source tracking (`client/src/lib/arrivalSource.ts`, `ref`, utm, referrer, kept since 2026-12-06), `site_jobs_by_source` count (`scripts/ops/outreach-counts.ts`).
- No current site acquisition channel is recorded: the old playbook said "Where sites come from is unknown: no current channel exists". Fallback in doctrine: offer the job intake to deployment companies for their own leads (`W PLATFORM_CONTEXT.md` shared block, "If sites are hard to reach...").
- Automated: none of the finding or contacting. Older private "daily research" for site leads (Pipeline `tools/daily_research/`, Perplexity Search + a hosted OpenAI agent, designed to retain "all defensible new commercial site/task opportunities") exists as code but "stays disabled until the existing recurring source and scheduling authority are explicitly adopted" (`P tools/daily_research/README.md:1-30`); last run recorded 2026-10-12 (old playbook section 3). Its paid allowance ($10/run to 2027-01-03) was noted as a money item.
- State: no outreach sent; 63 real site jobs exist, 0 listed (see section 5).

**C. Outreach (companies and sites)**
- What exists: outreach log on research records (`server/utils/robotTeamOutreach.ts`, admin page `/admin/outreach`, routes in `server/routes/admin-robot-teams.ts`): contacted date, channel, message version, go-ahead date, answer, next step, "do not contact" (permanent once set; justified by CAN-SPAM). Read-only counts script `scripts/ops/outreach-counts.ts` (get/count/select only). Current live playbook is "the Playbook tab of the private CRM sheet" which is NOT in the repos (`W docs/decisions/owner-decisions.md` 2026-12-05 entry; header of `outreach-counts.ts`).
- Automated: logging and counts only. Sending is by a person: the old playbook said "Until the owner says otherwise, the owner sends" and "the owner calls the same people on the day their email goes" (2026-12-05 entry). Founder-style outreach uses a separate founder mailbox path (`W docs/runbooks/account-notice-email.md:6-8`, "Personal founder outreach retains its existing ... path").
- Owner position: no rules for outreach; try several ways side by side (message with a job in mind, one with none, short, call first) (`W docs/decisions/owner-decisions.md` 2026-12-05 later; `W CLAUDE.md`).
- State: in build; nothing sent.

**D. Job packet creation**
- What exists: WebApp intake plus Pipeline "packet factory". Described job path: name-check model pass (`describedJobModelScreening`), one job-brief model call (`jobBrief.ts`), summary line plus second-pass review (`jobSummaryLine.ts`, `jobSummaryReview.ts`), code checks on facts read from the description (`descriptionFacts.ts`), first look on paper (site-only), private research of the site's company home page (`siteCompanyResearch.ts`, staff-only). Video path (optional): sound-free clip, and, only when a company asks and a video exists, a simulation of the site (Pipeline: World Labs reconstruction, Gemini, Meta SAM, Vast GPU, etc.).
- Automated: yes, end to end, under a $40 cap per job and a monthly account limit (`W AGENTS.md` "Spending"; `P AGENTS.md` "Spend limits": account $300/month, $400 for 2026-11 only; Google Cloud $100/month; GPU fleet guard). Jobs retry by themselves (`job_retry_policy`).
- Person: owner changes spend limits and legal wording; owner-only host root steps (see I).
- State: live. Early robot-software trial dropped (owner, 2026-11-14), the packet has no trial section; RunPod retired 2026-11-05.

**E. Vetting and approving companies**
- What exists: published rule checked by code, `server/utils/companyCheck.ts`: approved at once if the work email is tied to the website and a model reading the site's page shows it deploys robots (plain code checks tie, quote and daily caps), or, since 2026-12-07, if both email and website are at a domain of a reference-list group A/B/C company (27 domains in `server/data/aiRobotDeploymentDomains.json`, tie `reference_list`, no page read, no model). Everything else goes to the owner, "one press" via approvals page `/admin/robot-team-access` or Approve/Decline links in an owner email, reminded each working day, at most ten times (`W AGENTS.md` "The deployment company"; `W docs/runbooks/resend-email.md` ops-alert section).
- Why the reference-list shortcut was added: "the page-reading rule had approved none of the first 4 applications ... three were never checked and one was a model 'no' (`not_a_robot_company`)" (`W docs/decisions/owner-decisions.md` 2026-12-07 "Approve more on arrival").
- Production record (2026-12-07): 4 applications, all decided by a person (approved 2026-11-25, 2026-11-30 x2, declined 2026-12-04), 0 by the automatic rule; 2 approved companies had not come in (`approved_not_yet_in` 2) (`W docs/strategy/friction-review-2026-12/README.md:249-262`). The first four applications included Blueprint's own internal test applications (old playbook gate row S3).
- Automated: yes for the rule, the receipt and status page (`applicationReceipt.ts`), the sign-up/approval email, the "Email me a new link" renewal (no owner press). Person: owner decides every non-matching application.
- State: live; built 2026-11-23 to 2026-12-07; "approved means in" one-screen sign-up built 2026-12-07 (`RobotTeamSignUpFlow.tsx`).

**F. Introductions**
- What exists: two agreements (site's press, company's Apply or its standing "Agree to meet as soon as a site asks"); whoever presses second triggers `requestIntroduction`, which emails each side the other's name and contact details; one record per introduction (`billableEvents.ts`, no price on any); reminders at 3 days and expiry at 14; outcome questions at 14, 45 and 90 days (`jobOutcomes.ts`); site-proof by emailed link or 6-digit code before sharing contact details (`siteProof.ts`, `posterEmailCode.ts`). "No person at Blueprint stands between a site's job and an introduction" (`W AGENTS.md`, `W PLATFORM_CONTEXT.md`).
- Automated: fully. Person: only the site and the company.
- State: live; real-job introductions: 1 with furthest state "no answer"; 4 more on internal test jobs (friction review, 2026-12-07).

**G. Support**
- What exists: `hello@` and `support@` addresses on the company domain that route to an existing Google mailbox read by a person ("Human replies to hello@ and support@ stay on the existing Google mailbox route", `W docs/runbooks/resend-email.md:3-5`; `W docs/runbooks/account-notice-email.md`). A Gmail "human reply watcher" and blocker-thread commands exist as Paperclip-era code (`npm run human-replies:poll`, command-safety matrix); `humanBlockerThreads`/`humanReplyEvents` Firestore collections are "Paperclip-era leftovers" with no code reference found (`W docs/qa/first-principles-audit/inventory.md:874`, in git history at 7f37471). Site-facing help is self-service: status link, one-press actions, receipts, "Email me a code".
- Automated: transactional email only. Person: replies to the shared mailbox; no support runbook, SLA or ticketing was found in either repo.
- State: manual and thin (inference; see Gaps).

**H. Privacy and rights handling**
- Hard-stop items: consent and withdrawal; withdrawal removes a job from every company's view at once; website copy deleted by the WebApp worker (`websiteCaptureWithdrawal`/`Deletion` workers); host-side deletion in Pipeline (PR #3774 merged 2026-12-05, "a withdrawal has not been run end to end through the host since", friction review table at `:476-485`). Account deletion: Settings request, admin queue, "Start privacy review" only; "No endpoint automatically deletes accounts ... or marks erasure complete" (`W docs/runbooks/account-data-deletion.md`). Alerts to the owner at 25 and 30 days (`accountDeletionAgeAlerts.ts`).
- Automated: withdrawal notice and its alerting, 25/30-day alerts, field encryption of contact details, name-screening. Person: completing an account deletion (manual delete of user doc and auth user), reading the overdue alert. The one recorded deletion request was 48 days open on 2026-12-07 (past the 30-day promise; alert delivered; stress test: "nothing acted on it") (`W docs/qa/stress-2026-12-03/README.md:60-63`; friction review `:263`).
- Counsel: Terms, Privacy and refund policy are drafts "for founder and counsel review; not adopted or effective" (2026-10-19) (`W docs/legal/*-draft-2026-10-19.md`); retention/recording packet requests counsel and founder approval (`W docs/launch-readiness/2026-10-16-retention-and-recording-counsel-review.md` (git history: 7f37471)); Pipeline notes Terms/Privacy text "Counsel has not reviewed it (G-01)" (`P docs/launch-readiness/2026-11-beta-launch-tracker.md`, owner-step item 4). Provider credential rotation checklist "Only the founder can close this" (`W docs/launch-readiness/blockers/2026-07-20-provider-credential-rotation.md` (git history: 7f37471), still open as of 2026-10-13).
- State: code live; several founder/counsel actions open.

**I. Monitoring and incidents**
- Automated (WebApp): beta ops monitor in the web process every 5 min with leader lease (intake-notice sweep, outbox failures/backlog, worker heartbeat, readiness, withdrawal-notice, account-deletion age); crash and 5xx-spike alerts to Slack and email; Resend quota alert; `/health`, `/health/ready`, `/health/worker`, `/health/outbox`; external uptime probe as a Render cron every 10 min plus GitHub Actions backstop (`W docs/runbooks/beta-monitoring.md`, `W render.yaml`, `W .github/workflows/uptime.yml`); CI-gated deploy that rolls back if `/health/ready` is not 200; rollback helper `npm run deploy:rollback` (`W docs/beta-ops-incident-runbook-2026-07-08.md` (git history: 7f37471)).
- Automated (Pipeline): capacity controller every 10 min with stall checks, spend guard (provider-zero), state backup timer, door hold on deploys; runbook sections 1 to 9 (`P docs/runbooks/beta-operations.md`). Host is a DigitalOcean droplet; operator door gives cloud sessions access, no SSH (`P docs/OPERATOR_DOOR.md`; `W docs/runbooks/cloud-scene-runs.md`). Deploys batched daily in a 15:00 UTC window (decision D-08, delegated by owner).
- Person: incident commander = "the founder until a named incident commander is assigned" (`W docs/beta-ops-incident-runbook-2026-07-08.md:3-6` (git history: 7f37471)); Pipeline on-call and ops-lead role names are "TBD - owner to name (tracker D-24)" (`P docs/runbooks/beta-ops-incident-response.md:24-27`); customer-visible incident messages need founder/CEO or delegate approval; founder must click Render settings (instance type, health-check path, notifications) ("What the founder must click", `W docs/runbooks/beta-monitoring.md`); host root steps (key deletions, backup bucket, reaper, Terraform) only the owner can do (`P tracker`, owner-step list). Unverified in repo: that the Slack webhook and `CONTACT_TO` inbox are set and watched (old playbook gate rows S5, S8).
- State: live and extensive; gaps are named people and some founder-only host steps. Retired lanes: old control-plane timer, capture dispatcher, GPU warm pool, early-trial timer, RunPod; spend-guard failure from a retired RunPod key was fixed 2026-12-02 (`P docs/launch-readiness/2026-11-beta-launch-tracker.md:409-420`). As of 2026-12-07 the guard unit was failing again with `gcp_spend_unverifiable` and `account_spend_reconciliation_outside_tolerance` warnings (friction review `:266`).

**J. Engineering**
- What exists: both repos, CI (check, build, vitest, e2e, rules), CI-gated Render deploy, Playwright specs including stress and friction walks; AI coding agents named in the guides ("human or agent (Claude, Codex, Hermes)", `W AGENTS.md:3`); cloud sessions bootstrap via `scripts/cloud/bootstrap.sh` and `doctor.sh`; stress tests, friction review, first-principles audit (141 findings) and simplification audits were produced by agent sessions (`W docs/qa/first-principles-audit/`, in git history at 7f37471; `P docs/audits/`). Owner instruction on models: the most capable model plans and analyses only; the next model down does the working and driving (`W CLAUDE.md`).
- Scale at the 2026-11-11 audit: Pipeline 2,505 modules / 1.31 M lines (plus 1.06 M lines of tests); WebApp server 205.6k lines; WebApp `ops/paperclip` about 172k lines, 94 npm scripts of which 47 for agents and automation, a worker with 21 automation lanes (`P docs/audits/2026-11-11-first-principles-audit.md:255-264`). Today the WebApp worker starts about 7 lanes (`W server/worker.ts:27-45`) and `ops/paperclip` and `scripts/paperclip` are gone from the tree.
- Person: owner approves new primary services ("Don't add a new primary service without the owner's OK"), root host steps, spend, wording. Stack: Firebase, Firestore, Render, Redis, Resend, Notion and Paperclip (`W AGENTS.md` "Stack"); Paperclip now names the control-plane host (`paperclip.tryblueprint.io`, `paperclip-prod-01`) not an agent org (see section 2).
- State: live; heavy agent-driven development.

**K. Legal and terms**
- Owner alone changes "the wording of anything a site or company agrees to"; each press records the statement version shown; pinned tests per version (`W AGENTS.md` "Statements and wording"; `client/tests/legalPages.pinned.test.ts`, `recordedStatements.guard.test.ts`). Terms/Privacy versions in force and archived pages are code; draft replacement texts and counsel packets are in `W docs/legal/` and `W docs/launch-readiness/`. Entity named in the Terms draft is Blueprint Robotics, Inc. (Texas).
- CAN-SPAM risk for outbound email noted in the old playbook (risk 17: "The law makes no exception for business-to-business email"; physical address, opt-out honoured within 10 business days; a summary, "not legal advice"). Legacy fee sentence and banned words in live Terms flagged as owner items (old playbook decisions 10 and 11).
- Person: founder and counsel. State: live pages; counsel review not recorded.

**L. Analytics and measurement**
- What exists: `scripts/ops/outreach-counts.ts` (applications, approvals, `companies_that_may_see_jobs`, jobs listed, answers, `share_to_first_answer`, `introductions_by_furthest_state`, outcome answers, sources, outbox, deletion alerts); owner goal counts `server/utils/goalCounts.ts` ("as large a share as possible of robot deployments start on Blueprint", `:2`); `/admin/jobs` owner totals line (`ownerTotals.ts`); outcome questions at 14/45/90 days as "the only reading of the goal"; company answer-speed label from 90-day records (`companyAnswerSpeed.ts`). Growth events and PostHog/GA4 are Paperclip-era leftovers: `growth_events` "writer only" (first-principles finding O-13).
- Automated: counts only when someone runs the script (read-only, in a cloud session with Firebase credentials; session without credentials exits 2). Person: reads and interprets; thresholds for "launch" are "this review's proposal; the owner sets them" (`friction review :46-48`).
- State: live, manual reading.

**M. Email and platform plumbing (cross-cutting)**
- Resend transactional email from the company domain, signed webhook ledger, outbox pump with retry and idempotency keys, free plan (100/day, 3,000/month "at the time of writing; confirm") (`W docs/runbooks/resend-email.md`). Daily intake email cap of 40 first emails to unproven addresses (stress test finding S-10, owner list 3). Slack ops webhook, optional Twilio text alerts (dark unless configured). Notion is in the stack as workspace/review surface, no code syncing found beyond config references (`server/config/env.ts`, `server/AGENTS.md`); "Notion, repo/Paperclip as execution truth" in the safety matrix.

### Inferences
- Everything that touches an outside human first (outreach, support replies, approvals beyond the reference-list rule, incident messages, legal text, spend limits, deletion completion) funnels to one person. The code removed Blueprint staff from the transaction path (site to company to introduction) but not from supply creation, demand creation, or privacy completion.
- Because the transaction path needs no person, the marginal operating cost per job is mostly model/GPU spend (capped at $40) plus founder attention on exceptions. Reach (getting both sides in) is the bottleneck the repos themselves name: "The problem is not the steps. The other side is not there" (`friction review :464-466`).

### Gaps
- The live outreach playbook (Playbook tab of a private CRM sheet), the CRM itself, the do-not-contact list, and the batch notes are outside the repos.
- No support runbook or SLA, no named incident commander, no named on-call (`TBD`), no record of who reads `CONTACT_TO`.
- What runs on the Paperclip host today is "not recorded in this repo" (`W AUTONOMOUS_ORG.md` (git history: 7f37471), last bullet).
- Notion usage specifics (which databases, who updates them) not found.
- Spend of founder time per function is not recorded anywhere.

---

## 2. The retired autonomous org (47 Paperclip agent roles, retired 2026-11-12)

### Takeaway
The repos record only the fact and date of retirement and a pointer to a deleted registry; the role list, routines and graduation rules are not in the shallow clones. What survives is indirect evidence: the org was a spring-2026 design with 47 roles, departments, routines and graduation rules, the founder approved decisions (not any role), and the November audits found large unused agent and automation estates (about 172k lines in `ops/paperclip`, 47 of 94 npm scripts, 21 worker lanes) built for a marketplace and capturer network that the owner switched off. No explicit written "lessons learned" or retirement rationale document was found.

### Cited Findings
- Retirement notice: "Retired, 2026-11-12. The role registry that was here (47 Paperclip agent roles, departments, routines, graduation rules) describes the autonomous org of spring 2026 and the frames after it. It is in git history (it was `docs/archive/2026-11-12-pre-packet/AUTONOMOUS_ORG.md`). Read it only for history." (`W AUTONOMOUS_ORG.md:3-8` (git history: 7f37471)). Pipeline's copy says the mirrored description is in git history and "removed 2026-11-14" (`P AUTONOMOUS_ORG.md:3-5`).
- Roles and routines: only partially recorded. Named in surviving docs: `ops-lead` role, `pipeline-oncall` role (named persons "TBD", `P docs/runbooks/beta-ops-incident-response.md:24-27`); `field-ops-daily` agent routine "can send messages to people outside Blueprint by itself; its route now answers 410", paused in repo config 2026-11 pending a reconcile script on the Paperclip host (`P docs/launch-readiness/2026-11-beta-launch-tracker.md:108`); a "growth/analytics agent" fed by first-party events (`W DEPLOYMENT.md:496`); Hermes research and enablement agents with a markdown knowledge base, Paperclip "remains the source of truth for work state and ownership" (`W docs/hermes-kb-design.md:7-11` (git history: 7f37471)); an "agent-improvement-observer" script and plugin `ops/paperclip/plugins/blueprint-automation` (`P docs/audits/2026-11-simplification-audit.md:157, 465`); Slack/Notion/Gmail human-reply "blocker" loops for agents to ask the founder (`humanBlockerThreads`, `human-replies:poll`, command-safety matrix); a growth lane with city-launch touches (collections `cityLaunchTouches` 37, `cityLaunchSendActions` 12, `outboundProspects` 4, "from April to October and no code reads them", old playbook section 2); a KPI snapshot command `npm run autonomy:kpi-source-status` writing `output/autonomous-org/` (`W docs/architecture/command-safety-matrix.md:23`). The individual 47 role names are NOT in either checkout.
- Who approved: "the founder (decision 2026-09-28). No Paperclip role approves anything." (`W AUTONOMOUS_ORG.md:22-24` (git history: 7f37471); same in `P AUTONOMOUS_ORG.md`).
- What replaced it: the shared platform block (the job packet is the product, owner direction 2026-11-12), rules in `AGENTS.md` for "every agent, human or AI", and the hard-stops-only principle (`W AUTONOMOUS_ORG.md:12-26` (git history: 7f37471); `W PLATFORM_CONTEXT.md`).
- Related simplification actions: 949 tracked files of `ops/paperclip/reports/` deleted (WebApp #1252); capturer-only code (about 170 files) deleted (WebApp #1267) after the owner wrote "switched off/retired - we need this as simple as possible" and "delete the 170 files of capturer code too" (`P docs/launch-readiness/2026-11-beta-launch-tracker.md:74`); owner direction 2026-11-17: "we need to think from first principles ... only keep stuff that is needed/no extra 'rules' that we have for no reason - and utilize ai/agents where possible when logic or decisions are needed" (`P AGENTS.md`, Mission). A Paperclip-era skills governance file is kept "only because the Paperclip plugin reads it at this path" (`W docs/ai-skills-governance-2026-04-07.md:1`).
- First-principles audit (2026-11-11) classifies "Paperclip agent runs, paid evaluations and marketplace" as retired with "requirement_source: nobody", lists "Paperclip-era and marketplace-era leftovers" in Firestore rules, and counts "Paperclip agent roles" in the vestigial inventory with 10 and 24 hits in two columns (`W docs/qa/first-principles-audit/raw/dim-vestigial.findings.json` V-08/V-09 area; `inventory.md:874, 954`; in git history at 7f37471). It also flags that the audit set 141 findings (3 P0, 47 P1, 91 P2) (`findings.md:6`).
- Cost/complexity evidence at retirement time: "`ops/paperclip` about 172k lines; 94 npm scripts, 47 for agents and automation; a worker with 21 automation lanes"; "Stripe, payouts and marketplace routes are mounted though the beta is free" (`P docs/audits/2026-11-11-first-principles-audit.md:264`); the audit's thesis is "much of what remains serves generality ... before one job kind has produced one useful result" (`:268-270`).
- Residue today: `PAPERCLIP_ENV_FILE` and `../.paperclip-blueprint.env` read in bootstrap (`server/config/bootstrap-env.ts`), `paperclip_issue_id` in cost telemetry, web-search session id, and the control-plane host still named `paperclip` (hostname `paperclip.tryblueprint.io`, droplet `paperclip-prod-01`), so "Paperclip" in current docs often means that host, not agents (`W docs/qa/first-principles-audit/inventory.md:954`, in git history at 7f37471; `P docs/research/control-plane-host-profile-2026-10-31.md:3`). Third-party data inventory lists DigitalOcean as "the Paperclip host" (`W docs/security/third-party-data-inventory-2026-10-19.md:57` (git history: 7f37471)). A DeepSeek model path used by the Paperclip host was removed from the website 2026-11-13 (owner: no longer used) (`:37`).
- Pre-retirement agent-run safety issue on record: an external-messaging agent route had to be answered with 410 (`field-ops-daily`), i.e. an agent that could contact outsiders on its own existed and was shut off.

### Inferences
- Retirement coincided with the 2026-11-11/12 pivot to the job-packet frame and the 2026-11-17 first-principles directive; the audit text ("requirement_source: nobody") suggests the org's functions (marketplace operations, capturer ops, growth/city-launch) vanished with the business model change, not necessarily because agents failed at their jobs. This is inference; no document states "we retired it because X".
- Lessons implied by the record (not written as lessons): (1) an agent estate sized for a larger business (172k lines, 47 scripts, 21 lanes) became unowned complexity once scope shrank; (2) agents with outbound messaging authority were a liability (the 410 route, the rule that outreach needs the owner's word); (3) the founder stayed the approver throughout, so the org did not actually remove the human bottleneck; (4) the replacement design pushes decisions into plain code plus AI "for checking" inside narrow, capped steps (name screen, brief, summary) rather than role-playing agents.

### Gaps
- The 47 role names, departments, routines and graduation rules: in git history before 2026-11-12, not in these shallow clones (WebApp history starts 2026-11-25). Could be recovered by fetching full history of `docs/archive/2026-11-12-pre-packet/AUTONOMOUS_ORG.md` (network needed; not done).
- No postmortem, no cost or output metrics for the agent org, no statement of why it was retired, no record of what runs on the Paperclip host.
- Whether any Paperclip routines still run on the host (other than the paused `field-ops-daily` reconcile) is unknown.

---

## 3. Outreach playbook: how sites and companies are reached, at what volume, who sends

### Takeaway
The file the user remembered (commit ac40f7a, 2026-11-27, `docs/runbooks/outreach-playbook.md`) was deleted by the owner on 2026-12-05 (commit 7116417) and its rules partly withdrawn the same day; the live playbook is a private CRM-sheet tab not in the repos. The deleted version planned small owner-approved batches sent by the owner; the owner then replaced it with "no rules ... different A/B testing/ways of reaching out". No outreach had been sent as of 2026-12-07.

### Cited Findings
- Playbook history: added by `ac40f7a` "Outreach playbook, and the fixes its gaps needed before the first company and site are contacted (#1465)" (2026-11-27); "Remove the old outreach playbook and the next stress-test prompt" `7116417` (2026-12-05); `bd63ff7` (2026-12-01) removed the approval rule's explanation from the first email ("owner, 2026-12-01: internal detail"). Recoverable via `git show ac40f7a:docs/runbooks/outreach-playbook.md` (1,034 lines; copy saved in the session scratchpad only).
- Deleted playbook design (state as of 2026-11-26/27): operator (person or agent) runs a read-only readiness gate and prepares each batch; "nothing is sent to an outside person without" the owner's go-ahead per batch; "Until the owner says otherwise, the owner sends"; companies first (wave 0, at most 15 companies a batch), then 2 to 3 sites (wave 1), one UTC day max 5 new jobs; one follow-up 5 working days after the first message then stop; each contact logged before sending; opt-outs honoured within 10 business days (old playbook sections 2, 4, 6, 7). Company targeting by criteria from the `robotTeams` research records (18 of 42 with a matching address fit; 4 ready on 2026-11-27, 12 more need an address; paid contact lookup is "a money decision for the owner"). Site targeting criteria: US, one recurring move-an-object job, someone at the site can film on a phone. Site sources were "unknown: no current channel exists". Drafted first messages, follow-ups and a reply on cost (sections 2 and 3).
- Volume arithmetic in the playbook: 15 companies x 3 jobs a day is 45 emails, within the Resend free plan's unconfirmed 100/day; jobs are limited by money, not intake ("0 jobs at $16.20" of headroom in late November; December $300 line gives 2 to 4 jobs at $16.20 per job); at the $40 cap 0 to 1 (old playbook section 4, 2026-11-27 readings).
- Owner's 2026-12-05 "free for both sides; outreach cut down": Texas and California sites first; a site goes in a batch only when two matching companies can be named; the owner calls the same people the day the email goes; one message, no versions in rotation; every reply read; only send-day check is the do-not-contact list; no more stress testing before first send; owner posts one job through the live form and withdraws it (`W docs/decisions/owner-decisions.md`, 2026-12-05 entry).
- Owner's same-day reversal: "i said we should have an OPTION of reaching out with a job/task specifically in mind ... NO RULES - different A/B testing/ways of reaching out". The cut-down bullet is "withdrawn wherever it sets a requirement"; outreach is "a set of ways to reach out, tried side by side and compared: a message with a job in mind, a message with none, a short one, a call first, and others as they come up. The Playbook tab of the private CRM sheet lists them." Still standing: hard stops (`W docs/decisions/owner-decisions.md` 2026-12-05 later; `W CLAUDE.md`, "Working with the owner: no rules").
- Standing rule for agents: contacting an unapproved company needs the owner's word; "Ask the owner first before sending email by hand to outside people, charging money, or deleting retained data" (`W AGENTS.md`, `P AGENTS.md`, `P docs/runbooks/beta-operations.md`).
- Friction review recommendation (2026-12-07): start company and site outreach in the same week so neither side meets an empty room; approach groups A and B of the reference list first; "in the ways the owner's playbook tries side by side" (`W docs/strategy/friction-review-2026-12/README.md:512-540`).
- The AI-robot focus: companies in the reference list are the targets, not traditional automation; "not a rule about who may post a job or apply" (`W CLAUDE.md`).

### Inferences
- Intended outreach is founder-led and low volume (single-digit to low tens of messages per batch), with email plus calls; agents prepare and log, a person sends. The owner has explicitly resisted turning the plan into fixed rules.

### Gaps
- Actual volumes, A/B variants, reply rates: none recorded (outreach log shows contacted 0; the CRM sheet is not in the repos).
- Whether the owner still prefers to send personally in all variants is not stated after 2026-12-05.

---

## 4. Hard stops (privacy, rights, money) and where a person must act

### Takeaway
Only three hard stops fail closed: privacy, rights, money. Elsewhere "flag it and keep going". People must act at: owner approval of companies the rule cannot settle, outreach, wording, spend limits and root/host steps, completing account deletions, rights/credentials housekeeping, and counsel review.

### Cited Findings
- Statement of hard stops (`W AGENTS.md` "The Only Hard Stops"; `W PLATFORM_CONTEXT.md` shared block; `P AGENTS.md`): Privacy (site consent incl. withdrawal; a site's name, street address and contact details never shared without the site's press; footage of jobs under the current policy is not blurred and people in captures are not screened); Rights (capture permissions, revocation, licenses); Money (one $40 cap per job; account monthly limit; $300/month, $400 for 2026-11 only; Google Cloud $100/month; GPU fleet guards). "Delete checks that protect none of the three."
- Person-required actions found:
  - Approve/decline a company outside the automatic rule or reference list (owner, one press) (`W AGENTS.md`).
  - Any outreach or hand-sent email to outside people, any charge, any deletion of retained data (owner's word first).
  - Wording of anything a site or company agrees to (owner only); new Terms/Privacy versions (owner and, per drafts, counsel).
  - Money limits and overrides (owner decisions 2026-11-07, 2026-11-12, 2026-11-20; `P AGENTS.md` Spend limits). Resend plan upgrade and paid contact lookup are owner calls (old playbook).
  - Completing account deletion (manual, runbook steps; request open 48 days on 2026-12-07, past the 30-day Privacy Policy line).
  - Host-side root steps only the owner can take (delete retired provider key, set backup bucket/credentials, set `BLUEPRINT_WEBSITE_WITHDRAWAL_SOURCE_BUCKET`, Paperclip reconcile script, remove deployed capturer Firestore triggers) (`P docs/launch-readiness/2026-11-beta-launch-tracker.md`, owner-step lists; old playbook decisions 13, 20, 21).
  - Provider credential rotation (Lindy, Perplexity, Firecrawl, Render) "Only the founder can close this" (`W docs/launch-readiness/blockers/2026-07-20-provider-credential-rotation.md` (git history: 7f37471)).
  - Incident commander and customer-visible incident messages: founder/CEO (`W docs/beta-ops-incident-runbook-2026-07-08.md` (git history: 7f37471)).
  - Retention policy for earlier recordings: counsel and founder approval before any extension (`W docs/launch-readiness/2026-10-16-retention-and-recording-counsel-review.md` (git history: 7f37471)).
- Open hard-stop items at the last review (2026-12-07), per `W docs/strategy/friction-review-2026-12/README.md:476-485`: account deletion open 48 days (privacy); map coordinates in a site's reply and a street named without its number (privacy, S-42/S-59); no job closes after 12 months with no activity as the Privacy Policy says (rights, S-43, due before September 2027); spend-reconciliation warnings and a failed spend-guard unit (money); host side of withdrawal merged 2026-12-05 but not run end to end since.
- Guardrails encoded in code: spend reservations before paid calls (`websiteJobCeiling.ts`), per-job ledger, intake limits per network/address/15 min and `BLUEPRINT_INTAKE_DAILY_LIMIT=0` to close intake, the model name-check fallback to rule-based screening, proof-of-poster before contact details move, encrypted contact fields (`W AGENTS.md`).

### Inferences
- Because "everything else keeps going", the human load concentrates on a handful of recurring hard-stop chores (deletions, spend warnings, credentials, wording) and on supply creation; none of these have a named delegate in the repos.

### Gaps
- No record of any counsel engagement result.
- Whether the owner has completed the deletion or the open credential rotation after the dates above is unknown.

---

## 5. Traction metrics recorded (only what the repos record; dates matter)

### Takeaway
As of the last production read (2026-12-07 20:10Z, counts via the read-only script and the operator door), the loop had not run for real: 0 outside companies could see jobs, 0 of 63 real jobs were listed, 1 real meeting with no answer. No post-2026-12-07-change re-measurement exists. Some November figures are from the earlier gate.

### Cited Findings
Production reading 2026-12-07 20:10Z (`W docs/strategy/friction-review-2026-12/README.md:244-270`):
- Companies that may see jobs: 0 (since 2026-12-04 20:06Z, when a person declined an application; before that only the internal test company).
- Applications: 4 (approved 3, declined 1); all decided by a person; 0 by the automatic rule; approved 2026-11-25 and 2026-11-30, declined 2026-12-04; `approved_not_yet_in` 2 (both approved 2026-11-30, 7 days earlier). Which applications were real outside companies versus internal test is not fully stated (the first application waiting on 2026-11-27 was from Blueprint's own domain per the old playbook).
- Real site jobs: 63; listed for companies: 0; not listed because of older statement: 41 (20 with video); ended 14; closed by site 2; held 1; consent withdrawn 1. Real jobs started on 2026-12-03, 12-04 and 12-07: 0.
- Answers, all jobs: 8 (interested 5, needs something 2, declined 1); shared jobs answered 1 of 2, median 1.8 h (inference: the internal test company); company job views 9.
- Meetings (introductions): 5, of which 4 on internal test jobs; the one real job's furthest state is "no answer". Outcome answers: 1 ("No contact yet"). Billable events: 5 (void 1, `test_no_charge` 4), none has a price.
- Outreach log: contacted 0.
- Deletion requests: 1, open 48 days. Month's spend $30.90 of $300 (2026-12-07); was $15.79 on 2026-12-04.
- Earlier readings: 2026-11-26/27 gate: 0 companies could see jobs; 0 of 62 non-test site jobs listed; 114 research records; outbox 153 sent, 10 failed (all from 2026-09), month $350.88 of $400; highest job cost $26.63 on the host meter and $2.02 to $16.20 per job on the website ledger over 10 jobs since 2026-11-15; one withdrawal ever recorded (old playbook gate/measure tables).
- The proposed launch bars (the review's proposal, owner sets them): at least 5 outside companies in (mostly groups A and B), every real US job listed within minutes, at least half of shared jobs answered with median within one business day, at least 1 meeting a week in month one, at least one job reaching "Robot doing the job" (friction review `:44-58`).
- Reference-list scale: 46 companies, 27 domains covered by auto-approval. Sample deployments page: six recent real deployments from public company pages (2026-12-07).
- Friction measurements: site shortest path 4 presses; typical 10; company onboarding 7 presses; 3 presses a job (friction review `:418-470`).
- Changes after the review on 2026-12-07/08 (approved-means-in sign-up, reference-list auto-approval, seen-application notice, answer-speed label, open-now counts) were "not re-measured" (`:722-728`).

### Inferences
- Zero outside-company supply is the proximate reason no real job reaches anyone; most internal "traction" figures (answers, meetings, billable events) are internal-test runs.
- Nothing recorded supports any claim of users, revenue, or completed deployments.

### Gaps
- No data after 2026-12-07 20:10Z; no counts of site visitors, funnel conversion, email open/reply, or outreach responses; no revenue (service is free; business model "decided later, owner 2026-12-05"; end goal sketched as "linkedin for robot jobs/deployment opportunities" with fleet management, payments and contracts under it, `W VISION.md`).
