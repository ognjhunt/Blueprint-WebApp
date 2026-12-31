# Fullshift

Read the [Fullshift pillars](AGENTS.md) and [first-robot guide](docs/first-robot.md) before making product decisions.

[fullshift.us](https://fullshift.us/) · [Check a job](https://fullshift.us/#check-job) · [Robot ownership](https://fullshift.us/#ownership) · [Questions](https://fullshift.us/questions)

A business can privately check whether a robot could do a job. If it chooses
to go ahead, the business owns the robot and Fullshift selects, sets up and
manages it.

This repository contains the Fullshift website. It uses a React, Vite and
TypeScript client and an Express server backed by Firebase. The earlier
marketplace routes remain available to existing users.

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
