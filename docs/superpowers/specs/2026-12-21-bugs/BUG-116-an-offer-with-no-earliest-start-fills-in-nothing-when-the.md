# BUG-116: An offer with no earliest start fills in nothing when the company applies

- **Severity:** P3 (a convenience silently lost for offers that leave out one optional field)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Apply starts from the published offer's "How you charge" and "Earliest start", but only when both are stated. Earliest start has been optional since 2026-12-14 (comment in PilotOfferSettings.tsx: "Weeks and the earliest start only when stated (first-yes design, 2026-12-14)"), so an offer without it no longer fills in how the company charges either.

## What should happen

Each empty field is filled on its own. The comment above the code (C-12): "only a field still empty is filled".

## Cause

The check was written when both fields were required.

Where: client/src/pages/CompanyJob.tsx:926-928 (`if (chargeModel ok && startWindow ok) setOfferTerms(…)`)

## When it happens

Publish an offer without an earliest start, open a job, choose Apply.

## Evidence

`repro/10-client-company-shell/run.sh company-job` (test J)
```
both stated       -> How you charge: "subscription"  Earliest start: "within_month"
no earliest start -> How you charge: ""              Earliest start: ""
```

Existing guards and tests looked at: client/tests/pages/CompanyApplyFromOffer.test.tsx covers both stated, paused, none, and an earlier answer; not one missing.

## Proposed fix

Keep each value when it is valid, and set `offerTerms` when either is. `fromOffer` must then be false for the missing one (`undefined === undefined` would mark an empty field as "from your offer").

## Acceptance checks

- [ ] An offer with only a way of charging fills that field and leaves Earliest start on "Not specified" without the "from your offer" hint.
