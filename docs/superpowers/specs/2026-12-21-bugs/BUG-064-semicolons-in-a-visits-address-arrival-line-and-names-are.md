# BUG-064: Semicolons in a visit's address, arrival line and names are not escaped in the calendar file

- **Severity:** P3
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`"\;"` in JavaScript is just `";"`, so the replacement does nothing. LOCATION, DESCRIPTION and SUMMARY keep bare semicolons, which RFC 5545 requires escaped in text values. A strict calendar may cut the text or refuse the file; no calendar app was tested.

## What should happen

The file header says it is an RFC 5545 file, and the same line escapes backslash, comma and newline correctly.

## Cause

Missing backslash (`"\\;"`).

Where: server/utils/siteVisitCalendar.ts:21 (`.replace(/;/g, "\;")`)

## When it happens

A site types "Dock 4; ask for the shift lead", or an address with ";".

## Evidence

`repro/02-site-job-page/visit.repro.ts` (V-D). Output: `LOCATION:12 Testfield Road; Building B\, Austin\, TX`, `DESCRIPTION:Where to arrive: Dock 4; ask for the shift lead\nRules: ...`

Existing guards and tests looked at: `sanitizeVisitRules` and the address path do not remove semicolons.

## Proposed fix

`.replace(/;/g, "\\;")`. The order (backslash first) is already right.

## Acceptance checks

- [ ] "a; b" is written `a\; b` in LOCATION, DESCRIPTION and SUMMARY.
- [ ] Backslash, comma and newline escaping are unchanged.
