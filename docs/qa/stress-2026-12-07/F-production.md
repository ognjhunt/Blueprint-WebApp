# Lane F: production, controlled (2026-12-07)

Production writes: only the operator door's `test-job` and `test-company` on Blueprint's internal test company and one
internal test job (`itest-3bb8218c...3b36e1`, key `stress-2026-12-07-job-1`). Reads were counts and timestamps. No
simulation was asked for (no paid work). The public form was not used (step 4). Live site served `6ad263b`.

## Before (17:19Z)
| Check | Reading |
| --- | --- |
| Paid launch locks | 7 locks, none held |
| Deploys | `active_units: []`; latest receipt `iteration_e933d8216a81_door.json` deployed 16:08Z-ish (door deploy request 15:55:58Z) |
| Door requests | pending 0, processing 0, parked 0 (last 20 all completed) |
| Month's spend | $30.71 of the $300 line (10.2%), `admission_allowed: true`; World Labs $0.00, OpenAI $0.0026 |
| Capacity | `warning`: `account_spend_reconciliation_outside_tolerance` (digitalocean, gcp); gcp admission blocker `billing_reconciliation_provider_uncovered:gcp`; preflight lists 69 blockers / 274 warnings (`activation_intent_missing_for_active_release`, coverage unknown_or_partial) - for the owner, not a stop for this run |
| /health/ready, /health/outbox, /health | ready (0 blockers, 0.47 s), moving (none undelivered), healthy (0.26 s) |

## Counts (`outreach-counts.ts`, before; worker revision `6ad263b`)
- `companies_that_may_see_jobs`: **0** (12-03: 1). Applications 4: approved 3, declined 1; `approved_not_yet_in` 2 (decided 7 days ago, not signed in to the current Terms). So no outside company can see or answer a job today. The test company is no longer in the count because a marker takes it out of `companyMaySeeJobs` (`server/utils/internalTestCompany.ts:25-27`); the 12-03 "1" probably counted it or a company that has since changed - not verified.
- `site_jobs_not_test` 63 (12-03: 62), `listed_for_companies` 0 (12-03: 1). `intake_today` 0 real jobs today. No daily intake cap exists any more (removed 2026-12-02, owner; `outreach-counts.ts:23`), so none to report.
- Account deletion request: still `requested`, now **48 days old** (44 on 12-03); overdue alert delivered once. Privacy: still open, top of the owner list.
- Open ops alerts: 4 (same as 12-03). Withdrawals 1, acknowledged and deleted on the WebApp record.
- Outbox failed: 10, unchanged, all the 2026-09 ones; none since 12-03.
- Interest so far: companySends 10, views 8, introductions 4 (before my run), answers interested 4 / needs_something 2 / declined 1. `share_to_first_answer` median 1.8 h on 2 shared jobs.
- All site jobs `site_jobs_by_source` "none": no job yet carries a source tag.

## The test job (times from the post at 17:20:39Z, door request made)
Description 152 characters (asked 150): a humanoid-ready kitchen loading bowls and trays from a rack to shelves, ~200 a shift. `--footage-id pexels-37546341 --simulation on_request`.

| Step | Time (UTC) | From post |
| --- | --- | --- |
| Job published (`published_at_iso`) | 17:20:42 | 3 s |
| Job brief run (1 attempt, done) | 17:21:21 to 17:21:29 | 42 s to 50 s (12-03: 2 min 15 s) |
| `page` refused `internal_test_job_not_listed` | 17:21:38, 17:22:25 | |
| First `page` that worked (listed for the test company) | request 17:23:01 (read at 17:23:18) | between 1 min 46 s and 2 min 22 s (12-03: under 6.5 min) |
| Site's sentence on the page | present at that first read | (12-03 P-1: absent at 6.5 min; fixed) |
| Page's fit lines from the brief | catalog at 17:23:18; `job_brief` by 17:26:58 | see F-02 |
| Clip | ready, 29.6 s, 720 x 1280 | |
| Simulation | "There is no simulation for this job." | never asked for |

