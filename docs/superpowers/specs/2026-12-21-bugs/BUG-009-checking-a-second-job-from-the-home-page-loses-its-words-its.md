# BUG-009: Checking a second job from the home page loses its words, its check and its video when this browser posted a job in the last 7 days

- **Severity:** P1
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A posted job stays in the browser for 7 days. A site that posted one goes to the home page, describes another job, adds a video and presses "Check my job". /post says "Your job is saved. Return to it to see where it stands." and says nothing of the new words. "Start a new job" opens an empty form. No check runs and the video is gone. A reload then puts the words back (they were in the tab's history all along), but never the check or the video.

## What should happen

The saved job stays untouched (pinned: "leaves a saved job untouched", client/tests/components/SiteCaptureStart.test.tsx, near line 2067) and the new words start the new job. The code promises that for words typed on /post: "What was typed here before this saved job was found (`takeUpSavedCopy`) starts the new job, never lost."

## Cause

The home page's hand-over (`history.state.bpJob`, `bpReview`, the held file) is not treated as typed words when the saved copy is a posted job, and `takeHomeCheck()`/`takeHomeVideo()` empty the hand-over even though nothing is checked.

Where: client/src/components/site/SiteCaptureStart.tsx:332-343 (a saved job is left as it is), 547-583 (`takeUpSavedCopy` shows the saved job; only words typed on /post are kept), 1182-1224 (`startNewJob` starts from `typedBeforeSavedJob` alone); client/src/components/site/JobAdvicePanel.tsx:59-67 (the press and its video are used up in the same step)

## When it happens

Post job A, go to the home page within 7 days, fill the box, press "Check my job". Every time, for every site with a second job.

## Evidence

`repro/09-client-posting/run.sh post.repro`, test C11 (its baseline test shows the same press working with nothing saved). Output: `C11 new words shown anywhere= false | checks= [] | videos= []`; `C11 after 'Start a new job' box= "" | history= {"bpJob":"Fold hotel towels into stacks of ten.",...} | checks= [] | videos= []`; `C11 after a reload box= "Fold hotel towels into stacks of ten." | checks= []`

Existing guards and tests looked at: `DRAFT_NOT_SENT_HERE` covers another tab's job only; `linkOffer` is never set because `fillFromLink` is skipped for a saved job; `unsentHere` is false because the box was empty.

## Proposed fix

In the saved-job branch, when `jobFromHandoff()` holds other words than the saved job, keep them (as `typedBeforeSavedJob`) and the press and file until "Start a new job", which then fills the box, sets `exploring` and runs the check. Alternative: open the check for the new words at once, with "Return to saved job" beside it; the saved job then needs a store of its own. Trap: the saved job's record must not be replaced without a press (test above), and an unacknowledged submission must still be recovered first.

## Acceptance checks

- [ ] With a posted job in the browser, home words + "Start a new job" gives a box with those words.
- [ ] The check runs once for them and the video is sent once.
- [ ] The saved job's stored record is byte for byte the same until "Start a new job" is pressed.
- [ ] With the same words as the saved job, today's screen is unchanged.

## Related

- [BUG-046](BUG-046-a-video-added-on-the-home-page-is-dropped-without-a-word.md): the video added on the home page
- [BUG-109](BUG-109-after-start-a-new-job-a-reload-fills-the-form-with-the-old.md): the words left in the tab's history
