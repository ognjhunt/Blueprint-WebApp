# Bugs found on 2026-12-21

125 bugs (11 P1, 49 P2, 65 P3) found by reading and running the site at commit `acc0f35`. One file per bug. Nothing has been fixed.

23 more specs, numbered `SEC-…`, are not in this folder. They describe privacy and security problems that are still open, and this repository is public. The owner holds them. Where a spec here names one, read it before changing that code.

## How to use a spec

Each spec has the same parts: what happens, what should happen, the cause with file and line, when it happens, the evidence, a proposed fix with its traps, and acceptance checks. The proposed fixes were not built or tested. Line numbers are from commit `acc0f35`.

- **P1**: a main path fails, or work, money or answers are lost, with no way on for the person.
- **P2**: something is wrong or lost, with a way round it or on a narrower path.
- **P3**: small, rare or cosmetic, or a wrong record nobody acts on.

## Fix first

- [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md): in the production build nothing the Pipeline sends to the attachment sync is stored, a "rights blocked" verdict included. Ship it together with [BUG-029](BUG-029-a-site-whose-rights-review-is-blocked-is-reported-ready-for.md), [BUG-030](BUG-030-two-pipeline-syncs-for-one-job-at-the-same-time-lose-one-of.md) and [BUG-031](BUG-031-a-later-sync-that-carries-rights-review-status-null-lifts-a.md), which it hides today.
- [BUG-003](BUG-003-a-failed-first-attempt-in-one-video-format-locks-the-job.md), [BUG-004](BUG-004-a-video-that-was-stored-but-whose-journal-write-failed-is-a.md), [BUG-005](BUG-005-an-interrupted-second-video-can-never-be-resumed-retry-is.md), [BUG-006](BUG-006-after-send-a-new-video-no-preparation-status-can-ever-be.md) and [BUG-007](BUG-007-after-an-interrupted-recording-the-site-can-never-record-in.md): a site's video gets stuck with no way on.
- [BUG-001](BUG-001-an-ordinary-job-description-is-held-as-if-it-held-a-phone.md): ordinary job descriptions are held and not listed.
- [BUG-002](BUG-002-a-walkthrough-reading-that-gemini-refused-before-generating.md): about nine hours of Gemini being down blocks a job's reading, though no money was spent.
- [BUG-009](BUG-009-checking-a-second-job-from-the-home-page-loses-its-words-its.md), [BUG-010](BUG-010-an-offers-weight-limit-typed-as-25-kg-50-lb-or-1-000-is.md) and [BUG-011](BUG-011-words-typed-in-the-home-pages-job-box-before-the-scripts-run.md): what a person typed is lost, or saved as something else.

## Dates that matter

- [BUG-048](BUG-048-on-and-after-1-january-every-page-built-in-the-old-year-is.md) starts on **1 January 2027**: pages built in 2026 are redrawn from scratch and the start form loses what was typed. A new build on or after that day also ends it, until the next new year.
- [BUG-026](BUG-026-every-gemini-video-run-is-priced-at-a-flat-0-30-per-million.md): the gap between the recorded and the real Gemini price about doubles on **1 January 2027**.

## Fix together

