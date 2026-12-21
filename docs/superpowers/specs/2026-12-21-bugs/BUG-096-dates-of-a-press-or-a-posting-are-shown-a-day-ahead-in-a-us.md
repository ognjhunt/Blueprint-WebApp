# BUG-096: Dates of a press or a posting are shown a day ahead in a US evening, so two pages give two dates for one event

- **Severity:** P3
- **Area:** Posting and the site's job page (browser); Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The instant of a press is formatted in UTC. From 7 pm Eastern (4 pm Pacific) until midnight it shows tomorrow. A site that agrees to final terms on 21 December at 5 pm in California reads "Agreed Dec 22, 2026." the moment it presses. A job posted Monday evening says "Posted Dec 22, 2026" on its own page and "Dec 21, 2026" in "Your jobs".

## What should happen

The reader's own day, as the newer code already does (client/src/lib/companyApplicationStatus.ts:34, yourJobsRow.ts:25, videoAsk.ts:17, ManageUpdates.tsx:34). UTC is right only for calendar dates typed as `YYYY-MM-DD` (`plainDate`, `dateInWords`).

## Cause

One formatter for calendar dates and for instants.

Where: client/src/lib/pilotOffers.ts:756-760 (`pilotDate`), 1072 (`emailDay`); client/src/lib/finalTerms.ts:335-337 (`finalTermsDate`, used for `atIso` at 320-324); client/src/lib/companyJobPage.ts:466-477 (`postedOnInWords`, `sharedOnInWords`); client/src/lib/siteAnswer.ts:177-180; client/src/components/site/SiteAnswer.tsx:418; client/src/lib/companyJobActivity.ts:103; client/src/lib/simulationRequest.ts:33; client/src/pages/CompanyJob.tsx:215; client/src/pages/SelfCaptureUpload.tsx:1314-1318

## When it happens

Any press or post after 4 pm Pacific / 7 pm Eastern. All sites are in the US, so this happens daily.

## Evidence

`repro/11-shared-lib/utc-dates.ts` and `repro/09-client-posting/jobpage.repro.tsx` (P4, with `TZ_=America/Los_Angeles`)
```
press at 2026-12-22T01:00Z = 12/21/2026, 5:00 PM in California
"Agreed Dec 22, 2026."   "Posted Dec 22, 2026"
job page: Posted Dec 22, 2026 | Your jobs: Dec 21, 2026
```

Existing guards and tests looked at: no caller passes a zone; no comment or decision asks for UTC on instants; the job page is client-rendered, so there is no prerender mismatch to avoid.

## Proposed fix

Split the helpers. Calendar dates stay UTC. Instants use the browser's zone on pages, and a US zone in emails and PDFs (America/New_York, or the job's `jobVisitZone`), because the server has no reader zone. Trap: tests pin some of these strings with midday UTC instants, which hold in every US zone; do not use the reader's zone for date-only values.

## Acceptance checks

- [ ] With TZ=America/Los_Angeles, the instant 2026-12-22T01:00Z reads "Dec 21, 2026" on every page listed, including both the job page and "Your jobs".
- [ ] `2026-12-22` typed as a start date still reads "Dec 22, 2026" in every zone.

## Related

- [BUG-100](BUG-100-a-deployment-mark-made-in-the-evening-is-dated-tomorrow.md): the same UTC day in a date field
- [BUG-069](BUG-069-the-visit-forms-date-picker-starts-at-tomorrow-in-utc-today.md): the same UTC day in the visit form
