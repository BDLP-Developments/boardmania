const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

// The online copy of a pull request: .github/preview.js, with a stand-in for Wrangler and the account it changes.
const script = resolve(__dirname, '../.github/preview.js');
const live = JSON.parse(readFileSync(resolve(__dirname, '../wrangler.jsonc'), 'utf8'));
const ACCOUNT = '0123456789abcdef0123456789abcdef';

// Keeps the account in a file. Every command has to come with the preview's own settings.
const standIn = `#!/usr/bin/env node
const fs = require('node:fs');
const [, ...args] = process.argv.slice(2);
const account = JSON.parse(fs.readFileSync('account.json', 'utf8'));
const settings = fs.readFileSync(args[args.indexOf('--config') + 1], 'utf8');
const command = args.slice(0, args[1] === 'migrations' ? 3 : args[0] === 'd1' || args[1] === 'delete' ? 2 : 1).join(' ');
account.ran.push(command);
const fail = words => { save(); console.error(words); process.exit(1); };
const save = () => fs.writeFileSync('account.json', JSON.stringify(account));
if (account.breaks === command) fail('Someone broke it: /accounts/${ACCOUNT}/d1, ask someone@example.com [code: 10000]');
const given = name => args[args.indexOf(name) + 1];
if (command === 'd1 list') console.log(JSON.stringify(account.databases.map(name => ({ name, uuid: 'id-of-' + name }))));
if (command === 'd1 create') {
  if (account.databases.length >= 10) fail('Too many databases');
  account.databases.push(args[2]);
}
if (command === 'd1 delete') account.databases = account.databases.filter(name => name !== args[2]);
if (command === 'd1 migrations apply') account.migrated = JSON.parse(settings);
if (command === 'preview') {
  account.previews = [...new Set([...account.previews, given('--name')])];
  account.online = JSON.parse(settings);
  console.log(JSON.stringify({ preview: { urls: account.noAddress ? [] : ['https://' + given('--name') + '.example.workers.dev'], author: 'someone@example.com' } }));
}
if (command === 'preview delete') {
  if (!account.previews.includes(given('--name'))) fail('Not found [code: 10025]');
  account.previews = account.previews.filter(name => name !== given('--name'));
}
save();
`;

function account(t, start = {}, app = live) {
  const folder = mkdtempSync(join(tmpdir(), 'preview-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = name => join(folder, name);
  writeFileSync(file('npx'), standIn, { mode: 0o755 });
  writeFileSync(file('wrangler.jsonc'), `// A comment\n${JSON.stringify(app)}`);
  writeFileSync(file('account.json'), JSON.stringify({ databases: [], previews: [], ran: [], ...start }));
  return (action, number = '12', env = {}) => {
    writeFileSync(file('output'), '');
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, action, number], {
      cwd: folder, encoding: 'utf8',
      env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, GITHUB_OUTPUT: file('output'), CLOUDFLARE_API_TOKEN: 'made-up', CLOUDFLARE_ACCOUNT_ID: ACCOUNT, ...env },
    });
    return { status, log: stdout + stderr, output: readFileSync(file('output'), 'utf8'), ...JSON.parse(readFileSync(file('account.json'), 'utf8')), hacked: existsSync(file('hacked')) };
  };
}

const ONLINE = 'url=https://pr-12.example.workers.dev\nstate=online\n';
const full = Array.from({ length: 10 }, (_, at) => `boardmania-pr-${at + 101}`);

test('gives each pull request its own database, and uses it again after a push', t => {
  const run = account(t);
  const first = run('online');
  assert.equal(first.status, 0, first.log);
  assert.equal(first.output, ONLINE);
  assert.deepEqual(first.databases, ['boardmania-pr-12']);
  assert.ok(first.ran.indexOf('d1 migrations apply') < first.ran.indexOf('preview'), 'the tables are there before the app');
  assert.deepEqual(run('online').databases, ['boardmania-pr-12']);
  const both = run('online', '13');
  assert.deepEqual(both.databases, ['boardmania-pr-12', 'boardmania-pr-13']);
  assert.deepEqual(both.previews, ['pr-12', 'pr-13']);
  assert.equal(both.online.previews.d1_databases[0].database_id, 'id-of-boardmania-pr-13');
});

