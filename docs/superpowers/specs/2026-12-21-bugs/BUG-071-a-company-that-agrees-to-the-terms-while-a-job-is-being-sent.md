# BUG-071: A company that agrees to the Terms while a job is being sent to more than 200 companies is never sent that job, and is not told

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The send walks approved companies by record id, 200 a turn. A company that could not see jobs when its id was passed, and agrees before the last turn, is behind the cursor. The send never goes back for it. The open-jobs email skips the job because it is not marked sent yet ("left to the send itself, which now includes this company"), which is not true for an id already passed. The company gets no send row, no new-job email and no open-jobs email; it only sees the job if it opens Find jobs by itself. The site's "sent to N companies" leaves it out too.

## What should happen

The comment at `emailOpenJobsToCompany`: "A job not yet sent is left to the send itself, which now includes this company."

## Cause

"not yet sent" is read from `company_auto_send` alone; a send in progress (`company_auto_send_fanout` with an `after` at or past this company's id) is a third state neither side handles.

Where: server/utils/jobAutoSend.ts:200-284 (`sendTurn`, cursor `after` only moves forward by id); server/utils/jobAutoSend.ts:506-546 (`emailOpenJobsToCompany`, the `if (!...sentAtIso) continue` at the job loop)

## When it happens

More than 200 approved companies, and an agreement during the seconds between turns, or during the minutes after a send was cut off by a restart. Cannot happen today with 200 or fewer approved companies (one transaction covers all).

## Evidence

`repro/03-company/automation.repro.ts` ("agreement in the middle of a send")
```
fanout {"after":"9559e0...","count":398,"emailed":396} sent null
open jobs email queued on agreeing: false
send finished {"sent":true,"count":705,"emailed":703} count companies 706
late company: {"sentRow":false,"newJobEmail":false,"openJobs":0}
a company ahead of it: {"sentRow":true}
```

Existing guards and tests looked at: server/tests/company-job-automation.test.ts "a send cut off between turns goes on from where it stopped" covers duplicates, not late joiners; the sweep never revisits a job marked sent.

## Proposed fix

In `emailOpenJobsToCompany`, treat a job whose `company_auto_send_fanout.after >= companyId` as already sent for this company (it has no send row, so it is named in the email). Alternative: on the last turn, look once more for approved companies that may see jobs and have no `companySends` row. Trap: compare ids as Firestore orders them (plain string order on the 64-hex id).

## Acceptance checks

- [ ] With 700 approved companies and a send cut off after two turns, a company behind the cursor that agrees gets exactly one open-jobs email naming the job.
- [ ] A company ahead of the cursor that agrees gets the new-job email and no open-jobs email for that job.
