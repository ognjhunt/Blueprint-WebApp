# BUG-115: With "reduce motion" on, the example controls are wrong after hydration: "Pause examples" while nothing plays, and Find jobs is redrawn

- **Severity:** P3 (accessibility setting; wrong label and one wasted press, no data involved)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The prerendered HTML is built with motion on. A visitor with "reduce motion" gets `paused = true` in the first client render. On the home page only an attribute differs, which React never corrects: the button keeps saying "Pause examples" although nothing plays, and pressing it starts the motion the visitor asked not to have. On Find jobs the text differs, so React throws the page away and draws it again.

## What should happen

The button says "Play examples" and nothing moves until it is pressed; tests pin the paused start for a page drawn afresh (client/tests/pages/Home.test.tsx:855, :980).

## Cause

A browser-only value read in the first render of a hydrated page.

Where: client/src/components/site/ExampleClips.tsx:235 (`useState(reducedMotion)`), client/src/components/site/SampleJob.tsx:102 (`useState(reducedMotion)`), :30 of ExampleClips.tsx (`reducedMotion` reads `matchMedia` in render)

## When it happens

Open `/` or `/jobs` directly with "reduce motion" on in the system settings.

## Evidence

`repro/10-client-company-shell/run.sh reduced-motion`
```
home card: recoverable errors 0, button after hydration "Pause examples", nothing playing; one press starts motion
Find jobs example: 13 recoverable errors, "Text content does not match server-rendered HTML.", page redrawn
```

Existing guards and tests looked at: the paused-start tests render without prerendered HTML, so they pass.

## Proposed fix

Read it with `useSyncExternalStore(subscribe, reducedMotion, () => false)` as AuthContext does for `sessionHeld`; the first render then matches and the real value follows at once.

## Acceptance checks

- [ ] Hydrating the prerendered home page with reduced motion on gives the button "Play examples" and no playing clip.
- [ ] Hydrating Find jobs with reduced motion on reports no recoverable error.

## Related

- [BUG-048](BUG-048-on-and-after-1-january-every-page-built-in-the-old-year-is.md): another redraw