test('never uses anything live, whatever wrangler.jsonc says', t => {
  const database = live.d1_databases[0];
  const bucket = live.r2_buckets[0];
  const { status, log, online, migrated } = account(t, {}, {
    ...live, account_id: 'f'.repeat(32), routes: ['games.example.com'], vars: { A: 'b' }, build: { command: 'touch hacked' },
    compatibility_flags: ['nodejs_compat'], previews: { d1_databases: [database], r2_buckets: [bucket] },
  })('online');
  assert.equal(status, 0, log);
  const d1 = [{ binding: 'DB', database_name: 'boardmania-pr-12', database_id: 'id-of-boardmania-pr-12' }];
  assert.deepEqual(online, {
    name: 'boardmania-preview', workers_dev: false, preview_urls: true,
    main: live.main, compatibility_date: live.compatibility_date, compatibility_flags: ['nodejs_compat'], assets: live.assets,
    d1_databases: d1, previews: { d1_databases: d1, r2_buckets: [{ binding: 'PHOTOS', bucket_name: 'boardmania-preview-photos' }] },
  });
  assert.deepEqual(migrated, online);
  assert.notEqual(online.name, live.name);
  for (const secret of [database.database_id, bucket.bucket_name]) assert.ok(!JSON.stringify(online).includes(`"${secret}"`));
  assert.match(log, /::warning::.*account_id, routes, vars, build, previews/);
});

test('says nothing about settings it leaves out of today’s wrangler.jsonc', t => {
  assert.doesNotMatch(account(t)('online').log, /::warning::/);
});

test('changes nothing in an account with the live database', t => {
  for (const action of ['online', 'remove']) {
    const { status, log, output, ran, databases } = account(t, { databases: ['boardmania'] })(action);
    assert.equal(status, 1);
    assert.equal(output, '');
    assert.match(log, /live database/);
    assert.deepEqual(databases, ['boardmania']);
    assert.deepEqual(ran, ['d1 list']);
  }
});

test('says so when there’s no room for another database, without failing', t => {
  const run = account(t, { databases: full });
  const { status, log, output, previews } = run('online');
  assert.deepEqual({ status, output, previews }, { status: 0, output: 'state=full\n', previews: [] });
  assert.match(log, /::warning::.*all 10 databases.*boardmania-pr-101/);
  assert.equal(run('remove', '101').status, 0);
  assert.equal(run('online').output, ONLINE);
});

test('still updates a preview that has its database when there’s no room for another', t => {
  assert.equal(account(t, { databases: [...full.slice(1), 'boardmania-pr-12'] })('online').output, ONLINE);
});

test('removes only this preview and its database, and can do that twice', t => {
  const run = account(t, { databases: ['boardmania-pr-1', 'boardmania-pr-12', 'boardmania-pr-120'], previews: ['pr-1', 'pr-12', 'pr-120'] });
  for (let time = 0; time < 2; time++) {
    const { status, output, databases, previews } = run('remove');
    assert.deepEqual({ status, output, databases, previews }, {
      status: 0, output: 'state=removed\n', databases: ['boardmania-pr-1', 'boardmania-pr-120'], previews: ['pr-1', 'pr-120'],
    });
  }
});

test('finishes removing one that was only half there', t => {
  assert.deepEqual(account(t, { databases: ['boardmania-pr-12'] })('remove').databases, []);
  assert.deepEqual(account(t, { previews: ['pr-12'] })('remove').previews, []);
});

for (const [action, breaks] of [
  ['online', 'd1 list'], ['online', 'd1 create'], ['online', 'd1 migrations apply'], ['online', 'd1 execute'], ['online', 'preview'],
  ['remove', 'preview delete'], ['remove', 'd1 delete'],
]) {
  test(`fails if "${breaks}" does, and keeps the account and email addresses out of the log`, t => {
    const { status, log, output, ran } = account(t, { breaks, databases: action === 'remove' ? ['boardmania-pr-12'] : [] })(action);
    assert.equal(status, 1);
    assert.equal(output, '');
    assert.match(log, /Someone broke it: \/accounts\/\[account\]\/d1, ask \[email\]/);
    if (breaks === 'd1 migrations apply') assert.ok(!ran.includes('preview'), 'the app would miss its tables');
  });
}

test('fails if the preview has no address, without showing who made it', t => {
  const { status, log, output } = account(t, { noAddress: true })('online');
  assert.deepEqual({ status, output }, { status: 1, output: '' });
  assert.match(log, /no address/);
  assert.doesNotMatch(log, /someone@example/);
});

