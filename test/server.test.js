const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

test('shared groups persist plays and validate changes', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boardmania-'));
  let server;
  t.after(async () => {
    if (server && server.exitCode === null) {
      server.kill();
      await once(server, 'exit');
    }
    fs.rmSync(dataDir, { recursive: true, force: true });
  });
  async function start() {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: '0', DATA_DIR: dataDir },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const [chunk] = await once(server.stdout, 'data');
    return `http://localhost:${chunk.toString().match(/:(\d+)/)[1]}`;
  }
  let base = await start();
  async function request(url, method = 'GET', body, headers = {}) {
    const response = await fetch(base + url, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, data: await response.json() };
  }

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
  server.kill();
  await once(server, 'exit');
  base = await start();
  assert.deepEqual((await request(group)).data.plays, [play.data]);
  assert.equal((await request(`${group}/plays/${play.data.id}`, 'DELETE')).status, 200);
  assert.deepEqual((await request(group)).data.plays, []);
});
