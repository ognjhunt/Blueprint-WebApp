# BUG-072: Pressing the same question again wipes "we reminded it" from the company's page and counts as a changed answer

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The reminder sweep stores `replyReminder` on the company's answer row. `recordCompanyAnswer` builds a new row from the answer and a few carried fields (`siteClarification`, `questionAskedAtIso`, `siteSeenAtIso`, ...) but not `replyReminder`. (1) After the site was reminded, a company that edits its answer, or sends the very same one, keeps its question id and date but its page now says "The site has not replied yet. Its reply date was ..." without ", and we reminded it". (2) Because the stored row has a field the new one lacks, sending the identical answer is no longer seen as "no change": `updatedAtIso` moves and the row is rewritten, which the code says must not happen.

## What should happen

The comment beside the comparison: a change that is not the answer's "does not change the answer's date, invalidate the version a site is reading, or trigger a second notice". `TaskBrowse.pendingQuestion.reminded` is documented as "whether we reminded".

## Cause

`replyReminder` was added to the row by the reminder module without being added to the carried fields.

Where: server/utils/companyAnswer.ts:114-146 (`next` rebuilds the row; the "no change" comparison includes `replyReminder`); server/utils/siteReplyReminders.ts:114 (writes `replyReminder`); read at server/utils/companyJobPage.ts:681 and :865

## When it happens

A company asks a question, the site does not answer within the reply window and is reminded, then the company edits or re-sends its answer with the same question. Plausible (that is when a company comes back).

## Evidence

`repro/03-company/automation.repro.ts` ("the site was reminded")
```
before {"askedAtIso":"2026-12-10...","replyByIso":"2026-12-13...","reminded":true} updatedAtIso 2026-12-10T00:00:00.000Z
same answer pressed again {...,"reminded":false} updatedAtIso 2026-12-21T21:13:52.696Z  replyReminder undefined
```

Existing guards and tests looked at: no second reminder goes to the site (the outbox key holds the question id and the window is closed); only the page's words and the answer's date are wrong.

## Proposed fix

Carry it with the question: `...(sameQuestion && prior?.replyReminder ? { replyReminder: prior.replyReminder } : {})`, which also makes the comparison equal again. A new question must drop it.

## Acceptance checks

- [ ] After a reminder, an edited answer with the same question still shows `pendingQuestion.reminded: true`.
- [ ] After a reminder, sending the identical answer leaves `updatedAtIso` unchanged.
- [ ] A new question shows `reminded: false`.
