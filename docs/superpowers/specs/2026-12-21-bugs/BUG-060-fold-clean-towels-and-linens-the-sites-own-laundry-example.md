# BUG-060: "Fold clean towels and linens…" (the site's own laundry example) is filed as a cleaning job: titled "Clean surfaces", shown so to the public, and laundry companies' offers "do not fit"

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the category, title, public row, fit and questions by the real functions)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

"clean" only describes the towels, but any "clean" in a description that has none of the four moving words makes the job "Cleaning". So for "Fold clean towels and linens from a laundry cart and stack them by size." (the starter behind "Fold towels and linens" on the home page and /post), "Take clean sheets from the dryer and fold them" and "Sort clean linens by size":
- the public /jobs row and the public job page's kind read "Clean surfaces" (with no video these always follow the category, whatever the job's brief says), and "Open now" counts it as cleaning;
- the withdrawal email names the job "Clean surfaces", and the job's title for companies is "Clean surfaces" until its brief gives one;
- until the job's brief has read a kind (`descriptionKind`), or when that read fails, an offer for "Folding laundry and linens" does not fit (`why: job_type`) and an offer for cleaning fits: it decides which offers the site is shown and which companies get "fits your offer" email;
- the site is asked cleaning's questions.

## What should happen

The comment at taskBrowse.ts:276-282: anywhere but at the head of a clause a cleaning word "describes the things moved, and counts only when nothing in the sentence moves things ('Floor cleaning in the lobby')". Folding or stacking clean towels is handling them. The sibling reader on /post gives "laundry_folding" for the same words (jobDetails.test.ts:103), with the note "'linens' or 'clean' alone say nothing".

## Cause

The moving-word list is too short for the "nothing moves" test, and the bare adjective "clean" counts as cleaning work.

Where: client/src/types/taskBrowse.ts:283-294 (`CLEANING_WORDS`, its comment), 380-427 (`anonymizedOpportunityDraft`, the line `if (!moving && CLEANING_WORDS…)`); MOVING_WORDS (pick|place|transfer|move) holds no fold, stack, sort or take. Readers: server/utils/taskListingDetails.ts:55-59, client/src/lib/pilotOfferFit.ts:58-66, client/src/lib/companyJobPage.ts:105-111, server/utils/taskBrowse.ts:286 and 321, server/utils/withdrawalCompanyNotice.ts:34, client/src/lib/jobFacts.ts (`jobFactKeysFor`)

## When it happens

A site presses "Fold towels" on the home page, or writes "clean" before what is folded, sorted, stacked or taken. Common for laundries and hotels.

## Evidence

`repro/11-shared-lib/folding-is-cleaning.ts` (and `repro/11-shared-lib/categories.ts` for 49 more sentences)
```
Fold clean towels and linens from a laundry cart and stack them by size.
   category: Cleaning | company title without a brief: Clean surfaces | public row: Clean surfaces
   fit, laundry offer: {"fits":false,"why":"job_type"} | cleaning offer: {"fits":true,"why":null}
Fold towels from a laundry cart and stack them by size.      (the same without "clean")
   category: Other | fit, laundry offer: {"fits":true,"why":null}
```

Existing guards and tests looked at: `pilotJobTypeOf` puts the brief's kind first only when it exists; `listingDetailsForSentence` re-reads the category from the current sentence on every read, so a stored category does not help. client/tests/lib/jobFacts.test.ts:148-196 and 349-350 pin only sentences with "move" or "pick".

## Proposed fix

Do not count the bare adjective: `clean` (not cleans/cleaned/cleaning) counts only when it leads a clause (`CLEANING_ACTION` already does this) or is followed by a surface or room; and add fold, stack, sort, take, put, load, hang, iron to the words that mean things are handled for that last test only (not to `moving`, which also decides "Material handling"). A category "Laundry folding" would be better for the title but adds a fixed category (jobTitleForDisplay, KINDS_OF_JOB_TYPE, the drawings and stored listings must follow). Trap: "Clean the shelves and dust the displays" and "Floor cleaning in the lobby" must stay Cleaning.

## Acceptance checks

- [ ] None of the six JOB_EXAMPLES starters is "Cleaning"
- [ ] "Sort clean linens by size" is not "Cleaning"
- [ ] Every row of jobFacts.test.ts's cleaning table still passes
- [ ] An offer for laundry_folding fits the fold starter with no brief.

## Related

- [BUG-125](BUG-125-loading-a-truck-is-read-as-unloading-and-so-is-any-job-that.md): a kind of job read wrongly
