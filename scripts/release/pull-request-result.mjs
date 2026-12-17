import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// A pull request's CI run names one job `tested tree <tree> on <base>`. On a
// push to main, CI takes that run's passing result instead of re-running the
// slow checks, but only when the pushed commit has the same tree and was made
// on the same base. Anything else, including any doubt, runs everything. A run
// counts only when every pull request ever opened from its head branch was always
// against main of this repository, so the workflow file that named its jobs was
// merged onto main.
const shaPattern = /^[a-f0-9]{40}$/;
const recordPrefix = 'tested tree ';

export function recordName(tree, base) {
  return `${recordPrefix}${tree} on ${base}`;
}

/** The record a pull request run writes, or null when it is not a merge of the pull request's head onto its base. */
export function testedRecord({ event, tree, parents, pullRequestHead, releaseBase }) {
  if (event !== 'pull_request' || parents?.length !== 2) return null;
  if (parents[1] !== pullRequestHead || parents[0] !== releaseBase) return null;
  if (!shaPattern.test(tree ?? '') || !shaPattern.test(releaseBase ?? '')) return null;
  return { tree, base: releaseBase };
}

const counts = (run, repository) => run.repository === repository && !run.doubt;
const holds = (run, record) => run.jobNames.includes(record);
const passing = (run, { repository, record }) =>
  counts(run, repository) && run.status === 'completed' && run.conclusion === 'success' && holds(run, record);

/** 'passed' when a run of this repository passed with the record, 'wait' while one may still, else 'run'. */
export function verdict(runs, { repository, record }) {
  if (runs.some(run => passing(run, { repository, record }))) return 'passed';
  const unfinished = runs.filter(run => counts(run, repository) && run.status !== 'completed');
  if (unfinished.some(run => holds(run, record) || !run.jobNames.some(name => name.startsWith(recordPrefix)))) return 'wait';
  return 'run';
}

