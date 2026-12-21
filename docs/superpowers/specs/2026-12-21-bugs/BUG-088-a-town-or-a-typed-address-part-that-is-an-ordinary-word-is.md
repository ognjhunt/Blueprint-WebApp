# BUG-088: A town or a typed address part that is an ordinary word is cut out of the job's sentence

- **Severity:** P3
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A site in "Mobile, AL" that writes "A mobile robot base carries bins" is read by companies as "A robot base carries bins". "Orange, CA": "Sort orange crates by size" becomes "Sort crates by size". "Normal, IL": "Normal shift is 8 hours" becomes "shift is 8 hours". An address typed as "Warehouse, 12 Mill Rd" removes every "warehouse"; "Dock 4, Oakland" turns "Unload trucks at dock 4" into "Unload trucks". Nothing marks the gap, so the company answers a different job.

## What should happen

The site's town must go when it names the place, but the module's own list says "Words that never identify a site on their own" are "never removed alone"; that list is applied to names and not to address parts. A held name's single word is also removed only where it has a capital letter.

## Cause

Each comma part is made into a case-insensitive pattern, one-word parts included.

Where: client/src/lib/contactRedaction.ts: `addressParts` and its use in `removeIdentifyingDetails` (case-insensitive pattern for every comma part; no check against GENERIC_NAME_WORDS)

## When it happens

A site in Mobile, Orange, Normal, Reading, Bath, Sandwich, or one that types a workplace word as the first part of its address.

## Evidence

`repro/08-security-platform/redact2.ts` (+ tsx): the lines quoted above.

Existing guards and tests looked at: `asWritten` cannot restore a removed word; the model pass only removes; COUNTRY_WORDS covers countries only.

## Proposed fix

For a one-word part, require a capital first letter in the text (as `capitalisedWordPattern` does), and skip parts whose words are all in GENERIC_NAME_WORDS or a number. Trap: a lower-case "our austin team" would then stay for the model pass; keep case-insensitive matching when a place word comes before it ("in austin"), and leave multi-word parts as they are. The 2026-11-19 rules must not change.

## Acceptance checks

- [ ] The sentences above come out whole
- [ ] "in Mobile", "near mobile, al", "Our Austin team" and the full address are still removed
- [ ] ContactRedaction.*.test.ts stays green.

## Related

- [BUG-001](BUG-001-an-ordinary-job-description-is-held-as-if-it-held-a-phone.md): same rules file
