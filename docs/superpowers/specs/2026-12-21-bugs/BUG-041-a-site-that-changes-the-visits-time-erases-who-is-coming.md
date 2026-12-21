# BUG-041: A site that changes the visit's time erases who is coming, what they check and what they bring

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (client body); server replacement by reading
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A confirmed visit says "3 people coming: Ana, Bo, Cy", half a day, "Floor flatness and ceiling height", "Measuring tools and A demo robot". The site presses "Change time", picks a new day and records it. The form opened blank: length 2 hours, 1 person, no names, nothing to check, nothing brought. These defaults are sent as facts and replace the company's details; both sides get a new calendar invite with "1 person" and "Nothing".

## What should happen

"Change time" changes the time. Other details stay unless edited. The details are the company's own statement for the front desk (decision 2026-12-08 "people, what it will check, what it will bring").

## Cause

One form serves "record a new visit" and "change the time", and it never reads `view.details`.

Where: client/src/components/site/SiteVisit.tsx:54 (`emptyDetails`), 119 (`useState(() => emptyDetails(check))`), 148-154 (`submitRecord`), 234 ("Change time" opens `record` for the site), 258 (`check=""`); server/utils/siteVisit.ts:417-428 (`recordAgreedVisit` replaces `details` whole)

## When it happens

Every "Change time" by the site. The company's "Change time" (`propose`) starts blank too, apart from the check text.

## Evidence

`repro/09-client-posting/companies.repro.tsx` test V1 (`TZ_=America/Los_Angeles repro/09-client-posting/run.sh companies`). Output: `V1 sent: {"agreed":{"zone":"America/Chicago","start":"2027-01-08T16:00:00.000Z","lengthMinutes":120,"people":1,"bring":[]}}`

Existing guards and tests looked at: server sanitizer accepts absent details, and does not merge with the stored ones; client/tests/siteVisit.test.tsx:97-104 only checks that the button is there.

## Proposed fix

When a confirmed (or proposed) visit exists, start the draft from `view.details` and `view.start`. Alternative: for the site, send only zone, start and length on a change and have the server keep the stored details. Also do not send `people: 1` when the site never touched it.

## Acceptance checks

- [ ] Site presses Change time, edits only the date: body carries length 240, 3 people, three names, the check text, tools and demo.
- [ ] A first "We already agreed a time" sends no people unless typed.

## Related

- [BUG-017](BUG-017-after-change-time-on-a-confirmed-visit-nobody-is-told-the.md): the server side of "Change time"
