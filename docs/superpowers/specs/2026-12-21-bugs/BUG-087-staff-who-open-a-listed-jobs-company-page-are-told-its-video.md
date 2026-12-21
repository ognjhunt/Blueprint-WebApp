# BUG-087: Staff who open a listed job's company page are told its video is ready, but its video, 3D view and simulation links all answer 404

- **Severity:** P3
- **Area:** Evaluation and Pipeline results
- **Status:** open, nothing changed yet
- **Confidence:** reproduced for the video; the 3D view and the simulation file call the same `companyMediaRefusal` with the same viewer id (company-media.ts:142 and :188, website-atlas-preview-views.ts:66, site-worlds.ts:606), read in code only
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The page answers 200 to staff with `video.state: "ready"` and a signed link. The link answers 404 `company_clip_unavailable`, because the staff viewer id has no approved company record. Staff checking a job see a broken player, which looks like a job whose video is gone.

## What should happen

The page and its media agree on who may look. The comment at companyJobPage.ts:505-508 says "every job the list shows opens (staff read every listed job; the sharing rule below still applies to it)".

## Cause

Staff admission was added to the list and the page, not to the check behind the media tickets, which carry only a company id.

Where: server/utils/companyJobPage.ts:509 (`loadCompanyJobPage` admits `viewer.staff`) against server/utils/companyJobPage.ts:99-109 (`companyMediaRefusal`, which knows only `robotTeamAccess` records); viewer id made in server/routes/site-worlds.ts:527 (`blueprint-staff-reader`) or server/utils/robotTeamLibraryAccess.ts:52

## When it happens

Any staff account without a company approval of its own opens a listed job's company page. Every time.

## Evidence

`npx vitest run repro/07-task-evaluation/staff-media` (real routes, fake Firestore, a verified token with the admin claim):
```
north | page 200 | video "ready" | its link -> 503 {"error":"The video is not available right now. Try again in a few minutes."}
staff | page 200 | video "ready" | its link -> 404 {"error":"The video is not available.","code":"company_clip_unavailable"}
```
The approved company's 503 is only the test having no Pipeline to read the bytes from: it passed the access check that refuses staff.

Existing guards and tests looked at: no test covers staff and media together; no owner decision or accepted finding found that keeps the video from staff. The admin job console may offer staff another way to the footage (not checked).

## Proposed fix

Sign the ticket for staff with its own domain (as `verifyWebsiteScenePreviewAdminViewTicket` does for the admin viewer) and let the media check skip only the company-approval step for it, keeping the listing and capture checks. Trap: never let the constant `blueprint-staff-reader` id pass by itself; it is a public string, so the ticket's signature must carry the staff claim. If staff should not watch here, the page should say so instead of "ready".

## Acceptance checks

- [ ] Staff open a listed job's video, 3D view and simulation
- [ ] After the site withdraws, the same staff links answer 404
- [ ] A company ticket with its viewer id changed to the staff id is refused
- [ ] Staff views add nothing to the company use counters.
