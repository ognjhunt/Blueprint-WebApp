import { spawnSync } from "node:child_process";

function usage() {
  console.error(`Usage:
  node scripts/deploy-rollback.mjs --target <git-sha-or-tag> [--verify-command <cmd>]

Puts the branch back to how it was at --target, with a revert commit for every
pull request and direct commit since, then runs a local verification command.
It pushes and deploys nothing.

Environment:
  ROLLBACK_TARGET        fallback for --target
  ROLLBACK_VERIFY_CMD    fallback for --verify-command
`);
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return "";
  return String(process.argv[index + 1] || "").trim();
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    shell: false,
    env: process.env,
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

function read(command, args) {
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: false,
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
  }
  return String(result.stdout || "").trim();
}

/** Undo one commit of the branch itself: a merge brought in everything its first parent did not have. */
function revert(commit) {
  const parents = read("git", ["rev-list", "--parents", "-n", "1", commit]).split(" ").slice(1);
  // A commit that changed nothing has nothing to undo, and git refuses to try.
  if (read("git", ["rev-parse", `${commit}^{tree}`]) === read("git", ["rev-parse", `${commit}^1^{tree}`])) return;
  run("git", ["revert", "--no-edit", ...(parents.length > 1 ? ["-m", "1"] : []), commit]);
}

const target = argValue("--target") || String(process.env.ROLLBACK_TARGET || "").trim();
const verifyCommand =
  argValue("--verify-command") ||
  String(process.env.ROLLBACK_VERIFY_CMD || "npm run check").trim();

if (!target) {
  usage();
  process.exit(2);
}

try {
  run("git", ["rev-parse", "--verify", `${target}^{commit}`], { stdio: "ignore" });
  const status = read("git", ["status", "--porcelain"]);
  if (status) {
    throw new Error("Refusing rollback on a dirty worktree. Commit, stash, or move local changes first.");
  }

  // Only what the branch itself once was can be put back: a commit from inside a pull request never ran in production.
  const wanted = read("git", ["rev-parse", `${target}^{commit}`]);
  const line = read("git", ["rev-list", "--first-parent", "HEAD"]).split("\n");
  const position = line.indexOf(wanted);
  if (position < 0) throw new Error(`${target} was never the head of this branch. Give a commit that was: see /version.json or the Deploy runs.`);
  // Newest first, along the branch itself, so each revert starts from exactly what its commit left behind.
  const commits = line.slice(0, position);
  const before = line[0];
  if (commits.length === 0) {
    console.log(`HEAD already matches rollback target range ${target}; no revert commits needed.`);
  } else {
    console.log(`Reverting ${commits.length} commit(s) after ${target}.`);
    for (const commit of commits) {
      try {
        revert(commit);
      } catch (error) {
        // The tree was clean at the start, so this only drops this run's own unfinished reverts.
        spawnSync("git", ["revert", "--abort"], { stdio: "ignore" });
        run("git", ["reset", "--hard", before], { stdio: "ignore" });
        throw new Error(`Could not undo ${read("git", ["log", "-1", "--format=%h %s", commit])}. The branch is as it was. ${error.message}`);
      }
    }
    if (read("git", ["rev-parse", "HEAD^{tree}"]) !== read("git", ["rev-parse", `${wanted}^{tree}`])) {
      throw new Error(`The reverts do not add up to ${target}. Do not ship them.`);
    }
  }

  if (verifyCommand) {
    console.log(`Running rollback verification: ${verifyCommand}`);
    run("bash", ["-lc", verifyCommand]);
  }

  console.log("Rollback prepared. Nothing is deployed yet: open a pull request with these commits, and once it is live check"
    + " /version.json and /health/ready.");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