test('does nothing without both secrets, so it never uses someone’s own sign-in', t => {
  for (const missing of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    for (const action of ['online', 'remove']) {
      const { status, output, ran } = account(t)(action, '12', { [missing]: '' });
      assert.deepEqual({ status, output, ran }, { status: 0, output: 'state=off\n', ran: [] });
    }
  }
});

test('only takes the number of a pull request', t => {
  for (const number of ['', '0', '12 ', '-1', '../12', '12; touch hacked', '$(touch hacked)']) {
    const { status, ran, hacked } = account(t)('remove', number);
    assert.deepEqual({ status, ran, hacked }, { status: 1, ran: [], hacked: false }, number);
  }
  assert.equal(account(t)('something').status, 1);
});

// What the pull request says about it: .github/preview-comment.sh, with a stand-in for GitHub's comments.
function comment(t, state, { comments = [], url = '', pull = '12' } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'preview-comment-'));
  t.after(() => rmSync(folder, { recursive: true }));
  writeFileSync(join(folder, 'comments'), JSON.stringify(comments.map(({ by = 'github-actions[bot]', body }, at) => ({ id: at + 1, user: { login: by }, body }))));
  // Like gh, it leaves the --jq to jq. Then it keeps what would be sent: how, where to, and the words.
  writeFileSync(join(folder, 'gh'), `#!/usr/bin/env bash
if [[ $2 == --paginate ]]; then jq -r "$5" "${folder}/comments"; exit; fi
for word; do [[ $word != body=* ]] || body=\${word#body=}; done
[[ $2 == -X ]] && to="$3 $4" || to="POST $2"
printf '%s\\n%s' "$to" "$body" > "${folder}/sent"
`, { mode: 0o755 });
  const { status, stderr } = spawnSync(resolve(__dirname, '../.github/preview-comment.sh'), {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, GITHUB_REPOSITORY: 'someone/boardmania', STATE: state, URL: url, PULL: pull, COMMIT: 'abcdef1234567890', RUN: 'https://example.com/run' },
  });
  assert.equal(status, 0, stderr);
  if (!existsSync(join(folder, 'sent'))) return null;
  const [to, mark, ...text] = readFileSync(join(folder, 'sent'), 'utf8').split('\n');
  assert.equal(mark, '<!-- preview -->');
  return { to: to.replace('repos/someone/boardmania/issues/', ''), text: text.join('\n') };
}

const url = 'https://pr-12.example.workers.dev';
const ours = { body: `<!-- preview -->\n**[Try this pull request](${url})** in a preview` };

test('writes one comment with the link, and changes it after that', t => {
  const first = comment(t, 'online', { url });
  assert.equal(first.to, 'POST 12/comments');
  assert.match(first.text, /\(https:\/\/pr-12\.example\.workers\.dev\).*abcdef1\./);
  const others = [{ by: 'someone', body: '<!-- preview --> mine' }, { body: 'Another check' }];
  assert.equal(comment(t, 'online', { url, comments: others }).to, 'POST 12/comments');
  assert.equal(comment(t, 'online', { url, comments: [...others, ours] }).to, 'PATCH comments/3');
});

test('says when there’s no room, and how to make some', t => {
  const { to, text } = comment(t, 'full');
  assert.equal(to, 'POST 12/comments');
  assert.match(text, /no room.*#remove-a-preview-by-hand.*example\.com\/run/);
});

test('says when it didn’t work, with the earlier link if there was one', t => {
  assert.doesNotMatch(comment(t, 'failed').text, /workers\.dev/);
  const { to, text } = comment(t, 'failed', { comments: [ours] });
  assert.equal(to, 'PATCH comments/1');
  assert.ok(text.includes(`(${url})`), text);
});

test('says when it’s gone, but not on a pull request that never had one', t => {
  assert.equal(comment(t, 'removed'), null);
  const { to, text } = comment(t, 'removed', { comments: [ours] });
  assert.equal(to, 'PATCH comments/1');
  assert.doesNotMatch(text, /workers\.dev/);
  assert.match(comment(t, 'stuck', { comments: [ours] }).text, /couldn’t be removed/);
});

test('says nothing if what someone typed isn’t the number of a pull request', t => {
  for (const pull of ['', '0', '#12', 'pr-12', '12 ', '../12', '12/comments?x=']) assert.equal(comment(t, 'stuck', { pull }), null, pull);
});
