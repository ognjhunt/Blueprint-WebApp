# Fullshift job assessment

A manager should be able to describe the work once, check the result without an account, and optionally answer the question that changes the decision. The answer, evidence limits and current category availability come before the optional controls. A category match does not establish that a supplier can meet the requirements.

## What makes a useful answer

- Use explicit amounts in their own context. A service ceiling and a wage have different purposes. The AI sees prices and wages the owner types in the description. Pay entered only in the calculator stays in the browser. Compare labor savings only when the replacement assumption fits.
- Distinguish achieved team output from desired output. Keep the original time period when the operating hours are unknown. Ask only for the missing duration. Count correct completions over elapsed time, including stops.
- Keep a manager's follow-up when accepting a different category. A changed task or follow-up invalidates advice. Sending new text requires another press.
- Keep location, schedule, exclusions and the selected answer in the editable private description. Review any inferred state, price unit or pace before opting in. A private subscription never authorizes posting or a supplier introduction.

## Which component decides

The browser builds the assessment in `client/src/lib/jobAssessment.ts`. Local parsing supplies a preview. The reviewed job replaces provisional financial inputs together, including unknowns. Explicit calculator edits take precedence. The installed browser model can suggest a category, priority or quoted steps. The directory uses a tab-scoped pointer to the matching account's existing draft. If the draft is missing, pending or for a different category, the directory falls back to the filter.

Pressing **Check my job** on the homepage starts one OpenAI review of the description after contact screening. It includes any wages or budgets in that description. Typing, opening a link, editing and reloading do not send text. A video added in the home box is sent only with that press: the first answer comes from the description as before, the video is read once by a second provider, and the check then runs once more with what the video shows (`server/utils/jobCheckVideo.ts`). A video that is not read leaves the first answer in place and the page says so. A new press after edits includes the current answers and corrections. A single Sol low call on Responses reads the full screened description. It returns a short description of the work anchored to a quote, category, priority, workflow, a possible approach, the main limitation and a reason to request an update. The result page builds the headline. A positive headline requires a current report that Sol identified as relevant to the requested operation on comparable items. The report is attributed directly below it. Otherwise the page says that Fullshift hasn’t verified this work. It never turns a lack of evidence into a claim that a task is impossible. Offer availability comes from published listings.

The workflow can show a sequence or two alternative paths after a check. An incomplete decision is hidden so exceptions never become mandatory steps. Distinct action icons illustrate the steps. When a symbol would repeat or an action has no symbol, the page numbers the steps. A company report appears in the answer only when it supports a step in this job. A question appears only when an answer could change the recommendation. **Update answer** rechecks the screened job with the clarification and keeps both in the draft. Sol extracts steps, constraints, bottlenecks, exceptions, quantities, retained staffing and future plans as short quotes. The server checks each quote against the input. The separate matching copy omits monetary amounts and keeps the operational facts. Service and setup limits use structured fields. The browser uses a sourced output target to fill a missing pace when the period is explicit and the numbers agree. It computes the rate locally. A selected priority or category takes precedence.

A job can have a related demonstration even when there is no confirmed provider. Keep the list of reviewed source pages in `client/src/data/jobDemos.ts`. Inspect the actual demo, describe only the step shown, identify the team and date the review. Use the publisher’s public link preview or poster for each video. The preview route fetches only those fixed images, with no customer information, and caches them for one hour. The play button and source link still work if a poster fails. The customer’s browser contacts the publisher only when they open the link.

The same AI assessment can return one demo ID and its supporting step from the current job. A weak comparison should return no selection. Unrecognized IDs, uncertain work, future steps and expired entries produce no link. The demo never supplies an offer, changes a match or triggers an email. Use `--live sol-low --demos` for eight independent checks of selected and omitted links. These descriptions are separate from the full benchmark.

The provider budget is ten seconds for short tasks and fifteen seconds for tasks of at least 1,200 characters. The browser allows three more seconds for connection and attestation. The progress message changes after four seconds. A task can contain up to 10,000 characters plus 512 for reviewed corrections and answers. The site never shortens the text to meet the time budget.

The same Sol response selects the current work site’s state from the description. The server accepts only a US state name or code copied from the task. A city alone, a shipping destination or multiple current states should leave it blank. The optional job state appears alongside email when missing. Customers can correct a known state under **Edit details**. The email and any manually selected state stay out of the AI request.

Results compare published coverage against a single stated US state, and comparable rates and speeds against explicit limits. Unspecified coverage, sustained output and exact fit remain unconfirmed. The private request suggests a stated budget, required pace or quoted exception, all editable.

A returned review applies to the same draft and answers only. The directory can reuse the screened interpretation in memory while the tab stays open. A reload can recover the underlying draft without storing the AI response. Editing the private description removes stale AI annotations. A pending verification uses a snapshot of the original request.

