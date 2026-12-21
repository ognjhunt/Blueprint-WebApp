# BUG-069: The visit form's date picker starts at "tomorrow in UTC": today, past visits and (in a US evening) tomorrow cannot be picked

- **Severity:** P3
- **Area:** Site's job page, terms and visits; Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the `min` value, twice); that pickers grey out earlier days is standard behaviour and was not run in a real browser
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Every date field has `min` = the UTC date 24 hours from now. In "We already agreed a time", a visit agreed for later today, or one already made, is greyed out. After 4 pm Pacific / 7 pm Eastern tomorrow is greyed out as well, for proposals too. On phones the native picker gives no way to type around it.

## What should happen

`VISIT_RECORD_PAST_MS` (client/src/lib/siteVisit.ts:29-30) says a time may be recorded up to 30 days back ("a visit already made"), and the server accepts it. A proposal only needs a time still ahead.

## Cause

One `min` for all three modes, taken from the UTC day instead of the site's.

Where: client/src/components/site/SiteVisit.tsx:29 (`tomorrow`), 40 (`min` on every date field), 162 (record mode uses the same field)

## When it happens

Recording a same-day or past visit, or proposing one in the evening.

## Evidence

`repro/02-site-job-page/visit-ui.repro.tsx` (second test) and `repro/09-client-posting/companies.repro.tsx` (V3)
```
record mode, 19:30 Mon 21 Dec Chicago:       min = 2026-12-23
17:30 Mon 21 Dec Los Angeles:                min = 2026-12-23 | tomorrow underflows: true
```

Existing guards and tests looked at: the form does not check `min` itself, so typing the date on a desktop works. The server's limits are `VISIT_RECORD_PAST_MS` and `VISIT_RECORD_AHEAD_MS` for a record and "future only" for proposals and suggestions.

## Proposed fix

Work out the day in the field's own zone with `visitLocalParts`. Record mode: `min` 30 days back, `max` 365 days ahead. Propose and suggest: `min` today.

## Acceptance checks

- [ ] Record mode offers today and the past 30 days.
- [ ] At 19:30 Chicago on 21 December, propose mode offers 22 December.
- [ ] A proposed time already past is still refused with the server's words.

## Related

- [BUG-020](BUG-020-site-visit-times-default-to-the-wrong-time-zone-for-whole.md): the same form
- [BUG-100](BUG-100-a-deployment-mark-made-in-the-evening-is-dated-tomorrow.md): the same UTC day in the deployment marks
