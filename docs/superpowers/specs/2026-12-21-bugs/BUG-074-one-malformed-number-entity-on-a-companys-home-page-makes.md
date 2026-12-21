# BUG-074: One malformed number entity on a company's home page makes its check throw, so nothing is recorded and its day's share is spent on repeats

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`&#1114112;` (or any larger decimal entity) in the page throws `RangeError: Invalid code point`. `assessCompany` has no guard around `pageText`, so no `companyCheck` is stored and the owner's bell says "check_failed". Because nothing was stored, the sweep treats the application as never checked and tries it again on every pass (not hourly as a failed check is), ahead of applications already checked, until the domain's five tries of the day are used; the record then says `domain_daily_check_cap`, which hides the real reason. The next day it starts again.

## What should happen

A page that cannot be read is recorded as such ("website_unreadable") and retried an hour later (`COMPANY_APPLICATION_RETRY_MS`); "saving only the evidence".

## Cause

Unchecked `fromCodePoint` on text from a stranger's page.

Where: server/utils/companyCheck.ts:114 and :133 (`String.fromCodePoint(Number(...))` with no range check); server/utils/companyCheck.ts:413-431 (`checkCompanyApplication` stores only on success)

## When it happens

A home page with an out-of-range decimal entity. Rare by accident; anyone can cause it for their own application only. No model call is spent (the throw comes before it).

## Evidence

`repro/03-company/check.repro.ts` ("out of range entity")
```
checkCompanyApplication: THROWS RangeError: Invalid code point 1114112
stored check: null
sweep 0..3  page fetches so far 2,3,4,5  stored null
sweep 4     page fetches so far 5  stored ["domain_daily_check_cap"]
```

Existing guards and tests looked at: `checkNewCompanyApplication` catches the throw (no crash); the per-domain cap bounds the repeats; the re-check of approved companies catches it as `check_failed`.

## Proposed fix

Decode only 1..0x10FFFF outside the surrogate range, else keep the text as it is. Optionally store a `check_failed` check when `assessCompany` throws, so the hourly retry applies.

## Acceptance checks

- [ ] `pageText("&#1114112; &#0; &#55296;")` returns without throwing.
- [ ] An application whose page holds such an entity gets a stored check on the first try.

## Related

- [BUG-073](BUG-073-the-company-check-calls-a-real-companys-quote-not-on-the.md): the same entity decoding; fix together