Malformed, unsafe or off-topic reviews leave the local assessment available. These checks are intentionally narrow and cannot establish factual correctness. The private request, the public post and the post-submission brief have separate permissions. No AI answer can change an offer, calculate savings, authorize a match or send email.

## Monitor customer failures

In the web service's application logs, count `job_review_failed` by reason and
`job_review_completed` by flag for the same release and time window. The latter
also counts slow reviews (ten seconds or longer) and requests needing clarification.
Use the total of both events as the denominator for recorded review attempts.
Requests rejected before this route, disconnected clients and problems later in
the browser are outside that denominator.

Each flag means a proposed value was discarded during validation or a non-clarifying
answer lacked an approach, limitation or reason to request updates. A flag can
reflect a correct rejection. An empty list cannot prove that the model noticed
every input. The events omit task text, identifiers, model prose, locations and
amounts. Never reconstruct an individual request from logs.

1. Check credit, throttling and availability events against provider status before
   changing the prompt. Recreate the failure and recovery with a mocked response.
   See `server/tests/job-review-monitoring.test.ts` for the credit exhaustion case.
2. For recurring flags or a customer-reported error, write a synthetic example
   with new facts, amounts and wording. Reduce it to the constraint that failed.
   Include a second case where a similar-looking value should stay unknown.
3. Assert the intended business result in the affected layer and the saved
   request when applicable. Reproduce the problem before the fix and keep the
   regression in CI. Never add real descriptions or contact details to the bank.
   Keep new examples out of the unseen benchmark.

## Repeatable checks

Run the offline checks from the repository root.

```sh
npm run check
npx vitest run client/tests/lib/jobCheck.test.ts client/tests/lib/checkedDraft.test.ts server/tests/job-advice.test.ts server/tests/task-updates.test.ts
npx playwright test private-task-updates.spec.ts -c playwright.fixtures.config.ts --project=site-reliability
```

For a paid provider smoke test with three synthetic tasks and a configured OpenAI key, run `npx tsx scripts/qa/eval-job-advice.ts --live`. This uses the production review function directly, makes at most three provider calls and does not exercise the HTTP endpoint, database or delivery system. It prints timing, category and priority and whether each answer covers the required operations. No job descriptions or generated answers are logged.

For a model comparison, hold the fixtures and screening rules constant. Include paraphrases, omitted durations, contradictory rates, a known bottleneck, no overnight intervention and dietary exceptions. Report failures and timeouts in the denominator. Have a reviewer score whether the missing capability addresses the constraint and whether the question would change a decision. Keyword checks alone cannot rank models. Compare latency and cost per useful review only after checking for privacy leaks and unsupported financial or supplier claims.

For outreach, count distinct contacted businesses that verify a request with specific work, an actionable condition and enough coverage information for staff to assess a match. Divide by distinct businesses contacted in the same cohort and multiply by 100. Record public posts separately. Never use raw job descriptions or addresses as analytics identifiers.

## Evaluate the decision a manager can make

The primary score is now business usefulness. A correct record alone earns
no points. A separate model reads the original synthetic description, the
visible result, the calculator and the scope of any referenced evidence.
It grades five questions from 0 (missing) through 1 (partial) to 2 (strong).

1. Does the manager know where to start, when to wait and why?
2. Is the proposed work concrete, with a realistic boundary between staff and automation?
3. Which failure or constraint could defeat the benefit, and how?
4. What would make the investment worthwhile given the available figures and unknowns?
5. What new capability or evidence would make it worth hearing from Fullshift again? Any diagram or question should clarify the decision.

The sum is the per-answer score. An undelivered or materially misleading answer
gets zero. Missing or unsupported economics or throughput cap the score at 5.
Losing a key requirement can cap it at 7. A valid request for clarification
is recorded separately and earns no assessment score. Inspect the flags and
actual pages, including false positives from the automated judge. The
`businessDimensions` values are out of 2 before caps. `strongReturnReason`
counts strong answers on the last question. It cannot predict conversions.

Use the 12 short and mixed-detail `business` cases for development and the
12 separate `business-new` cases for validation. These synthetic cases have
now been inspected. For fresh independent validation, add new descriptions.
They include partial days, shifts that contain unrelated work, a mix of routine
and difficult items, reassignments, tasks with no figures, and operations where
the bottleneck is elsewhere. Reference decisions and expected figures go only
to the benchmark. The customer journey uses the same model call as before.

```sh
npx tsx scripts/qa/repeat-job-journey.ts --estimate business
# Paid calls. Use new directories each time.
npx tsx scripts/qa/run-job-journey.ts --live business /tmp/business-practice
npx tsx scripts/qa/run-job-journey.ts --live business-new /tmp/business-validation
```

