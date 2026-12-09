# Building a scene

Each scene is built on its own local branch, `scene/<id>`, in its own git
worktree, so one builder cannot break another's build.

**What a scene branch adds.** Only new files:

- `src/scenes/<id>.js`, the scene itself;
- `src/environments/<place>.js`, when the scene needs a new place;
- new prop files under `src/props/`, when it needs new props.

Plus one line in each registry it uses: `src/scenes/index.js`,
`src/environments/index.js` and `src/props/index.js`.

**What a scene branch leaves alone.** The shared files under `src/stage`,
`src/rigs` and `src/humanoid`, and the prop files that already exist. If a
scene needs a change there, ask the planner instead of making it on the
branch.

**Saving work.** Commit on your `scene/<id>` branch, locally. Never push a
`scene/*` branch.

**Checking work.** `node tools/build.mjs`, then the shot tools described in
`README.md`. Screenshots go under `shots/`, which git ignores; use a new
folder there for each review round.
