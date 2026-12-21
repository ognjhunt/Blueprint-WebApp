# BUG-062: Pressing Enter in "Description for private updates" makes the request fail with advice about addresses and pay

- **Severity:** P3
- **Area:** Job intake and text rules; Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the page's request against the server's own schema)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The box is a six-row text area, open by itself for any description over 240 characters. A line break typed in it is sent as it is and the server answers 400. The page says "Check your answers. Leave addresses, contact details and pay out of written answers." Nothing in the text is any of those, so the site cannot find the fault.

## What should happen

The request is taken. The same words from the main box have their line breaks turned into spaces first (client/src/lib/jobAssessment.ts:98-99), and so do the matching form's fields (`MatchFields.tsx:22`).

## Cause

This one text area is trimmed at its ends only.

Where: client/src/components/site/TaskUpdates.tsx:150 (`task: brief.trim()`), 177 (a six-row text area); server/utils/taskUpdateInput.ts:11-13 (any control character is refused)

## When it happens

A manager edits the update description and presses Enter once, or pastes two lines.

## Evidence

`repro/01-intake/task-updates.repro.ts` (case e) and `repro/09-client-posting/misc.repro.tsx` (TU1)
```
sent "Fold hotel towels into stacks of ten.\nTwo people do it by hand today." | server accepts: false | same with a space: true
```

Existing guards and tests looked at: the browser checks length, money and emptiness only; no other step flattens the text.

## Proposed fix

`brief.trim().replace(/\s+/g, " ")` when the request is built, and the same as a transform before the server's check so pages already open work. Trap: `requirements` quotes must still be found in the text; they are dropped when the words were edited, so nothing else moves.

## Acceptance checks

- [ ] "Stack sealed cases.\nWrap each pallet." is accepted and saved as one line, and a code sent for it verifies.
- [ ] An unedited description sends the same bytes as today.
- [ ] Text with an email address is still refused.
