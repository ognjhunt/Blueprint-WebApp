# BUG-070: A company whose agreement is copied from its account gets no email about the jobs already open, and waiting jobs are not looked at

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

There are three ways a company starts to count as "may see jobs". The accept route (server/routes/robot-team-access.ts:272) and the account setup (server/routes/workspace.ts:282) both call `emailOpenJobsToCompany`, which wakes the automatic send and queues the one "Jobs on Fullshift you can open now" email. The third, `syncCompanyTerms`, copies the account's own agreement onto the company record and calls neither. The company never gets the open-jobs email, and a job that waits because no company could see it stays put off until its own next look (up to an hour).

## What should happen

`emailOpenJobsToCompany`'s comment: "Once per company, right after it accepts the Terms (audit B-03): when a listed job was already sent before it could see jobs, one email points it to Find jobs." `wakeAutomaticSends`: "A company may see jobs from now ... every job still waiting is looked at on the sweep's next pass, not at its own next look."

## Cause

The wake and the email hang on two callers instead of on the change itself (record goes from "may not see jobs" to "may see jobs").

Where: server/utils/companyTerms.ts:139-161 (`syncCompanyTerms`, the `!onRecord && onAccount` branch); called from server/utils/robotTeamEarlyAccess.ts:552-553 (`resolveViewerAccess`)

## When it happens

A person whose account already carries an agreement the server wrote (they posted a job from the start form, mark kind `site_start_form`; or claimed one, `site_claim`; or the setup's own `recordCompanyTermsAcceptance` failed that once) is approved as a company and opens the site signed in. Also every company hit by BUG-021 (invited back, its agreement dropped from the record but still on the account). Uncommon.

## Evidence

`repro/03-company/automation.repro.ts` ("agreement copied from the account"); `npx vitest run repro/03-company/automation`
```
viewer {"status":"approved","signedIn":true,"emailVerified":true,"allowed":true,"staff":false}
copied  {"sentRowForCompany":false,"openJobsEmails":0,"sweepWoken":false}
pressed {"sentRowForCompany":false,"openJobsEmails":1,"sweepWoken":true}
```

Existing guards and tests looked at: `emailOpenJobsToCompany` has exactly two callers; server/tests/company-terms-gate.test.ts pins what `syncCompanyTerms` copies, not that nothing follows.

## Proposed fix

In the copying branch, after the write, call `emailOpenJobsToCompany(companyId)` without waiting (it never throws, is keyed once per company and re-checks everything itself). Trap: `jobAutoSend.ts` imports `companyTerms.ts`, so import it lazily; the branch also runs for a record that is not yet approved only if a caller changes, and `emailOpenJobsToCompany` refuses that already.

## Acceptance checks

- [ ] An approved company whose account agreement is copied on its first visit gets one open-jobs email when a listed job was sent before, and none when there is none.
- [ ] The same visit sets `wakeAtMs` on `automationState/companyAutoSendCursor`.
- [ ] A second visit queues nothing more.
