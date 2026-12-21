# BUG-103: "I am not sure" on a drafted answer shows the first answer as chosen, and that answer can then not be chosen

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Under an answer drafted from the description the site picks "I am not sure". The select jumps to its first option ("Fixtures and stations stay where they are") while the line above says "You said you are not sure." Picking the first option again is no change for the browser, so the site cannot go from "not sure" to it without choosing another answer first.

## What should happen

The select shows "I am not sure", as the two sibling selects in this file do (`value={unknown.has(id) ? "__unknown" : …}`).

## Cause

The empty value has no option here.

Where: client/src/components/site/TaskBriefReview.tsx:468-484 (`value={unknown.has(id) ? "" : …}` with no option of value "")

## When it happens

Any drafted answer, one pick.

## Evidence

`repro/09-client-posting/review.repro.tsx` test S1. Output: `S1 after 'I am not sure': select shows "Fixtures and stations stay where they are" | line: You said you are not sure.`

Existing guards and tests looked at: what is sent is right (`unknown` holds the id).

## Proposed fix

Use `"__unknown"` as in the siblings.

## Acceptance checks

- [ ] After the pick the select shows "I am not sure".
- [ ] The first option can be chosen next and is sent.
