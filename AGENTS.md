# Blueprint-WebApp

A site posts a job for robots, approved deployment companies answer, and
Fullshift introduces the two when both have pressed.

- `npm run check` typechecks. `npx vitest run <paths>` runs the tests for
  what you changed. `npm run test:e2e` runs Playwright.
- Hard stops, fail closed: privacy (a site's name, street address and contact
  details are never shared without the site's press), rights, and money (a
  job's spending stays under its cap). Everything else: flag it and keep
  going.
- The checks carry the rules. When a guard or a pinned test fails, its
  message says what to do.
- `scripts/command-safety.json` lists what each command touches. Run one
  marked `live` only when the task asks for it.

## Working with the owner

- What the owner says is usually an option or an answer about one case. Use
  it for that case; do not turn it into a standing rule, a gate or a
  checklist. Offer options side by side.
- Our focus is AI robots (robots run by a learned policy) and the companies
  that deploy them; traditional automation is contrast. Before research or
  examples about deployment companies, read
  `docs/reference/ai-robot-deployment-companies.md`. This is not a rule about
  who may post a job or apply.
- The most capable model plans and analyses; the working goes to the next
  model down.
- Fullshift V2, the next version of this site, is a private prototype and is
  parked while this site comes first. The entry dated 2026-12-20 in
  `docs/decisions/owner-decisions.md` says why, and what V2 needs first.
