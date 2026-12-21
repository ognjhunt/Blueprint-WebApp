# BUG-022: A spam complaint, a permanent bounce or a provider suppression does not stop later emails to that address

- **Severity:** P2
- **Area:** Outcomes, email and alerts; Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (job emails and "Fullshift update" emails separately)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Resend's signed webhook for `email.complained`, `email.bounced` (Permanent) or `email.suppressed` saves a suppression row with the scopes `lifecycle` and `growth_campaign`. The senders read something else:
- job emails stop only on `global_suppressed` (no code writes it) or the scope `all` (the webhook never writes it);
- kinds with no check when they are queued (job link, "a company answered", "How did it go?", reminders, introductions) are never checked at dispatch either;
- "Fullshift update" emails, which are commercial mail, ask only about `optional_updates`.

So the site keeps emailing a person who marked it as spam, or a mailbox that does not exist, for good. Staff still see that person's update request as a live candidate.

## What should happen

The webhook's own purpose is to stop later email to that address; docs/runbooks/resend-email.md:57-59 says complaint suppression applies "to lifecycle and growth campaigns", and these are the lifecycle emails. The sibling `suppressedForJobAlerts` (server/utils/newJobAlerts.ts:68-70) does treat `lifecycle` as a stop. Mail sent after a complaint hurts the domain that carries every site's job link.

## Cause

One writer and three different readings of the same row.

Where: server/routes/resend-webhook.ts:52-64 (writes the scopes `["lifecycle","growth_campaign"]`); server/utils/finalTerms.ts:89-94 (`mayEmail`, also used by deploymentProblems.ts, deploymentReviews.ts and siteVisit.ts); server/utils/jobClarifications.ts:160; server/utils/pilotOffers.ts:853; server/utils/pilotRequestWaits.ts:111; server/utils/siteOfferNotice.ts:98; server/utils/captureOutbox.ts `deliverRow` (no suppression check at all); server/utils/taskUpdates.ts:109, 158, 189, 280, 326, 354, 411, 430 (reads `optional_updates` only)

## When it happens

A site presses "Report spam" on any Fullshift email, or its mailbox is closed; the next event on its job, or the next approved update, emails it again. Ordinary. Resend's own account suppression list may refuse some of these at the provider, but the app does not know that: its row reads `sent`.

## Evidence

`repro/04-outcomes-email-ops/suppression.repro.ts` and `repro/08-security-platform/complaint.repro.ts` (real signed webhook, real senders, in-memory store); the first is the same for all three event types
```
email.complained suppression row: {"scopes":["lifecycle","growth_campaign"]} suppressedForJobAlerts: true
queued: [ 'final_terms_site -> site@plant.example' ]
sent:   [ {"to":"site@plant.example","subject":"Robo Co sent final terms"} ]
webhook 202 | lifecycle suppressed: true | optional_updates (task updates) suppressed: false
```

Existing guards and tests looked at: the dispatch checks in `deliverRow` do not read `email_suppressions` except in `jobAlertIsCurrent` and the simulation notice; owner-decisions.md mentions suppression once, about optional emails; no test asserts that a complained address is still emailed.

## Proposed fix

Give these three events a scope of their own (for example `address_blocked`) next to the two written today, read it through one shared function in every sender listed, and check it once in `deliverRow` for every kind that is not an answer to the person's own request. A row stopped there is `cancelled` with `lastError: "recipient_suppressed"`. Traps:
- rows already stored need to be caught too: they carry `reason: "complaint" | "bounced" | "suppressed"` with `source: "resend:webhook"`, so they can be told apart from unsubscribes;
- a company that only turned off new-job emails must still get final terms and introductions;
- password reset, "send me a fresh link" and other mail a person asks for must keep going after a complaint;
- an introduction must not count as made on a blocked address (`companyIntroductionEmailEnd`);
- staff should see that a site's email is stopped, since email may be its only channel.

## Acceptance checks

- [ ] After a signed `email.complained` for the site, `sendFinalTerms`, a clarification, an offer notice, a deployment-problem email and a queued task update send nothing to it.
- [ ] The same for a permanent bounce, and not for a transient one.
- [ ] An address suppressed before the fix is covered.
- [ ] A password reset or fresh link the person asks for still goes.
- [ ] A company that only unsubscribed from new-job emails still gets final terms and introduction emails.
- [ ] Staff can see on the job that its email is stopped.

## Related

- [BUG-024](BUG-024-after-one-refused-send-a-digest-whose-contents-change-is.md): the same outbox checks at dispatch
