# BUG-108: "Your next check will include it" is a dead end: no check can be pressed while an answer is shown

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The video was read, but the quiet second check failed, was "unavailable", or was skipped because the person was typing. The page then says "Your video was read. Your next check will include it." No button starts a check: the page offers "Edit job", "Remove video", the email form and "Post a job". After "Edit job" there is still none until the words change. So the site has to alter its description to have its video used, and nothing says so.

## What should happen

The comment on `sendVideo` (JobAdvicePanel.tsx:75-80) leaves it to "the person's own press, which carries it"; there has to be one.

## Cause

The check button exists only when there is no answer.

Where: client/src/components/site/JobAdvicePanel.tsx:101, 122-127 (the quiet second check gives up), 280-289 (an answer has no check button); client/src/components/site/SiteCaptureStart.tsx:1757 (after "Edit job" the panel is not drawn while the answer stands)

## When it happens

A failed or timed-out second check (it has the same 10 to 15 s budget), or typing an email address into the update form while the video is read. The second is likely, since reading takes a while.

## Evidence

`repro/09-client-posting/run.sh post2.repro`, test V7b. Output: `V7b checks= 2 | line= Your video was read. Your next check will include it. Remove video | buttons= [ 'Edit job', 'Remove video', 'Email me when there’s a match', 'Get email updates', 'Post a job' ]`; `V7b after Edit job | line= undefined | buttons= [ 'Back to results', 'Change' ]`

Existing guards and tests looked at: the tests use a "Press check" button of their own ("The page's own "Check my job" press, for tests"), which the page does not have in this state.

## Proposed fix

Beside that line, a button "Check with my video" that runs the same words; or run the skipped check once the person stops typing. Trap: the first answer must stay while it is out (owner-decisions, 2026-12-20).

## Acceptance checks

- [ ] In the `read, included: false` state with an answer, one press sends the same words with the video.
- [ ] If it fails, the first answer stays.

## Related

- [BUG-046](BUG-046-a-video-added-on-the-home-page-is-dropped-without-a-word.md): a video that is not used
