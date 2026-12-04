# Production (2026-12-04): read-only counts

Part H of the brief limits production to reads. Nothing was posted: no `test-job` or `test-company` through the
operator door, no post through the public start form, no simulation asked for and no model run. Every read below is a
count or a timestamp, taken through the Pipeline repo's `scripts/operator_door.py` (never SSH) and the site's public
`/version.json`. No site's or company's name, email, phone, address or description was printed or kept.

## What is live

| Read | 14:36Z (start) | 15:35Z | 16:16Z | 20:18Z (end) |
| --- | --- | --- | --- | --- |
| WebApp `version.json` `git_sha` | `f5b7c83` | `ba519be` (built 14:48:05Z) | `ba519be` | `ba519be` |
| `main` head | `ba519be` (merged 14:36:30Z) | `ba519be` | `ba519be` | `ba519be` |
| CI on `main` at `ba519be` | | 9 jobs success, 1 skipped | | |
| Pipeline active release (door `status`) | `9ca8127a` | | | `9ca8127a` |

The brief asked for `ba519be` or later live: it was building at the start and live by 15:35Z, so S-31 (place
suggestions on a phone) and S-32 (the new-video page) from 2026-12-03 are live. This branch is based on `ba519be`.
A push to the branch alone starts no CI run in this repository; once the pull request (#1507) was open, each push ran the
pull request's checks (build, check, rules-emulator, release-scope, test, e2e, core-journey). The checks named in each
commit were also run here.

## Door status at the start (14:37Z)

| Line | Value |
| --- | --- |
| Capacity level | `warning`: one alert, `account_spend_reconciliation_outside_tolerance` (DigitalOcean and GCP) |
| Account spend this month | $15.45 counted of the $300 line (5.2 %), nothing held, admission allowed |
| GCP | $6.38 observed of $100 |
| OpenAI | $0.002 this month |
| World Labs | $0, no attempt this month |
| Break-glass | none unreported |

`gcp_spend_unverifiable`, on the 2026-12-03 owner list, is no longer listed; the reconciliation warning stands.

## Counts (outreach-counts, about 15:40Z)

| Count | 2026-12-03 | 2026-12-04 | Reading |
| --- | --- | --- | --- |
| `companies_that_may_see_jobs` | 1 | 1 | only Blueprint's internal test company (supply: owner list) |
| `site_jobs_not_test` / listed for companies | 62 / 1 | 62 / 1 | no new site job since the last run |
| site jobs by state | | not listed: older statement 40, ended 17, closed by the site 2, permission withdrawn 1, no job sentence 1; listed 1 | |
| `applications` | | 4, all approved; none waiting | |
| `withdrawals` | 1, acknowledged, deleted on the WebApp record | the same | the host side waits on Pipeline PR #3774 (owner list) |
| `account_deletion_requests` | 1, `requested`, 44 days | 1, `requested`, **45 days**; its overdue alert delivered | privacy: still past the 30-day line (owner list, first) |
| `outbox` | sent 175, failed 10, cancelled 1 | sent 183, failed 10, cancelled 1 | the 10 failures are still the 2026-09-19 to 09-22 ones; none since |
| `billable_events` | void 1, `test_no_charge` 2 | void 1, `test_no_charge` 3 | the third is the 2026-12-03 production test meeting; no price on any (`priceUsd` null) |
| `introductions` | | 4 | |
| answers | | interested 4, needs something 2, declined 1 | |
| `ops_alerts` open | 4 | 4 | not read further |
| intake today | | 0 site jobs started | the day's 40 first emails unspent |
| outreach log | | contacted 0, do-not-contact 0 | no outside party contacted |
| worker revision | | `ba519be` | the worker runs the live commit |

## Pipeline PR #3774

[ognjhunt/BlueprintCapturePipeline#3774](https://github.com/ognjhunt/BlueprintCapturePipeline/pull/3774), "Pointers stay
readable to the service account, and the clean-up unit repairs those that are not", is open, last updated
2026-11-27. The 2026-12-03 owner list named it as the host side of a withdrawal; the withdrawal PRs it follows
(#3762, #3769, #3773) were closed 2026-11-26/27. No Pipeline deploy was made in this run.

## At the end (20:18Z)

The same reads again (`output/qa-2026-12-04/prod/door-status-end.json`, `outreach-counts-2.json`), and the times of the
company applications, read as timestamps only (`applications-times-end.jsonl`: each one's status, when it was applied
and decided, and whether a rule or a person decided it; no name, email or website).

| Read | About 15:40Z | 20:18Z |
| --- | --- | --- |
| Door: capacity | `warning` (the reconciliation alert) | the same |
| Door: account spend this month | $15.45 of $300 | $15.79 of $300 (5.3 %), nothing held, no live instance, admission allowed |
| Door: break-glass | none unreported | the same |
| `applications` | 4, all approved | 4: 3 approved, **1 declined by a person at 20:06:08Z** |
| `companies_that_may_see_jobs` | 1 | **0** |
| Every other count (site jobs, withdrawals, deletion request at 45 days, outbox, billable events, meetings, answers, open alerts, intake today, outreach log) | | unchanged |

**No company may see jobs now.** A person declined a company application at 20:06:08Z, during this run; this run
changed nothing in production (all its writes were to the local emulators), so the decision is the owner's or a
colleague's. The one company that could see jobs in the morning was Blueprint's own test company; whether the
declined application is that one was not read, since telling them apart would mean reading who they are. Until a
company is approved again, a job a site posts is listed for no one: the site's page then shows its first look and where
the job stands, with no company to answer it (owner list, item 4).

