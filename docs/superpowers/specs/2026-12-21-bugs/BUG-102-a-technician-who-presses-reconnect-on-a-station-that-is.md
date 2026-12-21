# BUG-102: A technician who presses "Reconnect" on a station that is already connected loses the whole fleet page to "Sign in again"

- **Severity:** P3
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The list is up to 15 s old. If the owner (or another technician) connected the station meanwhile, `repair` answers 403 and the page replaces everything with "Sign in again to see your fleet", although the sign-in is fine. Signing in again is the only way back offered.

## What should happen

"That station is connected already", as the owner's `add` path says for its 409, and a fresh list.

## Cause

One status for two meanings; the server uses 403 for the expired link and for a refused repair.

Where: client/src/components/site/SiteFleet.tsx:42-49 (`change`: any 403 → `setExpired(true)`, never reset), server/routes/fleet.ts:148-161 (`repair` answers 403 for "already connected" and "no longer allowed")

## When it happens

A technician and an owner working on the same station at once, or access changed to viewer. Rare.

## Evidence

`repro/09-client-posting/companies.repro.tsx` test FL1. Output: `FL1 after 403: Sign in again to see your fleet`

Existing guards and tests looked at: `add` returns 409 when connected; `access` refusals are handled apart.

## Proposed fix

Answer 409 for a refused `repair` and let the client's 409 branch say so and refresh. Trap: server/tests/fleet.test.ts:138 pins 403 for a viewer's `repair` (not allowed), which should stay a refusal of its own; no test pins the "already connected" case.

## Acceptance checks

- [ ] Repair on a connected station keeps the table and says it is connected.
- [ ] An expired link still shows the sign-in line.
