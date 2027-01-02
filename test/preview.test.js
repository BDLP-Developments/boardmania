const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

// The online copy of a pull request: .github/preview.js, with a stand-in for Wrangler and the account it changes.
const script = resolve(__dirname, '../.github/preview.js');
const live = JSON.parse(readFileSync(resolve(__dirname, '../wrangler.jsonc'), 'utf8'));
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const STAGING = { name: 'boardmania-staging', id: '11111111-1111-4111-8111-111111111111' };
const OWN = { name: 'boardmania-votes', id: '22222222-2222-4222-8222-222222222222' };
const LIVE_ID = live.d1_databases[0].database_id;

// Keeps the account in a file. Every command has to come with the preview's own settings.
const standIn = `#!/usr/bin/env node
const fs = require('node:fs');
const [, ...args] = process.argv.slice(2);
const account = JSON.parse(fs.readFileSync('account.json', 'utf8'));
const settings = JSON.parse(fs.readFileSync(args[args.indexOf('--config') + 1], 'utf8'));
const command = args.slice(0, args[1] === 'migrations' ? 3 : args[1] === 'delete' ? 2 : 1).join(' ');
account.ran.push(command);
const save = () => fs.writeFileSync('account.json', JSON.stringify(account));
const fail = words => { save(); console.error(words); process.exit(1); };
if (account.breaks === command) fail('Someone broke it: /accounts/${ACCOUNT}/workers, ask someone@example.com, see https://boardmania.example.workers.dev [code: 10000]');
const given = name => args[args.indexOf(name) + 1];
if (command === 'd1 migrations apply') account.migrated = settings;
if (command === 'preview') {
  account.previews = [...new Set([...account.previews, given('--name')])];
  account.online = settings;
  console.log(JSON.stringify({ preview: { urls: account.urls ?? ['https://' + given('--name') + '-' + settings.name + '.example.workers.dev'], author: 'someone@example.com' } }));
}
if (command === 'preview delete') {
  if (!account.previews.includes(given('--name'))) fail('Not found [code: 10025]');
  account.previews = account.previews.filter(name => name !== given('--name'));
}
save();
`;

// A branch with these databases and migrations, next to a main that has one migration.
function branch(t, { databases = {}, mainDatabases, migrations = {}, onMain = {}, app = live, ...start } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'preview-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = name => join(folder, name);
  const git = (...args) => {
    const { status, stderr } = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, encoding: 'utf8' });
    assert.equal(status, 0, stderr);
  };
  const commit = files => {
    for (const [name, sql] of Object.entries(files)) sql === null ? rmSync(file(`migrations/${name}`)) : writeFileSync(file(`migrations/${name}`), sql);
    git('add', 'migrations');
    git('commit', '-q', '--allow-empty', '-m', 'tables');
  };
  mkdirSync(file('migrations'));
  mkdirSync(file('.github'));
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', folder);
  commit({ '0001_start.sql': 'first' });
  git('switch', '-q', '-c', 'branch');
  commit(migrations);
  git('switch', '-q', 'main');
  if (mainDatabases) {
    writeFileSync(file('.github/preview.json'), JSON.stringify(mainDatabases));
    git('add', '.github');
  }
  commit(onMain);
  git('switch', '-q', 'branch');
  mkdirSync(file('.github'), { recursive: true }); // Git takes it along with main's file.

  writeFileSync(file('npx'), standIn, { mode: 0o755 });
  writeFileSync(file('wrangler.jsonc'), `// A comment\n${JSON.stringify(app)}`);
  writeFileSync(file('account.json'), JSON.stringify({ previews: [], ran: [], ...start }));
  const write = databases => writeFileSync(file('.github/preview.json'), typeof databases === 'string' ? databases : JSON.stringify({ staging: STAGING, ...databases }));
  write(databases);
  const run = (action, { number = '12', ...env } = {}) => {
    writeFileSync(file('output'), '');
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, action, number], {
      cwd: folder, encoding: 'utf8',
      env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, GITHUB_OUTPUT: file('output'), GITHUB_REF: 'refs/pull/12/merge', CLOUDFLARE_API_TOKEN: 'made-up', CLOUDFLARE_ACCOUNT_ID: ACCOUNT, ...env },
    });
    return { status, log: stdout + stderr, output: readFileSync(file('output'), 'utf8'), ...JSON.parse(readFileSync(file('account.json'), 'utf8')), hacked: existsSync(file('hacked')) };
  };
  return Object.assign(run, { write });
}

const ONLINE = 'name=pr-12-boardmania-preview\nstate=online\n';
const MAIN = { GITHUB_REF: 'refs/heads/main' };
const d1 = ({ name, id }) => [{ binding: 'DB', database_name: name, database_id: id }];

