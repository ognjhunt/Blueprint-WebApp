// @vitest-environment node
import { chmodSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { it, expect } from 'vitest';
it('rolls a dependent commit chain back without rewriting history', () => {
  const directory = mkdtempSync(join(tmpdir(), 'release-rollback-'));
  const git = (...args: string[]) => execFileSync('git', args, {cwd:directory,encoding:'utf8'}).trim();
  try {
    git('init'); git('config','user.email','test@example.test'); git('config','user.name','Release test');
    writeFileSync(join(directory,'copy.txt'),'first\n'); git('add','.'); git('commit','-m','first');
    const target = git('rev-parse','HEAD');
    for (const copy of ['second','third']) {
      writeFileSync(join(directory,'copy.txt'),`${copy}\n`); git('add','.'); git('commit','-m',copy);
    }
    execFileSync('node',[resolve('scripts/deploy-rollback.mjs'),'--target',target,'--verify-command','true'],{cwd:directory});
    expect(readFileSync(join(directory,'copy.txt'),'utf8')).toBe('first\n');
    expect(git('rev-list','--count','HEAD')).toBe('5');
  } finally { rmSync(directory,{recursive:true,force:true}); }
});

const inRepo = (run: (at: { git: (...args: string[]) => string; write: (name: string, text: string) => void; read: (name: string) => string;
  executable: (name: string) => void;
  rollback: (target: string, ...more: string[]) => { status: number | null; output: string } }) => void) => {
  const directory = mkdtempSync(join(tmpdir(), 'release-rollback-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: 'pipe' }).trim();
  try {
    git('init', '-b', 'main'); git('config', 'user.email', 'test@example.test'); git('config', 'user.name', 'Release test');
    run({ git, write: (name, text) => writeFileSync(join(directory, name), text), read: name => readFileSync(join(directory, name), 'utf8'),
      executable: name => chmodSync(join(directory, name), 0o755),
      rollback: (target, ...more) => {
        const result = spawnSync('node', [resolve('scripts/deploy-rollback.mjs'), '--target', target, '--verify-command', 'true', ...more],
          { cwd: directory, encoding: 'utf8' });
        return { status: result.status, output: result.stdout + result.stderr };
      } });
  } finally { rmSync(directory, { recursive: true, force: true }); }
};
type Repo = Parameters<Parameters<typeof inRepo>[0]>[0];
const commit = (at: Repo, name: string, text: string) => { at.write(name, text); at.git('add', '.'); at.git('commit', '-m', `${name} ${text}`); };
/** One pull request as main receives it: a branch of two commits joined by a merge commit. */
const pullRequest = (at: Repo, branch: string, name: string) => {
  at.git('checkout', '-b', branch); commit(at, name, `${branch} one`); commit(at, name, `${branch} two`);
  at.git('checkout', 'main'); at.git('merge', '--no-ff', '--no-edit', branch);
};

it('undoes merged pull requests, a direct commit and an empty merge, without rewriting history', () => inRepo(at => {
  commit(at, 'copy.txt', 'good'); pullRequest(at, 'before', 'kept.txt');
  const target = at.git('rev-parse', 'HEAD');
  pullRequest(at, 'first', 'copy.txt'); commit(at, 'direct.txt', 'direct'); pullRequest(at, 'second', 'copy.txt');
  at.git('commit', '--allow-empty', '-m', 'nothing');
  const head = at.git('rev-parse', 'HEAD');
  const result = at.rollback(target);
  expect(result, result.output).toMatchObject({ status: 0 });
  expect(at.git('rev-parse', 'HEAD^{tree}')).toBe(at.git('rev-parse', `${target}^{tree}`));
  expect(at.read('copy.txt')).toBe('good'); expect(at.read('kept.txt')).toBe('before two');
  at.git('merge-base', '--is-ancestor', head, 'HEAD');
}));

it('refuses a commit main never pointed at, before changing anything', () => inRepo(at => {
  commit(at, 'copy.txt', 'good'); pullRequest(at, 'first', 'copy.txt');
  const head = at.git('rev-parse', 'HEAD');
  const result = at.rollback('first~1');
  expect(result.status).toBe(1);
  expect(result.output).toContain('was never the head of this branch');
  expect(at.git('rev-parse', 'HEAD')).toBe(head);
}));

it('names the commit it could not undo and leaves the branch as it was', () => inRepo(at => {
  commit(at, 'copy.txt', 'good');
  const target = at.git('rev-parse', 'HEAD');
  commit(at, 'copy.txt', 'bad'); commit(at, 'copy.txt', 'worse');
  const head = at.git('rev-parse', 'HEAD');
  // A hook that refuses the second revert stands in for anything that stops one half way.
  at.write('.git/hooks/prepare-commit-msg', '#!/bin/sh\n! grep -q "copy.txt bad" "$1"\n'); at.git('config', 'core.hooksPath', '.git/hooks'); at.executable('.git/hooks/prepare-commit-msg');
  const result = at.rollback(target);
  expect(result.status).toBe(1);
  expect(result.output).toContain(`Could not undo ${at.git('rev-parse', '--short', `${head}~1`)}`);
  expect(at.git('rev-parse', 'HEAD')).toBe(head); expect(at.git('status', '--porcelain')).toBe('');
}));

it('never says the site is healthy, since nothing is deployed yet', () => inRepo(at => {
  commit(at, 'copy.txt', 'good');
  const target = at.git('rev-parse', 'HEAD');
  commit(at, 'copy.txt', 'bad');
  const result = at.rollback(target, '--health-url', 'http://127.0.0.1:9');
  expect(result, result.output).toMatchObject({ status: 0 });
  expect(result.output).not.toContain('health check passed');
  expect(result.output).toContain('Nothing is deployed yet');
}));
