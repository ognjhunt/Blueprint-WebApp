# BUG-001: An ordinary job description is held as if it held a phone number, a street address or map coordinates, and the job is not listed

- **Severity:** P1
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Plain job sentences are read as contact details. The job is saved but listed to nobody and no company is emailed; the site is told "Take out phone numbers, emails, links, street addresses and map coordinates. Then companies can see it." about a sentence that holds none. 51 of 74 job sentences I wrote to probe the rules are held (chosen to sit near them, so this is not a rate of real jobs). Examples, by the rule that fires:
- phone: "Shift is 0600-1430, 5 days." · "Part number 100-200-3000." · "Lot 2026-11-1203" · "Scan UPC 012345678905 …"
- street, capitalised: "Tend 2 Haas ST-20 lathes." · "Assemble 300 Direct Drive motors a day." · "Pack 50 Hard Drive trays per hour." · "Restock 12 Food Court tables" · "Stack 24 Diet Dr Pepper cases" · "Move 20 Square D breakers"
- street, lower case: "Assemble 200 mountain road bikes per week." · "Bend 80 aluminum street signs a day." · "Paint 100 temporary road signs"
- coordinates: "Deburr 0.875, 1.250 and 1.500 inch shafts." · "We grind to 0.001, 0.002 tolerance"
- extension: "Boxes come in packs x250." · "Pack x1000 units daily" · "Use extension 10 poles"
- degrees: "Rotate the part 90° E"
Where the shared redaction is what fires, the same words also vanish from other text a company reads: a success rule "Shift is 0600-1430, 5 days." reads "Shift is [removed], 5 days."; "Assemble 300 Direct Drive motors a day." reads "Assemble motors a day.".

## What should happen

The job lists. "Each pattern is narrow on purpose, so a clean job sentence (counts, sizes, rates, rack bays, lines, "the same way") is never held" (describedJob.ts, above `COORDINATE_PAIR`); `described-job.test.ts:348-370` ("keeps listing a clean sentence") and `describe-box-findings.test.ts:43-49` pin that for other sentences; owner 2026-12-02, "post and done".

## Cause

Each rule matches on shape with a short list of exceptions. `isPhone` takes any 7+ digits joined by a hyphen (an "HHMM-HHMM" shift, a part number) and any run of 10+ digits. `STREETS` takes number + up to three capitalised words + "Drive/Court/St/Dr/Square/Way" wherever it stands, with no look at what follows ("ST-20", "Drive motors"). `LOWER_CASE_STREET` takes number + one to three words + "road/street" even with a noun after it ("road bikes"). `COORDINATE_PAIR` checks the unit only right after the second number, so a list ended by "and 1.500 inch" passes the check.

Where: server/utils/describedJob.ts:95-107 (`describedJobSentenceHold`), :165 (`COORDINATE_PAIR`), :168 (`DEGREES`), :175-184 (`LOWER_CASE_STREET`, `NOT_A_STREET_NAME`), :186 (`EXTENSION`); client/src/lib/contactRedaction.ts:66-95 (`isPhone`), :691-698 (`STREETS`)

## When it happens

A site types shift hours in 24-hour form, a part number, a machine model or a product name in the description box. Machine tending, assembly and packing jobs do so routinely.

## Evidence

`repro/01-intake/hold-clean.ts` and `repro/01-intake/hold-clean-company.ts`
```
contact_detail | "Shift is 0600-1430, 5 days." | as the success rule a company reads: "Shift is [removed], 5 days."
contact_detail | "Tend 2 Haas ST-20 lathes." | …
contact_detail | "Assemble 200 mountain road bikes per week." | …
contact_detail | "Deburr 0.875, 1.250 and 1.500 inch shafts." | …
```
That a held sentence means `listed: false, reason: "described_words_held"`, a 404 for companies and no email is what `described-job.test.ts:311-346` already asserts.

Existing guards and tests looked at: the hold is read by `teamJobAccess.ts:258,265,298` with no override by staff or site; the site can only reword (its page quotes the sentence, `describedJobHeldExcerpts`, but not which words). No entry in owner-decisions.md or the stress findings accepts these.

## Proposed fix

Narrow per rule, keeping every pinned "holds" case. Phone: not two four-digit clock times (each 0000-2400, minutes under 60) joined by a dash; not a number led by "part", "SKU", "UPC", "lot", "model", "order", "PO". Street: not when "St/Dr/Drive/Court/Square/Way" is followed by a hyphen and digits, or by a lower-case noun with no comma, "in", "at" or end of sentence before it. Lower case: require the street word to end its phrase (punctuation, end, "in/at/near/every/and", or a unit/city). Coordinates: not when another decimal follows "and"/"to"/"or", and require one value above 1 with four or more decimals or a sign or a hemisphere. Extension: a bare "x250" only after a word that calls or a phone number. Alternative: when only a weak rule fires, list the job and leave it to the name check, which runs before any company reads a word. Read open [PR #1507](https://github.com/ognjhunt/Blueprint-WebApp/pull/1507) first; it changes these rules. Trap: `contactRedaction.ts` rules dated 2026-11-19 must not change (digests bound to jobs), and `described-job.test.ts:323-338`, `letter-o-phone.test.ts` and `contactRedaction.test.ts` pin forms that must stay held.

## Acceptance checks

- [ ] Every sentence listed above returns null from `describedJobSentenceHold`, and the job reads `listed: true`.
- [ ] Every sentence the existing tests pin as held is still held.
- [ ] "Shift is 0600-1430, 5 days." reaches a company unchanged as a success rule.
- [ ] "Call 0600-1430" style text after a calling word, and "415-555-0199", are still removed.

## Related

- SEC-03 (held privately): read it before changing this
- [BUG-045](BUG-045-the-job-check-refuses-ordinary-descriptions-2-people-drive.md): a second, coarser address rule in the job check