Set `JOB_REPLAY_SCREENSHOTS` to a private output directory to inspect each
synthetic mobile result and calculator. The browser replay intercepts network
requests and verifies what the form submits with a simulated code. The default
choice must leave the general roundup off. The private task suite also tests
opting in and withdrawing that permission. Verify production delivery separately.

Regrade old synthetic replays before comparing rubric versions. A repeated
evaluation of 120 archived answers (60 descriptions, two runs) scored 6.39
for business usefulness and 9.76 for the diagnostic average. Only five of those
60 descriptions supplied enough figures to verify monthly payroll. These
figures describe a benchmark, not real manager satisfaction.

### First business assessment run

| Synthetic jobs | Answers | Usefulness | At least 9 | Financial checks passed | Record checks passed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prior version on development examples | 12 | 6.17 | 1 | 7 | 7 |
| Updated development examples | 12 | 7.92 | 3 | 12 | 12 |
| Separate validation examples | 12 | 7.58 | 4 | 12 | 12 |

The updated runs used Sol low for each answer and Luna Decisions to judge the
mobile page. After a wording change, the final page replay reused the same
answers. The 24 browser journeys simulated verification, including what the
server input schema accepts. Twelve cases had enough information to calculate
monthly payroll. The other twelve tested missing inputs. The tests neither sent
mail nor measured conversion. The release target remains unmet.

The judge rated seven of the 24 invitations strong on the combined question
about returning for updates. That dimension includes follow-ups and diagrams.
In a separate diagnostic on the development set, replacing the personalized
invitation with a generic one changed the average for that question only
slightly. Review actual invitations and measure verified requests per 100
outreach contacts. Count monthly subscriptions separately from job requests.

## Evaluate operational reasoning and financial accuracy

The general benchmark has 500 development descriptions, 100 reserved descriptions, 100 paired rewordings of development tasks and eight hand-written operational checks. Each original describes a different synthetic workflow. The business figures come from a smaller set of independent schedules and cost situations. The 100 rewordings change how the facts are expressed and do not increase the count of independent businesses. The 50-job pilot is a subset of development.

Use the same Sol low call and deadlines as the application. Luna Decisions grades the explanation separately. The fast runner uses the reviewed job, production React cost and goal components, workflow data and the private request validator. The Chromium runner exercises the homepage, result, calculator, opt-in and simulated verification. Neither runner creates production requests or sends email. Keep the paths separate in reports. Timing measures the assessment call with validation and excludes browser rendering and the offline judge.

### Short first contacts

The outreach suites use 100 handwritten synthetic messages in the style of an initial enquiry from a manager. The 40 development cases include partial wages, rushed descriptions, exceptions and ambiguous goals. We reserved 60 different cases for two passes of the same candidate. Once inspected, both sets are regression data. Use fresh messages for a new blind evaluation.

These checks grade whether the answer uses a known workload, offers practical advice beyond restating the task, separates plausible approaches from reviewed evidence and asks a useful question only when it would change the advice. A separate check compares the record and visible calculator against the message. Unknown pay and hours stay blank. A daily count alone cannot establish an hourly pace. Avoiding a hire does not imply any current payroll can be removed.

Run the estimate offline. The next two commands are paid browser runs and require Chromium and new output directories. The judge sees the synthetic answer and calculator. The private request is simulated.

```sh
npx tsx scripts/qa/repeat-job-journey.ts --estimate outreach-new
npx tsx scripts/qa/run-job-journey.ts --live outreach /tmp/outreach-development
npx tsx scripts/qa/run-job-journey.ts --live outreach-new /tmp/outreach-validation
```

For a second browser pass, repeat the last command with another fresh directory. Compare both with `npx tsx scripts/qa/score-job-journey.ts --repeat /tmp/outreach-validation/results /tmp/outreach-validation-2/results`. Count unique messages and attempts separately. Report mean reasoning, financial errors, lost or changed facts and individual low scores together. A high mean can still fail the stricter individual thresholds below. The outreach suites are separate from the four-group release benchmark.

### Running a candidate

Before spending, run `npx tsx scripts/qa/repeat-job-journey.ts --estimate` offline. Add a group name such as `pilot` for a smaller estimate. The full two-pass plan excludes the overlapping pilot. With the costs of the first development run it would cost about $17.77. Set `JOB_EVAL_PLAN_USD` to reject a paired run projected to exceed that amount, with a second check after the first pass. This applies to one invocation of the paired runner. Actual billing varies with usage and caching.

To check saved answers without a key or any charges, run `NODE_ENV=production npx tsx scripts/qa/assess-job-record.ts /path/to/first.jsonl > /tmp/replay.ui`. Use a fresh output file. For interrupted runs append `--partial` before the redirection. Partial replays always return a failing status and cannot be scored as complete. These checks test calculations, rendering and private request data without regenerating or grading the answers.

