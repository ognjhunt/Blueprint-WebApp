# BUG-011: Words typed in the home page's job box before the scripts run are erased; the same on Sign in and Forgot password

- **Severity:** P1 (the site's first press; the box is on screen for seconds before it is safe to type in)
- **Area:** Company pages, sign-in and staff (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (the built site in Chrome)
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

These pages are prerendered, so the box is on screen and takes typing before React runs. When React takes the page up, its state is still `""`, and its next render writes `""` over what was typed. The home box goes empty with nothing said. On `/sign-in` the email goes empty and the press answers "Enter your email.". On `/forgot-password` it is worse: the box still shows the address, but the press uses the empty state and answers "If an account exists for , you'll receive a password reset link." with no address in it, so the person waits for an email that is not coming. A password manager that fills the email early hits the same thing.

## What should happen

What was typed is kept. The start form's address field does exactly this, with the reason in its comment (client/src/components/site/LocationAutocomplete.tsx:312: "Text typed before the page's script ran … the field keeps it as typed. Held only in the input until now, it would be drawn over with the empty value on the next render."), and e2e/contact.spec.ts pins it for the start form (F1). `/jobs` keeps it because its inputs are uncontrolled.

## Cause

A controlled input whose first state ignores the value already in the DOM.

Where: client/src/components/site/HeroJobBox.tsx:118 (`const [text, setText] = useState("")`, controlled textarea), client/src/pages/Login.tsx:47 and the `#email` input, client/src/pages/ForgotPassword.tsx:9

## When it happens

Open `/` on a phone and start typing. Measured on the built site with 4x CPU, 150 ms and 1.6 Mbps: the box is on screen at 1.0 s and React takes it up at 3.7 s (2.7 s of typing lost); `/sign-in` 0.4 s and 2.8 s.

## Evidence

`node repro/10-client-company-shell/browser.mjs sign-in | forgot | home | timing` (serves dist/public on loopback, scripts 0.7 s late)
```
home on today     | once ready ""                  | redrawn 0       (typed "Pack 400 orders a day")
sign-in           | typed "dana@example.test" | once ready "" | says "Enter your email." | redrawn 0
forgot            | once ready "dana@example.test" | after the press: "If an account exists for , you'll receive a password reset link."
post (start form) | once ready "Pack 400 orders a day"             (kept, as F1 asks)
timing /          | box on screen 1036 ms | React takes it up 3714 ms
```

Existing guards and tests looked at: F1's e2e test covers `/contact/site-operator` only. HeroJobBox's comment does not mention it. No decision accepts it.

## Proposed fix

In each, a `useLayoutEffect` on mount that reads the input's DOM value and sets the state when it differs, as `LocationAutocomplete` does. A small shared hook would serve the three. For `/forgot-password`, also refuse an empty address before sending. Trap: the home box's typing placeholder and `onTypingChange` must see the taken-up words.

## Acceptance checks

- [ ] With the scripts held back, words typed in the home box are there once the page is ready, and "Check my job" carries them to /post.
- [ ] An email typed early on `/sign-in` is still there and "Email me a link" sends it.
- [ ] `/forgot-password` sends the address that is in the box, and never confirms with an empty address.

## Related

- [BUG-048](BUG-048-on-and-after-1-january-every-page-built-in-the-old-year-is.md): another way the page loses early typing
- [BUG-121](BUG-121-sign-in-to-fleet-leads-to-the-fleet-only-by-email-google-and.md): the redraw on the Fleet sign-in page
