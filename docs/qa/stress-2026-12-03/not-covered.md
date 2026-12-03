# Not covered (2026-12-03)

What this stress test did not exercise, and why. Each line is "not tested": nothing here is known to work or to fail.

| Path | Why not | What would cover it |
| --- | --- | --- |
| The public start form in production with Blueprint's internal test inbox (up to 2 posts allowed) | The inbox is a production setting (`INTERNAL_TEST_COMPANY_EMAIL`) this session cannot read. Guessing an address could reach an outside party. | The owner posts once from the internal test inbox and reads the timings in `production.md`'s shape, or gives the address in a session. |
| The paid simulation path (a company asks for a simulation on a job with a video) | It starts paid World Labs and GPU work, up to $40. The owner's yes was not given in this conversation. | An owner-approved run on the internal test job, read through `door status` before and after. |
| Video jobs (section 3d) beyond the existing lanes | The matrix posts described jobs. The video upload, clip and "ask for a video" paths ran only in the existing `qa-stress` lanes (`qa-c-c-videoask`, `qa-d-video-rule`, `qa-g-emails` G-video) and in production's test job (clip ready, 29.6 s, 720 × 1280). | A matrix row per video shape: portrait, landscape, long, silent, a second upload, a failed upload. |
| Fan-out to 500 companies, and a server stopped (SIGTERM) mid fan-out | The harness ran 0, 1, 5 and 50 companies. 500 approved companies in the emulator and a stop of the harness's own process mid-send were not run. | A load run at 500 with `kill -TERM` on the harness while the outbox drains, then a restart and a read of each email's count. |
| Key-service retries (KMS) when sealing a site's contact details | The emulator has no KMS. Its failure modes are faked in unit tests only. | A staging run with the key service refusing. |
| Switching to another mail provider | Blueprint has one mail provider (Resend). The harness faked its refusals (422, 429, 500, timeout); there is no second provider to switch to. | Nothing to test until a second provider exists. |
| Firestore read and write counts per page | Not measured. The emulator does not bill, and the harness does not count reads. | Firestore usage metrics in production over a day of real traffic. |
| The due-time backfills and the spend counter, complete | Both are new in production and cannot finish before 2026-12-04 (about 03:03Z for the backfills and 17:29Z for the spend counter's change-over). | Read the five `*_due_backfill*` cursors and `agentSpendWindows` after those times (`production.md`). |
| The host side of a withdrawal (Pipeline #3774) | The PR is still open. Only the WebApp side of a withdrawal was tested. | Once #3774 deploys: withdraw the internal test job and read the host's deletion receipt through the door. |
| Real outside companies seeing jobs | None exists yet: `companies_that_may_see_jobs` is 1, Blueprint's own test company (supply, owner list). | The first approved outside company. |
| Browsers other than Chromium | Playwright here runs Chromium only. | Safari (iOS) and Firefox runs of the start form and the job page. |