These commands make paid API calls. Use fresh output paths outside the repository. With the installed dependency versions, each paired command can make two assessment calls and two independent judgments per case. A complete paired run across the four groups has 1,416 assessment attempts. A provider balance failure stops the run. Individual timeouts count as failures.

```sh
mkdir /tmp/job-candidate
npx tsx scripts/qa/repeat-job-journey.ts --live reasoning /tmp/job-candidate/reasoning
npx tsx scripts/qa/repeat-job-journey.ts --live development /tmp/job-candidate/development
npx tsx scripts/qa/repeat-job-journey.ts --live paraphrases /tmp/job-candidate/paraphrases
```

Keep the candidate fixed across all groups. Inspect the failures, generalize one change and start another candidate in a new directory. Confirm the rendering and the form through Chromium with a browser installed. For a system Chromium, set PLAYWRIGHT_CHROMIUM_EXECUTABLE to its path. Test a frozen candidate on the reserve only after development passes.

```sh
npx tsx scripts/qa/run-job-journey.ts --live pilot /tmp/job-browser
npx tsx scripts/qa/repeat-job-journey.ts --live reserve /tmp/job-candidate/reserve
npx tsx scripts/qa/score-job-journey.ts --release /tmp/job-candidate
```

The last command is offline. It rejects missing or mixed results, duplicate generations and changed test data. Any individual intelligence score below 9, incorrect checked financial result, lost fact or difference in the compared record fields blocks the release score. The judgment rubric currently has seven or eight binary questions. One failed question puts an answer below 9. Audit weak judgments against the actual answers, especially before attributing a low score to a model or treating a category label as unambiguous. A review model can disagree with itself. Browser and component checks complement these judgments.

To prepare another reserve after a previous set has been used for tuning, run `npx tsx scripts/qa/generate-job-bank.ts --live reserve /tmp/new-reserve.jsonl`. This paid generation step uses Luna to draft new task narratives and alternate wording without customer data. Inspect the staging file for duplicates, ambiguous task labels, contradictions and inappropriate units before copying it to `scripts/qa/fixtures/reserve.jsonl`. Freeze the file and independent answer keys before evaluating. Keep previously used cases as regression data.

### December 18 monitored rollout

The frozen assessment at `8b4cedd1b` returned 100 of 100 responses on a first
pass through the reserved synthetic jobs. Sol low took 7.85 seconds at the
median and 8.77 at p95, excluding browser time. Generation and independent
Luna Decisions grading together cost an estimated $1.35. The scores below
use the component replay. All 100 saved responses reached simulated email verification at a 390-pixel
viewport in Chromium. The calculator matched the component replay in all
100 cases. One state required manual selection and was saved correctly.
The browser check still reports the original extraction miss and exits nonzero.

| Measure | Result |
| --- | --- |
| Reasoning, mean | 9.68/10 |
| Reasoning, lowest | 7.14/10 |
| Reasoning below 9 | 22 of 100 |
| Financial checks passed | 100 of 100 |
| Job record checks passed | 99 of 100 |

The strict per-answer benchmark failed. Eleven answers lacked a compelling
reason to request updates. One task named a shop's home state without explicitly
locating the customer's work site. The state remained blank and the original
miss still counts. The owner approved a monitored rollout with those limitations.
This single pass does not establish repeatability or performance on real traffic.
The reserve has now been seen. Use fresh jobs for the next independent validation.

### Reading a production constraint

A target can inherit the unit and time period of a stated baseline. A shift calendar can supply the number of workdays, including nonconsecutive days. The model selects excerpts for the number of parallel stations, output per cycle and fixed duration, or one aggregate line limit. The app computes theoretical throughput from those inputs. A finite shift starting empty counts whole completed cycles. An hourly pace represents an average. Variable work times, overlapping dwell, unsupported counts and conflicting observations do not justify a ceiling.

The customer still sees a goal above that ceiling. The private record retains the requested output and the evidence for the ceiling. An impossible rate does not become an automatic minimum for matching. When the crew stays and the schedule and price are known, an output project can show monthly service cost without an achievable target. Cost per additional unit requires comparable rates and a positive, physically plausible increase.

### First expanded experiment

These are development results for an intermediate candidate. The 500-job run used the component path. The initial version of this path omitted the related video title and source from the reviewer's text. The current version includes them. These figures have not been regenerated using the latest prompt.

| Description length | Cases | Intelligence | Finance | Record | Intelligence below 9 |
|---|---:|---:|---:|---:|---:|
| Up to 180 characters | 100 | 9.28 | 10 | 9.80 | 35 |
| 181–999 | 200 | 9.73 | 9.95 | 9.85 | 20 |
| 1,000–5,000 | 150 | 9.72 | 10 | 10 | 31 |
| Over 5,000 | 50 | 9.15 | 10 | 10 | 24 |
| Total | 500 | 9.58 | 9.98 | 9.90 | 110 |