- Pipeline sync: [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md), [BUG-029](BUG-029-a-site-whose-rights-review-is-blocked-is-reported-ready-for.md), [BUG-030](BUG-030-two-pipeline-syncs-for-one-job-at-the-same-time-lose-one-of.md), [BUG-031](BUG-031-a-later-sync-that-carries-rights-review-status-null-lifts-a.md)
- A video upload that fails part-way: [BUG-004](BUG-004-a-video-that-was-stored-but-whose-journal-write-failed-is-a.md), [BUG-005](BUG-005-an-interrupted-second-video-can-never-be-resumed-retry-is.md), [BUG-006](BUG-006-after-send-a-new-video-no-preparation-status-can-ever-be.md), [BUG-083](BUG-083-a-finished-upload-is-reported-as-we-could-not-confirm-that.md), [BUG-084](BUG-084-after-a-crash-mid-upload-the-site-is-told-wait-a-minute-for.md)
- Filming again on the same job: [BUG-003](BUG-003-a-failed-first-attempt-in-one-video-format-locks-the-job.md), [BUG-007](BUG-007-after-an-interrupted-recording-the-site-can-never-record-in.md), [BUG-037](BUG-037-a-connection-drop-while-filming-hides-the-recording-controls.md)
- Ending a recording: [BUG-038](BUG-038-finishing-a-recording-can-hang-on-uploading-0-pieces-left.md), [BUG-093](BUG-093-pressing-finish-when-the-job-no-longer-takes-video-replaces.md), [BUG-094](BUG-094-the-recorder-still-says-recording-after-the-phone-has-ended.md), [BUG-097](BUG-097-two-quick-presses-of-finish-save-the-film-without-its-last.md)
- Changing, cancelling and withdrawing a visit: [BUG-017](BUG-017-after-change-time-on-a-confirmed-visit-nobody-is-told-the.md), [BUG-018](BUG-018-cancelling-a-visit-and-recording-a-new-one-within-about-a.md), [BUG-019](BUG-019-withdrawing-a-job-leaves-its-planned-site-visit-in-both.md), [BUG-041](BUG-041-a-site-that-changes-the-visits-time-erases-who-is-coming.md)
- Time zones and dates a day off: [BUG-020](BUG-020-site-visit-times-default-to-the-wrong-time-zone-for-whole.md), [BUG-042](BUG-042-a-visit-recorded-by-the-site-can-be-saved-in-the-wrong-time.md), [BUG-069](BUG-069-the-visit-forms-date-picker-starts-at-tomorrow-in-utc-today.md), [BUG-096](BUG-096-dates-of-a-press-or-a-posting-are-shown-a-day-ahead-in-a-us.md), [BUG-100](BUG-100-a-deployment-mark-made-in-the-evening-is-dated-tomorrow.md)
- Final terms after a decline: [BUG-015](BUG-015-agreeing-final-terms-again-after-a-decline-leaves-the-site.md), [BUG-066](BUG-066-declining-changed-terms-also-stops-the-site-from-marking-the.md)
- The home page's job box handing over to the post page: [BUG-009](BUG-009-checking-a-second-job-from-the-home-page-loses-its-words-its.md), [BUG-046](BUG-046-a-video-added-on-the-home-page-is-dropped-without-a-word.md), [BUG-108](BUG-108-your-next-check-will-include-it-is-a-dead-end-no-check-can.md), [BUG-109](BUG-109-after-start-a-new-job-a-reload-fills-the-form-with-the-old.md)
- Pages that redraw and lose typing: [BUG-011](BUG-011-words-typed-in-the-home-pages-job-box-before-the-scripts-run.md), [BUG-048](BUG-048-on-and-after-1-january-every-page-built-in-the-old-year-is.md), [BUG-115](BUG-115-with-reduce-motion-on-the-example-controls-are-wrong-after.md), [BUG-121](BUG-121-sign-in-to-fleet-leads-to-the-fleet-only-by-email-google-and.md)
- Saves that overwrite what is being typed: [BUG-117](BUG-117-edits-typed-while-past-deployments-is-saving-disappear-under.md), [BUG-105](BUG-105-a-date-typed-right-after-save-in-job-settings-is-wiped-when.md), [BUG-114](BUG-114-rules-for-visitors-says-saved-over-a-tick-that-was-not-sent.md)
- One failed read replacing a good page: [BUG-040](BUG-040-one-failed-read-of-the-link-leaves-a-good-job-page-saying.md), [BUG-047](BUG-047-one-failed-background-refresh-removes-the-account-settings.md), [BUG-051](BUG-051-an-approved-companys-home-says-not-approved-yet-when-the-job.md)
- Weight limits in pounds and kilograms: [BUG-010](BUG-010-an-offers-weight-limit-typed-as-25-kg-50-lb-or-1-000-is.md), [BUG-058](BUG-058-a-company-that-enters-40-lb-or-15-20-45-70-as-its-heaviest.md)
- Reading a pace, a size or a shift from words: [BUG-055](BUG-055-a-rate-said-as-10-boxes-every-5-minutes-or-1-2k-per-hour-is.md), [BUG-056](BUG-056-a-size-written-with-a-fraction-48-1-2-in-3-4-ft-is-read-as-a.md), [BUG-122](BUG-122-three-shifts-a-week-is-stored-as-running-around-the-clock.md), [BUG-059](BUG-059-a-pace-said-per-worker-4-workers-pack-50-orders-an-hour-each.md), [BUG-013](BUG-013-90-minutes-a-week-is-read-as-90-hours-a-week-in-the-jobs.md)
- Cost records: [BUG-026](BUG-026-every-gemini-video-run-is-priced-at-a-flat-0-30-per-million.md), [BUG-027](BUG-027-a-gemini-reading-that-timed-out-after-it-was-sent-is.md), [BUG-081](BUG-081-a-run-the-cost-stop-refused-before-any-provider-was-asked-is.md)
- Logs that hide a failure: [BUG-032](BUG-032-almost-no-api-request-is-logged-and-5xx-answers-are-not.md), [BUG-033](BUG-033-every-error-logged-as-error-prints-error-the-cause-of-a.md), [BUG-090](BUG-090-a-failed-account-request-leaves-no-trace-the-workspace.md)
- Release and rollback: [BUG-035](BUG-035-the-documented-rollback-command-always-refuses-because-main.md), [BUG-036](BUG-036-while-production-is-unhealthy-or-web-and-worker-run.md), [BUG-089](BUG-089-the-runbook-says-every-deploy-checks-that-renders-own-auto.md)
- The company check's reading of a web page: [BUG-073](BUG-073-the-company-check-calls-a-real-companys-quote-not-on-the.md), [BUG-074](BUG-074-one-malformed-number-entity-on-a-companys-home-page-makes.md)

## Decisions the owner needs to make

These specs need an answer from the owner:

- [BUG-010](BUG-010-an-offers-weight-limit-typed-as-25-kg-50-lb-or-1-000-is.md): Offers already saved as "no limit" by this bug cannot be told apart from real ones; ask those companies to check their limit?
- [BUG-019](BUG-019-withdrawing-a-job-leaves-its-planned-site-visit-in-both.md): Does withdrawing a job cancel a visit that is already planned?
- [BUG-035](BUG-035-the-documented-rollback-command-always-refuses-because-main.md): Mend the rollback script, or drop it and document "run Deploy with the last good commit, then revert the pull request"?
- [BUG-036](BUG-036-while-production-is-unhealthy-or-web-and-worker-run.md): May an operator release a repair while nothing healthy is live, and who may press it?
- [BUG-066](BUG-066-declining-changed-terms-also-stops-the-site-from-marking-the.md): Does "Not going ahead" on changed terms end the deployment already running?

