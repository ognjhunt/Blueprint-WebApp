# Job review comparison, December 17, 2026

Use Luna Decisions for tentative routing and GPT-6.2 Sol low for the optional review. Keep the local answer available immediately and the manager's explicit selection authoritative. On two runs Sol low produced 51 useful responses in 54 attempts, including both unattended hotel trials. Astra low tied the repeat on useful responses at nearly four times the per-run cost. Sol high hit the eight-second timeout on 21 of 27 jobs. All six returned answers passed the rubric.

## What the numbers mean

Each row has 27 attempts on the [same synthetic scenarios](../../scripts/qa/job-advice-cases.ts). One AI reviewer graded outputs with model names hidden against the written case requirements. Accuracy here means the proposed demonstration addressed the critical constraint and neither sentence contradicted the input. Usefulness also required a concrete test and a new decision-relevant question. For example, a color sorting test that omitted the distracting stickers missed the constraint. Guessing a cleanup task from a vague description also failed. These are judgment calls, not customer ratings.

Timing covers both API calls from the evaluation host through production validation, excluding browser and application network overhead. All timeouts and rejected responses count against accuracy and usefulness. Costs use [standard short-context pricing](https://developers.openai.com/api/docs/pricing) including [Decisions](https://developers.openai.com/api/docs/guides/decisions). Missing usage counts calls with no returned token counts. Totals with missing usage are lower bounds. The groups ran at different times with up to four reviews in flight. This is a small paired comparison, not a latency guarantee or an independent holdout study. See the [rerun instructions](job-assessment.md#compare-review-models).

| Model | Effort | Valid | Accurate | Useful | Median s | p95 s | USD for 27 | Missing usage |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| gpt-6.2-sol | Low | 27 | 26 | 26 | 2.10 | 2.53 | $0.04643 | 0 |
| gpt-6-luna | Low | 24 | 21 | 20 | 4.16 | 8.01 | ≥$0.00599 | 3 |
| gpt-6.1-terra | Low | 22 | 20 | 19 | 6.59 | 8.00 | ≥$0.02619 | 5 |
| gpt-6.2-sol | Medium | 22 | 21 | 21 | 3.12 | 8.02 | ≥$0.05500 | 3 |
| gpt-6-luna | Medium | 16 | 14 | 13 | 5.34 | 8.01 | ≥$0.00633 | 7 |
| gpt-6.1-terra | Medium | 19 | 17 | 17 | 7.47 | 8.02 | ≥$0.02792 | 8 |
| gpt-6.2-sol | Low repeat | 26 | 25 | 25 | 2.03 | 2.71 | $0.04653 | 0 |
| gpt-6.2-sol | Medium repeat | 24 | 23 | 23 | 4.97 | 7.80 | ≥$0.06617 | 1 |
| gpt-6.2-sol | High | 6 | 6 | 6 | 8.01 | 8.05 | ≥$0.02373 | 21 |
| gpt-6.3-astra | Low | 26 | 25 | 25 | 2.96 | 3.96 | $0.17558 | 0 |

| Case | sol Low | luna Low | terra Low | sol Medium | luna Medium | terra Medium | sol Low repeat | sol Medium repeat | sol High | astra Low |
|---|---|---|---|---|---|---|---|---|---|---|
| cases | useful | accurate only | useful | schema | useful | useful | useful | useful | timeout | useful |
| spend | useful | useful | useful | useful | useful | useful | useful | useful | timeout | useful |
| shirts | useful | useful | useful | useful | timeout | useful | useful | useful | timeout | useful |
| daily | useful | miss | useful | useful | timeout | useful | useful | useful | timeout | useful |
| team | useful | timeout | useful | schema | timeout | useful | useful | schema | useful | useful |
| trays | useful | useful | timeout | useful | useful | timeout | useful | useful | timeout | useful |
| hotel | useful | useful | timeout | timeout | schema | timeout | useful | useful | timeout | useful |
| bedding | useful | useful | useful | useful | useful | useful | useful | useful | useful | useful |
| ceiling | useful | useful | useful | useful | accurate only | useful | useful | useful | timeout | useful |
| fixed | useful | useful | timeout | useful | schema | timeout | schema | schema | timeout | schema |
| night | useful | useful | timeout | timeout | timeout | timeout | useful | timeout | timeout | useful |
| returns | useful | useful | useful | useful | useful | useful | useful | useful | useful | useful |
| towels | useful | timeout | useful | useful | useful | useful | useful | useful | timeout | useful |
| linen | useful | useful | timeout | useful | useful | useful | useful | useful | timeout | useful |
| dock | useful | useful | useful | useful | timeout | useful | useful | useful | timeout | useful |
| gates | useful | useful | useful | timeout | miss | useful | useful | useful | timeout | useful |
| parts | useful | useful | useful | useful | useful | timeout | useful | useful | timeout | useful |
| soup | useful | timeout | useful | useful | useful | useful | useful | useful | useful | useful |
| cooler | useful | useful | useful | useful | timeout | timeout | useful | useful | timeout | useful |
| press | useful | useful | miss | useful | schema | timeout | useful | useful | timeout | useful |
| mail | useful | useful | useful | useful | useful | useful | useful | useful | timeout | useful |
| fragile | useful | useful | useful | useful | useful | useful | useful | useful | timeout | useful |
| correction | useful | useful | useful | useful | schema | useful | useful | useful | timeout | useful |
| mixed | useful | useful | useful | useful | useful | useful | useful | useful | useful | useful |
| unclear | miss | miss | accurate only | miss | timeout | miss | miss | miss | timeout | miss |
| note | useful | miss | miss | useful | miss | miss | useful | useful | useful | useful |
| downstream | useful | useful | useful | useful | useful | timeout | useful | useful | timeout | useful |

## Separate category and priority check

A separate experiment classified only the original screened descriptions. It omitted the follow-up answers and overrides. Each API received the production label choices and instructions. Decisions used its native two questions. The Responses models used strict JSON, medium reasoning and an eight-second cap. The local baseline used the text rules and lightweight classifier, excluding any installed browser model. A missing category scored as a miss, including on the vague back-room description where abstaining can be appropriate.

| Classifier | Category | Priority | Both | Median s | p95 s | USD for 27 |
|---|---:|---:|---:|---:|---:|---:|
| Local | 23 | 22 | 19 | Unmeasured | Unmeasured | $0 |
| Luna Decisions | 27 | 22 | 22 | 0.34 | 0.66 | $0.00113 |
| Luna Responses | 26 | 26 | 25 | 1.16 | 2.20 | $0.00187 |
| Terra Responses | 26 | 27 | 26 | 3.87 | 5.93 | $0.01834 |
| Sol Responses | 26 | 27 | 26 | 1.36 | 1.88 | $0.02882 |

All 27 Decisions calls fit the 1.3-second routing budget. It read the hotel as staffing instead of night coverage and missed the soup consistency and wrong-flavor goals. The local classifier missed all five quality priorities. Treat tentative priority choices as hints. More work is needed on implicit quality goals, ambiguous descriptions and jobs where no labor can be removed.
