const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

// Starts the real server on a free port with its own empty data folder.
async function setUp(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boardmania-'));
  const app = { dataDir };
  let server;
  app.stop = async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      server.kill();
      await once(server, 'exit');
    }
  };
  app.start = async () => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: '0', DATA_DIR: dataDir },
      stdio: ['ignore', 'pipe', app.quiet ? 'ignore' : 'inherit'],
    });
    const [chunk] = await once(server.stdout, 'data');
    app.port = Number(chunk.toString().match(/:(\d+)/)[1]);
  };
  app.request = async (url, method = 'GET', body, headers = {}) => {
    const response = await fetch(`http://localhost:${app.port}${url}`, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, data: await response.json() };
  };
  t.after(async () => {
    await app.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  return app;
}

test('shared groups persist plays and validate changes', async t => {
  const app = await setUp(t);
  const { request } = app;
  await app.start();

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
  await app.stop();
  await app.start();
  assert.deepEqual((await request(group)).data.plays, [play.data]);
  assert.equal((await request(`${group}/plays/${play.data.id}`, 'DELETE')).status, 200);
  assert.deepEqual((await request(group)).data.plays, []);
});

test('a malformed address gets a 400 and the server keeps running', async t => {
  const app = await setUp(t);
  await app.start();
  const status = await new Promise((resolve, reject) => {
    http.get({ host: 'localhost', port: app.port, path: '//' }, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(status, 400);
  assert.equal((await app.request('/api/groups', 'POST', { name: 'Still here' })).status, 201);
});

test('a failed save changes nothing, so trying again is safe', async t => {
  const app = await setUp(t);
  const { request } = app;
  app.quiet = true; // The server logs the failures this test causes.
  await app.start();
  const { data: { id } } = await request('/api/groups', 'POST', { name: 'The Table' });
  const plays = `/api/groups/${id}/plays`;
  const chess = { game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'], winner: 'Sam' };
  const { data: first } = await request(plays, 'POST', chess);

  const blocker = path.join(app.dataDir, 'groups.json.tmp'); // A folder here makes every save fail.
  fs.mkdirSync(blocker);
  assert.equal((await request(plays, 'POST', chess)).status, 500);
  assert.equal((await request(`${plays}/${first.id}`, 'DELETE')).status, 500);
  assert.equal((await request('/api/groups', 'POST', { name: 'Nope' })).status, 500);
  assert.deepEqual((await request(`/api/groups/${id}`)).data.plays, [first]);
  fs.rmdirSync(blocker);

  const { data: second } = await request(plays, 'POST', chess);
  assert.deepEqual((await request(`/api/groups/${id}`)).data.plays, [first, second]);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(app.dataDir, 'groups.json'), 'utf8'))), [id]);
});

test('sending the same game again updates it instead of adding a copy', async t => {
  const app = await setUp(t);
  const { request } = app;
  await app.start();
  const { data: { id } } = await request('/api/groups', 'POST', { name: 'The Table' });
  const plays = `/api/groups/${id}/plays`;
  const chess = { id: 'a1'.repeat(12), game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'], winner: 'Sam' };
  const { winner, ...rest } = chess;
  const saved = { ...rest, winners: ['Sam'], team: '', scores: [] };
  assert.deepEqual((await request(plays, 'POST', chess)).data, saved);
  assert.equal((await request(plays, 'POST', { ...chess, winner: 'Alex' })).status, 201);
  assert.deepEqual((await request(`/api/groups/${id}`)).data.plays, [{ ...saved, winners: ['Alex'] }]);
  for (const bad of ['nope', 7, '']) assert.equal((await request(plays, 'POST', { ...chess, id: bad })).status, 400);
});

test('a game can end in a tie, a team win or loss, or no winner, with optional scores', async t => {
  const app = await setUp(t);
  const { request } = app;
  await app.start();
  const { data: { id } } = await request('/api/groups', 'POST', { name: 'The Table' });
  const log = details => request(`/api/groups/${id}/plays`, 'POST', { game: 'Azul', date: '2026-02-28', players: ['Alex', 'Sam', 'Kim'], ...details });

  const tie = await log({ winners: ['Alex', 'Sam'], scores: [40, 40, -2.5] });
  assert.equal(tie.status, 201);
  assert.deepEqual([tie.data.winners, tie.data.team, tie.data.scores], [['Alex', 'Sam'], '', [40, 40, -2.5]]);
  const won = (await log({ team: 'won' })).data;
  assert.deepEqual([won.winners, won.team], [['Alex', 'Sam', 'Kim'], 'won']);
  const lost = (await log({ team: 'lost', winners: ['Sam'] })).data;
  assert.deepEqual([lost.winners, lost.team], [[], 'lost']);
  const nobody = (await log({ winners: [], scores: [null, null, null] })).data;
  assert.deepEqual([nobody.winners, nobody.team, nobody.scores], [[], '', []]);
  assert.deepEqual((await log({ winners: ['Kim'], scores: [null, 0, 12] })).data.scores, [null, 0, 12]);

  for (const bad of [
    { winners: ['Lee'] }, { winners: ['Sam', 'Sam'] }, { team: 'drew' }, { team: 1 },
    { scores: [1, 2] }, { scores: ['1', 2, 3] }, { scores: [1e10, 2, 3] }, { scores: 'high' },
  ]) assert.equal((await log(bad)).status, 400, JSON.stringify(bad));
});

test('renaming a player updates every game, and two entries can be merged', async t => {
  const app = await setUp(t);
  const { request } = app;
  await app.start();
  const { data: { id } } = await request('/api/groups', 'POST', { name: 'The Table' });
  const group = `/api/groups/${id}`;
  const rename = (from, to, merge) => request(`${group}/rename-player`, 'POST', { from, to, merge });
  const log = (players, details) => request(`${group}/plays`, 'POST', { game: 'Azul', date: '2026-02-28', players, ...details });
  await log(['Sam', 'Kim'], { winners: ['Sam'], scores: [9, 4] });
  await log(['kim', 'Samuel'], { winners: ['Samuel'] });
  await log(['Lee'], { winners: [] });
  const people = data => data.plays.map(play => [play.players, play.winners]);

  const renamed = await rename('Kim', 'Kimberly');
  assert.equal(renamed.status, 200);
  assert.deepEqual(people(renamed.data), [[['Sam', 'Kimberly'], ['Sam']], [['Kimberly', 'Samuel'], ['Samuel']], [['Lee'], []]]);
  assert.deepEqual(renamed.data.plays[0].scores, [9, 4]);
  assert.equal((await rename('Lee', 'lee')).status, 200); // Only the capitals changed.

  assert.equal((await rename('Samuel', 'Sam')).status, 409);
  assert.equal((await rename('Kimberly', 'Sam', true)).status, 409); // They played each other.
  const merged = await rename('Samuel', 'Sam', true);
  assert.equal(merged.status, 200);
  assert.deepEqual(people(merged.data), [[['Sam', 'Kimberly'], ['Sam']], [['Kimberly', 'Sam'], ['Sam']], [['lee'], []]]);
  assert.deepEqual((await request(group)).data, merged.data);

  assert.equal((await rename('Samuel', 'Sam', true)).status, 404);
  assert.equal((await rename('Sam', ' ')).status, 400);
  assert.equal((await request(`${group}/rename-player`)).status, 404);
});

test('a logged game can be changed, with the same checks as a new one', async t => {
  const app = await setUp(t);
  const { request } = app;
  await app.start();
  const { data: { id } } = await request('/api/groups', 'POST', { name: 'The Table' });
  const plays = `/api/groups/${id}/plays`;
  const chess = { game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'], winners: ['Sam'], team: '', scores: [] };
  const { data: first } = await request(plays, 'POST', chess);
  const { data: second } = await request(plays, 'POST', chess);

  const fixed = { game: 'Azul', date: '2026-02-27', players: ['Alex', 'Kim'], winners: ['Alex', 'Kim'], team: '', scores: [30, 30] };
  const changed = await request(`${plays}/${first.id}`, 'PUT', fixed);
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.data, { id: first.id, ...fixed });
  assert.deepEqual((await request(`/api/groups/${id}`)).data.plays, [changed.data, second]); // It keeps its place.

  for (const bad of [{ game: '' }, { date: '2026-02-30' }, { players: [] }, { winners: ['Sam'] }, { scores: [1] }]) {
    assert.equal((await request(`${plays}/${first.id}`, 'PUT', { ...fixed, ...bad })).status, 400, JSON.stringify(bad));
  }
  await request(`${plays}/${second.id}`, 'DELETE');
  assert.equal((await request(`${plays}/${second.id}`, 'PUT', fixed)).status, 404); // A removed game stays removed.
  assert.deepEqual((await request(`/api/groups/${id}`)).data.plays, [changed.data]);
});

test('games logged before ties and scores still show correctly', async t => {
  const app = await setUp(t);
  const id = 'c3'.repeat(24);
  const old = { game: 'Chess', date: '2026-02-28', players: ['Alex', 'Sam'] };
  fs.writeFileSync(path.join(app.dataDir, 'groups.json'), JSON.stringify({
    [id]: { name: 'The Table', plays: [{ id: 'a1'.repeat(12), ...old, winner: 'Sam' }, { id: 'b2'.repeat(12), ...old, winner: '' }] },
  }));
  await app.start();
  const upgraded = [
    { id: 'a1'.repeat(12), ...old, winners: ['Sam'], team: '', scores: [] },
    { id: 'b2'.repeat(12), ...old, winners: [], team: '', scores: [] },
  ];
  assert.deepEqual((await app.request(`/api/groups/${id}`)).data.plays, upgraded);
  await app.request('/api/groups', 'POST', { name: 'Another' }); // Saves everything in the new shape.
  await app.stop();
  await app.start();
  assert.deepEqual((await app.request(`/api/groups/${id}`)).data.plays, upgraded);
});

test('every file the page asks for is served', async t => {
  const app = await setUp(t);
  await app.start();
  const publicDir = path.join(__dirname, '..', 'public');
  const page = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
  const styles = fs.readFileSync(path.join(publicDir, 'styles.css'), 'utf8');
  const files = [
    ...[...page.matchAll(/(?:src|href)="([\w./-]+\.\w+)"/g)].map(match => match[1]),
    ...[...styles.matchAll(/url\(["']([^"']+)["']\)/g)].map(match => match[1]),
  ];
  assert.ok(files.length >= 6);
  for (const file of new Set(files)) {
    const response = await fetch(`http://localhost:${app.port}/${file}`);
    assert.equal(response.status, 200, file);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(publicDir, file)), file);
  }
});
