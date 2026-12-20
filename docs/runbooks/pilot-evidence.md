# Pilot evidence in Numbers

Open **Staff → Numbers → View pilot report**. The report runs on demand with the staff session. It performs bounded reads and returns aggregate counts. It adds no analytics script, scheduled model call, email, payment or change to a listing.

## What a number means

- **Site inputs.** The existing job brief uses the permitted description, answers and video estimates. Exact words can fill a question when the corresponding value parses. A site can correct a reading. Current pace, requested pace, a draft rule and a measured shift are separate. A missing answer can mean that the question was never shown. An explicit save gets a timestamp on eligible described jobs. No browser events track skips.
- **Companies.** Approval and access are separate. Access also needs current terms accepted by a signed-in user. An insurance date is a declaration. A company's latest answer counts once per job. The last 24 decision or source changes can distinguish manual actions from standing offers. Earlier answers can have an unknown source. Reasons come from existing screened categories across a pair's replies. Silence supplies no reason.
- **Operations.** Time to mark a problem fixed runs from its report to the recorded fix. Physical downtime, prep, setup, technician work and test results need a shift report. Setup within eight hours uses only reported setup durations, so it cannot establish the share of all attempted installations that succeeded.
- **Results.** Both sides must confirm the same revision. Corrections reopen review. Output comparisons require an explicit accepted or good count, matching units and a comparable period. Rates use scheduled minutes. A count alone cannot prove quality, safety or payment. Repeat work requires another confirmed paid date on the same agreement at least 30, 60 or 90 days later, among agreements old enough to observe it. Missing reports leave continuation unknown.

## How participants share

Posting, browsing, applying and agreeing terms require no station or shift form. After agreement either side can open **Shift summaries**. Both opt in for those terms before sharing any measurements. One participant can paste a labeled report or import a single shift as CSV, TSV, text or flat JSON. Review the figures, including the date at the site. Here is a synthetic example.

```csv
date,shift,minutes,accepted,unit,rejects,interventions,downtime_minutes
2026-12-10,1,480,720,orders,3,2,12
```

The original file, unrecognized fields and cost calculator inputs stay on the device. The participant chooses any payment, repeat booking or source statement separately. The other participant can confirm, correct or dispute. Either can stop sharing, which clears both grants and the summaries. An operator can optionally save a setup under **Settings → Private station** and choose to link its current revision to future operator reports. The site never receives that reference. No local hardware agent is installed.

## Scope and operations

- The report excludes test jobs and companies, holds, withdrawals and jobs without a qualifying sharing grant. It excludes private matching and archived private assessments. A report stops with an error above 2,500 rows in any bounded query. Check the read limit and database availability before interpreting a failure. No backfill is required.
- Reports are limited to 366 distinct shifts and 960 events, with a 480 KiB history ceiling per introduction. The deployment record permits six shift numbers per day. A stored station keeps up to 24 revisions. For erasure see [Account data deletion](account-data-deletion.md).
- Expiry applies on read. The existing operations monitor removes due shift summaries and grants in bounded batches. A withdrawal stops use immediately. A legal hold delays erasure. The deadline is the earliest of 365 days after job closure, 365 days after the terms end and 730 days after the last shift update.
- To verify a release, use a test deployment. Check the two permissions, a reviewed import, a disputed correction and revocation. Test jobs should remain absent from Numbers. Never submit test production results on a customer deployment.