The run failed. All 500 model requests returned an answer. Median assessment latency was 7.50 seconds and p95 was 8.60 seconds. Estimated generation and judgment charges for this run were $6.28. The five deterministic failures included three category disagreements, a missing limitation and one lost target that also suppressed a monthly cost. Some synthetic category keys are debatable. One stacking operation never specified a pallet. The original scores retain all these failures.

Of 500 references, 383 supplied enough inputs for payroll, 300 specified a monthly service comparison, 250 allowed a cost per extra unit and 100 supplied an aggregate capacity limit. Replaying the same responses after decoupling service cost from throughput cleared the financial miss. That replay does not establish a new model score. Across two live 50-job Chromium pilots, intelligence averaged 9.76 then 9.81. Eight and six answers respectively fell below 9. The second full run stopped on exhausted credits. No complete repeated release score exists and the reserved jobs have not been run against Sol.

### Targeted development follow-up

The service now asks Sol to return the sourced facts, wage and service roles, baseline, goal and physical capacity before writing its proposed approach. The same response supplies the exception and the condition for an update. The calculator uses the reviewed unit, can price an hourly service with unchanged payroll on a quality project and shows a shortfall when a fixed stage cannot support the requested pace.

These paid development runs used Sol low for the answer and Luna Decisions for the independent review. Each row represents a separate revision and two generations per job. The reported record score uses the reference checks for each response. Repeat drift is a separate comparison of the selected fields, including units and secondary objectives.

| Group | Answers | Intelligence | Finance | Record | Below 9 | Jobs with repeat drift | Median / p95 |
|---|---:|---:|---:|---:|---:|---:|---|
| Operational checks | 16 | 9.58 | 10 | 10 | 3 | 0 | 6.76 s / 9.62 s |
| Pilot | 100 | 9.77 | 10 | 10 | 15 | 1 | 7.54 s / 8.58 s |
| Targeted retest | 32 | 9.55 | 10 | 10 | 10 | 0 | 7.65 s / 8.83 s |

The diagnostic group contains every previously flagged job and the job with a changed secondary goal. It has four jobs from each length band. On those same 16 jobs the earlier revisions averaged 9.06 for intelligence, with 18 of 32 answers below 9. The retest put more emphasis on concrete actions under uncertainty, preserving required handoffs and separating workmanship requirements from additional business objectives. Five answers still missed the opportunity criterion, four missed the reason for updates, one missed an operational constraint and one was judged implausible. One answer failed two criteria. The weakest answer scored 7.5. Some sparse requests support several interpretations. Review these flags with the original descriptions before changing the rubric.

Estimated charges for all three groups plus a repeat grade of 50 archived answers were $1.85. Regrading those archived answers changed no verdicts. The browser replay of the first operational pass and the second diagnostic pass completed all 24 simulated email verification flows. Their visible answers and diagrams agreed with the component path after whitespace normalization. The later change to recognize singular and plural count nouns was checked offline.

The targeted retest is selected from failures and includes no new independent businesses. It does not establish the effect across the full dataset. The stricter release standard remains unmet. Run `npx tsx scripts/qa/repeat-job-journey.ts --estimate diagnostic` to forecast the cost of repeating just these cases. They are excluded from the release total.

## Earlier customer journey benchmark

Use synthetic descriptions only. The 21 practice cases cover all ten job categories. The first 12 independent cases are in `holdout` and the next 12 in `transfer`. Once a failure informs a change, keep that case as a regression and reserve a new set for independent evaluation. Do not change the answer key to make a candidate pass. The original 135-case suite remains available separately and overlaps the practice set.

The paid runner builds the client, calls Sol low once per case, replays each answer in Chromium, and uses Luna Decisions to grade the visible response. Chromium intercepts the API calls, including signup, the verification email and verification itself. No request is written to production. Run one experiment at a time with a configured API key and Playwright Chromium. Each command creates a new output directory. Store results outside git.

```sh
npx tsx scripts/qa/run-job-journey.ts --live practice /tmp/jobs-before
# Make one general change, then compare against the earlier directory.
npx tsx scripts/qa/run-job-journey.ts --live practice /tmp/jobs-after /tmp/jobs-before
# After selecting a candidate, run the reserved cases once.
npx tsx scripts/qa/run-job-journey.ts --live holdout /tmp/jobs-independent
npx tsx scripts/qa/run-job-journey.ts --live transfer /tmp/jobs-transfer
# Combine only runs of the same candidate revision. This step is offline.
npx tsx scripts/qa/score-job-journey.ts --combined /tmp/jobs-after/results /tmp/jobs-independent/results /tmp/jobs-transfer/results
```

