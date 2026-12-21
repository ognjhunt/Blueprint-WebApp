# BUG-098: The reword box stays empty when the job's status arrives before its description

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The job's words and its status are two parallel reads. If the status lands first (or the brief read fails, which is never retried), the box under "Reword your job" is empty and stays empty after the words arrive. The site is told to take a phone number out of a text it cannot see and must write the job again.

## What should happen

The box holds the job's words, as the block says it does.

## Cause

Initial state is taken from a prop that is not there yet.

Where: client/src/components/site/DescribedJob.tsx:607 (`sentence ?? ""`), 632 (`useState(sentence)`)

## When it happens

Opening the link of a held described job; which read lands first is a race, and a slow or failed brief read makes it certain.

## Evidence

`repro/09-client-posting/reword.repro.tsx` test R2. Output: `R2 at 0.1 s: ""`, `R2 at 3 s, brief in: ""`

Existing guards and tests looked at: no `key` on `RewordForm`; no effect that takes the later value.

## Proposed fix

Render the form only once the brief is in, or fill the box when the sentence arrives and the box is untouched. Trap: do not overwrite words already typed.

## Acceptance checks

- [ ] With the brief 1.5 s late, the box is filled at 1.5 s.
- [ ] Words typed before that stay.

## Related

- [BUG-101](BUG-101-reword-your-job-never-says-why-the-server-refused-the-words.md): the same reword box
