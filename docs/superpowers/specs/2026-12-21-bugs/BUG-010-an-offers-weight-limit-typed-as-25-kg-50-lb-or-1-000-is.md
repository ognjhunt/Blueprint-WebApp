# BUG-010: An offer's weight limit typed as "25 kg", "50 lb" or "1,000" is saved as "no limit" and the page says "Saved."

- **Severity:** P1 (a published offer then matches jobs heavier than the company's robots can lift, silently)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`
- **Owner decision needed:** offers already saved as "no limit" by this bug cannot be told apart from real ones; ask those companies to check their limit?

## What happens

A company types `25 kg` in "Heaviest item you handle, in kg (leave empty for no limit)". `Number("25 kg")` is NaN, `JSON.stringify` writes NaN as `null`, and `null` is the server's value for "no limit". The server accepts it, the box goes empty and the page says "Saved.". The company said 25 kg and its offer now says no limit.

## What should happen

The save is refused with the message the server already has for this field, "Enter the heaviest item in kg, from … or leave it empty." (server/utils/pilotOffers.ts:246). The sibling form on Account settings already does it: `JobPreferences` refuses "heavy" with "Enter the heaviest item as a number, or leave it empty." (pinned, client/tests/components/workspace/JobPreferences.test.tsx:142). In the same `save()`, items per hour is checked before sending (`ITEMS_PER_HOUR_INVALID`).

## Cause

The client turns the text into a number without checking `Number.isFinite`; NaN becomes `null` in JSON, which means "no limit".

Where: client/src/pages/PilotOfferSettings.tsx:398 (`maxKg: draft.maxKg.trim() ? Number(draft.maxKg) : null`), input at :577 (`inputMode="decimal"`, free text); server/utils/pilotOffers.ts:133 (`maxKg` nullable), :246 (the refusal that never fires); client/src/lib/pilotOffers.ts:450

## When it happens

/settings/pilot offer page, "More about your offer", type the unit or a thousands comma. Likely: the field is free text and people type units. Matching reads the limit in `pilotOfferFit.ts:101-111`, so a "no limit" offer is suggested for any weight; with "Agree to meet as soon as a site asks" on, that also introduces the company to such a site.

## Evidence

`repro/10-client-company-shell/run.sh offer-max-kg`
```
{"typed":"25 kg","sentMaxKg":null,"bodyAccepted":true,"boxNow":"","status":"Saved."}
{"typed":"50 lb","sentMaxKg":null,"bodyAccepted":true,"boxNow":"","status":"Saved."}
{"typed":"1,000","sentMaxKg":null,"bodyAccepted":true,"boxNow":"","status":"Saved."}
{"typed":"25","sentMaxKg":25,...}
```

Existing guards and tests looked at: the zod schema (`.nullable()`) and the client sanitizer accept `null`; no test covers non-numeric text here; no owner decision on it.

## Proposed fix

Parse the text before `setSaving(true)` the way `itemsPerHour` is: strip commas and an optional trailing "kg", refuse anything else (including "lb") with the server's sentence, and call `openMore()` first because the field is folded. Alternative: put the raw text in the body and let the server refuse a string. Trap: `weeks` on the next line has the same `Number(...)`, but `weeks: null` is refused by the server, so it only gives a less helpful message.

## Acceptance checks

- [ ] Saving with "25 kg" stores 25 or is refused; it never stores `null`.
- [ ] Saving with "50 lb" or "heavy" sends no request, shows the message and opens the "More" fold.
- [ ] Leaving the box empty still stores `null` (no limit).

## Related

- [BUG-058](BUG-058-a-company-that-enters-40-lb-or-15-20-45-70-as-its-heaviest.md): the same limit in the job preferences
