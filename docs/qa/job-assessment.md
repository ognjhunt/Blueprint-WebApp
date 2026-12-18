# Fullshift job assessment

A manager should be able to describe the work once, check the result without an account, and optionally answer the question that changes the decision. The answer, evidence limits and current category availability come before the optional controls. A category match does not establish that a supplier can meet the requirements.

## What makes a useful answer

- Use explicit amounts in their own context. A service ceiling and a wage have different purposes. The AI sees prices and wages the owner types in the description. Pay entered only in the calculator stays in the browser. Compare labor savings only when the replacement assumption fits.
- Distinguish achieved team output from desired output. Keep the original time period when the operating hours are unknown. Ask only for the missing duration. Count correct completions over elapsed time, including stops.
- Keep a manager's follow-up when accepting a different category. A changed task or follow-up invalidates advice. Sending new text requires another press.
- Keep location, schedule, exclusions and the selected answer in the editable private description. Review any inferred state, price unit or pace before opting in. A private subscription never authorizes posting or a supplier introduction.

## Which component decides

The browser builds the assessment in `client/src/lib/jobAssessment.ts`. The local parser handles numbers and units. The installed browser model can suggest a category, priority or quoted steps. The directory uses a tab-scoped pointer to the matching account's existing draft. If the draft is missing, pending or for a different category, the directory falls back to the filter.

Pressing **Check my job** on the homepage starts one OpenAI review of the description after contact screening. It includes any wages or budgets in that description. Typing, opening a link, editing and reloading do not send text. A new press after edits includes the current answers and corrections. A single Sol low call on Responses reads the full screened description. It returns a short description of the work anchored to a quote, category, priority, workflow, a possible approach, the main limitation and a reason to request an update. The result page builds the headline. A positive headline requires a current report that Sol identified as relevant to the requested operation on comparable items. The report is attributed directly below it. Otherwise the page says that Fullshift hasn’t verified this work. It never turns a lack of evidence into a claim that a task is impossible. Offer availability comes from published listings.

The workflow can show a sequence or two alternative paths after a check. An incomplete decision is hidden so exceptions never become mandatory steps. Distinct action icons illustrate the steps. When a symbol would repeat or an action has no symbol, the page numbers the steps. A company report appears in the answer only when it supports a step in this job. A question appears only when an answer could change the recommendation. **Update answer** rechecks the screened job with the clarification and keeps both in the draft. Sol extracts steps, constraints, bottlenecks, exceptions, quantities, retained staffing and future plans as short quotes. The server checks each quote against the input. The separate matching copy omits monetary amounts and keeps the operational facts. Service and setup limits use structured fields. The browser uses a sourced output target to fill a missing pace when the period is explicit and the numbers agree. It computes the rate locally. A selected priority or category takes precedence.

A job can have a related demonstration even when there is no confirmed provider. Keep the list of reviewed source pages in `client/src/data/jobDemos.ts`. Inspect the actual demo, describe only the step shown, identify the team and date the review. Use the publisher’s public link preview or poster for each video. The preview route fetches only those fixed images, with no customer information, and caches them for one hour. The play button and source link still work if a poster fails. The customer’s browser contacts the publisher only when they open the link.

The same AI assessment can return one demo ID and its supporting step from the current job. A weak comparison should return no selection. Unrecognized IDs, uncertain work, future steps and expired entries produce no link. The demo never supplies an offer, changes a match or triggers an email. Use `--live sol-low --demos` for eight independent checks of selected and omitted links. These descriptions are separate from the full benchmark.

The provider budget is eight seconds for short tasks and fifteen seconds for tasks of at least 1,200 characters. The browser allows three more seconds for connection and attestation. The progress message changes after four seconds. A task can contain up to 10,000 characters plus 512 for reviewed corrections and answers. The site never shortens the text to meet the time budget.

The same Sol response selects the current work site’s state from the description. The server accepts only a US state name or code copied from the task. A city alone, a shipping destination or multiple current states should leave it blank. The optional job state appears alongside email when missing. Customers can correct a known state under **Edit details**. The email and any manually selected state stay out of the AI request.

Results compare published coverage against a single stated US state, and comparable rates and speeds against explicit limits. Unspecified coverage, sustained output and exact fit remain unconfirmed. The private request suggests a stated budget, required pace or quoted exception, all editable.

A returned review applies to the same draft and answers only. The directory can reuse the screened interpretation in memory while the tab stays open. A reload can recover the underlying draft without storing the AI response. Editing the private description removes stale AI annotations. A pending verification uses a snapshot of the original request.

Malformed, unsafe or off-topic reviews leave the local assessment available. These checks are intentionally narrow and cannot establish factual correctness. The private request, the public post and the post-submission brief have separate permissions. No AI answer can change an offer, calculate savings, authorize a match or send email.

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

This makes one Luna Decisions request per displayed assessment, up to 135. It grades insight, opportunity, technical challenge, scope of evidence, diagram accuracy when present, motivation to request updates and technical plausibility. The judge sees the synthetic task and visible result. It skips clarifications and fallbacks. Keep those cases in the overall accuracy and timing counts. A diagram grade covers the labels and routes, not the pixels. Use the flags to direct human review. The judge can miss mistakes and penalize valid answers, particularly for long jobs. It never affects a live answer or gates a release.

The model comparison runs up to 405 requests with a configured key. The default group `low` runs Luna, Terra and Sol concurrently in rotating launch order. To compare the same three with medium reasoning, append `medium` after `--live`. To test a single configuration, append `sol-low`, `sol-medium`, `sol-high` or `astra-low` instead (at most 135 requests). Use separate files for each run. The scorer reads the group from the output and refuses mixed runs. Provider throttling pauses all lanes before the next job. The failed attempt still counts, and the report lists rate limits and timeouts separately. An exhausted account balance stops the run. Incomplete runs cannot be scored as a full evaluation.

Each candidate gets a single Responses call with the same screened task, prompt, output limit, validation and deadline of eight seconds for short tasks or fifteen seconds for longer tasks. The JSONL contains synthetic results and timings. Keep it separate from customer data and out of git.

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
