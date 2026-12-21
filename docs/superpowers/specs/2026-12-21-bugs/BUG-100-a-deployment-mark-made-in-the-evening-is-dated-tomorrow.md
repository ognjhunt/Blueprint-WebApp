# BUG-100: A deployment mark made in the evening is dated tomorrow

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

At 5:30 pm Pacific on 21 December the "Date" beside "Robots on site" is already 22 December. Pressing it records and shows "Dec 22" to both sides, on the record the end date, "days to first work" and the end questions are read from.

## What should happen

The browser's own day, as the comment says and as the sibling `today()` in ShiftSummaries.tsx:33-36 does.

## Cause

`toISOString()` is UTC.

Where: client/src/components/site/FinalTerms.tsx:35-36 (`today`, "the browser's own day", returns the UTC day), 55, 72; server/utils/finalTerms.ts:290-298 (`markTime`), client/src/lib/finalTerms.ts:337 (`finalTermsDate` prints UTC)

## When it happens

Any mark after 4 pm Pacific / 7 pm Eastern, both sides (the company's page uses the same component). Also a page left open past midnight keeps yesterday's date (state set once at mount).

## Evidence

`repro/09-client-posting/companies.repro.tsx` test M1. Output: `M1 local now 12/21/2026, 5:30:00 PM | field 2026-12-22 max 2026-12-22 | sent [['robot_on_site', '2026-12-22', undefined]]`

Existing guards and tests looked at: the server allows up to one day ahead of UTC on purpose, so nothing refuses it.

## Proposed fix

Use the local-day helper. Trap: the server turns "today or later in UTC" into the current instant, and `finalTermsDate` prints it in UTC, so a mark for 21 December sent at 01:30Z on the 22nd becomes `2026-12-21T12:00Z` and reads right.

## Acceptance checks

- [ ] At that time the field and `max` are 2026-12-21.
- [ ] The stored mark reads Dec 21 on both pages.

## Related

- [BUG-096](BUG-096-dates-of-a-press-or-a-posting-are-shown-a-day-ahead-in-a-us.md): the same cause in shown dates
- [BUG-016](BUG-016-a-deployment-mark-dated-an-earlier-day-is-filed-at-noon-utc.md): how a dated mark is stored
