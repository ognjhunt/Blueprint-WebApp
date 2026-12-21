# BUG-065: The side that picks an offered visit time is emailed "You recorded this time."

- **Severity:** P3
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The site presses one of the company's offered times. Its confirmation email says "You recorded this time.", the words for "We already agreed a time". The company's copy says "The time is confirmed." The same happens to a company that picks a suggested time, and it hides "The time changed." from the side that picked a changed time.

## What should happen

"recorded" is the word for a time agreed off Fullshift (decision 2026-12-08; site-visit.test.ts:178-185 pins it for that case only).

## Cause

The sentence is chosen by `actor === to` alone, not by how the visit was confirmed.

Where: server/utils/siteVisit.ts:222-224 (`siteVisitEmail`)

## When it happens

Every pick, the main way a proposed visit is confirmed.

## Evidence

`repro/02-site-job-page/visit.repro.ts` (V-E). Output: `site email: Site visit: Wed 6 Jan, 10:00–12:00 Central Time (site's time zone) / / You recorded this time.`

Existing guards and tests looked at: `recordedByOther` covers only the other side's copy.

## Proposed fix

Pass whether the visit was recorded (`next.how === "recorded"`) and use the sentence only then; otherwise fall through to "The time changed." / "The time is confirmed."

## Acceptance checks

- [ ] After a pick, both sides' emails say "The time is confirmed."
- [ ] After "Record this time", the recorder's copy still says "You recorded this time."
- [ ] After a changed time is picked, both say "The time changed."
