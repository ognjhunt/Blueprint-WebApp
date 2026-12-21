# BUG-079: The outreach counts by source count the internal test company and technology partners as approved companies

- **Severity:** P3
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"approved companies by source" is every record with `status === "approved"`: Fullshift's own internal test company (created as `source: "invite"`, `status: "approved"`, server/routes/internal-test-company.ts:89) and approved technology partners are in it, mostly under `none`. "Applications by source" includes technology partners too.

## What should happen

The same function leaves out internal test jobs; `ownerTotals.ts:141-142, 163-165` leaves both groups out of the company numbers on the staff page, and `companyTerms.ts:82` defines an approved deployment company as neither. So two owner-facing readings of "applications" disagree.

## Cause

A plain status filter written beside the shared predicate `isApprovedDeploymentCompanyRecord` (already imported in the file).

Where: server/utils/goalCounts.ts:58-66 (`sourceCounts`); server/utils/outreachSourceCounts.ts:15-16 (does not read `partnerRole` or the test marker)

## When it happens

`GET .../outreach/sources` or `scripts/ops/outreach-counts.ts` whenever such records exist. With few companies, one extra is a visible share.

## Evidence

`npx tsx repro/04-outcomes-email-ops/source-counts.ts` (one real company, the test company, an approved and a waiting technology partner):
```
{"applicationsBySource":{"ref=meetup":1,"none":2},"approvedBySource":{"ref=meetup":1,"none":2},"siteJobsBySource":{}}
approved deployment companies: 1
```

Existing guards and tests looked at: server/tests/outreach-owner-page.test.ts and goal-counts.test.ts have no test-company or technology record, so nothing pins the present behaviour.

## Proposed fix

`approvedBySource` over `isApprovedDeploymentCompanyRecord`; `applicationsBySource` also without `partnerRole === "technology"` and the test marker, as `ownerTotals` does; add both fields to the `select(...)` (trap: without them in the select, the predicate sees every record as a real deployment company). If technology partners are wanted in the applications tally, say so in the comment instead.

## Acceptance checks

- [ ] The test company changes neither tally
- [ ] An approved technology partner is not in `approvedBySource`
- [ ] `companyApplications` on /admin/jobs equals the sum of `applicationsBySource`.