test('puts pull requests online with the staging database, and only ever touches their preview', t => {
  const run = branch(t);
  const first = run('online');
  assert.equal(first.status, 0, first.log);
  assert.equal(first.output, ONLINE);
  assert.deepEqual(first.online.previews.d1_databases, d1(STAGING));
  run('online');
  const { previews, online, ran } = run('online', { number: '13' });
  assert.deepEqual(previews, ['pr-12', 'pr-13']);
  assert.deepEqual(online.previews.d1_databases, d1(STAGING));
  assert.deepEqual(ran, ['preview', 'preview', 'preview']);
});

test('never uses anything live, whatever wrangler.jsonc says', t => {
  const { status, log, online } = branch(t, { app: {
    ...live, account_id: 'f'.repeat(32), routes: ['games.example.com'], vars: { A: 'b' }, build: { command: 'touch hacked' },
    compatibility_flags: ['nodejs_compat'], previews: { d1_databases: live.d1_databases, r2_buckets: live.r2_buckets },
  } })('online');
  assert.equal(status, 0, log);
  assert.deepEqual(online, {
    name: 'boardmania-preview', workers_dev: false, preview_urls: true,
    main: live.main, compatibility_date: live.compatibility_date, compatibility_flags: ['nodejs_compat'], assets: live.assets,
    d1_databases: d1(STAGING),
    previews: { d1_databases: d1(STAGING), r2_buckets: [{ binding: 'PHOTOS', bucket_name: 'boardmania-preview-photos' }], vars: { PHOTO_ROOM: 100_000_000 } },
  });
  assert.match(log, /::warning::.*account_id, routes, vars, build, previews/);
});

test('says nothing about settings it leaves out of today’s wrangler.jsonc', t => {
  assert.doesNotMatch(branch(t)('online').log, /::warning::/);
});

test('stops if its settings name the live database or bucket', t => {
  const other = { ...live, d1_databases: [{ ...live.d1_databases[0], database_name: 'else', database_id: OWN.id }], r2_buckets: [] };
  const cases = [
    { databases: { staging: { ...STAGING, id: LIVE_ID } } },
    { databases: { staging: { ...STAGING, name: 'boardmania' } } },
    { databases: { own: { ...OWN, id: LIVE_ID } } },
    { databases: { own: { ...OWN, id: ` ${LIVE_ID.toUpperCase()}` } } },
    { databases: { own: { ...OWN, name: 'boardmania' } } },
    { databases: { own: { ...OWN, id: LIVE_ID } }, app: other }, // Also if the branch changed wrangler.jsonc.
    { databases: { own: OWN }, app: other },
    { app: { ...live, r2_buckets: [{ binding: 'PHOTOS', bucket_name: 'boardmania-preview-photos' }] } },
  ];
  for (const start of cases) {
    for (const [action, env] of [['online'], ['migrate', start.databases?.own ? {} : MAIN]]) {
      const { status, log, output, ran } = branch(t, start)(action, env);
      assert.deepEqual({ status, output, ran }, { status: 1, output: '', ran: [] }, JSON.stringify(start));
      assert.match(log, /belongs to the live app/);
    }
  }
});

test('stops if a live name in wrangler.jsonc is written in capitals', t => {
  const app = { ...live, d1_databases: [{ ...live.d1_databases[0], database_id: ` ${OWN.id.replaceAll('2', 'A')}` }] };
  const { status, log, ran } = branch(t, { app, databases: { own: { ...OWN, id: OWN.id.replaceAll('2', 'a') } } })('online');
  assert.deepEqual([status, ran], [1, []]);
  assert.match(log, /belongs to the live app/);
});

test('stops at anything odd in the settings, and can still remove a preview then', t => {
  const { name, id } = OWN;
  const odd = [
    '', '{', 'null', '[]', '{}',
    ...[null, undefined, '', 'boardmania-staging', [], {}, { id: STAGING.id }, { name: STAGING.name }, { ...STAGING, name: null }, { ...STAGING, name: '' }, { ...STAGING, id: null }, { ...STAGING, id: '' }, { ...STAGING, id: 1 }].map(staging => ({ staging })),
    ...[null, '', false, 0, [], {}, name, { id }, { name }, { id, name: null }, { id, name: '' }, { id, name: [name] }, { name, id: null }, { name, id: '' }, { name, id: [id] }, { name, id: name }, STAGING, { ...OWN, id: STAGING.id }, { ...OWN, name: STAGING.name }].map(own => ({ own })),
  ];
  const run = branch(t, { previews: ['pr-12'] });
  for (const databases of odd) {
    run.write(databases);
    const { status, output, ran } = run('online');
    assert.deepEqual({ status, output, ran }, { status: 1, output: '', ran: [] }, JSON.stringify(databases));
  }
  for (const databases of ['{', { staging: null }, { own: null }]) {
    run.write(databases);
    assert.equal(run('remove').output, 'state=removed\n', JSON.stringify(databases));
  }
});

