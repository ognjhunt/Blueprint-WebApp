# BUG-054: After arriving on a link with `ref` or `utm_*`, every in-page anchor ("Skip to content", "Apply or respond", "See example jobs") opens the home page

- **Severity:** P2
- **Area:** Shared reading and wording rules
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

`withArrivalTags` resolves the anchor's raw `href` against the ORIGIN (`new URL(href, origin)`), not against the page it is on. A hash-only link (`#main-content`) or a query-only link (`?page=2`) therefore becomes `https://tryblueprint.io/?ref=…#main-content`: the home page. The capture-phase click listener writes that into the anchor before the browser follows it, so the press leaves the page (a full load, typed input lost). The tags are held in memory (`heldInPage`) and carried on every own link, so it goes on for the whole visit.

## What should happen

A press on a link to another own page carries the tags ("a press on a link to one of Fullshift's own pages carries this page's `ref` and `utm_*`"); an anchor within the page just scrolls. The tests only cover absolute paths.

## Cause

Base URL is the origin; no early return for `#…`.

Where: client/src/lib/arrivalSource.ts:157-171 (`withArrivalTags`), 177-187 (`carryArrivalTagsOnLinks`); installed in client/src/main.tsx:32

## When it happens

Open any page through an outreach link with `?ref=` or `utm_*`, then press: "Skip to content" (client/src/components/site/MinimalSiteLayout.tsx:89, every public page; keyboard and screen-reader users first), "See example jobs" on the partners page (client/src/pages/Partners.tsx:35), the "not joined" link (client/src/pages/Companies.tsx:293), "Apply or respond"/"Your response" on a company's job page (client/src/pages/CompanyJob.tsx:457), the final-terms nudge (client/src/components/site/SiteVisitCompany.tsx:20), workspace skip link (client/src/components/blueprint/app/AppShell.tsx:158), Beta contents (client/src/pages/Beta.tsx:94), preference links (UpdatePreferencesForm.tsx:59, JobPreferences.tsx:168). Certain for each such visitor; those are exactly the outreach visitors.

## Evidence

`repro/11-shared-lib/arrival-anchors.repro.ts` — `npx vitest run repro/11-shared-lib/arrival-anchors`
```
page https://tryblueprint.io/companies?ref=meetup&utm_source=news
"#main-content" -> https://tryblueprint.io/?ref=meetup&utm_source=news#main-content
"#cd-not-joined-title" -> https://tryblueprint.io/?ref=meetup&utm_source=news#cd-not-joined-title
"?page=2" -> https://tryblueprint.io/?page=2&ref=meetup&utm_source=news
```

Existing guards and tests looked at: only `download` anchors, other origins, `/api/` and links with their own tags are skipped; no hash check. wouter `<Link>` navigates by its prop, so only plain `<a href="#…">` is affected; all the anchors listed are plain.

## Proposed fix

In `withArrivalTags` return `href` unchanged when it starts with `#` (and resolve anything else against the current page: pass `window.location.href` as base while keeping the origin comparison). Trap: client/tests/lib/arrivalSource.test.ts:85-91 pins the outputs for absolute paths with an `origin` argument; keep them.

## Acceptance checks

- [ ] On `/companies?ref=x`, a press on `#main-content` leaves the anchor's href as `#main-content` and the path as `/companies`
- [ ] `/start` still gains `?ref=x`
- [ ] `?page=2` on `/companies?ref=x` resolves to `/companies`
- [ ] With no tags nothing changes.