Before [BUG-006](BUG-006-after-send-a-new-video-no-preparation-status-can-ever-be.md) is fixed, someone must check what the Pipeline sends for a second video. Open [PR #1507](https://github.com/ognjhunt/Blueprint-WebApp/pull/1507) changes the text rules in [BUG-001](BUG-001-an-ordinary-job-description-is-held-as-if-it-held-a-phone.md); read it first.

Two behaviours are pinned by tests, so they are not listed as bugs, but they may not be what the owner wants:

- When a company asks a second question after the site answered the first, the site gets no email until the day-3 reminder.
- The last quick question on the job page cannot be corrected once it is answered.

## All of them

### P1

| ID | What is wrong | Area |
| --- | --- | --- |
| [BUG-001](BUG-001-an-ordinary-job-description-is-held-as-if-it-held-a-phone.md) | An ordinary job description is held as if it held a phone number, a street address or map coordinates, and the job is not listed | Job intake and text rules |
| [BUG-002](BUG-002-a-walkthrough-reading-that-gemini-refused-before-generating.md) | A walkthrough reading that Gemini refused before generating keeps a $1.82 hold for ever: an outage of about nine hours blocks the job's $50 scan, about a day and a half ends the reading for good, and five waiting jobs close the daily review budget within an hour | Agents and money |
| [BUG-003](BUG-003-a-failed-first-attempt-in-one-video-format-locks-the-job.md) | A failed first attempt in one video format locks the job against the other format for ever | Video capture and Pipeline delivery |
| [BUG-004](BUG-004-a-video-that-was-stored-but-whose-journal-write-failed-is-a.md) | A video that was stored but whose journal write failed is a permanent dead end, and nobody is told | Video capture and Pipeline delivery |
| [BUG-005](BUG-005-an-interrupted-second-video-can-never-be-resumed-retry-is.md) | An interrupted second video can never be resumed: Retry is offered and fails for ever | Video capture and Pipeline delivery |
| [BUG-006](BUG-006-after-send-a-new-video-no-preparation-status-can-ever-be.md) | After "Send a new video", no preparation status can ever be stored: the job page says "taking longer than usual" for good | Video capture and Pipeline delivery |
| [BUG-007](BUG-007-after-an-interrupted-recording-the-site-can-never-record-in.md) | After an interrupted recording, the site can never record in the page again on that job: "This recording differs from the upload already saved" | Video capture and Pipeline delivery; Posting and the site's job page (browser) |
| [BUG-008](BUG-008-in-the-production-build-every-pipeline-attachment-sync-and.md) | In the production build every Pipeline attachment sync and status read answers 500, so nothing the Pipeline sends there is stored, a "rights blocked" verdict included | Evaluation and Pipeline results |
| [BUG-009](BUG-009-checking-a-second-job-from-the-home-page-loses-its-words-its.md) | Checking a second job from the home page loses its words, its check and its video when this browser posted a job in the last 7 days | Posting and the site's job page (browser) |
| [BUG-010](BUG-010-an-offers-weight-limit-typed-as-25-kg-50-lb-or-1-000-is.md) | An offer's weight limit typed as "25 kg", "50 lb" or "1,000" is saved as "no limit" and the page says "Saved." | Company pages, sign-in and staff (browser) |
| [BUG-011](BUG-011-words-typed-in-the-home-pages-job-box-before-the-scripts-run.md) | Words typed in the home page's job box before the scripts run are erased; the same on Sign in and Forgot password | Company pages, sign-in and staff (browser) |

### P2

| ID | What is wrong | Area |
| --- | --- | --- |
| [BUG-012](BUG-012-a-fact-the-site-changes-to-i-am-not-sure-stays-on-file-as.md) | A fact the site changes to "I am not sure" stays on file as stated by the site | Job intake and text rules |
| [BUG-013](BUG-013-90-minutes-a-week-is-read-as-90-hours-a-week-in-the-jobs.md) | "90 minutes a week" is read as 90 hours a week in the job's estimate | Job intake and text rules |
| [BUG-014](BUG-014-one-saved-update-request-that-todays-text-rules-refuse.md) | One saved update request that today's text rules refuse breaks the staff page and the monthly roundup, and its owner cannot leave the roundup | Job intake and text rules |
| [BUG-015](BUG-015-agreeing-final-terms-again-after-a-decline-leaves-the-site.md) | Agreeing final terms again after a decline leaves the site recorded as "not going ahead", and its marks are refused | Site's job page, terms and visits |
| [BUG-016](BUG-016-a-deployment-mark-dated-an-earlier-day-is-filed-at-noon-utc.md) | A deployment mark dated an earlier day is filed at noon UTC, so "Stopped" can sort before an earlier "Doing the job" and be ignored | Site's job page, terms and visits |
| [BUG-017](BUG-017-after-change-time-on-a-confirmed-visit-nobody-is-told-the.md) | After "Change time" on a confirmed visit, nobody is told the old time is off, both calendars keep it, and it can no longer be cancelled on either page | Site's job page, terms and visits |
| [BUG-018](BUG-018-cancelling-a-visit-and-recording-a-new-one-within-about-a.md) | Cancelling a visit and recording a new one within about a minute drops the calendar cancellation for the old one | Site's job page, terms and visits |
| [BUG-019](BUG-019-withdrawing-a-job-leaves-its-planned-site-visit-in-both.md) | Withdrawing a job leaves its planned site visit in both calendars, tells nobody, and blocks both sides from cancelling it | Site's job page, terms and visits |
| [BUG-020](BUG-020-site-visit-times-default-to-the-wrong-time-zone-for-whole.md) | Site-visit times default to the wrong time zone for whole cities, under the words "Times are in the site's time zone" | Site's job page, terms and visits; Shared reading and wording rules |
| [BUG-021](BUG-021-invite-a-team-you-spoke-with-and-partly-applying-again.md) | "Invite a team you spoke with" (and, partly, applying again) rewrites the company's record and silently loses what was stored on it | Companies |
| [BUG-022](BUG-022-a-spam-complaint-a-permanent-bounce-or-a-provider.md) | A spam complaint, a permanent bounce or a provider suppression does not stop later emails to that address | Outcomes, email and alerts; Security and platform |
| [BUG-023](BUG-023-one-failed-queue-write-loses-a-companys-how-did-it-go.md) | One failed queue write loses a company's "How did it go?" question for good | Outcomes, email and alerts |
| [BUG-024](BUG-024-after-one-refused-send-a-digest-whose-contents-change-is.md) | After one refused send, a digest whose contents change is never sent (the site's answers email is stuck forever; the company's daily digest is cancelled whole) | Outcomes, email and alerts |
| [BUG-025](BUG-025-an-email-that-waits-on-purpose-raises-customer-email-is.md) | An email that waits on purpose raises "customer email is backing up" and turns /health/outbox to 503 for up to three days | Outcomes, email and alerts |
| [BUG-026](BUG-026-every-gemini-video-run-is-priced-at-a-flat-0-30-per-million.md) | Every Gemini video run is priced at a flat $0.30 per million tokens in the run's cost record: about a third of the real cost now, a sixth from 2027-01-01 | Agents and money |
| [BUG-027](BUG-027-a-gemini-reading-that-timed-out-after-it-was-sent-is.md) | A Gemini reading that timed out after it was sent is recorded as a complete run that cost $0 | Agents and money |
| [BUG-028](BUG-028-a-launch-the-pipeline-has-already-ended-is-put-back-to.md) | A launch the Pipeline has already ended is put back to "queued" or "forward blocked", and in the second case it is forwarded again every minute without end | Evaluation and Pipeline results |
| [BUG-029](BUG-029-a-site-whose-rights-review-is-blocked-is-reported-ready-for.md) | A site whose rights review is "blocked" is reported ready for hosted review | Evaluation and Pipeline results |
| [BUG-030](BUG-030-two-pipeline-syncs-for-one-job-at-the-same-time-lose-one-of.md) | Two Pipeline syncs for one job at the same time lose one of them, a "rights blocked" verdict included, and both answer 200 | Evaluation and Pipeline results |
| [BUG-031](BUG-031-a-later-sync-that-carries-rights-review-status-null-lifts-a.md) | A later sync that carries `rights_review_status: null` lifts a stored rights block, and a sync for a new recording keeps the old recording's scene | Evaluation and Pipeline results |
| [BUG-032](BUG-032-almost-no-api-request-is-logged-and-5xx-answers-are-not.md) | Almost no API request is logged, and 5xx answers are not counted, because the log line tests the stripped path | Security and platform |
| [BUG-033](BUG-033-every-error-logged-as-error-prints-error-the-cause-of-a.md) | Every error logged as `{ error }` prints `"error":{}`: the cause of a failure is thrown away | Security and platform |
| [BUG-034](BUG-034-the-300-calls-per-15-minutes-limit-on-all-of-api-cuts-off-a.md) | The 300-calls-per-15-minutes limit on all of /api cuts off a site's own recording and says "Your connection dropped" | Security and platform |
| [BUG-035](BUG-035-the-documented-rollback-command-always-refuses-because-main.md) | The documented rollback command always refuses, because main is made of merge commits | Security and platform |
| [BUG-036](BUG-036-while-production-is-unhealthy-or-web-and-worker-run.md) | While production is unhealthy, or web and worker run different commits, no release can go out, the fix included | Security and platform |
| [BUG-037](BUG-037-a-connection-drop-while-filming-hides-the-recording-controls.md) | A connection drop while filming hides the recording controls, and "Resume upload" ends the film | Posting and the site's job page (browser) |
| [BUG-038](BUG-038-finishing-a-recording-can-hang-on-uploading-0-pieces-left.md) | Finishing a recording can hang on "Uploading — 0 pieces left" with no way on | Posting and the site's job page (browser) |
| [BUG-039](BUG-039-on-a-phone-already-have-a-video-upload-it-instead-can-only.md) | On a phone, "Already have a video? Upload it instead" can only open the camera | Posting and the site's job page (browser) |
| [BUG-040](BUG-040-one-failed-read-of-the-link-leaves-a-good-job-page-saying.md) | One failed read of the link leaves a good job page saying "This link doesn't work anymore" until a reload | Posting and the site's job page (browser) |
| [BUG-041](BUG-041-a-site-that-changes-the-visits-time-erases-who-is-coming.md) | A site that changes the visit's time erases who is coming, what they check and what they bring | Posting and the site's job page (browser) |
| [BUG-042](BUG-042-a-visit-recorded-by-the-site-can-be-saved-in-the-wrong-time.md) | A visit recorded by the site can be saved in the wrong time zone while the form says "Times are in the site's time zone" | Posting and the site's job page (browser) |
| [BUG-043](BUG-043-a-reply-or-a-visit-time-the-site-is-typing-disappears-when.md) | A reply (or a visit time) the site is typing disappears when another company's card moves | Posting and the site's job page (browser) |
| [BUG-044](BUG-044-confirm-and-save-makes-an-account-and-then-hides-check-your.md) | "Confirm and save" makes an account and then hides "Check your inbox", and every failure of that step | Posting and the site's job page (browser) |
| [BUG-045](BUG-045-the-job-check-refuses-ordinary-descriptions-2-people-drive.md) | The job check refuses ordinary descriptions ("2 people drive forklifts…") and asks for contact details that are not there | Posting and the site's job page (browser) |
| [BUG-046](BUG-046-a-video-added-on-the-home-page-is-dropped-without-a-word.md) | A video added on the home page is dropped without a word when the words are an example's, or match a draft that has answers | Posting and the site's job page (browser) |
| [BUG-047](BUG-047-one-failed-background-refresh-removes-the-account-settings.md) | One failed background refresh removes the Account settings forms and loses what was being typed | Company pages, sign-in and staff (browser) |
| [BUG-048](BUG-048-on-and-after-1-january-every-page-built-in-the-old-year-is.md) | On and after 1 January every page built in the old year is redrawn from scratch, and the start form loses what was typed | Company pages, sign-in and staff (browser) |
| [BUG-049](BUG-049-when-a-pages-code-cannot-be-loaded-the-visitor-gets-a-blank.md) | When a page's code cannot be loaded, the visitor gets a blank white page | Company pages, sign-in and staff (browser) |
| [BUG-050](BUG-050-the-companys-final-terms-and-site-visit-forms-have-no-styles.md) | The company's "Final terms" and "Site visit" forms have no styles: boxes cannot be seen, labels run together, and a phone scrolls sideways | Company pages, sign-in and staff (browser) |
| [BUG-051](BUG-051-an-approved-companys-home-says-not-approved-yet-when-the-job.md) | An approved company's home says "Not approved yet" when the job list cannot be read, or when new Terms wait for its press | Company pages, sign-in and staff (browser) |
| [BUG-052](BUG-052-after-a-company-confirms-or-sends-its-offer-what-you-sent.md) | After a company confirms or sends its offer, "What you sent" and the form keep showing its earlier answer until a reload | Company pages, sign-in and staff (browser) |
| [BUG-053](BUG-053-a-signed-in-person-on-a-slow-connection-is-sent-to-the-sign.md) | A signed-in person on a slow connection is sent to the sign-in form and left there | Company pages, sign-in and staff (browser) |
| [BUG-054](BUG-054-after-arriving-on-a-link-with-ref-or-utm-every-in-page.md) | After arriving on a link with `ref` or `utm_*`, every in-page anchor ("Skip to content", "Apply or respond", "See example jobs") opens the home page | Shared reading and wording rules |
| [BUG-055](BUG-055-a-rate-said-as-10-boxes-every-5-minutes-or-1-2k-per-hour-is.md) | A rate said as "10 boxes every 5 minutes" or "1.2k per hour" is stored as "fewer than 60 an hour" and hides offers that fit | Shared reading and wording rules |
| [BUG-056](BUG-056-a-size-written-with-a-fraction-48-1-2-in-3-4-ft-is-read-as-a.md) | A size written with a fraction ("48 1/2 in", "3/4 ft") is read as a different size and stored as the site's answer | Shared reading and wording rules |
| [BUG-057](BUG-057-a-full-address-with-a-comma-or-full-stop-between-the-state.md) | A full address with a comma or full stop between the state and the ZIP code is refused with "add its state and ZIP code" | Shared reading and wording rules |
| [BUG-058](BUG-058-a-company-that-enters-40-lb-or-15-20-45-70-as-its-heaviest.md) | A company that enters "40 lb" (or 15, 20, 45, 70) as its heaviest item is never told about jobs with a 40 lb item | Shared reading and wording rules |
| [BUG-059](BUG-059-a-pace-said-per-worker-4-workers-pack-50-orders-an-hour-each.md) | A pace said per worker ("4 workers pack 50 orders an hour each") is taken as the whole team's, so the cost per item and the savings shown are wrong by the size of the crew | Shared reading and wording rules |
| [BUG-060](BUG-060-fold-clean-towels-and-linens-the-sites-own-laundry-example.md) | "Fold clean towels and linens…" (the site's own laundry example) is filed as a cleaning job: titled "Clean surfaces", shown so to the public, and laundry companies' offers "do not fit" | Shared reading and wording rules |

### P3

| ID | What is wrong | Area |
| --- | --- | --- |
| [BUG-061](BUG-061-after-wrong-address-change-it-an-email-held-back-by-the.md) | After "Wrong address? Change it", an email held back by the daily limits is not recorded as held, so the page offers a code that was never sent and nothing sends it later | Job intake and text rules |
| [BUG-062](BUG-062-pressing-enter-in-description-for-private-updates-makes-the.md) | Pressing Enter in "Description for private updates" makes the request fail with advice about addresses and pay | Job intake and text rules; Posting and the site's job page (browser) |
| [BUG-063](BUG-063-answers-corrected-within-a-minute-the-code-in-the-inbox.md) | Answers corrected within a minute: the code in the inbox never works for the corrected form, and the page does not say why | Job intake and text rules |
| [BUG-064](BUG-064-semicolons-in-a-visits-address-arrival-line-and-names-are.md) | Semicolons in a visit's address, arrival line and names are not escaped in the calendar file | Site's job page, terms and visits |
| [BUG-065](BUG-065-the-side-that-picks-an-offered-visit-time-is-emailed-you.md) | The side that picks an offered visit time is emailed "You recorded this time." | Site's job page, terms and visits |
| [BUG-066](BUG-066-declining-changed-terms-also-stops-the-site-from-marking-the.md) | Declining changed terms also stops the site from marking the deployment it already agreed, while its page still offers the marks | Site's job page, terms and visits |
| [BUG-067](BUG-067-a-withdrawn-job-can-return-to-the-public-live-jobs-list-for.md) | A withdrawn job can return to the public live-jobs list for up to a minute | Site's job page, terms and visits |
| [BUG-068](BUG-068-the-site-saw-your-application-is-lost-if-the-site-opens-its.md) | "The site saw your application" is lost if the site opens its page while the job is briefly unlisted | Site's job page, terms and visits |
| [BUG-069](BUG-069-the-visit-forms-date-picker-starts-at-tomorrow-in-utc-today.md) | The visit form's date picker starts at "tomorrow in UTC": today, past visits and (in a US evening) tomorrow cannot be picked | Site's job page, terms and visits; Posting and the site's job page (browser) |
| [BUG-070](BUG-070-a-company-whose-agreement-is-copied-from-its-account-gets-no.md) | A company whose agreement is copied from its account gets no email about the jobs already open, and waiting jobs are not looked at | Companies |
| [BUG-071](BUG-071-a-company-that-agrees-to-the-terms-while-a-job-is-being-sent.md) | A company that agrees to the Terms while a job is being sent to more than 200 companies is never sent that job, and is not told | Companies |
| [BUG-072](BUG-072-pressing-the-same-question-again-wipes-we-reminded-it-from.md) | Pressing the same question again wipes "we reminded it" from the company's page and counts as a changed answer | Companies |
| [BUG-073](BUG-073-the-company-check-calls-a-real-companys-quote-not-on-the.md) | The company check calls a real company's quote "not on the page" when the page writes an apostrophe as `&#x27;` or `&rsquo;` | Companies |
| [BUG-074](BUG-074-one-malformed-number-entity-on-a-companys-home-page-makes.md) | One malformed number entity on a company's home page makes its check throw, so nothing is recorded and its day's share is spent on repeats | Companies |
| [BUG-075](BUG-075-a-company-that-adds-a-second-offer-under-todays-statement-is.md) | A company that adds a second offer under today's statement is told anyone can see its page, but is not listed and has no page when its first offer is older | Companies |
| [BUG-076](BUG-076-a-paused-offer-can-stay-on-the-public-company-list-for-up-to.md) | A paused offer can stay on the public company list for up to a minute, because the list's cache is emptied before the save commits | Companies |
| [BUG-077](BUG-077-a-failed-or-unknown-customer-email-is-marked-as-reported.md) | A failed or unknown customer email is marked as reported before anyone is told, so a failed alert is never repeated | Outcomes, email and alerts |
| [BUG-078](BUG-078-the-readiness-alert-misses-a-launch-store-outage-then-says.md) | The readiness alert misses a launch-store outage, then says "recovered" while /health/ready still answers 503 | Outcomes, email and alerts |
| [BUG-079](BUG-079-the-outreach-counts-by-source-count-the-internal-test.md) | The outreach counts by source count the internal test company and technology partners as approved companies | Outcomes, email and alerts |
| [BUG-080](BUG-080-a-job-summary-pdf-whose-title-has-a-dash-or-a-curly.md) | A job summary PDF whose title has a dash or a curly apostrophe shows the wrong characters as its document title | Outcomes, email and alerts |
| [BUG-081](BUG-081-a-run-the-cost-stop-refused-before-any-provider-was-asked-is.md) | A run the cost stop refused before any provider was asked is charged to the job in full | Agents and money |
| [BUG-082](BUG-082-the-name-check-on-free-text-is-held-at-one-request-but-can.md) | The name check on free text is held at one request but can pay for two: after an OpenAI timeout the job is charged above its hold | Agents and money |
| [BUG-083](BUG-083-a-finished-upload-is-reported-as-we-could-not-confirm-that.md) | A finished upload is reported as "we could not confirm that processing started" when only releasing its reservation fails | Video capture and Pipeline delivery |
| [BUG-084](BUG-084-after-a-crash-mid-upload-the-site-is-told-wait-a-minute-for.md) | After a crash mid-upload the site is told "Wait a minute" for up to an hour | Video capture and Pipeline delivery |
| [BUG-085](BUG-085-a-newer-execution-offer-keeps-parts-of-the-older-one-a-job.md) | A newer execution offer keeps parts of the older one: a job goes on "offering" a team evaluation, with the old instruction, that its current recording does not have | Evaluation and Pipeline results |
| [BUG-086](BUG-086-a-correctly-signed-and-sealed-pipeline-artifact-is-refused.md) | A correctly signed and sealed Pipeline artifact is refused when any of its text ends in a space or a line break | Evaluation and Pipeline results |
| [BUG-087](BUG-087-staff-who-open-a-listed-jobs-company-page-are-told-its-video.md) | Staff who open a listed job's company page are told its video is ready, but its video, 3D view and simulation links all answer 404 | Evaluation and Pipeline results |
| [BUG-088](BUG-088-a-town-or-a-typed-address-part-that-is-an-ordinary-word-is.md) | A town or a typed address part that is an ordinary word is cut out of the job's sentence | Security and platform |
| [BUG-089](BUG-089-the-runbook-says-every-deploy-checks-that-renders-own-auto.md) | The runbook says every deploy checks that Render's own auto-deploy is off; an ordinary deploy never checks it | Security and platform |
| [BUG-090](BUG-090-a-failed-account-request-leaves-no-trace-the-workspace.md) | A failed account request leaves no trace: the workspace routes answer 500 and log nothing | Security and platform |
| [BUG-091](BUG-091-an-error-on-a-public-page-gives-a-bare-bad-request-or.md) | An error on a public page gives a bare "Bad Request" or "Internal Server Error" page, outside the site's own error handling | Security and platform |
| [BUG-092](BUG-092-the-page-speed-check-reports-pass-when-every-page-answers.md) | The page-speed check reports PASS when every page answers 500 | Security and platform |
| [BUG-093](BUG-093-pressing-finish-when-the-job-no-longer-takes-video-replaces.md) | Pressing "Finish" when the job no longer takes video replaces the reason with a Resume button | Posting and the site's job page (browser) |
| [BUG-094](BUG-094-the-recorder-still-says-recording-after-the-phone-has-ended.md) | The recorder still says "Recording." after the phone has ended the camera | Posting and the site's job page (browser) |
| [BUG-095](BUG-095-a-blocked-camera-has-no-try-again-allowing-it-later-does.md) | A blocked camera has no "try again": allowing it later does nothing | Posting and the site's job page (browser) |
| [BUG-096](BUG-096-dates-of-a-press-or-a-posting-are-shown-a-day-ahead-in-a-us.md) | Dates of a press or a posting are shown a day ahead in a US evening, so two pages give two dates for one event | Posting and the site's job page (browser); Shared reading and wording rules |
| [BUG-097](BUG-097-two-quick-presses-of-finish-save-the-film-without-its-last.md) | Two quick presses of "Finish" save the film without its last seconds | Posting and the site's job page (browser) |
| [BUG-098](BUG-098-the-reword-box-stays-empty-when-the-jobs-status-arrives.md) | The reword box stays empty when the job's status arrives before its description | Posting and the site's job page (browser) |
| [BUG-099](BUG-099-a-page-refresh-between-two-quick-answers-asks-a-question.md) | A page refresh between two quick answers asks a question that was already answered | Posting and the site's job page (browser) |
| [BUG-100](BUG-100-a-deployment-mark-made-in-the-evening-is-dated-tomorrow.md) | A deployment mark made in the evening is dated tomorrow | Posting and the site's job page (browser) |
| [BUG-101](BUG-101-reword-your-job-never-says-why-the-server-refused-the-words.md) | "Reword your job" never says why the server refused the words | Posting and the site's job page (browser) |
| [BUG-102](BUG-102-a-technician-who-presses-reconnect-on-a-station-that-is.md) | A technician who presses "Reconnect" on a station that is already connected loses the whole fleet page to "Sign in again" | Posting and the site's job page (browser) |
| [BUG-103](BUG-103-i-am-not-sure-on-a-drafted-answer-shows-the-first-answer-as.md) | "I am not sure" on a drafted answer shows the first answer as chosen, and that answer can then not be chosen | Posting and the site's job page (browser) |
| [BUG-104](BUG-104-when-the-connection-drops-a-dozen-forms-on-the-job-page-show.md) | When the connection drops, a dozen forms on the job page show the browser's own words ("Failed to fetch", "Load failed") | Posting and the site's job page (browser) |
| [BUG-105](BUG-105-a-date-typed-right-after-save-in-job-settings-is-wiped-when.md) | A date typed right after "Save" in Job settings is wiped when the page reads the job again | Posting and the site's job page (browser) |
| [BUG-106](BUG-106-an-offer-that-could-be-accepted-again-has-no-button-until.md) | An offer that could be accepted again has no button until the page is reloaded | Posting and the site's job page (browser) |
| [BUG-107](BUG-107-after-filming-in-the-pages-recorder-nothing-says-video.md) | After filming in the page's recorder nothing says "Video received." | Posting and the site's job page (browser) |
| [BUG-108](BUG-108-your-next-check-will-include-it-is-a-dead-end-no-check-can.md) | "Your next check will include it" is a dead end: no check can be pressed while an answer is shown | Posting and the site's job page (browser) |
| [BUG-109](BUG-109-after-start-a-new-job-a-reload-fills-the-form-with-the-old.md) | After "Start a new job", a reload fills the form with the old job's words | Posting and the site's job page (browser) |
| [BUG-110](BUG-110-a-refused-post-rewrites-the-saved-draft-the-pay-words-go-and.md) | A refused post rewrites the saved draft: the pay words go and the answers move into the description | Posting and the site's job page (browser) |
| [BUG-111](BUG-111-back-to-your-jobs-leaves-every-open-button-dead.md) | Back to "Your jobs" leaves every "Open" button dead | Posting and the site's job page (browser) |
| [BUG-112](BUG-112-an-ended-your-jobs-link-says-could-not-be-opened-try-again.md) | An ended "Your jobs" link says "could not be opened, try again" for ever | Posting and the site's job page (browser) |
| [BUG-113](BUG-113-changing-we-read-this-as-throws-the-keyboard-back-to-the-top.md) | Changing "We read this as …" throws the keyboard back to the top of the page after one step | Posting and the site's job page (browser) |
| [BUG-114](BUG-114-rules-for-visitors-says-saved-over-a-tick-that-was-not-sent.md) | "Rules for visitors" says "Saved." over a tick that was not sent | Posting and the site's job page (browser) |
| [BUG-115](BUG-115-with-reduce-motion-on-the-example-controls-are-wrong-after.md) | With "reduce motion" on, the example controls are wrong after hydration: "Pause examples" while nothing plays, and Find jobs is redrawn | Company pages, sign-in and staff (browser) |
| [BUG-116](BUG-116-an-offer-with-no-earliest-start-fills-in-nothing-when-the.md) | An offer with no earliest start fills in nothing when the company applies | Company pages, sign-in and staff (browser) |
| [BUG-117](BUG-117-edits-typed-while-past-deployments-is-saving-disappear-under.md) | Edits typed while Past deployments is saving disappear under "Saved." | Company pages, sign-in and staff (browser) |
| [BUG-118](BUG-118-a-past-deployment-with-months-or-still-running-set-but-no.md) | A past deployment with months or "still running" set but no line is dropped, and the page says "Saved." | Company pages, sign-in and staff (browser) |
| [BUG-119](BUG-119-robot-companies-show-more-pressed-before-a-filter-change.md) | Robot companies: "Show more" pressed before a filter change adds the wrong companies, and a failed filter keeps the old list | Company pages, sign-in and staff (browser) |
| [BUG-120](BUG-120-staff-going-back-to-the-job-list-or-opening-a-job-again.md) | Staff: going back to the job list, or opening a job again, shows what was read the first time | Company pages, sign-in and staff (browser) |
| [BUG-121](BUG-121-sign-in-to-fleet-leads-to-the-fleet-only-by-email-google-and.md) | "Sign in to Fleet" leads to the fleet only by email; Google and password go to the job pages, and the page is redrawn on arrival | Company pages, sign-in and staff (browser) |
| [BUG-122](BUG-122-three-shifts-a-week-is-stored-as-running-around-the-clock.md) | "Three shifts a week" is stored as running around the clock, and "two shifts per week" as two shifts a day | Shared reading and wording rules |
| [BUG-123](BUG-123-a-companys-own-hourly-rate-is-shown-rounded-to-a-whole.md) | A company's own hourly rate is shown rounded to a whole dollar ("At your $19 an hour" for $18.50, "$0 an hour" for $0.40), and so is the site's own pay | Shared reading and wording rules |
| [BUG-124](BUG-124-our-warehouse-in-la-in-washington-dc-and-in-kansas-city-are.md) | "Our warehouse in LA", "in Washington DC" and "in Kansas City" are read as Louisiana, Washington State and Kansas on the post page | Shared reading and wording rules |
| [BUG-125](BUG-125-loading-a-truck-is-read-as-unloading-and-so-is-any-job-that.md) | Loading a truck is read as "Unloading", and so is any job that only mentions a truck; the site's own "trailer-loading" example included | Shared reading and wording rules |

## Not proven yet

Seen in the code, but not shown to go wrong. Not counted above.

- Paid calls made by the job check (`server/utils/jobAdvice.ts:167`, `server/utils/jobCheckVideo.ts:103-110`) write no run record and no cost. This may be intended.
- `loadManagedJobEvidence` takes the newest 20 runs and filters them afterwards, so a wanted run could be missed.
- `settleHeldSiteIntroductions` reads with a limit and no order.
- The recorder's `resume` may skip parts of an older recording.
- `preparationMatchesConfiguredSceneOffering` ignores `surface_target`.
- The task-context route answers 503, which invites a retry, for refusals that cannot change.
- The limit of five robot-team access requests a minute is shared by everyone in one office.
- The claims guard skips the lines after some logger calls.
- `GET /api/site-worlds/tasks` treats a failed read of the company's offer as "no offer".
- `deploymentCoverage` reads "Texas, Oklahoma" as a city. Nothing uses that answer today.

## What was checked, and what was not

Eleven areas were read, and most bugs were reproduced with a script against the repo's real code, using its in-memory Firestore, the Firebase emulators or a local Chrome. Every script was run a second time and its output compared with the claim. A spec whose confidence line says "code-reading" was not reproduced in full.

The repo's own checks at the same commit: type check, claims guard, doctrine and asset checks pass; 780 test files pass, and one failed only because of a setting in the test setup used here; the core, company-link and gate browser suites pass, with three tests skipped; the 91 rules tests pass. A crawl opened 48 pages at 320, 390 and 768 pixels wide and 158 at 1280, and found no sideways scrolling, dead links or accessibility faults that are not listed here.

Not covered:

- Safari, Firefox and real phones. Google sign-in was read, not run.
- The live site, Render, GitHub settings, Firebase settings and production data. Nothing was checked there.
- What the paid models actually answer. No paid call was made.
- `npm run test:e2e`, `test:fixtures:browser` and a full `npm run build`.
- The part of `rules:parity` that needs the BlueprintCapture repository beside this one.
- `RobotDrawing.tsx`, the option lists and part of the contact-redaction file were only skimmed. Styles were checked by script, not read rule by rule.

## The scripts named in the evidence

Paths that start with `repro/` are the scripts that showed each bug. They are throwaway scripts, so they are not in the repository.
The owner has them, with instructions, beside the `SEC-…` specs. Each spec quotes the output that matters.
