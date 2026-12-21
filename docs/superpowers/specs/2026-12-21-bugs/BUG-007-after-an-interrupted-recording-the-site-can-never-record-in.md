# BUG-007: After an interrupted recording, the site can never record in the page again on that job: "This recording differs from the upload already saved"

- **Severity:** P1
- **Area:** Video capture and Pipeline delivery; Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (server and page separately, then the real recorder against the real `savePart`)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Parts are stored under one fixed folder per job link, and part 0 can never be written twice with other bytes. A person who starts filming and then reloads, presses "‹ Back to my job", takes a call or loses the tab has left part 0 on the server (one is sent every 4 seconds). When they film again, the first piece gets 409 `capture_part_conflict`. The page says "This recording differs from the upload already saved. Use the original video to resume. If you no longer have the original recording, contact hello@tryblueprint.io…" with no button, while the camera goes on recording. Every later try on that link ends the same way, a week later too. The same follows when the finish was refused as unreadable (422). Meanwhile the job's status says `not_received`, ready for a video.

## What should happen

A new recording replaces one that was never finished. The recorder's own header says parts exist so a dropped connection "costs the remaining 20% rather than the walk back to the pallet". Never overwriting an acknowledged part is right for a resumed upload of the same recording; a new take is a different video.

## Cause

A recording has no id of its own. The client restarts at index 0 and the server names parts by capture only, so "retry of the same recording" and "another recording" cannot be told apart. Nothing deletes abandoned parts.

Where: client/src/components/site/CaptureRecorder.tsx:302-337 (`record` always restarts at part 0), 173-244 (`drainQueue`); server/routes/self-capture-uploads.ts:1029-1048 (`partsDestination`, one folder per capture), 1082-1147 (PUT part), 1137-1139, 1199 and 1255 (the only places parts are discarded); server/utils/captureParts.ts:97-125 (`savePart`, create-only)

## When it happens

Job link on a phone, "Open the camera", "Start recording", wait 5 seconds, reload (or Back, or the phone drops the tab during a call), film again. Likely: phones discard background tabs, and people restart a bad take. Rated P1 because it closes the main way to film a job; a single-file upload still works, unless `parts/complete` was already refused and the file is in the other format.

## Evidence

`repro/06-capture-website-pipeline/abandoned-recording.repro.ts` and `repro/09-client-posting/recorder-second-take.repro.tsx`
```
status the page reads {"state":"ready","uploadState":"not_received","captureReceived":false}
second recording, part 0, after 0.1 h / 24 h / 144 h: 409 capture_part_conflict retryAllowed:false
control: the same second recording on a fresh job 200
page: [ 'PUT 0 200', 'PUT 0 409 capture_part_conflict' ] | buttons [] | recorder recording
```

Existing guards and tests looked at: the conflict itself is pinned for changed bytes of one upload (server/tests/reliability-program-transport-status.test.ts:120, 184, 200), not for a new take. No staff tool, worker or lifecycle rule in this repository clears parts. The client never calls `GET /parts` before recording.

## Proposed fix

Give each press of "Start recording" a recording id (uuid), send it with every part, with `GET /parts` and with `parts/complete`, and store parts under `parts/<recordingId>/`. Discard the parts after `video_unreadable`, and remove abandoned recordings after some days (nothing in this repository ever removes the footage of an unfinished take). Keep requests without an id on the old folder so pages already open go on working. Traps: `storedPartIndices` matches `part-` directly under the prefix; `storedPartHead`; `completeSchema` is `.strict()`; `discardParts` already sweeps the whole `parts/` prefix.

## Acceptance checks

- [ ] Record 5 seconds, reload, record again, Finish: `parts/complete` succeeds with only the second take's bytes.
- [ ] Re-sending the same part of the same recording is accepted; different bytes for the same recording and index are still 409.
- [ ] Parts of two recordings are never composed together.
- [ ] Resuming the same recording still skips the parts already stored.
- [ ] After a finished upload no `parts/` object of any take is left.

## Related

- [BUG-003](BUG-003-a-failed-first-attempt-in-one-video-format-locks-the-job.md): the other way an upload locks the job
- [BUG-037](BUG-037-a-connection-drop-while-filming-hides-the-recording-controls.md): the recorder after a dropped connection
- SEC-11 (held privately): read it before changing this