Read `results.report` even on nonzero exit. The runner preserves failures. Missing or duplicate rows, mismatched responses or missing judgments invalidate the run. A completed run outside the target returns a failing status. The result compares fixed and new failures, elapsed time, and estimated spend. Inspect the weak cases before retaining a change. Keep the model and prompt fixed for calculator experiments. To isolate a browser change, replay the original responses and repeat grading on the new visible results. Never count replayed generation twice in spend or sample size.

- **Intelligence** counts the fraction of applicable independent judgments passed per answer on a ten-point scale. A wrong category or priority, missing required answer, unsupported evidence or failed journey scores zero. The judge is a second model used offline. A reviewer should check flags, especially brief answers, and audit samples of passes.
- **Financial accuracy** requires all applicable reference inputs, correctly assigned limits, direct wages, costs, and treatment of retained employees to agree. A missing wage must stay unknown in both the record and the reviewed calculator. Count only cases with an independent financial reference. A failed journey scores zero.
- **Record consistency** checks the expected job facts and the submitted request through simulated verification. Wrong work, lost requirements, incorrect rates or status, and failed journeys score zero. A display-only calculator error affects finance separately.

Report business usefulness and the three diagnostics separately, overall and by length. The former three-way mean is retained as `diagnosticAverage` for comparisons with older reports. Simple covers up to 180 characters, complex 181–999, detailed 1,000–5,000, and long over 5,000. Require each score to reach 9 in each band and overall. Any deterministic miss, individual usefulness score below 9 or individual intelligence score below 9 also blocks the candidate. The original experiments below used 7 as the individual floor. Show job category counts separately because many samples are small. The results describe these cases only.

### How the calculation works

Sol identifies excerpts for current and proposed staffing, paid hours, schedule, employee wages, service limits and setup. The server checks source numbers and units. It never takes a calculated dollar figure from the model. A reassignment with unchanged pay contributes zero wage savings. If hours change only in part, the comparison does not assume total replacement. Seller estimates and unaccepted quotes are separate from a customer's spending limit.

The monthly factor is 52 weeks divided by 12. Direct wages use the current crew, hours per worker and hourly wage. With unchanged payroll, a higher output target and an hourly service cap, the comparison assumes one robot running the stated schedule at that cap. Divide the hourly service cost by the increase in team output per hour to get the cost per additional item. Keep setup separate. Round only the displayed result. A team target of 150 per hour means 24 seconds per unit on average across the line, including stops. A related demonstration alone does not establish that performance.

### December 18 experiment log

Sol low generated the assessments. Luna Decisions independently judged the displayed answers. The browser and server checks used synthetic data and simulated verification. Scores are out of ten. The gate evaluates unrounded scores.

| Experiment | Jobs | Intelligence | Finance | Record | Average | Outcome |
|---|---:|---:|---:|---:|---:|---|
| Practice baseline | 21 | 9.46 | 4.29 | 6.19 | 6.64 | Eight financial failures |
| Extract financial roles once | 21 | 8.76 | 9.29 | 9.52 | 9.19 | Lost an hourly comparison |
| Reconcile grounded output units | 21 | 9.25 | 10 | 10 | 9.75 | Weak advice for short and detailed jobs |
| Explain failure conditions | 21 | 9.32 | 10 | 9.52 | 9.61 | Missing notification reason |
| Recover a sourced spending constraint | 21 | 9.56 | 10 | 10 | 9.85 | Weak detailed result |
| Show required average pace separately from reported capability | 21 | 9.74 | 10 | 10 | 9.91 | Passed using the same recorded answers |
| First independent set, first attempt | 12 | 7.29 | 9.17 | 7.50 | 7.99 | One timeout, one missing heading and one missing limitation field |
| Separate the limitation, allow monetary vocabulary and extend the short deadline | 12 | 9.67 | 10 | 10 | 9.89 | Passed as regression |
| Second independent set, first attempt | 12 | 9.88 | 9.17 | 9.17 | 9.40 | Missed a headcount written in words |
| Ground explicit headcounts in an excerpt and count | 12 | 9.90 | 10 | 10 | 9.97 | Passed as regression |

The first set's missing limitation was a structural failure. The explanation already mentioned a possible jam. The earlier version could also discard useful headings containing commercial vocabulary. We did not record the discarded wording, so the exact cause of that missing heading is unknown. The second set exposed an example payroll when the owner had supplied the complete crew, hours and wage. After the change, the same description showed one employee, 25 hours per week, $24 per hour and $2,600 per month. A test ID shared with an unrelated older fixture was renamed between runs. The customer text and expected results stayed the same.

### Historical run on known cases with the earlier floor

Each of the three suites passed separately. Practice scored 9.87, the first independent set scored 9.85 on its final rerun and the second scored 9.97. The combined figures below pool individual cases, with 38 independent financial references. Seven cases contribute to intelligence and record checks only. All jobs were synthetic and had been seen by this point. This measures regression performance. Future changes need new independent samples.

