# Blueprint-WebApp Claude Guide

Read [`AGENTS.md`](AGENTS.md); it applies to every agent.

In short: a description, as detailed as the site likes, the place and an email
in (owner, 2026-11-30); a video is optional (owner, 2026-11-29). Blueprint turns the job into a job packet from which approved
deployment companies can tell whether a site visit is worth making, and the
visit confirms (owner, 2026-11-30), and shares it with
them: sharing is the service, agreed once when the site posts the job, with no
share button, no share setting and no pause. The site sees their responses: who will
take the job, who will not, and why. Until responses exist the site sees the
first look on paper, the deployment offers that fit its job and where the job
stands. A deployment company publishes up to three standing deployment offers,
one per kind of job (owner, 2026-11-30); for its job the site sees the one that fits; the site
asks for it and the company confirms, or the company sends it and the site
accepts, and the second press is the introduction (owner, 2026-11-28). The
pages say "deployment", never "pilot". A company can ask for a video. The
simulation of a site is built when a deployment company asks for one and the
job has a video.
Blueprint no longer runs robot software in the simulation; the owner dropped
the early trial on 2026-11-14. A site's name, street address and contact details are never
shared without asking the site first. The site asks for an introduction with
one press for each company it wants to meet; Blueprint then gives each side the other's
name and contact details by email. No person at Blueprint stands between a
site's job and an introduction. The website works this way. The
service is free for sites and for deployment companies; the business model is
decided later (owner, 2026-12-05), and no price is stated anywhere. Each
introduction is recorded. The only hard stops are
privacy, rights and money; everything else is flagged and keeps going. Don't
make things up. Never edit inside a shared block of `PLATFORM_CONTEXT.md`.

For public-copy changes, run `npm run check`, `npx vitest run client/tests` and
the affected `e2e/` specs.

## Working with the owner: no rules (owner, 2026-12-05)

The owner's words: "you always take it way too far and reate a strict rule
about stuff - NO RULES - different A/B testing/ways of reaching out" and
"STOP WITH THE RULES".

- What the owner says is usually an option, a preference or an answer about
  one case. Use it for that case. Do not turn it into a standing rule, a gate,
  a checklist or a "never".
- Offer options and try several ways side by side. Do not pick one way and
  forbid the rest.
- The only hard stops are still privacy, rights and money.

What set this off: the owner wanted "an OPTION of reaching out with a
job/task specifically in mind". An agent made it a requirement, added more of
its own (a named person, two matched companies, the opening on the site's own
page) and turned away most of the sites it found. It was said about outreach;
that it holds for all work for this owner is the agent's own reading.

## Cloud sessions

- A cloud session starts with `bash scripts/cloud/bootstrap.sh`, then
  `bash scripts/cloud/doctor.sh`. `. ~/.blueprint-cloud/env.sh` gives a shell
  the Pipeline virtualenv, the pinned uv and the operator door URL.
- Procedure and environment values: `docs/runbooks/cloud-scene-runs.md`.
- Host access goes through the Pipeline repo's `scripts/operator_door.py`,
  never SSH.
