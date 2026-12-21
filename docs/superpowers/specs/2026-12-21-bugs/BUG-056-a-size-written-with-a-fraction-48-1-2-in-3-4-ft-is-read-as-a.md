# BUG-056: A size written with a fraction ("48 1/2 in", "3/4 ft") is read as a different size and stored as the site's answer

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"/" is a connector between dimensions and the whole number before a fraction starts a group of its own that is dropped, so "48 1/2 in" (over 4 ft) reads as {1 in, 2 in} = 5 cm → `under_30cm`; "6 1/2 ft long" → 2 ft → `30_60cm`; "3/4 ft" (23 cm) → 4 ft → `over_60cm`; "1/2 m" → 2 m. Companies read the wrong size band as the site's own answer and `pilotOfferFit` offers a 4 ft panel to a company that takes at most 1 ft, or rules out one that fits.

## What should happen

The header: "Never a length the band cannot be sure of". The weight reader next to it refuses exactly this ("Never the tail of another figure (PR 1501 review): a fraction…", client/tests/lib/descriptionFacts.test.ts:30-32); size was missed.

## Cause

No handling of `N a/b` or `a/b` in `sizeFromWords`.

Where: client/src/lib/descriptionFacts.ts:170-241 (`sizeFromWords`, `CONNECTORS` holds "/"); used by `readDescriptionFacts` → `job_facts.size`; read by client/src/lib/pilotOfferFit.ts:114-119

## When it happens

Fractional inches are the normal way US sites write panel, board, door and carton sizes ("Panels are 48 1/2 in x 24 1/4 in").

## Evidence

`repro/11-shared-lib/description-fit.ts` and `repro/11-shared-lib/description-facts.ts`:
```
"Panels are 48 1/2 in long." [["size","under_30cm"]] offer {"maxSide":"30_60cm"} -> true null []
"Panels are 48 1/2 in x 24 1/4 in." [["size","under_30cm"]] offer {"maxSide":"under_30cm"} -> true null []
"Boxes are 3/4 ft wide." [["size","over_60cm"]] offer {"maxSide":"30_60cm"} -> false size []
```

Existing guards and tests looked at: `NOT_PLAIN`, `NEGATED`, `clauseGuards`: none looks at fractions. ("48-1/2 in" and "½" forms happen to come out right or null.)

## Proposed fix

Before tokenising, fold `(\d+)[ -](\d+)\/(\d+)` and `(\d+)\/(\d+)` (and ½ ¼ ¾) into one decimal token; or, smallest, return null when `/\d\s*\/\s*\d/` or a vulgar fraction is in the words. Trap: "16/12/10 in" style lists use "/" as a separator; keep null for them if unsure.

## Acceptance checks

- [ ] "48 1/2 in" → `over_60cm` or null
- [ ] "3/4 ft" → `under_30cm` or null
- [ ] "16 x 12 x 10 in" still `30_60cm`
- [ ] "2 ft 6 in" still `over_60cm`.

## Related

- [BUG-055](BUG-055-a-rate-said-as-10-boxes-every-5-minutes-or-1-2k-per-hour-is.md): the same reader