test('says what’s wrong with a database that isn’t filled in yet', t => {
  const { log } = branch(t, { databases: { staging: { ...STAGING, id: '' }, own: { ...OWN, id: '' } } })('online');
  assert.match(log, /needs a "name", and the "id"/);
});

test('keeps a change to the tables off staging, unless the branch has a database of its own', t => {
  for (const migrations of [{ '0002_votes.sql': 'new' }, { '0001_start.sql': 'changed' }, { '0001_start.sql': null, '0001_begin.sql': 'first' }, { '0001_start.sql': null }]) {
    const { status, log, output, ran } = branch(t, { migrations })('online');
    assert.deepEqual({ status, output, ran }, { status: 0, output: 'state=migration\n', ran: [] }, log);
    const own = branch(t, { migrations, databases: { own: OWN } })('online');
    assert.equal(own.output, ONLINE, own.log);
    assert.deepEqual(own.online.previews.d1_databases, d1(OWN));
    assert.deepEqual(own.online.previews.vars, { PHOTO_ROOM: 10_000_000 });
    assert.deepEqual(own.ran, ['preview']);
  }
});

test('a branch that misses a migration from main still gets a preview', t => {
  assert.equal(branch(t, { onMain: { '0002_votes.sql': 'new' } })('online').output, ONLINE);
  // The same one on both, such as after bringing the branch up to date.
  assert.equal(branch(t, { onMain: { '0002_votes.sql': 'new' }, migrations: { '0002_votes.sql': 'new' } })('online').output, ONLINE);
  // But one that deletes a migration too doesn't.
  assert.equal(branch(t, { onMain: { '0002_votes.sql': 'new' }, migrations: { '0001_start.sql': null } })('online').output, 'state=migration\n');
});

test('only main changes the tables of staging', t => {
  const onMain = branch(t)('migrate', MAIN);
  assert.equal(onMain.status, 0, onMain.log);
  assert.deepEqual([onMain.ran, onMain.migrated.d1_databases], [['d1 migrations apply'], d1(STAGING)]);
  const elsewhere = branch(t)('migrate');
  assert.deepEqual([elsewhere.status, elsewhere.ran], [1, []]);
  // By hand, with someone's own sign-in.
  const own = branch(t, { databases: { own: OWN } })('migrate', { GITHUB_REF: '', CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '' });
  assert.equal(own.status, 0, own.log);
  assert.deepEqual(own.migrated.d1_databases, d1(OWN));
  // On main it's always staging, even if an "own" got there.
  assert.deepEqual(branch(t, { databases: { own: OWN } })('migrate', MAIN).migrated.d1_databases, d1(STAGING));
});

test('a deploy goes well before there’s a staging database', t => {
  const { status, ran } = branch(t, { databases: { staging: { ...STAGING, id: '' } } })('migrate', MAIN);
  assert.deepEqual({ status, ran }, { status: 0, ran: [] });
});

test('can’t be merged with a database for only this branch, wherever it is', t => {
  const main = { staging: STAGING };
  const empty = { staging: { ...STAGING, id: '' } };
  const merges = [
    [{}, main], [{}, empty], [{}, undefined], [{}, {}], // The first one that fills in the ID, too.
    [empty, empty], [empty, main], // Empty only means no previews.
  ];
  for (const [databases, mainDatabases] of merges) {
    const { status, log } = branch(t, { databases, mainDatabases })('mergeable');
    assert.equal(status, 0, `${JSON.stringify([databases, mainDatabases])}\n${log}`);
  }
  const run = branch(t, { mainDatabases: main });
  for (const databases of [
    ...[OWN, null, '', false, {}].map(own => ({ own })),
    { staging: OWN }, { staging: { ...STAGING, id: OWN.id } }, { staging: { ...STAGING, id: LIVE_ID } }, { staging: { ...STAGING, id: 'typo' } },
    { staging: null }, { staging: { id: STAGING.id } }, { staging: { ...STAGING, id: null } }, '{}', '{',
  ]) {
    run.write(databases);
    assert.equal(run('mergeable').status, 1, JSON.stringify(databases));
  }
  assert.match(branch(t, { databases: { own: OWN } })('mergeable').log, /^::error .*Take out "own"/m);
  // Also before main has an ID.
  for (const id of [LIVE_ID, 'typo']) assert.equal(branch(t, { databases: { staging: { ...STAGING, id } }, mainDatabases: empty })('mergeable').status, 1, id);
});

