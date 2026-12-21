# BUG-043: A reply (or a visit time) the site is typing disappears when another company's card moves

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

With two companies waiting, the site opens "Reply" under the second one and types. The page reads the job again (every 6 to 24 s, and at once after any press), the first company's card leaves "Waiting on you" (accepted, answered, or its question withdrawn), the second card's index changes, React builds it anew: the typed reply is gone and the folded form is closed. The same holds for the visit form and "What should change?" on final terms, and for a card whose company edits its answer (`atIso`).

## What should happen

A card keeps its state while its company stays on the page. The record chapter below uses `key={entry.alias}` (line 933), and typed answers elsewhere on this page survive refreshes.

## Cause

The list index and the answer time are part of the key.

Where: client/src/components/site/SiteAnswer.tsx:736 (`key={`${entry.kind}-${entry.alias}-${entry.atIso}-${index}`}`), 771 and 776 (two lists, each with its own index)

## When it happens

Two or more companies on a job, one pressed or changing while the site types to another. "Accept A, then write to B" is the natural order: the read after Accept lands while B's reply is being typed.

## Evidence

`repro/09-client-posting/companies.repro.tsx` test K1 (K2 is the control). Output: `K1 reply after the refresh: "" | same box: false | still open: false`

Existing guards and tests looked at: one answered entry per company (`alias`), so the alias alone is unique among answered entries; `ReplyQuestion` has its own key by question id.

## Proposed fix

Key by `entry.alias`. A card that moves between the two lists still remounts; to keep that too, draw both groups in one keyed list or keep drafts in the parent by alias.

## Acceptance checks

- [ ] K1 keeps the text and the open form.
- [ ] A company that changes its answer keeps the site's typed reply to the same question.
