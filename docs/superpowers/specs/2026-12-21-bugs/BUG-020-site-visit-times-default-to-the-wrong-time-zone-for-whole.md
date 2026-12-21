# BUG-020: Site-visit times default to the wrong time zone for whole cities, under the words "Times are in the site's time zone"

- **Severity:** P2
- **Area:** Site's job page, terms and visits; Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (two independent runs)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The zone is worked out from the job's state and corrected by coordinates "when the job has them". Two faults meet there.
1. **The correction never runs for jobs from the start form.** That form never sends coordinates, so every job in the smaller part of a split state gets the state's main zone: Knoxville, Chattanooga, El Paso, Pensacola, Bowling Green, Rapid City and Coeur d'Alene are all wrong.
2. **Some of the lines are wrong even with coordinates.** Kentucky's line puts Louisville, Elizabethtown and Shepherdsville in Central; Indiana has no split, so Gary, Hammond and Evansville read as Eastern; North Dakota's line puts Minot and Williston in Mountain; Houghton and Menominee MI, Crossville TN, Van Horn TX and West Wendover NV are off too.

The form says "Times are in the site's time zone." beside the wrong zone. The visit, its emails, its calendar file and its day-before reminder all use it, so someone turns up an hour off. In the site's "suggest times" form the zone select is drawn but its change handler does nothing, so the site cannot correct it there.

## What should happen

Owner decision 2026-12-08: times are "shown in the site's time zone". The code comment accepts "a rough line" because "the proposer can always change the zone, so a job near a boundary is one pick away from right". Louisville and Gary are not near-boundary cases, and a hint that states the zone as a fact is not a rough line.

## Cause

The split rule depends on data the privacy decision of 2026-12-01 stopped the form from sending (`placeParts.ts`: never coordinates), and it uses hand-picked single meridians that miss Indiana and the shapes of KY, ND and MI.

Where: client/src/lib/siteVisit.ts:101-137 (`STATE_PRIMARY_ZONE`, `SPLIT_STATES`, `visitZoneForPlace`); server/utils/siteVisit.ts:133-154 (`jobVisitZone`); server/utils/jobCompanies.ts:758; client/src/lib/placeParts.ts:1-22, 80-87 (the start form sends source, city, state and country only); client/src/components/site/SiteVisit.tsx:118-123, 168 (the site's "suggest" form)

## When it happens

Any job in the smaller zone of TN, KY, TX, FL, IN, SD, ND, NE, KS, ID, MI or OR where the company accepts the pre-set zone. Warehouses around Louisville and Gary are typical sites.

## Evidence

`repro/02-site-job-page/visit.repro.ts` (case V-C, real `siteLocationParts` and `jobVisitZone`) and `repro/11-shared-lib/visit-zones.ts` (39 cities)
```
as the start form stores it: Knoxville TN -> America/Chicago, is America/New_York
                             El Paso TX   -> America/Chicago, is America/Denver
                             Gary IN      -> America/New_York, is America/Chicago
with coordinates:            Louisville KY -> America/Chicago, is America/New_York
                             Minot ND      -> America/Denver, is America/Chicago
Louisville 10:00 typed -> 2027-01-12T16:00Z = "10:00-11:00 Central Time"; at the site it is 11:00 Eastern
```

Existing guards and tests looked at: the proposer sees the select and can change it, and every shown time names its zone. client/tests/siteVisit.test.tsx:17-22 and server/tests/site-visit.test.ts:509-519 cover only IL, CA, TX and El Paso, and seed coordinates the real form does not store.

## Proposed fix

Read the ZIP code the server already holds in the typed street address (`request.siteLocation`) against a small three-digit-prefix table for the split states, on the server, and return only the zone. Where that is not possible, pre-select the primary zone but show "Check the site's time zone: this state has two" in place of the "site's time zone" hint. Add Indiana; correct the KY, ND and MI lines (or replace the meridians with a county or ZIP table). Let the site change the zone in its "suggest" form, or drop the select there. Trap: only the derived zone may leave the server, never the ZIP or the address.

## Acceptance checks

- [ ] A job stored exactly as the start form sends it for Knoxville, TN gets Eastern Time, or shows the prompt to check; it never states Central Time as the site's zone.
- [ ] Louisville KY, Minot ND, Houghton MI, Gary IN and Evansville IN resolve to Eastern, Central, Eastern, Central and Central when coordinates exist.
- [ ] Single-zone states, El Paso and the pinned tests behave as today.
- [ ] The site's "suggest" form has no select that ignores a change.
- [ ] No response sent to a browser holds the ZIP or the street address.

## Related

- [BUG-042](BUG-042-a-visit-recorded-by-the-site-can-be-saved-in-the-wrong-time.md): the form can also keep a stale zone
- [BUG-069](BUG-069-the-visit-forms-date-picker-starts-at-tomorrow-in-utc-today.md): the same form