test('removes only this preview, and can do that twice', t => {
  const run = branch(t, { previews: ['pr-1', 'pr-12', 'pr-120'] });
  for (let time = 0; time < 2; time++) {
    const { status, output, previews } = run('remove');
    assert.deepEqual({ status, output, previews }, { status: 0, output: 'state=removed\n', previews: ['pr-1', 'pr-120'] });
  }
  assert.deepEqual(run('remove').ran, ['preview delete', 'preview delete', 'preview delete']);
});

for (const [action, breaks, env] of [['online', 'preview'], ['remove', 'preview delete'], ['migrate', 'd1 migrations apply', MAIN]]) {
  test(`fails if "${breaks}" does, and keeps the account and every address out of the log`, t => {
    const { status, log, output } = branch(t, { breaks })(action, env);
    assert.equal(status, 1);
    assert.equal(output, '');
    assert.match(log, /Someone broke it: \/accounts\/\[account\]\/workers, ask \[email\], see https:\/\/\[address\]/);
  });
}

test('never shows the address of a preview, which gives away the live one', t => {
  const { log, output } = branch(t)('online');
  assert.doesNotMatch(log + output, /example|workers\.dev/);
});

test('fails if the preview isn’t where the comment would say', t => {
  for (const urls of [[], ['https://else.example.workers.dev']]) {
    const { status, log, output } = branch(t, { urls })('online');
    assert.deepEqual({ status, output }, { status: 1, output: '' });
    assert.match(log, /isn’t at an address/);
    assert.doesNotMatch(log, /example/);
  }
});

test('does nothing without both secrets, so it never uses someone’s own sign-in', t => {
  for (const missing of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
    for (const action of ['online', 'remove']) {
      const { status, output, ran } = branch(t)(action, { [missing]: '' });
      assert.deepEqual({ status, output, ran }, { status: 1, output: '', ran: [] });
    }
  }
});

test('only takes the number of a pull request', t => {
  for (const number of ['', '0', '12 ', '-1', '../12', '12; touch hacked', '$(touch hacked)']) {
    const { status, ran, hacked } = branch(t)('remove', { number });
    assert.deepEqual({ status, ran, hacked }, { status: 1, ran: [], hacked: false }, number);
  }
  assert.equal(branch(t)('something').status, 1);
});

// What the pull request says about it: .github/preview-comment.sh, with a stand-in for GitHub's comments.
function comment(t, state, { comments = [], name = '', pull = '12', problem = '', fails = false } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'preview-comment-'));
  t.after(() => rmSync(folder, { recursive: true }));
  writeFileSync(join(folder, 'comments'), JSON.stringify(comments.map(({ by = 'github-actions[bot]', body }, at) => ({ id: at + 1, user: { login: by }, body }))));
  // Like gh, it leaves the --jq to jq. Then it keeps what would be sent: how, where to, and the words.
  writeFileSync(join(folder, 'gh'), `#!/usr/bin/env bash
if [[ $2 == --paginate && -n '${problem}' ]]; then echo '${problem}' >&2; exit 1; fi
if [[ $2 == --paginate ]]; then jq -r "$5" "${folder}/comments"; exit; fi
for word; do [[ $word != body=* ]] || body=\${word#body=}; done
[[ $2 == -X ]] && to="$3 $4" || to="POST $2"
printf '%s\\n%s' "$to" "$body" > "${folder}/sent"
`, { mode: 0o755 });
  const { status, stderr } = spawnSync(resolve(__dirname, '../.github/preview-comment.sh'), {
    encoding: 'utf8',
    env: { ...process.env, PATH: `${folder}:${process.env.PATH}`, GITHUB_REPOSITORY: 'someone/boardmania', STATE: state, NAME: name, PULL: pull, COMMIT: 'abcdef1234567890', RUN: 'https://example.com/run' },
  });
  assert.equal(status, fails ? 1 : 0, stderr);
  if (!existsSync(join(folder, 'sent'))) return null;
  const [to, mark, ...text] = readFileSync(join(folder, 'sent'), 'utf8').split('\n');
  assert.equal(mark, '<!-- preview -->');
  return { to: to.replace('repos/someone/boardmania/issues/', ''), text: text.join('\n') };
}

const name = 'pr-12-boardmania-preview';
const ours = { body: `<!-- preview -->\n**You can try this pull request**\n\n\`\`\`\n${name}\n\`\`\`` };

