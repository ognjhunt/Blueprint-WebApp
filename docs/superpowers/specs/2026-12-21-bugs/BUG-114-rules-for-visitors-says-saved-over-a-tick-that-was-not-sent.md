# BUG-114: "Rules for visitors" says "Saved." over a tick that was not sent

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site ticks one rule, presses "Save" and ticks another while that is on its way. The answer turns the page to "Saved." with both ticked; only the first is stored. A visitor is then not told the second rule.

## What should happen

"Saved." only when what is shown is what was sent.

## Cause

The result is not compared with the present choices.

Where: client/src/components/site/SiteVisit.tsx:266-276 (`save` sets `saved` whatever changed meanwhile), 282-286 (the boxes stay open while it saves)

## When it happens

Ticking during a slow save. Rare.

## Evidence

`repro/09-client-posting/run.sh visitrules`. Output: `VR1 sent [{"choices":["safety_shoes"],"arrive":""}] | ticked on the page: [ true, true ] | says: Saved.`

Existing guards and tests looked at: an edit sets the state to `idle`, which the late answer overwrites.

## Proposed fix

Disable the fieldset while saving, or set `saved` only when nothing changed since the press.

## Acceptance checks

- [ ] VR1 does not end on "Saved." with an unsent tick.
- [ ] A plain save still says "Saved."

## Related

- [BUG-117](BUG-117-edits-typed-while-past-deployments-is-saving-disappear-under.md): the same pattern
