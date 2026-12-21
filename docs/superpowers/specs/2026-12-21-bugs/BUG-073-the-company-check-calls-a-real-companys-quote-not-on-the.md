# BUG-073: The company check calls a real company's quote "not on the page" when the page writes an apostrophe as `&#x27;` or `&rsquo;`

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`pageText` decodes seven named entities and decimal ones only. Hex entities (`&#x27;`, which React and many frameworks write for every apostrophe in server-rendered HTML) and common named ones (`&rsquo;`, `&ndash;`, `&reg;`) stay as raw text. The model is told to quote word for word; when it writes the apostrophe as an apostrophe, `quoteOnPage` does not find the quote and the check ends "needs owner: quote_not_found" for a real robot company. In the 90-day re-check the same page can be told to the owner as "no longer passes". In the site's company research the same miss drops a correct field.

## What should happen

`quoteOnPage`: "The model's quote, found word for word on the page (case, spacing and typographic quotes aside)."; `pageText`: "The visible text of an HTML page". The visible text of `We&#x27;re` is `We're`, and the decimal form `&#39;` is already handled.

## Cause

An incomplete entity decoder.

Where: server/utils/companyCheck.ts:105-117 (`ENTITIES`, `pageText`) and :132 (`decodeEntities`); also used by server/utils/siteCompanyResearch.ts:38,179

## When it happens

The quoted sentence holds an apostrophe, dash or quotation mark on a page rendered by React/Next.js or written with named entities. Common on company home pages; how often the model decodes the apostrophe itself rather than copying the raw entity is not measured.

## Evidence

`repro/03-company/check.repro.ts` ("hex entity"); `npx vitest run repro/03-company/check`
```
&#39;    approved []
&#x27;   needs_owner ["quote_not_found"]
&#8217;  approved []
&rsquo;  needs_owner ["quote_not_found"]
&#x2019; needs_owner ["quote_not_found"]
```

Existing guards and tests looked at: the owner decides either way, so nobody is refused by it; it is wrong evidence and an extra look, not a lockout.

## Proposed fix

One decoder for both functions: decimal and hex (`/^#x[0-9a-f]+$/i`), plus `rsquo lsquo rdquo ldquo ndash mdash hellip reg trade copy`. Fix together with BUG-074 (same line). `MIN_PAGE_TEXT` and the 20,000 limit are unaffected.

## Acceptance checks

- [ ] `pageText("<p>We&#x27;re</p>")` is `We're`; `&#X2019;` and `&rsquo;` give a typographic apostrophe.
- [ ] The five variants above all end "approved" with the same model answer.

## Related

- [BUG-074](BUG-074-one-malformed-number-entity-on-a-companys-home-page-makes.md): the same entity decoding; fix together
