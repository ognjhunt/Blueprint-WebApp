# BUG-046: A video added on the home page is dropped without a word when the words are an example's, or match a draft that has answers

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Two ways to the same loss. (a) The site presses Tab or an example for the words, adds a video and presses "Check my job": the result page never mentions the video. Adding a sentence of its own and pressing "Check my job" there checks without it. (b) The site checked a job, answered a question under "Add more about the job", goes back to the home page, writes the same words and adds a video: no check runs, and the video is gone. The home page had said "Video added: clip.mp4."

## What should happen

"one line under the result says where the video stands" (docs/decisions/owner-decisions.md, 2026-12-20). Either the video goes with the next check or the page says it was not used.

## Cause

`takeHomeVideo()` empties the hand-over before the two conditions are looked at, and the skipped branch sets no video state. In (b) `words` is the description with its answers joined, so it never equals what the home box sent.

Where: client/src/components/site/JobAdvicePanel.tsx:59-67 (`enabled && home && home === words`; `if (file && !exampleOnly)`)

## When it happens

(a) examples are offered beside the box and by the Tab hint, so a visitor trying the feature with one is likely. (b) a returning site; occasional.

## Evidence

`repro/09-client-posting/run.sh post.repro`, tests V1 and V2. Output: `V1 box= Pick the items … | checks= [] | videos= [] | page says video= false`, `V1 after adding own words … checks= [ '… We run two shifts.' ] | videos= []`; `V2 box= Fold hotel towels into stacks of ten. | checks= [] | videos= [] | page says video= false`

Existing guards and tests looked at: a test pins that untouched examples are not checked ("keeps untouched short and fuller examples local"); none covers an example with a video.

## Proposed fix

Keep the file until a check can run, then send it with that check; for (b) compare `home` with the draft's own words and check those words alone (the comment above says saved answers are never added to a home press). At the least show one line saying the video was not used. Trap: an untouched example must still send no words, and the file must not go up without a press.

## Acceptance checks

- [ ] Example + video: the page has a line about the video, and the first check after an edit carries it.
- [ ] Same words + saved answers + video: one check runs and the video is sent.
- [ ] Example without a video: no request, as today.

## Related

- [BUG-009](BUG-009-checking-a-second-job-from-the-home-page-loses-its-words-its.md): the same hand-over
- [BUG-108](BUG-108-your-next-check-will-include-it-is-a-dead-end-no-check-can.md): a video that waits for a check
