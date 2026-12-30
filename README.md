# Fullshift

[fullshift.us](https://fullshift.us/) · [Find jobs](https://fullshift.us/jobs) · [Questions](https://fullshift.us/questions)

A site posts a job for robots, approved deployment companies answer, and
Fullshift introduces the two when both have pressed. This repo is the website:
a React, Vite and TypeScript client and an Express server, backed by Firebase.

## Commands

```bash
npm install
npm run check            # typecheck
npx vitest run <paths>   # tests for what you changed
npm run test:e2e         # Playwright
npm run build            # client, prerendered pages, sitemap and server bundle into dist/
```

`scripts/command-safety.json` lists what each npm script touches; the ones
marked `live` can touch real services.

## Where things live

- `client/`: the website (`client/src/pages/`, `client/src/components/`,
  `client/src/lib/`) and its tests (`client/tests/`).
- `server/`: the Express server, its routes (`server/routes/`), business logic
  (`server/utils/`) and tests (`server/tests/`).
- `scripts/`: checks, build helpers and operations tooling.
- `e2e/`: Playwright specs.

## More

- [`AGENTS.md`](./AGENTS.md): the guide for anyone changing the code.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md): how the app is deployed and configured.
- [`docs/runbooks/`](./docs/runbooks/): operating procedures.
- [`docs/decisions/owner-decisions.md`](./docs/decisions/owner-decisions.md):
  the owner's dated decisions and the reasons behind them.
