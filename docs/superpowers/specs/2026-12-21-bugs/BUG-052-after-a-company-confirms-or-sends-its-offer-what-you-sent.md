# BUG-052: After a company confirms or sends its offer, "What you sent" and the form keep showing its earlier answer until a reload

- **Severity:** P2 (a wrong record of what the company agreed to, right after the press that agrees)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"Confirm" and "Send my offer" sit in the banner above and write an Apply for the company. The page is read again (`onChanged={refreshTickets}`), but the answer form took `page.myAnswer` into its state when it was first drawn and never looks again. The page says "Agreed to meet on December 21, 2026" and under it "What you sent: Need more details". For "The site saw your application" the same stale copy means the line never appears without a reload.

## What should happen

The answer on record. The code's comment on `mine` says so: "The answer on record: the page's, then the one just saved, so 'You answered' never names an answer it replaced."

## Cause

State copied from a prop with a key that does not change when the answer does.

Where: client/src/pages/CompanyJob.tsx:866-887 (`answer`, `inputs`, `details`, `mine` are set once from `page.myAnswer`), :558 (`key={page.id}`)

## When it happens

A company that pressed "Need more details" is asked for its offer by the site and presses Confirm.

## Evidence

`repro/10-client-company-shell/run.sh company-job` (test I)
```
status:                          Agreed to meet on December 21, 2026. We emailed you the site's contact details.
what you sent (after Confirm):   Your answer: Need more details. Note to the site: What do the cartons weigh?
what you sent (after reload):    Your answer: Apply. How you would handle this job: Our deployment offer.
```

Existing guards and tests looked at: client/tests/pages/CompanyJobPilot.test.tsx "Confirm sends an Apply" checks only the banner after the refresh. A site cannot ask a company whose answer is "Not a fit" (server/utils/pilotOffers.ts:928), so that pair does not occur.

## Proposed fix

Derive `mine` from the newer of `page.myAnswer` and the one just saved (by `updatedAtIso`), and reset the form's fields when the record changes from outside and the form is untouched. Trap: do not simply key the form on the answer; the page is re-read every few minutes for its video tickets and that would drop a note being typed.

## Acceptance checks

- [ ] After Confirm, "What you sent" shows Apply without a reload.
- [ ] A note being typed survives a background re-read of the page.