test('writes one comment that says where the preview is, and changes it after that', t => {
  const first = comment(t, 'online', { name });
  assert.equal(first.to, 'POST 12/comments');
  assert.match(first.text, /abcdef1\./);
  assert.ok(first.text.includes(`\n\`\`\`\n${name}\n\`\`\`\n`), first.text); // GitHub puts a copy button next to it.
  const others = [{ by: 'someone', body: '<!-- preview --> mine' }, { body: 'Another check' }];
  assert.equal(comment(t, 'online', { name, comments: others }).to, 'POST 12/comments');
  assert.equal(comment(t, 'online', { name, comments: [...others, ours] }).to, 'PATCH comments/3');
});

test('says why a change to the tables has no preview, and what to do', t => {
  const { to, text } = comment(t, 'migration');
  assert.equal(to, 'POST 12/comments');
  assert.match(text, /no preview of abcdef1.*tables.*#preview-a-change-to-the-tables/);
});

test('says when it didn’t work, and where the earlier one is if there was one', t => {
  for (const state of ['failed', 'migration']) {
    assert.ok(!comment(t, state).text.includes(name));
    const { to, text } = comment(t, state, { comments: [ours] });
    assert.equal(to, 'PATCH comments/1');
    assert.ok(text.includes(`\n${name}\n`), text);
  }
});

test('says when it’s gone, but not on a pull request that never had one', t => {
  assert.equal(comment(t, 'removed'), null);
  const { to, text } = comment(t, 'removed', { comments: [ours] });
  assert.equal(to, 'PATCH comments/1');
  assert.ok(!text.includes(name));
  assert.match(comment(t, 'stuck', { comments: [ours] }).text, /couldn’t be removed/);
});

test('says nothing if what someone typed isn’t the number of a pull request', t => {
  for (const pull of ['', '0', '#12', 'pr-12', '12 ', '../12', '12/comments?x=']) assert.equal(comment(t, 'stuck', { pull }), null, pull);
});

test('removing by hand goes well with a number that no pull request has', t => {
  const problem = 'gh: Not Found (HTTP 404)';
  assert.equal(comment(t, 'removed', { problem }), null);
  // Anything else that goes wrong still fails.
  assert.equal(comment(t, 'online', { problem, name, fails: true }), null);
  assert.equal(comment(t, 'removed', { problem: 'gh: Server Error (HTTP 500)', fails: true }), null);
});

// The owner's test of the token: .github/preview-token.js, with a stand-in for Cloudflare.
async function tryToken(answer, typed = `${ACCOUNT}\nmade-up_token\n`) {
  const asked = [];
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += chunk;
    asked.push({ to: `${request.method} ${request.url}`, token: request.headers.authorization, body });
    response.end(answer);
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const child = spawn(process.execPath, [resolve(__dirname, '../.github/preview-token.js')], { env: { ...process.env, CLOUDFLARE_API_BASE_URL: `http://127.0.0.1:${server.address().port}` } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log += chunk; });
  child.stdin.end(typed);
  const [status] = await once(child, 'close');
  server.close();
  assert.doesNotMatch(log, /made-up_token|temporary-key|0123456789abcdef/);
  return { status, log, asked };
}

test('the test of the token only asks to upload for the preview Worker, and says if that worked', async () => {
  const good = await tryToken(JSON.stringify({ success: true, errors: [], result: { jwt: 'temporary-key', buckets: [] } }));
  assert.equal(good.status, 0, good.log);
  assert.match(good.log, /It worked/);
  assert.equal(good.asked.length, 1);
  assert.equal(good.asked[0].to, `POST /accounts/${ACCOUNT}/workers/scripts/boardmania-preview/assets-upload-session`);
  assert.equal(good.asked[0].token, 'Bearer made-up_token');
});

test('the test of the token gives Cloudflare’s reason, and never the token or the temporary key', async () => {
  const refused = await tryToken(JSON.stringify({ success: false, errors: [{ code: 10000, message: 'Authentication error for made-up_token' }], result: { jwt: 'temporary-key' } }));
  assert.equal(refused.status, 1);
  assert.match(refused.log, /didn’t work[^]*10000: Authentication error for \[token\]/);
  for (const answer of ['temporary-key', 'null', '{"success":"temporary-key"}']) assert.equal((await tryToken(answer)).status, 1);
  for (const typed of ['', 'made-up_token\n', `${ACCOUNT}\n\n`, `${ACCOUNT}\nmade-up_token and more\n`]) {
    const { status, asked } = await tryToken('{}', typed);
    assert.deepEqual([status, asked], [1, []]);
  }
});