async function pullRequestRuns(api, heads) {
  const runs = [];
  for (const head of heads) {
    const { workflow_runs } = await api(`actions/workflows/ci.yml/runs?head_sha=${head}&event=pull_request&per_page=100`);
    for (const run of workflow_runs) {
      const { jobs } = await api(`actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
      runs.push({ id: run.id, status: run.status, conclusion: run.conclusion,
        repository: run.head_repository?.full_name, branch: run.head_branch ?? null, jobNames: jobs.map(job => job.name) });
    }
  }
  return runs;
}

/** Why a head branch's runs cannot be taken, or null when every pull request from it was always against main. */
export async function headBranchDoubt({ api, repository, branch }) {
  if (!branch) return 'no_head_branch';
  const owner = repository.split('/')[0];
  const pulls = await api(`pulls?state=all&head=${encodeURIComponent(`${owner}:${branch}`)}&per_page=100`);
  if (!Array.isArray(pulls) || pulls.some(pull => pull?.head?.ref !== branch)) throw Error('unexpected_pull_request_list');
  if (!pulls.length) return 'no_pull_request';
  if (pulls.length >= 100) return 'too_many_pull_requests';
  if (pulls.some(pull => pull.base?.ref !== 'main' || pull.base?.repo?.full_name !== repository)) return 'other_base';
  for (const { number } of pulls) {
    for (let page = 1; ; page++) {
      const events = await api(`issues/${number}/events?per_page=100&page=${page}`);
      if (!Array.isArray(events)) throw Error('unexpected_event_list');
      if (events.some(event => event?.event === 'base_ref_changed')) return 'base_changed';
      if (events.length < 100) break;
      if (page === 10) return 'too_many_events';
    }
  }
  return null;
}

/** This repository's runs left out because their head branch cannot be vouched for, as `{ id, branch, why }`. */
const unbound = (runs, repository) => runs.filter(run => run.repository === repository && run.doubt)
  .map(run => ({ id: run.id, branch: run.branch, why: run.doubt }));
const withUnbound = (answer, runs, repository) => {
  const left = unbound(runs, repository);
  return left.length ? { ...answer, unbound: left } : answer;
};

/** This repository's runs as the log may show them: never a fork's run, whose job names its own workflow chose. */
const found = (runs, repository) => runs.filter(run => counts(run, repository)).map(run =>
  ({ id: run.id, status: run.status, conclusion: run.conclusion, records: run.jobNames.filter(name => name.startsWith(recordPrefix)) }));

/**
 * Whether main may take a pull request's result: `passed: true` only for a completed, successful run of this
 * repository holding the exact record, and only when every pull request ever opened from that run's head branch was
 * against main of this repository with its base never changed, as looked up after the poll that saw the run passing
 * read its runs; every other path answers `passed: false`. While a run may still pass it polls,
 * for up to `waitMs`; up to `failuresAllowed` failed polls in a row are ridden out, the next one answers `lookup_failed`.
 */
export async function pullRequestResult({ repository, sha, tree, base, parents, api, sleep, now, log = () => {},
  waitMs = 1_800_000, everyMs = 10_000, failuresAllowed = 3 }) {
  try {
    const heads = new Set(parents.slice(1));
    for (const pull of await api(`commits/${sha}/pulls`)) if (pull.merge_commit_sha === sha) heads.add(pull.head.sha);
    if (!heads.size) return { passed: false, reason: 'no_pull_request' };
    const record = recordName(tree, base), options = { repository, record };
    const start = now();
    const doubts = new Map();
    let lastRuns = [], failures = 0, saidWaiting = false;
    for (;;) {
      let runs = null;
      try {
        const read = await pullRequestRuns(api, heads), ours = read.filter(run => run.repository === repository);
        const lookedUp = new Set(), lookUp = async branch => {
          doubts.set(branch, await headBranchDoubt({ api, repository, branch }));
          lookedUp.add(branch);
        };
        for (const run of ours) {
          if (!doubts.has(run.branch)) await lookUp(run.branch);
          run.doubt = doubts.get(run.branch);
        }
        // A pass rests only on a lookup made after this poll's runs were read: one made before a run appeared cannot
        // see the pull request, or the base change, that created it.
        for (let stale; (stale = ours.find(run => passing(run, options) && !lookedUp.has(run.branch)));) {
          await lookUp(stale.branch);
          for (const run of ours) if (run.branch === stale.branch) run.doubt = doubts.get(run.branch);
        }
        runs = read;
      } catch (error) {
        if (++failures > failuresAllowed) throw error;
      }
      if (runs) {
        failures = 0;
        lastRuns = runs;
        const answer = verdict(runs, options);
        if (answer === 'passed') return { passed: true, reason: 'passed', runId: runs.find(run => passing(run, options)).id };
        if (answer === 'run') return withUnbound({ passed: false, reason: 'no_passing_run', sought: record, found: found(runs, repository) }, runs, repository);
        if (!saidWaiting) {
          saidWaiting = true;
          log({ waiting: true, record, runs: found(runs, repository).filter(run => run.status !== 'completed').map(run => run.id) });
        }
      }
      if (now() - start > waitMs) return withUnbound({ passed: false, reason: 'timeout', sought: record, found: found(lastRuns, repository) }, lastRuns, repository);
      await sleep(everyMs);
    }
  } catch (error) {
    return { passed: false, reason: 'lookup_failed', error: String(error?.message ?? error) };
  }
}

/** The warning for a failed lookup, on one line: the message can neither break the line nor start a workflow command. */
export function lookupWarning(message) {
  const said = String(message ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/:{2,}/g, ':').trim();
  return `::warning::Could not read the pull request's result (${said || 'unknown error'}); running every check.`;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = process.env.GITHUB_OUTPUT;
  if (!output) throw Error('github_output_missing');
  const env = process.env;
  if (process.argv[2] === 'record') {
    const record = testedRecord({ event: env.GITHUB_EVENT_NAME, tree: git('rev-parse', 'HEAD^{tree}'),
      parents: git('rev-list', '--parents', '-n', '1', 'HEAD').split(' ').slice(1),
      pullRequestHead: env.PULL_REQUEST_HEAD, releaseBase: env.RELEASE_BASE });
    appendFileSync(output, `tree=${record?.tree ?? ''}\nbase=${record?.base ?? ''}\n`);
    console.log(JSON.stringify({ record: record ? recordName(record.tree, record.base) : null }));
  } else if (process.argv[2] === 'result') {
    const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, BEFORE_SHA: base } = env;
    const api = async path => {
      const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
        redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) throw Error(`github_request_failed:${response.status}`);
      return await response.json();
    };
    let result, tree = '';
    if (env.GITHUB_EVENT_NAME !== 'push' || env.GITHUB_REF !== 'refs/heads/main') result = { passed: false, reason: 'not_a_push_to_main' };
    else if (!shaPattern.test(base ?? '') || /^0+$/.test(base)) result = { passed: false, reason: 'no_base' };
    else {
      try {
        tree = git('rev-parse', `${sha}^{tree}`);
        result = await pullRequestResult({ repository, sha, base, tree,
          parents: git('rev-list', '--parents', '-n', '1', sha).split(' ').slice(1), api,
          sleep: ms => new Promise(resolve => setTimeout(resolve, ms)), now: Date.now,
          log: info => console.log(JSON.stringify(info)) });
      } catch (error) {
        result = { passed: false, reason: 'lookup_failed', error: String(error?.message ?? error) };
      }
    }
    appendFileSync(output, `passed=${result.passed}\n`);
    console.log(JSON.stringify(result));
    if (result.passed) console.log(`::notice::Took pull request run ${result.runId} (https://github.com/${repository}/actions/runs/${result.runId}), which passed tree ${tree} on ${base}.`);
    else if (result.reason === 'lookup_failed') console.log(lookupWarning(result.error));
  } else throw Error('usage: pull-request-result.mjs record|result');
}
