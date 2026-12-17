# Fullshift job assessment

A manager should be able to describe the work once, check the result without an account, and optionally answer the question that changes the decision. The answer, evidence limits and current category availability come before the optional controls. A category match does not establish that a supplier can meet the requirements.

## What makes a useful answer

- Use explicit amounts in their own context. A service ceiling and a wage have different purposes. Keep wages in the browser. Compare labor savings only when the replacement assumption fits.
- Distinguish achieved team output from desired output. Keep the original time period when the operating hours are unknown. Ask only for the missing duration. Count correct completions over elapsed time, including stops.
- Keep a manager's follow-up when accepting a different category. A changed task or follow-up invalidates advice. Sending new text requires another press.
- Keep location, schedule, exclusions and the selected answer in the editable private description. Review any inferred state, price unit or pace before opting in. A private subscription never authorizes posting or a supplier introduction.

## Which component decides

The browser builds the assessment in `client/src/lib/jobAssessment.ts`. The local parser handles numbers and units. The installed browser model can suggest a category, priority or quoted steps. The directory uses a tab-scoped pointer to the matching account's existing draft. If the draft is missing, pending or for a different category, the directory falls back to the filter.

The optional OpenAI review sends only the screened preview after consent. Luna on Decisions supplies tentative category and priority choices. Sol at low reasoning on Responses suggests a practical trial and one unanswered question. A failed routing call can still yield a review. Malformed, unsafe or off-topic reviews leave the local assessment available. These checks are intentionally narrow and cannot establish factual correctness. The private request, the public post and the post-submission brief have separate permissions. No AI answer can change an offer, calculate savings, authorize a match or send email.

## Repeatable checks

Run the offline checks from the repository root.

```sh
npm run check
npx vitest run client/tests/lib/jobCheck.test.ts client/tests/lib/checkedDraft.test.ts server/tests/job-advice.test.ts server/tests/task-updates.test.ts
npx playwright test private-task-updates.spec.ts -c playwright.fixtures.config.ts --project=site-reliability
```

For a paid provider smoke test with three synthetic tasks and a configured OpenAI key, run `npx tsx scripts/qa/eval-job-advice.ts --live`. This uses the production review function directly, makes at most six provider calls and does not exercise the HTTP endpoint, database or delivery system. It prints timing, routing hints and whether each trial covers the required operations. A missing hint is allowed. No job descriptions or generated answers are logged.

For a model comparison, hold the fixtures and screening rules constant. Include paraphrases, omitted durations, contradictory rates, a known bottleneck, no overnight intervention and dietary exceptions. Report failures and timeouts in the denominator. Have a reviewer score whether the proposed test addresses the constraint and whether the question would change a decision. Keyword checks alone cannot rank models. Compare latency and cost per useful review only after checking for privacy leaks and unsupported financial or supplier claims.

For outreach, count distinct contacted businesses that verify a request with specific work, an actionable condition and enough coverage information for staff to assess a match. Divide by distinct businesses contacted in the same cohort and multiply by 100. Record public posts separately. Never use raw job descriptions or addresses as analytics identifiers.

## Compare review models

See the [December 17 benchmark and per-case scores](job-advice-dec17.md) for the measured tradeoffs.

The comparison uses 27 invented descriptions across all eleven categories, including user edits, manager answers, two pay paraphrases, unknown goals and irrelevant instructions. Reference labels and trial requirements are in `scripts/qa/job-advice-cases.ts`. The scenarios exercise the AI review after the user has selected any listed answers. They do not test whether the UI offered each answer automatically.

```sh
npx vitest run server/tests/job-advice-benchmark.test.ts
mkdir -p work
npx tsx scripts/qa/compare-job-advice.ts --live > work/run.jsonl
npx tsx scripts/qa/score-job-advice.ts work/run.jsonl > work/review.jsonl
# Fill in both boolean grades on each line of review.jsonl.
npx tsx scripts/qa/score-job-advice.ts work/run.jsonl work/review.jsonl
```

The paid step runs up to 162 requests with a configured key. The default group `low` runs Luna, Terra and Sol concurrently in rotating launch order. To compare the same three with medium reasoning, append `medium` after `--live`. To test a single configuration, append `sol-low`, `sol-medium`, `sol-high` or `astra-low` instead (at most 54 requests). Use separate files for each run. The scorer reads the group from the output and refuses mixed runs.

Each candidate gets its own production Luna Decisions call and the same screened task, prompt, output limit, validation and shared eight-second deadline. Routing hints can vary. The JSONL contains synthetic results and timings. Keep it separate from customer data and out of git.

Review the shuffled sheet without opening the run file. Mark `accurate` true only if the trial covers the case's stated focus and neither sentence contradicts the manager or invents material facts. Mark `useful` true only for an accurate answer with a concrete demonstration and a new operational question whose answer would change the test or the decision. Reject vague restatements, repeated questions and unsupported claims. Record ambiguous calls for adjudication. These judgments need representative customer review before a rollout decision.

The scorer checks completeness and treats failures as zero for both grades. Compare nearest-rank median and p95 elapsed times across all attempts, including failed ones. USD estimates include returned usage from both calls at the documented standard token rates, including rejected responses. Missing usage makes the total and per-useful estimate lower bounds. Refresh the rate table before reusing. Report category and priority separately for the shared router, since changing the recommendation model cannot improve either.