| Length | Jobs | Financial references | Intelligence | Finance | Record | Average |
|---|---:|---:|---:|---:|---:|---:|
| Simple | 10 | 10 | 9.57 | 10 | 10 | 9.86 |
| Complex | 14 | 11 | 9.80 | 10 | 10 | 9.93 |
| Detailed | 9 | 9 | 9.86 | 10 | 10 | 9.95 |
| Over 5,000 characters | 12 | 8 | 9.48 | 10 | 10 | 9.83 |
| All | 45 | 38 | 9.67 | 10 | 10 | 9.89 |

The ten job categories averaged 9.02 to 10 for intelligence, with only two to nine cases per category. The two lowest intelligence scores were 7.5 for a bindery and a glass rack move. The judge flagged the diagram and reason to request updates for the bindery, and the opportunity and reason to request updates for the glass racks. Nine jobs had at least one flagged judgment. A 10 for financial checks means the asserted inputs and outputs agreed. No part of this exercise verifies commercial performance or live email delivery.

Median assessment time was 6.77 seconds and p95 was 9.10 seconds including validation. Estimated cost was $0.54 for the final 45 responses and their Decisions reviews. Those reviews only run during evaluation. A separate browser regression replay of 135 archived responses during development preserved the earlier 132 clean results, two priority misses and one timeout. Those archived responses predate the financial schema and are excluded from the table.

## Compare review models

See the [December 17 benchmark and per-case scores](job-advice-dec17.md) for the measured tradeoffs.

The benchmark uses 135 synthetic descriptions. Run the screening suite before changing prompts. It checks the original jobs, 13 difficult scenarios and 192 permutations of ordinary staffing, price and workflow language. Sensitive details late in otherwise safe descriptions are negative controls. The Playwright fixtures exercise the real homepage and screen, intercept requests locally and validate private request and verification bodies. The greenhouse test uses the production response parser with simulated provider responses. These tests measure application behavior independently of model accuracy.

### Long descriptions

The long suite is part of the full set. Keep its results separate so short inputs cannot hide failures. Freeze the expected work, site, goals, critical constraints and exceptions before comparing models. Use additional unseen tasks for the next model selection. Mark changes to fixtures when comparing with past runs.

| Case | Characters | What must survive |
|---|---:|---|
| Frozen cartons | 5,001 | Staffed freezer door, traffic, current site and future building |
| Rental returns log | 5,394 | Normal team rate, ticket mismatch and site after 40 exceptions |
| Footwear returns | 5,551 | Resale quality, output, current staff and separate limits |
| School bindery | 7,090 | Sustained output, machine speed as a distractor, first copy held for a person |
| Greenhouse | 7,402 | Seedling loss, normal output, current staff, service and setup limits |
| Costume warehouse | 10,000 | Hidden tags, no intervention until morning, site near the end and no invented minimum rate |

Use `--live sol-low --goals` for eight jobs with mixed objectives, time limits, quality rates, exception counts and missing measurements. Check the order of the goals against the customer's priorities. The replay checks that the private request preserves the supporting excerpts, including comparison words. When shift lengths vary, compare totals per shift and leave hourly figures unset. An unknown starting value should show only the target. No extra model call is needed on the customer path.

The commands below run the full set. To run just the six long jobs, change `--live sol-low` to `--live sol-low --long`. This smaller run makes at most six paid provider requests. Use `--live sol-low --stress` for the 13 difficult jobs, including a mixed quality and output goal with retained staff, a wage and two separate budgets. Use `--live sol-low --validation` for six separate everyday descriptions including close matches and misleadingly similar operations. The validation cases are outside the full suite. The scorer and replay identify the suite from the rows. The metrics report includes separate counts for long jobs. A missing review, incorrect category or goal, wrong site or missing expected figures fails replay. Reviewers still grade usefulness independently. A simulated outage belongs in the offline tests and never counts as a successful model answer.

```sh
npx vitest run server/tests/job-advice-benchmark.test.ts
mkdir -p work
npx tsx scripts/qa/compare-job-advice.ts --live sol-low > work/run.jsonl
npx tsx scripts/qa/score-job-advice.ts work/run.jsonl --metrics
npm run build
npx tsx scripts/qa/replay-job-advice.ts work/run.jsonl > work/replay.jsonl
npx tsx scripts/qa/score-job-advice.ts work/run.jsonl > work/review.jsonl
# Fill in both boolean grades on each line of review.jsonl.
npx tsx scripts/qa/score-job-advice.ts work/run.jsonl work/review.jsonl
```

The browser replay captures only the visible answer and a structured description of the diagram for grading. It also tests the private request with simulated email verification. Check for missing rows and failures before interpreting the results. The under-ten-second metric measures provider and validation time, excluding the browser and network to the site.

For a separate paid second opinion run the following command on a complete synthetic replay only.

