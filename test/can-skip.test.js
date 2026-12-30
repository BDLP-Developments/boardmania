const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join, resolve } = require('node:path');

// Which changes skip the slow checks and the deploy: .github/can-skip.sh, tried in a small repository of its own.
const script = resolve(__dirname, '../.github/can-skip.sh');

function canSkip(t, title, files, { moved, since = 'HEAD^1' } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'can-skip-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: folder });
  const write = (file, text) => {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  };
  git('init', '-q');
  write('src/old.ts', 'the same words before and after');
  git('add', '.');
  git('commit', '-qm', 'before');
  for (const file of files) write(file, 'changed');
  if (moved) {
    mkdirSync(dirname(join(folder, moved)), { recursive: true });
    renameSync(join(folder, 'src/old.ts'), join(folder, moved));
  }
  git('add', '.');
  git('commit', '-qm', 'after', '--allow-empty');
  const { status, stdout } = spawnSync(script, [since], { cwd: folder, encoding: 'utf8', env: { ...process.env, TITLE: title } });
  return { status, answer: stdout.trim(), hacked: existsSync(join(folder, 'hacked')) };
}

const cases = [
  // The title
  ['docs: explain backups', ['README.md'], 'true'],
  ['docs(readme): explain backups', ['README.md', 'docs/screens.md'], 'true'],
  ['docs!: drop the old guide', ['docs/screens.md'], 'true'],
  ['chore: tidy the issue template', ['.github/ISSUE_TEMPLATE/bug.md', '.github/pull_request_template.md'], 'true'],
  ['docs: explain backups (#150)\n\nfeat: a line in the description', ['README.md'], 'true'],
  ['docs explain backups', ['README.md'], 'false'],
  ['Docs: explain backups', ['README.md'], 'false'],
  ['feat: explain backups', ['README.md'], 'false'],
  ['feat: explain backups\n\ndocs: a line in the description', ['README.md'], 'false'],
  ['', ['README.md'], 'false'],
  // The files
  ['docs: explain backups', ['README.md', 'src/news.ts'], 'false'],
  ['chore: update packages', ['package-lock.json'], 'false'],
  ['chore: change the tests', ['.github/workflows/test.yml'], 'false'],
  ['chore: change this rule', ['.github/can-skip.sh'], 'false'],
  ['docs: a page the app serves', ['public/help.md'], 'false'],
  ['chore: a new kind of file', ['something.new'], 'false'],
  ['docs: a test between the guides', ['docs/example.test.js'], 'false'],
  ['docs: nothing changed', [], 'false'],
  ['docs: move code into the guides', [], 'false', { moved: 'docs/old.md' }],
  // A title that tries to run something
  ['docs: say "hi" and it\'s $(touch hacked) `touch hacked`; touch hacked', ['README.md'], 'true'],
  ['$(touch hacked)"; touch hacked; echo "docs: hi', ['README.md'], 'false'],
];

for (const [title, files, expected, more] of cases) {
  const changed = more ? `src/old.ts moved to ${more.moved}` : files.join(', ') || 'no files';
  test(`${expected === 'true' ? 'skips' : 'tests'} ${JSON.stringify(title)} with ${changed}`, t => {
    assert.deepEqual(canSkip(t, title, files, more), { status: 0, answer: expected, hacked: false });
  });
}

test('fails without an answer if the changed files can’t be worked out, and then the checks run', t => {
  const { status, answer } = canSkip(t, 'docs: explain backups', ['README.md'], { since: 'nowhere' });
  assert.notEqual(status, 0);
  assert.equal(answer, '');
});

// On main: .github/can-skip-deploy.sh, with a stand-in for GitHub's list of earlier deploys, newest first.
// Main has three commits: "first", then "second", which changes the file given, and then a docs one.
function canSkipDeploy(t, runs, { title = 'docs: explain backups', second = 'src/old.ts' } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'can-skip-deploy-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const main = join(folder, 'main');
  mkdirSync(main);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: main, encoding: 'utf8' }).trim();
  const commit = file => {
    mkdirSync(dirname(join(main, file)), { recursive: true });
    writeFileSync(join(main, file), `changed ${Math.random()}`);
    git('add', '.');
    git('commit', '-qm', 'a change');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  const commits = { first: commit('src/old.ts'), second: commit(second), docs: commit('README.md') };
  execFileSync('git', ['clone', '-q', '--depth=1', `file://${main}`, join(folder, 'copy')], { stdio: 'ignore' });

  // Answers like gh does after its --jq: the runs, and then how the deploy job of one ended.
  const answers = join(folder, 'answers');
  mkdirSync(answers);
  if (runs) writeFileSync(join(answers, 'runs'), runs.map(([event, commit], at) => `${at + 1} ${event} ${commits[commit]}\n`).join(''));
  for (const [at, [, , ended]] of (runs ?? []).entries()) if (ended !== 'no answer') writeFileSync(join(answers, String(at + 1)), ended);
  writeFileSync(join(folder, 'gh'), `#!/usr/bin/env bash
case $2 in
  */jobs) id=\${2%/jobs}; cat "${answers}/\${id##*/}" ;;
  *) cat "${answers}/runs" ;;
esac
`, { mode: 0o755 });
  const { status, stdout } = spawnSync(resolve(__dirname, '../.github/can-skip-deploy.sh'), {
    cwd: join(folder, 'copy'), encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, GITHUB_REPOSITORY: 'someone/boardmania', TITLE: title },
  });
  return { status, answer: stdout.trim() };
}

// Each run: what started it, its commit, and how its deploy job ended. One that was replaced has no jobs.
const deploys = [
  ['skips docs when the last change is live', [['push', 'second', 'success']], 'true'],
  ['skips docs after other skipped docs', [['push', 'docs', 'skipped'], ['push', 'second', 'success']], 'true'],
  ['deploys a waiting change that docs took the place of', [['push', 'second', ''], ['push', 'first', 'success']], 'false'],
  ['deploys a change whose own deploy failed', [['push', 'second', 'failure'], ['push', 'first', 'success']], 'false'],
  ['skips when the waiting change was only in a guide', [['push', 'second', ''], ['push', 'first', 'success']], 'true', { second: 'docs/screens.md' }],
  ['deploys when docs took the place of one started by hand', [['workflow_dispatch', 'second', ''], ['push', 'second', 'success']], 'false'],
  ['deploys when one started by hand failed', [['workflow_dispatch', 'second', 'failure'], ['push', 'second', 'success']], 'false'],
  ['skips docs when one started by hand went live', [['workflow_dispatch', 'second', 'success']], 'true'],
  ['deploys a feature', [['push', 'second', 'success']], 'false', { title: 'feat: photos' }],
  ['deploys when started by hand, without a title', [['push', 'second', 'success']], 'false', { title: '' }],
  ['deploys the first time ever', [], 'false'],
  ['deploys if GitHub doesn’t list the runs', null, 'false'],
  ['deploys if GitHub doesn’t say how a run ended', [['push', 'second', 'no answer'], ['push', 'second', 'success']], 'false'],
];

for (const [name, runs, expected, more] of deploys) {
  test(name, t => assert.deepEqual(canSkipDeploy(t, runs, more), { status: 0, answer: expected }));
}
