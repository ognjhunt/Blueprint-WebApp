# BUG-080: A job summary PDF whose title has a dash or a curly apostrophe shows the wrong characters as its document title

- **Severity:** P3
- **Area:** Outcomes, email and alerts
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The page text is right, but the document title (browser tab, reader title bar, file search) turns `’` into `™` and `–` into `Œ`.

## What should happen

The title is the job's title; `companyJobSummaryPdf` already falls back to "Job summary" when a title cannot be shown, so it means to show a correct one.

## Cause

`/Title` is a PDF text string, read as PDFDocEncoding (or UTF-16BE with a byte-order mark), but is written with the WinAnsi bytes meant for the fonts. The two differ from 0x80 to 0x9f.

Where: server/utils/simplePdf.ts:259-269 (`pdfString`) and :299 (`/Title`); called from server/utils/companyJobSummary.ts:116-121

## When it happens

A company downloads the summary of a job whose title holds an en dash, a curly quote or "…". Titles picked from a site's or a model's words often do.

## Evidence

`npx tsx repro/04-outcomes-email-ops/pdf-title.ts; pdfinfo repro/04-outcomes-email-ops/title.pdf`:
```
given:   Job summary: Load the site’s 5–10 kg totes
pdfinfo: Job summary: Load the site™s 5Œ10 kg totes
```

Existing guards and tests looked at: `pdfCanShow` only checks the fonts' encoding.

## Proposed fix

Write `/Title` as a UTF-16BE hex string (`<FEFF...>`); no other string changes. Trap: a test that pins the exact bytes of the PDF moves.

## Acceptance checks

- [ ] `pdfinfo` returns the exact title for `’ “ ” – — … €` and accented letters
- [ ] The same input still gives the same bytes.