Door call round trip 15-16 s each. Test company steps and emails (outbox kind, created -> sent, from the page's own outbox list; each sent once):

| Step | Time | Email |
| --- | --- | --- |
| `ensure` | 17:21, existing record | none |
| `send` | 17:24:51 | `robot_team_new_task` 17:24:51 -> 17:25:52 (61 s) |
| `answer interested` | 17:25:06 | `company_answered` created 17:25:06, **cancelled**, never sent (see F-03) |
| `accept` | introduction 17:25:23 | `introduction_made_company` and `introduction_made_site` created 17:25:23 -> sent 17:25:52 / 17:25:52 |
| `outcome-questions --day 14` | queued 2 (company, site) | `job_outcome_question` x2 17:25:54 -> 17:26:51 |
| `site-link` | returned a signed capture-upload link | not opened; link not recorded here |

No email failed. Outbox delta over the run: sent 186 -> 191, cancelled 1 -> 2, failed 10 -> 10. `billable_events` test_no_charge 3 -> 4 (no price on any).

What the company page says (read for sense): headline "Handle dishes", title "Dish handling opportunity", task family "Dish handling", the site's sentence quoted whole, "Shared December 7, 2026", country, video ready, "There is no simulation for this job.", the line that the site's name, address and contact come only when both agree to meet, seven "What a visit must confirm" lines (generic: where picked/placed and heights, heaviest/most fragile item, floor space and ceiling, power and network, machines to connect, who works nearby, the way in). After the brief arrived: three fit lines, `brief:dish_route` stated ("from a dish rack into shelves at counter height"), `dish_fragility` and `nearby_people` not stated. These make sense for the job. Weight, size, times an hour, hours a day show "not stated" before the brief and the questions the brief asks are the two not-stated ones.

## After (17:27Z)
/health/ready ready (0.76 s), /health/outbox moving, /health healthy. Door requests 0/0/0, no active deploy, no lock held, spend $30.71 unchanged, World Labs $0.00. Test job state: published, brief done, introduced (test event), outcome questions sent, no simulation, nothing in flight.

## Step 4: the public form (not done)
A job posted at `/post` from the test inbox is NOT an internal test job:
- The marker `internal_test` is written only by the signed internal route: `server/utils/internalTestJob.ts:8-9`; the form handler reads it only from `res.locals`, which only that route sets (`server/routes/inbound-request.ts:1074-1076`, `server/routes/internal-test-jobs.ts:181`). It is "never from a request body".
- The inbox address is matched only for delivery of already-marked jobs (`internalTestJob.ts:17-19`, `internalTestCompany.ts:78-80`), not to mark a job.
So a form job from that inbox would be an ordinary real job, listable to any approved company once its checks clear, and its emails would go to whoever reads the inbox. Not posted; nothing guessed or read. (Today no outside company can see jobs, but that can change.) The form's timings (post -> first email -> brief -> A few taps -> listed) remain harness-only.

## Step 5: public pages (Playwright, deviceScaleFactor 2, `test-results/F/`)
`/`, `/post`, `/jobs` at 390 and 1280: all HTTP 200 (1.6-4.9 s to network idle), no horizontal overflow, **no console errors or warnings, no failed requests**. Screenshots `test-results/F/{home,post,jobs}-{390,1280}.png` (full page). `/post` at 390 reads cleanly: three steps (Describe, A few taps, Live), example chips scroll sideways, "Add details", address, email, "Post my job". `/jobs` says "No live jobs right now" above the Sample jobs (consistent with 0 listed jobs).

Sample videos (six tabs: Pack orders, Portion meals, Sequence parts, Palletize cases, Move totes, Feed the sorter), press Play on each at both widths: the iframe loads `youtube-nocookie.com/embed/<id>?autoplay=1&mute=1` for all six and every player shows **"Video unavailable - This content isn't available."** (12 of 12). Screenshots `test-results/F/jobs-video-{390,1280}-{1..6}.png`. YouTube's oEmbed answers 200 for all six ids from this machine, so the videos exist publicly; the player failure is probably this harness (headless, no media or blocked player assets), but I cannot prove a real visitor's browser plays them. Needs a look in a real browser by the owner. Scripts: `e2e/qa-stress/F-public-pages.mjs` (its video section only reached the first video; superseded) and `e2e/qa-stress/F-sample-videos.mjs`.

## Findings
| id | severity | summary |
| --- | --- | --- |
| F-01 | person stuck (to confirm) | All six sample videos show "Video unavailable" in the harness; real browsers not checked. Ids are public (oEmbed 200). `SAMPLE_JOBS`, `client/src/lib/publicCopy.ts:118+`. Confirm by hand before outreach. |
| F-02 | wrong or confusing | A company opening a new job at ~2.5 min sees the headline and catalog fit lines ("not stated" x4) though the brief run ended at 50 s; fit lines from the brief appeared by ~6 min (not timed finer). Sentence now appears at once (P-1 improved). |
| F-03 | wrong or confusing (by design, check) | `company_answered` to the site is cancelled when the introduction is pressed before it is sent (`jobCompanies.ts:257-300`, "untrue once introduced"); here the site would get only "Meet {company}". On 12-03 the same sequence sent both. Not a bug by the code; the timing differs by outbox pass. |
| F-04 | wrong or confusing | A job with `--simulation on_request` shows "There is no simulation for this job." where 12-03 said "A simulation of the site is built when a company asks for one." Say which is intended: the new line tells a company nothing can be asked for. |
| F-05 | info (owner) | `companies_that_may_see_jobs` is 0 and `listed_for_companies` 0: no outside company can answer a site today; 2 approved companies are not yet signed in to the current Terms (7 days). |
| F-06 | privacy (owner) | The account deletion request is open at 48 days (30-day limit). Still the first item. |
| F-07 | info (owner) | Capacity warns: spend reconciliation outside tolerance, gcp uncovered; host preflight shows 69 blockers (`activation_intent_missing_for_active_release`). Spend itself is 10.2%. |

## Not tested
- Public form post at `/post` (unsafe: not marked internal, see step 4); so form-side timings, "A few taps" on production, the first email to a site, and the detail-field joining on live.
- Real-browser playback of the sample videos.
- Simulation (paid), not asked for.
- Opening the `site-link` page, and answering the outcome questions.
- Any real site or company path; counts only.
