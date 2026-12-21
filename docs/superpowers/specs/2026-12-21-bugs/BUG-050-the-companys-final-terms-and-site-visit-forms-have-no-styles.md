# BUG-050: The company's "Final terms" and "Site visit" forms have no styles: boxes cannot be seen, labels run together, and a phone scrolls sideways

- **Severity:** P2 (the only place a company sends its final terms and visit times; it works but is hard to read and fill in)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (page rendered with the built stylesheets in Chrome)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

No stylesheet has a rule for any of these classes. Tailwind's reset removes borders and padding from inputs, so "Link to your own contract or quote", "Note", "The work" and "Success rule" are white boxes with no border on a near-white page. Labels are inline, so "Start date", "Length" and "End date" run into their values ("How many robots1", "Which robotsArm 5"). At 390 px the page is 509 px wide and scrolls sideways.

## What should happen

Fields with visible edges, one under the other, as the form right below on the same page (`#your-response`, company-workspace.css:366-372).

## Cause

The class names have no CSS (`grep final-terms-form client/src/**/*.css` finds nothing; record-blocks.css styles only `final-terms-facts`, `-list` and `-marks`; no file names `site-visit`). The form is also not a `.ms-form`, so the shared form rules miss it.

Where: client/src/components/site/FinalTermsCompany.tsx:127-184 (`company-final-terms`, `final-terms-form`, `final-terms-row`, `final-terms-check`, `final-terms-send`), client/src/components/site/SiteVisit.tsx:155 on (`site-visit-form`, `site-visit-card`, `site-visit-time-row` and the rest); mounted outside the styled `.cw` blocks at client/src/pages/CompanyJob.tsx:492-498

## When it happens

Every company that agreed to meet a site and opens the job page. "Final terms" is open by default until the first terms are sent.

## Evidence

`repro/10-client-company-shell/run.sh final-terms-html` writes repro/10-client-company-shell/final-terms.html with the five sheets the route loads, then a Chrome screenshot (repro/10-client-company-shell/final-terms-1000.png, repro/10-client-company-shell/final-terms-390.png)
```
.final-terms-form input[type=url] border 0px padding 0px
.final-terms-form textarea        border 0px padding 0px
label display inline
page width 509 of 390
```

Existing guards and tests looked at: client/tests/build-output.test.ts:746 pins the sheets this page loads (`styles-job-lists`, `styles-job`, `styles-workspace`); all were included. Tests cover the words and the sending, not the look. No decision leaves it plain.

## Proposed fix

Give both forms the page's shared form class (`ms-form` / `.cw` field rules) and add the few layout rules in company-workspace.css. Trap: `VisitPanel` is also used on the site's private job page, whose sheet is another one; check both. `route-styles.test.ts` pins which sheets a page may import.

## Acceptance checks

- [ ] Every text field in both forms has a visible border and its label above it, at 1280 px and at 390 px.
- [ ] The company's job page is no wider than the screen at 390 px.
