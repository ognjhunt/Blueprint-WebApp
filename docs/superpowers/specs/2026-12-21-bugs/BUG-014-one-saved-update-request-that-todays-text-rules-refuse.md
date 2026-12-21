# BUG-014: One saved update request that today's text rules refuse breaks the staff page and the monthly roundup, and its owner cannot leave the roundup

- **Severity:** P2
- **Area:** Job intake and text rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the staff page, the roundup, the retry loop); `stopRoundup`, `savedUpdate` and the expired-record clean-up by reading
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Every read of a saved request runs the CURRENT contact and money rules over its text again. A request saved under earlier rules that today's rules refuse throws `ZodError` on read, for the rest of its year. The staff review page, and the search for requests a change fits, return an error for the whole page that holds it; the monthly roundup's audience and count throw when they reach it, so nobody after it is included; and that person's "stop the roundup" and "see what I saved" presses fail with 503 (deleting the whole request with the stop code still works). A queued email of such a record also blocks the one-at-a-time retry loop, and the deletion of expired requests after it, for up to an hour.

## What should happen

Older records stay readable: "New requests share the review's amount check. Keep older records readable" and "Older requests without a state remain readable and deletable" (taskUpdateInput.ts). One record should not stop the others, and a person can always withdraw.

## Cause

`storedRequest` holds text refinements (`brief`, `text`) that belong only to new requests, and the list readers and `recover` have no per-record catch.

Where: server/utils/taskUpdates.ts:66-68 (`unseal`), :220 (`monthlyRoboticsReaders`), :279 (`reviewUpdates`), `stopRoundup`, `savedUpdate`, :459-471 (`recover`); server/utils/taskUpdateInput.ts:11-13, :22-25 (`storedRequest`)

## When it happens

Any tightening of `contactRedaction.ts` or `jobMoney.ts` (or a kind or state taken off the lists) while a saved request holds text the new rule refuses. `jobMoney.ts` has four commits on 2026-12-17 alone, and the open [PR #1507](https://github.com/ognjhunt/Blueprint-WebApp/pull/1507) is said to tighten the text rules. Whether a stored record is already affected cannot be told from the code.

## Evidence

`repro/01-intake/task-updates.repro.ts` (cases d and d2; the later rule is simulated by one more phone form) and the control `repro/01-intake/task-updates-control.repro.ts` (same, rules unchanged) — `npx vitest run repro/01-intake/task-updates`
```
before: staff rows 2 monthly readers 2
after:  staff rows THROWS ZodError monthly readers THROWS ZodError
retry loop, five passes, two due: emails sent 0 | failures logged 5
control, rules unchanged:         emails sent 2 | failures logged 0
```

Existing guards and tests looked at: `active(row)` checks only version and age; `deliverOne` clears a letter before `unseal` only once its hour is over, which is why the loop frees itself then; `stopUpdate` does not open the text, so full deletion works.

## Proposed fix

Split the schema: `storedRequest` checks shape only (types, lengths, versions), and `requestSchema` and the edit schema add the text refinements. In the two list readers, skip and log a record that does not open. In `recover`, run the expired clean-up in its own try, and push back `deliverAt` when `deliverOne` throws. Trap: `editSchema` is picked from `storedRequest`, so it needs the refinements added back.

## Acceptance checks

- [ ] A saved request whose text a later rule refuses still opens, appears on the staff page, and its owner can leave the roundup.
- [ ] One record that cannot be opened does not stop the staff page, the roundup or another due email.
- [ ] New requests and edits with contact details or money are still refused with 400.
