# BUG-053: A signed-in person on a slow connection is sent to the sign-in form and left there

- **Severity:** P2 (looks signed out; only a manual reload gets them back)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

When Firebase has not answered in 8 seconds, the app goes on "without auth state". On /app, /settings or a staff page, `ProtectedRoute` then goes to /sign-in. When the sign-in does answer, nothing moves: the sign-in page only sends a signed-in account on for a company job address in `next`. The person sees an empty sign-in form while signed in.

## What should happen

Once the account is known, go back to the page that was asked for; `ProtectedRoute` saved it in `redirectAfterAuth`. Login's own comment: "a form for an account already signed in would mislead".

## Cause

The timeout is read as "signed out", and no code consumes `redirectAfterAuth` for a sign-in that arrives by itself. `ProtectedRoute` also pushes /sign-in instead of replacing, so Back returns to the protected page, which pushes again.

Where: client/src/contexts/AuthContext.tsx:532-535 (`startAuthListener`: 8 s `setTimeout` → `setLoading(false)`), client/src/components/ProtectedRoute.tsx:36-46 (`setLocation("/sign-in")`), client/src/pages/Login.tsx:68 (only company job addresses are sent on)

## When it happens

A cold open of /app where Firebase's code plus its account check take over 8 s: a weak phone signal, or a stalled request. The code measures 2.3 s for the answer on a throttled phone, so it takes a connection about four times worse.

## Evidence

`repro/10-client-company-shell/run.sh auth-late`
```
after 8.1 s: /sign-in | listeners: 1
20 s after the sign-in answered: /sign-in | record reads: 1 | settings shown: false | password box shown: true | heading: Sign in
```

Existing guards and tests looked at: client/tests/pages/Login.test.tsx:371 pins the company-job case only. No decision on the 8 s.

## Proposed fix

In Login, when `currentUser` is set on arrival or later without a sign-in press, go to the saved `redirectAfterAuth` (replace), and use `replace: true` in `ProtectedRoute`. Traps: a person who opens /sign-in on purpose while signed in must still be able to change account if that is wanted; do this only when `redirectAfterAuth` is set. `currentUser` is set before the account record, so wait for the record or leave that to `ProtectedRoute`.

## Acceptance checks

- [ ] A sign-in that answers after 9 s ends on the page first asked for.
- [ ] Back from the sign-in page does not return to it.
