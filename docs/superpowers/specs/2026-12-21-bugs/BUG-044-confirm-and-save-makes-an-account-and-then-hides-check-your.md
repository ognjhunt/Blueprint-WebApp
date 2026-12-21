# BUG-044: "Confirm and save" makes an account and then hides "Check your inbox", and every failure of that step

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

On a video job's page the site ticks "Save to my account", chooses a password and presses "This is right — confirm and save". The account is created and a verification email goes out, but the page only says "Your job description is confirmed." The component that would say "Check your inbox. … One click verifies your email and saves this site to your account.", with "I've verified my email", is already gone. When setting up the workspace or sending the email fails, nothing is said at all: the site believes the job is saved to an account, and it is not.

## What should happen

The outcome block in the component (`accountOutcome` verify / failed / saved, with "Try again") is what the site should see.

## Cause

The parent replaces the component on confirmation; the account step runs after it.

Where: client/src/components/site/TaskBriefReview.tsx:326-327 (`onConfirmed` is called before `saveToAccount`), client/src/pages/SelfCaptureUpload.tsx:1017 (`onBriefConfirmed` sets `editingBrief` false and `briefConfirmed` true, which unmounts the review), 1025-1057, 1199-1206

## When it happens

Every use of "Save to my account" inside the description review, before and after a first confirmation.

## Evidence

`repro/09-client-posting/review.repro.tsx` tests B1 (two cases) and B2 (`repro/09-client-posting/run.sh review`). Output: `B1 not confirmed before | account created: 1 | verification email sent: 1 | page says Check your inbox: false | says: Your job description is confirmed.`; `B2 alerts: [] | says could not: false`

Existing guards and tests looked at: client/tests/components/TaskBriefReview.test.tsx covers the outcome block with the component alone; no page test presses the button (SelfCaptureUpload.test.tsx:410-425 stops before it). Another way in stays open: Job settings › "Save to my account" (`status.claimUrl`).

## Proposed fix

Call `onConfirmed` after the account step ends, or lift the outcome to the page and draw it under "Your job description is confirmed." Smallest: when an account is being saved, let the review close only on a press.

## Acceptance checks

- [ ] After "confirm and save" with an unverified address the page shows "Check your inbox." and "I've verified my email".
- [ ] A refused workspace shows its sentence and "Try again".
- [ ] Without the account box the page behaves as now.
