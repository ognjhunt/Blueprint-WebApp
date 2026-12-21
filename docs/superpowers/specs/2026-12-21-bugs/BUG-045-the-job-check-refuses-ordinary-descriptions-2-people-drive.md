# BUG-045: The job check refuses ordinary descriptions ("2 people drive forklifts…") and asks for contact details that are not there

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The street rule is "a number, one to four words, then st, road, lane, drive, dr…", in any letter case. "2 people drive forklifts from the dock", "We have 3 people per lane", "20 pallets go down the road" and "8 workers pick orders and drive them to the dock" all match, as do dates and times written with dots or dashes ("starts 2027-01-04", "08.00 - 16.30"). The check is never sent. The page says "Basic estimate only. Check the description for contact details or addresses and try again." There are none, so the site cannot tell what to change. An added video is still uploaded and read, a paid reading that counts against the day's limit.

## What should happen

Such a job is checked. The repo's own detectors (`containsContactDetails`, `identifyingDetailsRemoved`), which run right after this one, find nothing in these sentences.

## Cause

A second, coarser address and phone pattern in front of the careful one.

Where: client/src/lib/jobAdvice.ts:93-98 (`safeAdviceText`), used at client/src/components/site/JobAdvicePanel.tsx:161 and, for the same refusal, server/utils/jobAdvice.ts:15

## When it happens

A plain description with a digit before "drive", "road" or "lane". Moving pallets by forklift is a core kind of job; writing "Two" for "2" makes it work.

## Evidence

`repro/09-client-posting/run.sh advice.repro` and `repro/09-client-posting/run.sh post3.repro`. Output: `REFUSED | contact: false | identifying: false | 2 people drive forklifts from the dock to the racks all day.` and, through the real form, `"2 people drive …" checks sent: 0 | status: Basic estimate only. … | video sent: 1` against `"Two people drive …" checks sent: 1`

Existing guards and tests looked at: none after it; the server refuses the same text with 400, so both sides must change together.

## Proposed fix

Leave streets and phone numbers to `contactRedaction`, or make this rule need a capitalised street name after the number and a phone-like grouping. Traps: server/tests/job-advice.test.ts:28-29 pins that "12 Market Street", "555-222-9111", an email and a link stay refused; `safeAdviceText` also gates staff's email links (JobEmailLinks.tsx:32).

## Acceptance checks

- [ ] The four sentences above and "starts 2027-01-04" are checked.
- [ ] The four pinned terms are still refused, on both sides.
- [ ] "12 market street" in lower case is still refused by one of the two rules.

## Related

- [BUG-001](BUG-001-an-ordinary-job-description-is-held-as-if-it-held-a-phone.md): the same kind of false alarm in the hold before listing
