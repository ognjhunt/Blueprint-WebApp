import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// A pull request's CI run names one job `tested tree <tree> on <base>`. On a
// push to main, CI takes that run's passing result instead of re-running the
// slow checks, but only when the pushed commit has the same tree and was made
// on the same base. Anything else, including any doubt, runs everything.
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

const counts = (run, repository) => run.repository === repository;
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
        repository: run.head_repository?.full_name, jobNames: jobs.map(job => job.name) });
    }
  }
  return runs;
}

export async function pullRequestResult({ repository, sha, tree, base, parents, api, sleep, now,
  waitMs = 1_800_000, everyMs = 10_000 }) {
  try {
    const heads = new Set(parents.slice(1));
    for (const pull of await api(`commits/${sha}/pulls`)) if (pull.merge_commit_sha === sha) heads.add(pull.head.sha);
    if (!heads.size) return { passed: false, reason: 'no_pull_request' };
    const options = { repository, record: recordName(tree, base) };
    const start = now();
    for (;;) {
      const runs = await pullRequestRuns(api, heads);
      const answer = verdict(runs, options);
      if (answer === 'passed') return { passed: true, reason: 'passed', runId: runs.find(run => passing(run, options)).id };
      if (answer === 'run') return { passed: false, reason: 'no_passing_run' };
      if (now() - start > waitMs) return { passed: false, reason: 'timeout' };
      await sleep(everyMs);
    }
  } catch {
    return { passed: false, reason: 'lookup_failed' };
  }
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
    let lastError = '';
    const api = async path => {
      try {
        const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
          redirect: 'error', signal: AbortSignal.timeout(20000),
          headers: { Authorization: `Bearer ${env.GH_TOKEN}`, Accept: 'application/vnd.github+json' },
        });
        if (!response.ok) throw Error(`github_request_failed:${response.status}`);
        return await response.json();
      } catch (error) {
        lastError = error.message;
        throw error;
      }
    };
    let result, tree = '';
    if (env.GITHUB_EVENT_NAME !== 'push' || env.GITHUB_REF !== 'refs/heads/main') result = { passed: false, reason: 'not_a_push_to_main' };
    else if (!shaPattern.test(base ?? '') || /^0+$/.test(base)) result = { passed: false, reason: 'no_base' };
    else {
      try {
        tree = git('rev-parse', `${sha}^{tree}`);
        result = await pullRequestResult({ repository, sha, base, tree,
          parents: git('rev-list', '--parents', '-n', '1', sha).split(' ').slice(1), api,
          sleep: ms => new Promise(resolve => setTimeout(resolve, ms)), now: Date.now });
      } catch (error) {
        lastError = error.message;
        result = { passed: false, reason: 'lookup_failed' };
      }
    }
    appendFileSync(output, `passed=${result.passed}\n`);
    console.log(JSON.stringify(result));
    if (result.passed) console.log(`::notice::Took pull request run ${result.runId} (https://github.com/${repository}/actions/runs/${result.runId}), which passed tree ${tree} on ${base}.`);
    else if (result.reason === 'lookup_failed') console.log(`::warning::Could not read the pull request's result (${lastError || 'unknown error'}); running every check.`);
  } else throw Error('usage: pull-request-result.mjs record|result');
}