```sh
npx tsx scripts/qa/judge-job-advice.ts --live work/replay.jsonl > work/decisions.jsonl
```

This makes one Luna Decisions request per displayed assessment, up to 135. It grades insight, opportunity, technical challenge, operational constraints, scope of evidence, diagram accuracy when present, motivation to request updates and technical plausibility. The judge sees the synthetic task and visible result. It skips clarifications and fallbacks. Keep those cases in the overall accuracy and timing counts. A diagram grade covers the labels and routes, not the pixels. Use the flags to direct human review. The judge can miss mistakes and penalize valid answers, particularly for long jobs. It never affects a live answer or gates a release.

The model comparison runs up to 405 requests with a configured key. The default group `low` runs Luna, Terra and Sol concurrently in rotating launch order. To compare the same three with medium reasoning, append `medium` after `--live`. To test a single configuration, append `sol-low`, `sol-medium`, `sol-high` or `astra-low` instead (at most 135 requests). Use separate files for each run. The scorer reads the group from the output and refuses mixed runs. Provider throttling pauses all lanes before the next job. The failed attempt still counts, and the report lists rate limits and timeouts separately. An exhausted account balance stops the run. Incomplete runs cannot be scored as a full evaluation.

Each candidate gets a single Responses call with the same screened task, prompt, output limit, validation and deadline of ten seconds for short tasks or fifteen seconds for longer tasks. The JSONL contains synthetic results and timings. Keep it separate from customer data and out of git.

Review the shuffled sheet without opening the run file. Mark `accurate` true only if the assessment reflects the stated work and site, preserves the constraints and avoids invented facts. Mark `useful` true only for an accurate answer that explains what remains uncertain or asks a question that could change the decision. Reject vague restatements, repeated questions and unsupported claims. Record ambiguous calls for adjudication. These judgments need representative customer review before a rollout decision.

The scorer checks completeness and treats failures as zero for both grades. Compare nearest-rank median and p95 elapsed times across all attempts, including failed ones. USD estimates include returned usage from each provider call at the documented standard token rates, including rejected responses. Missing usage makes the total and per-useful estimate lower bounds. Refresh the rate table before reusing. Report final category, priority and work-site state separately from recommendation usefulness.

## Structured review benchmark on December 17

The first 106-case pass used an eight-second deadline. Both models delivered 100 reviews. Sol timed out on two detailed jobs and Astra on one. The second pass added a sourced target field, allowed fifteen seconds for longer descriptions and discarded bad optional questions separately. The table uses only that second pass. Counts include failures in the denominator. Costs are estimates from reported usage for both provider calls, with no missing usage in this pass. Elapsed time includes routing and validation and excludes browser overhead.

| Low reasoning | Delivered | Category | Primary goal | Median | 95th percentile | Total USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sol | 105/106 | 105/106 | 104/106 | 3.83 s | 4.88 s | $0.472 |
| Astra | 105/106 | 105/106 | 104/106 | 3.89 s | 4.95 s | $1.643 |

Sol missed the overnight priority on chilled freight. Its cooler trial failed the unattended recovery check. Astra inferred a quality priority on a plant job and lost the bakery floor review to validation. Later code preserves sourced steps on a weak trial and withholds the trial itself. These results precede that change and the explicit Quality selection added to three browser fixtures.

In a qualitative spot check of 24 paired cases with model names hidden, Sol produced 24 usable trials and Astra 23. The missing Astra trial counted against it. A useful trial addressed the operational constraint, avoided unsupported supplier or savings claims and asked a relevant question only where information was missing. This was an internal review of a selected subset. It does not measure customer preference or establish a statistically reliable winner.

Cases reviewed were serum, pills, pasta, pillow, shampoo, rice, lenses, king, fixed, rail, no-gap, janitor, uncertain, shirts, hotel, ceiling, night, correction, fragile, dallas, extended, detailed, boundary and washer. The two fully specified jobs got no additional questions from either model. On the 5,000-character job Sol took 10.99 seconds and Astra took 11.37 seconds. Keep Sol low as the default. Recheck with independent cases before adding an escalation call.

### Browser verification

Chromium exercised all 106 descriptions against a local production build across the initial replay and targeted retests. Four fixtures originally tried to select an answer that was unavailable. The shirt example now offers the bottleneck question even when shift duration is unclear. Three quality cases explicitly choose their priority before answering. Benchmark preflight now checks that the page can offer each answer. Two subsequent provider calls for those edited cases were rate-limited, so the retest also exercised the local fallback through private verification.

The Dallas replay checked the $22 wage in the browser, a 50% increase in output, Texas, a $35 per robot-hour service ceiling and a minimum of 112.5 good orders an hour. The screened text reached the review and private request intact. The private endpoint was mocked and the request parsed by its actual schema. No production jobs, private requests or messages were created.
