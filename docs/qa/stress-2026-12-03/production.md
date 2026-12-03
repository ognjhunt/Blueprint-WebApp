# Production, controlled (2026-12-03)

The only production writes were through the operator door's `test-job` and `test-company`, on Blueprint's internal
test company and an internal test job. Production reads were counts and timestamps only: no real site's or company's
name, email, phone, address or description is printed here or was printed in the session. No simulation was asked
for, so no paid World Labs or GPU work started.

## Before (16:27Z)

| Check | Reading | Rule |
| --- | --- | --- |
| Paid launch locks | none held (every `vast_*` lock `held: false`) | abort if any held: passed |
| Deploys | `active_units: []`; latest receipt `iteration_9ca8127a60fa_door.json`, deployed | abort if one is running: passed |
| Door requests | pending 0, processing 0, parked 0 | none in flight |
| Month's spend | $10.39 counted of the $300 alert line (3.5%), `admission_allowed: true` | abort above 80%: passed |
| Capacity | `warning`: `gcp_spend_unverifiable` (budget report stale) and `account_spend_reconciliation_outside_tolerance` (DigitalOcean) | warnings only; noted for the owner |
| `/health/ready` | `ready`, 0 blockers, 0.50 s | |
| `/health/outbox` | `moving`, oldest undelivered: none | |
| `/health` | `healthy`, 0.20 s | |

## The test job (operator door `test-job`)

`--idempotency-key stress-2026-12-03-job-1 --footage-id pexels-37546341 --simulation on_request`, a 140-character
carton-palletizing description. Request `20261203T162832Z-test-job-3010a3d3`, job `itest-d29ab7a9…8313`.

| Step | Time (UTC) | From the post |
| --- | --- | --- |
| Door request made | 16:28:32 | 0 s |
| Job published (`published_at_iso`) | 16:28:36 | 4 s |
| Job brief (1 attempt, done) | 16:30:47 to 16:30:59 | 2 min 15 s to 2 min 27 s |
| First `test-company send` | 16:29:17 | refused `internal_test_job_not_listed` (the clip was not made yet) |
| Listed for the test company (first page read that worked) | by 16:35:02 | under 6 min 30 s |
| Clip | ready: 29.6 s, 720 × 1280 | |
| The site's sentence on the company page | absent at the 16:35 read; present at the next read (~16:38) | see observation P-1 |
| Simulation | `not_finished`, "A simulation of the site is built when a company asks for one." | never asked for |

## The test company (operator door `test-company`)

Each door call took 15 to 16 s round trip.

| Step | Result | Email (outbox kind, created → sent) |
| --- | --- | --- |
| `ensure` | done, existing record (`created: false`) | none |
| `send` | done, 16:36:45 | `robot_team_new_task` 16:36:45 → 16:37:18 |
| `answer --state interested` | done | `company_answered` (to the internal test site inbox) 16:37:00 → 16:37:18 |
| `accept` | introduction 16:37:17 | `introduction_made_company` and `introduction_made_site` 16:37:17 → 16:38:19 |
| `outcome-questions --day 14` | 2 queued (company, site) | `job_outcome_question` × 2, 16:37:31 → 16:38:18 |

Every email of the job was sent once; none failed. `introduction_made_site` was `held` for under a minute before it
was sent: it waits for the company's email to go first (the held status `waiting_for_company_email`, `captureOutbox.ts`).

## Counts (read-only, `scripts/ops/outreach-counts.ts` and a cursor read)

| Reading | Value | What it means |
| --- | --- | --- |
| `companies_that_may_see_jobs` | 1 | only the internal test company: **no outside company can see a job yet** (supply; owner list) |
| `site_jobs_not_test` / `listed_for_companies` | 62 / 1 | most older jobs are not listed: `older_statement` 15, `job_ended` 12, others |
| `intake_today` | 0 site jobs started today | no real site posted today before 16:30Z |
| `withdrawals` | 1, acknowledged and deletion confirmed on the WebApp record | the host side is Pipeline PR #3774, still open (owner list) |
| `account_deletion_requests` | 1, `requested`, 44 days old; its overdue alert was delivered | **privacy: a deletion request past 30 days** (owner list, first) |
| `outbox` | sent 175, failed 10, cancelled 1 | the 10 failures are 2026-09-19 to 09-22 (`video_received` 4, `progress_update` 4, `scene_ready` 2), all "send failed": none since |
| `billable_events` | void 1, `test_no_charge` 2 (before this run) | no price on any (`priceUsd: null`) |
| `ops_alerts` | 4 open | not read further |

### Due-time backfills (`automationCursors/*_due_backfill*`, new in production)

| Cursor | First pass | Current scan began | Complete |
| --- | --- | --- | --- |
| `job_outcome_questions_due_backfill` | 03:15:14Z | 16:17:53Z | not yet |
| `job_thumbnail_due_backfill` | 03:04:07Z | 16:31:15Z | not yet |
| `site_company_research_due_backfill` | 03:04:07Z | 16:31:15Z | not yet |
| `website_job_window_due_backfill_grants` | 03:02:59Z | 16:30:54Z | not yet |
| `website_job_window_due_backfill_sites` | 03:02:59Z | 16:30:54Z | not yet |

Each is moving: a new scan starts every pass, and none is stuck mid-scan. By design a backfill is complete only on a
scan that begins a day after its first (`DUE_BACKFILL_SETTLE_MS`, `dueSweep.ts`), so the earliest completion is about
03:03Z on 2026-12-04. Read again after that.

### The spend-counter change-over (`agentSpendWindows`, new in production)

`counting_since` is 16:28:49Z today: the first model run since the deploy was this test job's. Production had no model
run between the deploy and the test job, which matches `intake_today 0`. Until 25 hours after that (about 17:29Z on
2026-12-04) the runtime also reads recent runs and takes the larger figure (`spend-windows.ts`). Two hour documents
exist; no unknown runs.

## Not done in production

- **The public start form with the internal test inbox (allowed up to 2 posts).** Not done: the inbox is a production
  setting (`INTERNAL_TEST_COMPANY_EMAIL`) this session cannot read, and guessing an address could reach an outside
  party. Its timings are measured on the harness instead (`matrix.md`).
- **The paid simulation path.** Not run: it needs the owner's yes in this conversation, which was not given.

## Observation P-1: the description reaches a company only after its name check

At the first company page read (16:35:02Z, 6.5 minutes after the post) the page had no site sentence, and its fit
summary came from the catalog. At the next read the sentence was there and the fit summary came from the job brief.
The page fails closed, which is correct (privacy): a company sees no word of the site until the name check clears it.
But a company that opens a job in its first minutes sees only the headline and the catalog's fit lines, with nothing
saying the description is still being checked. Recorded as a finding (flag, not a stop).
