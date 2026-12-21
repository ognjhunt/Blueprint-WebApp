# BUG-112: An ended "Your jobs" link says "could not be opened, try again" for ever

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The emailed list link ends while the page is open. "Open" answers 404 with code `poster_jobs_link_invalid`; the page says "That job could not be opened. Try again shortly." on every press.

## What should happen

`YOUR_JOBS_LINK_ENDED`, which the same line means to show and which a reload does show.

## Cause

The second condition can never be true: the job pressed is always in the list. The server's two 404s (link ended; job not in the list) differ only by `code`, which is not read.

Where: client/src/pages/YourJobs.tsx:49 (`response.status === 404 && !jobs.some(job => job.id === jobId)`)

## When it happens

A tab left open past the link's end. Rare.

## Evidence

`repro/09-client-posting/run.sh misc.repro`, test YJ2. Output: `YJ2 That job could not be opened. Try again shortly. | still lists 2 jobs`

Existing guards and tests looked at: server/routes/your-jobs.ts:53-55 sends the two 404s.

## Proposed fix

`if (response.status === 404 && body?.code === "poster_jobs_link_invalid") setState("ended")`.

## Acceptance checks

- [ ] YJ2 shows the ended line.
- [ ] A 404 without that code keeps the list and the row's own message.

## Related

- [BUG-111](BUG-111-back-to-your-jobs-leaves-every-open-button-dead.md): the same page
