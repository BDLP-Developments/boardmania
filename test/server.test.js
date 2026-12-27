const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

// Runs the real app in Cloudflare's local runtime, with its own empty database.
// The tests share it, so each one makes its own group.
const root = path.join(__dirname, '..');
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boardmania-'));
const options = { cwd: root, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
let server;
let address;

async function start() {
  server = spawn(process.execPath, [wrangler, 'dev', '--port', '0', '--inspector-port', '0', '--persist-to', dataDir], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  address = await new Promise((resolve, reject) => {
    const read = chunk => {
      output += chunk;
      const ready = output.match(/Ready on (http:\/\/[^\s]+)/);
      if (ready) resolve(ready[1]);
    };
    server.stdout.on('data', read);
    server.stderr.on('data', read);
    server.once('exit', () => reject(new Error(`The app didn't start.\n${output}`)));
  });
}

async function stop() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  server.kill();
  await once(server, 'exit');
}

async function request(url, method = 'GET', body, headers = {}) {
  const response = await fetch(address + url, {
    method, headers: { 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: await response.json() };
}

async function newGroup() {
  const { data } = await request('/api/groups', 'POST', { name: 'The Table' });
  return `/api/groups/${data.id}`;
}

before(async () => {
  execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dataDir], { ...options, stdio: 'pipe' });
  await start();
});

after(async () => {
  await stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('shared groups persist plays and validate changes', async () => {
  assert.equal((await request('/api/groups', 'POST', { name: '  ' })).status, 400);
  const created = await request('/api/groups', 'POST', { name: 'The Table' });
  assert.equal(created.status, 201);
  const group = `/api/groups/${created.data.id}`;
  assert.equal((await request(group)).data.name, 'The Table');
  assert.equal((await request('/api/groups/' + '0'.repeat(48))).status, 404);
  assert.equal((await request(`${group}/plays`, 'POST', { game: 'Chess', date: '2026-02-30', players: ['Alex'] })).status, 400);
  assert.equal((await request(`${group}/plays`, 'POST', { game: 'Chess', date: '2026-02-28', players: ['Alex', 'alex'] })).status, 400);
  assert.equal((await request(`${group}/plays`, 'POST', { game: 'Chess', date: '2026-02-28', players: ['Alex'], winner: 'Sam' })).status, 400);
  assert.equal((await request(`${group}/plays`, 'POST', { game: 'Chess', date: '2026-02-28', players: ['Alex'] }, { Origin: 'https://example.com' })).status, 403);
  const play = await request(`${group}/plays`, 'POST', { game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'], winner: 'Sam' });
  assert.equal(play.status, 201);
  await stop();
  await start();
  assert.deepEqual((await request(group)).data.plays, [play.data]);
  assert.equal((await request(`${group}/plays/${play.data.id}`, 'DELETE')).status, 200);
  assert.deepEqual((await request(group)).data.plays, []);
});

test('a wrong address or a broken request gets an error the page can show', async () => {
  assert.equal((await request('/api/nothing')).status, 404);
  const send = body => fetch(`${address}/api/groups`, { method: 'POST', body });
  assert.equal((await send('{')).status, 400);
  assert.equal((await send(JSON.stringify({ name: 'x'.repeat(20000) }))).status, 413);
  assert.equal((await request('/api/groups', 'POST', { name: 'Still here' })).status, 201);
});

test('sending the same game again updates it in place instead of adding a copy', async () => {
  const group = await newGroup();
  const chess = { id: 'a1'.repeat(12), game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'], winner: 'Sam' };
  assert.deepEqual((await request(`${group}/plays`, 'POST', chess)).data, chess);
  const { data: azul } = await request(`${group}/plays`, 'POST', { ...chess, id: undefined, game: 'Azul' });
  assert.equal((await request(`${group}/plays`, 'POST', { ...chess, winner: 'Alex' })).status, 201);
  assert.deepEqual((await request(group)).data.plays, [{ ...chess, winner: 'Alex' }, azul]);
  for (const bad of ['nope', 7, '']) assert.equal((await request(`${group}/plays`, 'POST', { ...chess, id: bad })).status, 400);
});

test('games logged at the same moment are all kept', async () => {
  const group = await newGroup();
  const games = Array.from({ length: 10 }, (_, index) => `Game ${index}`);
  await Promise.all(games.map(game => request(`${group}/plays`, 'POST', { game, date: '2026-02-28', players: ['Alex'] })));
  assert.deepEqual((await request(group)).data.plays.map(play => play.game).sort(), games);
});

test('one group can’t see or remove another group’s games', async () => {
  const [ours, theirs] = [await newGroup(), await newGroup()];
  const { data: play } = await request(`${ours}/plays`, 'POST', { game: 'Chess', date: '2026-02-28', players: ['Alex'] });
  assert.equal((await request(`${theirs}/plays/${play.id}`, 'DELETE')).status, 404);
  assert.deepEqual((await request(theirs)).data.plays, []);
  assert.deepEqual((await request(ours)).data.plays, [play]);
});

test('every file the page asks for is served', async () => {
  const publicDir = path.join(root, 'public');
  const page = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  const styles = fs.readFileSync(path.join(publicDir, 'styles.css'), 'utf8');
  const files = [
    ...[...page.matchAll(/(?:src|href)="([\w./-]+\.\w+)"/g)].map(match => match[1]),
    ...[...styles.matchAll(/url\(["']([^"']+)["']\)/g)].map(match => match[1]),
  ];
  assert.ok(files.length >= 6);
  for (const file of new Set(files)) {
    const response = await fetch(`${address}/${file}`);
    assert.equal(response.status, 200, file);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(publicDir, file)), file);
  }
  const home = await fetch(address);
  assert.equal(await home.text(), page);
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
});
