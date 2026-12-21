# BUG-120: Staff: going back to the job list, or opening a job again, shows what was read the first time

- **Severity:** P3 (staff only; a full reload fixes it)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The console moves between the list and a job inside one page. With `staleTime: Infinity` neither is read again, so the list keeps the standing from the first load even after the staff member placed or lifted a hold on that job, and a job opened again shows the old state.

## What should happen

Opening a view reads it. The code reads the job again after a hold because "a hold changes the sharing line, the stops and the events above", and the list shows that same standing.

## Cause

A default meant for settings pages applied to a live console.

Where: client/src/pages/AdminJobConsole.tsx:188-192 and :279-291 (queries), client/src/lib/queryClient.ts:30 (`staleTime: Infinity`), AdminJobConsole.tsx:273 (only the open job is read again after a hold)

## When it happens

Keep /admin/jobs open, open a job, change something or wait, press "All jobs".

## Evidence

`repro/10-client-company-shell/run.sh admin-console` (T1)
```
server says: Introduced | list says: Building the simulation
job page opened again says: … Building the simulation …   | reads of the list and the job: 2
```

Existing guards and tests looked at: client/tests/pages/AdminJobConsole.test.tsx uses its own QueryClient without this default, so it does not see it.

## Proposed fix

`staleTime: 0` on the two queries (cached rows show at once and are replaced), and invalidate the list too in `onChanged`. Trap: with the hold form open, a failed re-read replaces the page (see BUG-047).

## Acceptance checks

- [ ] "All jobs" after a hold shows the job's new standing.
- [ ] Opening a job a second time reads it again.
