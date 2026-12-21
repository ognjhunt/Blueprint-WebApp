# BUG-063: Answers corrected within a minute: the code in the inbox never works for the corrected form, and the page does not say why

- **Severity:** P3
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A manager asks for updates, presses "Review answers or retry", changes the price from $0.55 to $0.65 and sends again within a minute. The server silently sends nothing (202 as always). The page asks for "the latest six-digit code", and the only code in the inbox belongs to the first answers, so it is refused: "Check the code and task. If your code expired, request another." Each try also uses one of its five attempts, and the repeat request used one of the address's five for the day.

## What should happen

The code just received works, or the page says to wait a minute and send again. The uniform 202 is deliberate (it hides whether an address is known), so the answer cannot say it; the page can, since it knows it sent a request less than a minute ago.

## Cause

The one-minute guard ignores whether the answers changed, while the code is bound to the exact answers.

Where: server/utils/taskUpdates.ts:111 (`if (prior && now - prior.consentAt < 60_000) return;`), :43-44 (`codeHash` binds the code to `digest(r)`); client/src/components/site/TaskUpdates.tsx (`setPending(request)`)

## When it happens

Correcting any answer right after sending.

## Evidence

Case c of `repro/01-intake/task-updates.repro.ts`
```
codes after both: 1 the same code, no new email
latest code on the changed form: false
```

Existing guards and tests looked at: after the minute, sending again gives a working code, so this clears itself. The page's "retry after a minute" is about a code that has not arrived.

## Proposed fix

In the client, when a request goes less than 60 seconds after the last one with different answers, keep the button waiting for the rest of the minute, or say that the first code no longer fits. Alternative on the server: let changed answers through the minute guard (the daily cap of five still holds).

## Acceptance checks

- [ ] Changing an answer within a minute leads to a code that verifies, or to a plain line saying when to send again.
- [ ] Sending the same answers twice within a minute still sends one email.
- [ ] The response stays 202 in every case.
