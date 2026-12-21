# BUG-117: Edits typed while Past deployments is saving disappear under "Saved."

- **Severity:** P3
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced for Past deployments, code-reading for the offer form
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The fields stay open while the save runs. When the reply comes, the whole draft is replaced with what was sent, so an entry added in between is gone and the page says "Saved.".

## What should happen

Keep what was typed after the press, or hold the fields while saving (as Sign in does with `disabled={isLoading}`).

## Cause

The reply overwrites the draft without checking that it is still the one that was sent.

Where: client/src/pages/PastDeploymentsSettings.tsx `submit` (`setDrafts(saved.entries.map(draftOfEntry))`); same pattern in client/src/pages/PilotOfferSettings.tsx `save`, :424 (`setDraft(draftOf(body.offer))`)

## When it happens

Press Save and go straight on to "Add another". The save waits for a model to check each new line for names, so it can take seconds.

## Evidence

`repro/10-client-company-shell/run.sh save-drops`
```
while saving, inputs disabled: false
after the reply: [ 'First: packed orders' ] | Saved.        (a second entry, "Second: stacked cartons", was typed meanwhile)
```

Existing guards and tests looked at: no test types during a save.

## Proposed fix

`<fieldset disabled={saving}>` around the fields, or apply the reply only when the draft is unchanged since the press.

## Acceptance checks

- [ ] An entry typed while the save runs is still on the page afterwards, or cannot be typed until it ends.

## Related

- [BUG-105](BUG-105-a-date-typed-right-after-save-in-job-settings-is-wiped-when.md): the same pattern in Job settings
- [BUG-114](BUG-114-rules-for-visitors-says-saved-over-a-tick-that-was-not-sent.md): the same pattern in the visit rules
