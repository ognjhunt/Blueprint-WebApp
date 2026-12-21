# BUG-051: An approved company's home says "Not approved yet" when the job list cannot be read, or when new Terms wait for its press

- **Severity:** P2 (tells an approved company the opposite of the truth; after a Terms change it is every company)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

Any answer that is not a list becomes `not_approved`: a 503, a lost connection, and the 403 that means "approved, but accept the current Terms". The home then has the heading "Not approved yet" and "Find jobs says where your company stands.", with no retry until the page is reloaded. In the same way a failed read of the company's offers (`useCompanyOffers`) says "You have no deployment offer yet. Publish your offer".

## What should happen

Say what is true. Find jobs already tells the three cases apart from the same endpoint (client/src/components/site/TaskBrowse.tsx:115-126: the Terms prompt, "error" with a retry, and access).

## Cause

One fallback state for three different answers. The comment above the function says nothing is shown for these cases, but a heading that names a decision is shown.

Where: client/src/components/workspace/CompanyHome.tsx:126-142 (`useCompanyHome`), :493 (the heading); server/routes/site-worlds.ts:646 (403 `terms_acceptance_required`), :668 (503)

## When it happens

Open /app while the job list errors, or any day after the Terms version changes, before the company presses "Accept".

## Evidence

`repro/10-client-company-shell/run.sh company-home`
```
503 from the job list          | reads 1 | Not approved yet Find jobs says where your company stands.
network failure                | reads 1 | Not approved yet Find jobs says where your company stands.
approved, new Terms to accept  | reads 1 | Not approved yet Find jobs says where your company stands.
list fine, offers read 503     | … You have no deployment offer yet. Publish your offer …
```

Existing guards and tests looked at: client/tests/pages/CompanyHome.test.tsx:428 pins the heading for a company that really is not approved (200 with `allowed: false`), which stays. client/tests/pages/WorkspaceOverview.test.tsx "points a deployment company to Find jobs" uses a bare 403 `{}` and expects "Not approved yet"; its fixture needs the real answer.

## Proposed fix

Add two states, "terms" (403 with that code: point to Find jobs to accept) and "unavailable" (one line and "Try again"). Keep "Not approved yet" for `access.allowed === false`. For the offers, keep "could not be read" apart from "none".

## Acceptance checks

- [ ] 503 on the job list shows a retry and never the words "Not approved yet".
- [ ] 403 `terms_acceptance_required` says the Terms need accepting and links to Find jobs.
- [ ] 200 with `allowed: false` still shows "Not approved yet".
