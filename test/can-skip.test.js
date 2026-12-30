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
