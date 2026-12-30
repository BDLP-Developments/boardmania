const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

// Where the files of photos go, when there's no room for them, and what happens if R2 fails. Runs the real app like
// server.test.js, with a way to look in the database and the bucket, and to make the bucket fail.
const root = path.join(__dirname, '..');
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boardmania-photos-'));
const options = { cwd: root, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } };
const entry = path.join(dataDir, 'app.js');
fs.writeFileSync(entry, `
import app from ${JSON.stringify(path.join(root, 'server.js'))};

const wait = () => new Promise(done => setTimeout(done, 300));
const fail = async () => { throw new Error('R2 is down.'); };
// Stops at a named moment until the test lets it go on, to try things in every order.
const reached = new Set();
const released = new Set();
const hold = async (steps, moment) => {
  if (!steps.includes(moment)) return;
  reached.add(moment);
  while (!released.has(moment)) await new Promise(done => setTimeout(done, 10));
};
const holding = (bucket, steps) => ({
  get: file => bucket.get(file),
  put: async (...photo) => { await hold(steps, 'before-put'); await bucket.put(...photo); await hold(steps, 'after-put'); },
  delete: async files => {
    if (steps.includes('no-delete')) return fail();
    await hold(steps, 'before-delete');
    await bucket.delete(files);
    await hold(steps, 'after-delete');
  },
});
const buckets = {
  down: () => ({ get: fail, put: fail, delete: fail }),
  missing: () => undefined,
  // So several photos are on their way at the same time.
  slow: bucket => ({ get: file => bucket.get(file), delete: files => bucket.delete(files), put: async (...photo) => { await wait(); return bucket.put(...photo); } }),
};

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (pathname === '/test/sql') return Response.json((await env.DB.prepare(await request.text()).all()).results);
    if (pathname === '/test/files') {
      if (request.method === 'DELETE') await env.PHOTOS.delete(await request.text());
      return Response.json((await env.PHOTOS.list()).objects.map(({ key, size }) => ({ file: key, size })));
    }
    if (pathname === '/test/moments') {
      const moment = await request.text();
      if (moment === 'forget') [reached, released].forEach(moments => moments.clear());
      else if (moment) released.add(moment);
      return Response.json([...reached]);
    }
    const kind = request.headers.get('X-Bucket');
    const bucket = kind?.startsWith('hold ') ? real => holding(real, kind.split(' ')) : buckets[kind];
    return app.fetch(request, bucket ? { ...env, PHOTOS: bucket(env.PHOTOS) } : env, context);
  },
};
`);
let server;
let address;

async function start() {
  server = spawn(process.execPath, [wrangler, 'dev', entry, '--config', path.join(root, 'wrangler.jsonc'), '--port', '0', '--inspector-port', '0', '--persist-to', dataDir], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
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

before(async () => {
  execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dataDir], { ...options, stdio: 'pipe' });
  await start();
});

after(async () => {
  await stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const sql = async query => (await fetch(`${address}/test/sql`, { method: 'POST', body: query })).json();
const files = async () => (await fetch(`${address}/test/files`)).json();
const loseFile = file => fetch(`${address}/test/files`, { method: 'DELETE', body: file });

const moments = async (what = '') => (await fetch(`${address}/test/moments`, { method: 'POST', body: what })).json();
async function until(check) {
  for (let tries = 0; tries < 200; tries++) {
    if (await check()) return;
    await new Promise(done => setTimeout(done, 20));
  }
  assert.fail(`This never happened: ${check}`);
}

async function send(url, method = 'GET', body, bucket) {
  const response = await fetch(address + url, { method, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body, headers: bucket ? { 'X-Bucket': bucket } : {} });
  return { status: response.status, data: await response.json() };
}

const START = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2]);
// A photo of so many bytes, with a number in it to tell it from the others.
const jpeg = (number, size = 1000) => Buffer.concat([START, Buffer.alloc(size - START.length, number)]);
const photo = number => String(number).padStart(24, '0');
const PLAY = { game: 'Azul', date: '2027-01-02', players: ['Alex', 'Sam'], winners: ['Alex'] };

async function newGroup() {
  const { data } = await send('/api/groups', 'POST', { name: 'The Table' });
  return { id: data.id, url: `/api/groups/${data.id}`, watch: `/api/groups/${data.viewKey}` };
}

async function newPlay(group) {
  const { data } = await send(`${group.url}/plays`, 'POST', PLAY);
  const at = `${group.url}/plays/${data.id}`;
  return { id: data.id, at, add: (number, bucket, bytes = jpeg(number)) => send(`${at}/photos/${photo(number)}`, 'PUT', bytes, bucket), remove: (number, bucket) => send(`${at}/photos/${photo(number)}`, 'DELETE', undefined, bucket) };
}

// Puts a photo in the way the app did before R2, with only the columns it knew.
const addOld = (group, play, number, size) => sql(`INSERT INTO photos (group_id, play_id, id, jpeg) VALUES ('${group.id}', '${play.id}', '${photo(number)}', x'${jpeg(number, size).toString('hex')}')`);

const rowsOf = play => sql(`SELECT id, file, size, length(jpeg) AS kept FROM photos WHERE play_id = '${play.id}' ORDER BY position`);
const uploads = async () => (await sql("SELECT CASE WHEN day = date('now') THEN uploads ELSE 0 END AS uploads FROM photo_totals"))[0].uploads;

async function see(link, number, bucket) {
  const response = await fetch(`${address}${link}/photos/${photo(number)}`, { headers: bucket ? { 'X-Bucket': bucket } : {} });
  return { status: response.status, cache: response.headers.get('cache-control'), type: response.headers.get('content-type'), bytes: Buffer.from(await response.arrayBuffer()) };
}

// Waits until the files that aren't needed are gone. Then R2 has the files of the photos and no others, and the total is right.
async function settle() {
  const sorted = list => list.map(({ file, size }) => `${file} ${size}`).sort();
  let found;
  for (let tries = 0; tries < 50; tries++) {
    const [there, needed, [{ bytes }]] = [await files(), await sql('SELECT file, size FROM photos WHERE file IS NOT NULL'), await sql('SELECT bytes FROM photo_totals')];
    found = [sorted(there), sorted(needed), bytes, needed.reduce((sum, { size }) => sum + size, 0)];
    if (JSON.stringify(found[0]) === JSON.stringify(found[1]) && found[2] === found[3]) return;
    await new Promise(done => setTimeout(done, 100));
  }
  assert.deepEqual(found[0], found[1]);
  assert.equal(found[2], found[3]);
}

// Pretends there are more bytes in R2 than there are.
async function pretend(bytes, during) {
  await sql(`UPDATE photo_totals SET bytes = bytes + ${bytes}`);
  try {
    await during();
  } finally {
    await sql(`UPDATE photo_totals SET bytes = bytes - ${bytes}`);
  }
}

afterEach(async () => {
  try {
    await settle();
  } catch (error) {
    // So one test that fails doesn't take the next ones along.
    for (const { file } of await files()) await loseFile(file);
    for (const query of ['DELETE FROM photos', 'DELETE FROM unused_files', 'UPDATE photo_totals SET bytes = 0']) await sql(query);
    throw error;
  }
});

test('a new photo is a file, and everyone with a link can see it', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  const before = await uploads();
  assert.deepEqual(await play.add(1), { status: 200, data: { photos: [{ id: photo(1), play: play.id }] } });
  const [row] = await rowsOf(play);
  assert.match(row.file, /^[a-f0-9]{48}\.jpg$/);
  assert.ok(!row.file.includes(group.id)); // That's the secret in the group's link.
  assert.deepEqual([row.size, row.kept], [1000, 0]);

  // Again after a lost reply: nothing is sent to R2, so it doesn't count.
  assert.equal((await play.add(1)).data.photos.length, 1);
  assert.equal((await rowsOf(play))[0].file, row.file);
  assert.equal(await uploads(), before + 1);

  for (const link of [group.url, group.watch]) {
    assert.deepEqual(await see(link, 1), { status: 200, cache: 'private, max-age=31536000, immutable', type: 'image/jpeg', bytes: jpeg(1) });
  }
  assert.equal((await send(`${group.watch}/plays/${play.id}/photos/${photo(2)}`, 'PUT', jpeg(2))).status, 403);
  assert.equal((await send(`${group.watch}/plays/${play.id}/photos/${photo(1)}`, 'DELETE')).status, 403);
  assert.equal((await see((await newGroup()).url, 1)).status, 404);
  assert.equal(await uploads(), before + 1);
});

test('removing a photo or its game deletes the file, and nothing else does', async () => {
  const group = await newGroup();
  const [play, other] = [await newPlay(group), await newPlay(group)];
  for (const number of [1, 2, 3]) await play.add(number);
  await other.add(4);
  const of = async () => [...await rowsOf(play), ...await rowsOf(other)].map(({ file }) => file);
  const all = await of();

  // The game, its name and its players can change, and two players can become one.
  await send(play.at, 'PUT', { ...PLAY, players: ['Alex', 'Kim'], by: 'Kim' });
  await send(`${group.url}/rename-game`, 'POST', { from: 'Azul', to: 'Azul Mini' });
  await send(`${group.url}/plays`, 'POST', { ...PLAY, id: play.id, players: ['Alex', 'Kim'] });
  assert.equal((await send(`${group.url}/rename-player`, 'POST', { from: 'Kim', to: 'Sam', merge: true })).status, 200);
  await send(`${group.url}/new-link`, 'POST', { key: 'a'.repeat(48) });
  assert.deepEqual(await of(), all);
  const link = `/api/groups/${'a'.repeat(48)}`;
  assert.deepEqual((await see(link, 1)).bytes, jpeg(1));

  assert.deepEqual((await send(`${link}/plays/${play.id}/photos/${photo(1)}`, 'DELETE')).data.photos.map(({ id }) => id), [photo(2), photo(3)]);
  assert.equal((await send(`${link}/plays/${play.id}/photos/${photo(1)}`, 'DELETE')).status, 200); // A friend was first.
  await settle();
  const left = (await files()).map(({ file }) => file);
  assert.deepEqual(all.map(file => left.includes(file)), [false, true, true, true]);

  assert.equal((await send(`${link}/plays/${play.id}`, 'DELETE')).status, 200);
  await settle();
  assert.deepEqual(await of(), all.slice(3));
  assert.equal((await see(link, 2)).status, 404);
});

test('photos that arrive at once don’t go over a game’s limit, and those that are refused leave no file', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  const sent = await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map(number => play.add(number, 'slow')));
  assert.deepEqual(sent.map(({ status }) => status).sort(), [200, 200, 200, 200, 200, 200, 409, 409, 409]);
  assert.equal((await rowsOf(play)).length, 6);
  await settle();

  // The same one twice, because the page tried again while the first was still on its way.
  const twice = await newPlay(group);
  assert.deepEqual((await Promise.all([twice.add(11, 'slow'), twice.add(11, 'slow')])).map(({ status, data }) => [status, data.photos.length]), [[200, 1], [200, 1]]);
  await settle();

  // A friend removes the game meanwhile.
  const removed = await newPlay(group);
  const [late] = await Promise.all([removed.add(12, 'slow'), new Promise(done => setTimeout(done, 100)).then(() => send(removed.at, 'DELETE'))]);
  assert.deepEqual([late.status, (await rowsOf(removed)).length], [404, 0]);
});

test('photos stop before 9 GB, together with the ones still in the database', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  await addOld(group, play, 1, 5000);
  // Room for 3 more photos of 1000 bytes, if they stay under 9 GB.
  const [{ bytes }] = await sql('SELECT bytes FROM photo_totals');
  const old = (await sql('SELECT SUM(length(jpeg)) AS old FROM photos WHERE file IS NULL'))[0].old;
  const filler = 9_000_000_000 - bytes - old - 3001;
  await pretend(filler, async () => {

    const others = [await newPlay(group), await newPlay(group)];
    const sent = await Promise.all([2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(number => others[number % 2].add(number, 'slow')));
    const refused = sent.filter(({ status }) => status !== 200);
    assert.equal(refused.length, 7);
    for (const { status, data } of refused) assert.deepEqual([status, data.error], [507, 'There’s no room for more photos. Remove some old ones first.']);

    // Games can still be logged, and removing a photo makes room for another.
    const more = await newPlay(group);
    assert.equal((await more.add(12)).status, 507);
    await play.remove(1); // This one was in the database.
    assert.equal((await more.add(12, undefined, jpeg(12, 5000))).status, 200);
    assert.equal((await more.add(13)).status, 507);
    await more.remove(12);
    for (let tries = 0; (await more.add(13)).status === 507 && tries < 50; tries++) await new Promise(done => setTimeout(done, 100));
    assert.equal((await rowsOf(more)).length, 1);
  });
});

test('files that were left make room again when it’s full', async () => {
  const play = await newPlay(await newGroup());
  await play.add(1);
  await play.remove(1, 'down');
  const [{ bytes }] = await sql('SELECT bytes FROM photo_totals');
  const filler = 9_000_000_000 - bytes - 1;
  await pretend(filler, async () => {
    assert.equal((await play.add(2, 'down')).status, 507);
    assert.equal((await play.add(2)).status, 200);
    assert.equal((await play.add(3)).status, 507);
  });
});

test('a photo can’t be in two games', async () => {
  const group = await newGroup();
  const [play, other] = [await newPlay(group), await newPlay(group)];
  await play.add(1);
  await addOld(group, play, 2);
  const before = await uploads();
  for (const number of [1, 2]) assert.deepEqual(await other.add(number), { status: 409, data: { error: 'That photo is already in another game.' } });
  assert.equal(await uploads(), before); // Nothing was written.
  assert.equal((await rowsOf(play)).length, 2);

  // Both at once: one gets it.
  const sent = await Promise.all([play.add(3, 'slow'), other.add(3, 'slow')]);
  assert.deepEqual(sent.map(({ status }) => status).sort(), [200, 503]);
});

test('1,000 photos a day, for every group together', async () => {
  const [first, second] = [await newPlay(await newGroup()), await newPlay(await newGroup())];
  await sql("UPDATE photo_totals SET day = date('now'), uploads = 996");
  const sent = await Promise.all([1, 2, 3, 4, 5].flatMap(number => [first.add(number, 'slow'), second.add(number, 'slow')]));
  const refused = sent.filter(({ status }) => status !== 200);
  assert.equal(refused.length, 6);
  for (const { status, data } of refused) assert.deepEqual([status, data.error], [429, 'Too many photos were added today. Please try again tomorrow.']);
  assert.equal(await uploads(), 1000);

  // Removing one doesn't help, and what was sent already can be sent again.
  const saved = (await Promise.all([first, second].map(async play => (await rowsOf(play)).map(({ id }) => ({ play, number: Number(id) }))))).flat();
  assert.equal(saved.length, 4);
  const [removed, kept] = saved;
  await removed.play.remove(removed.number);
  await settle();
  assert.equal((await removed.play.add(7)).status, 429);
  assert.equal((await kept.play.add(kept.number)).status, 200);
  assert.equal(await uploads(), 1000);
  const later = await newPlay(await newGroup()); // Games can still be logged.

  await sql("UPDATE photo_totals SET day = date('now', '-1 day')");
  assert.equal((await later.add(1)).status, 200);
  assert.equal(await uploads(), 1);
});

test('photos from before R2 still open, and go when they’re removed', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  for (const number of [1, 2, 3]) await addOld(group, play, number);
  assert.equal((await play.add(4)).data.photos.length, 4);
  for (const link of [group.url, group.watch]) assert.deepEqual(await see(link, 1), { status: 200, cache: 'private, max-age=31536000, immutable', type: 'image/jpeg', bytes: jpeg(1) });
  assert.equal((await play.add(1)).data.photos.length, 4); // Sent again after a lost reply, just when R2 came.
  assert.equal((await rowsOf(play))[0].file, null);
  assert.equal((await play.remove(1)).data.photos.length, 3);
  assert.equal((await see(group.url, 1)).status, 404);
  await send(play.at, 'DELETE');
  assert.deepEqual(await rowsOf(play), []);
});

test('without R2, games are logged, old photos open, and the rest can be tried again', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  await addOld(group, play, 1);
  await play.add(2);
  for (const bucket of ['down', 'missing']) {
    const logged = await send(`${group.url}/plays`, 'POST', PLAY, bucket);
    assert.equal(logged.status, 201);
    assert.equal((await send(`${group.url}/plays/${logged.data.id}`, 'PUT', { ...PLAY, note: 'Close' }, bucket)).status, 200);
    assert.equal((await send(group.url, 'GET', undefined, bucket)).data.photos.length, 2);
    assert.deepEqual((await see(group.url, 1, bucket)).bytes, jpeg(1));
    const unseen = await see(group.url, 2, bucket);
    assert.deepEqual([unseen.status, unseen.cache], [503, 'no-store']); // So the phone asks again later.
    assert.deepEqual(await play.add(3, bucket), { status: 503, data: { error: 'We couldn’t save that photo. Please try again.' } });
    assert.equal((await rowsOf(play)).length, 2);
    assert.equal((await send(`${group.url}/plays/${logged.data.id}`, 'DELETE', undefined, bucket)).status, 200);
  }
  assert.equal((await play.add(3)).data.photos.length, 3);

  // Removing works too. The file goes the next time a photo comes or goes.
  const [, two, three] = (await rowsOf(play)).map(({ file }) => file);
  assert.equal((await play.remove(2, 'down')).data.photos.length, 2);
  assert.equal((await send(play.at, 'DELETE', undefined, 'missing')).status, 200);
  assert.equal((await see(group.url, 2)).status, 404);
  const left = (await files()).map(({ file }) => file);
  assert.ok(left.includes(two) && left.includes(three));
  // An upload that failed keeps its room for an hour, in case it did arrive.
  assert.equal((await sql("SELECT file FROM unused_files WHERE delete_after > datetime('now')")).length, 2);
  await sql("UPDATE unused_files SET delete_after = datetime('now', '-1 minute')");
  await (await newPlay(group)).add(4);
});

test('a photo whose file is gone says it was removed', async () => {
  const group = await newGroup();
  const play = await newPlay(group);
  await play.add(1);
  await loseFile((await rowsOf(play))[0].file);
  assert.deepEqual(await send(`${group.url}/photos/${photo(1)}`), { status: 404, data: { error: 'That photo was removed.' } });
  assert.equal((await play.remove(1)).status, 200);
});

// An upload can take longer than the hour it gets. Then its file may be deleted just before, while or after it's saved.
for (const put of ['before-put', 'after-put']) {
  for (const cleaning of ['before-delete', 'after-delete']) {
    for (const first of ['upload', 'clean-up']) {
      for (const then of ['', ' no-delete']) {
        test(`an upload that takes too long: ${put}, ${cleaning}, ${first} goes on first${then && ', and R2 fails'}`, async () => {
          await moments('forget');
          const group = await newGroup();
          const [play, other] = [await newPlay(group), await newPlay(group)];
          const upload = play.add(1, `hold ${put}${then}`);
          await until(async () => (await moments()).includes(put));
          await sql("UPDATE unused_files SET delete_after = datetime('now', '-1 minute')");
          await other.remove(9, `hold ${cleaning}`); // Any photo that comes or goes starts a clean-up.
          await until(async () => (await moments()).includes(cleaning));
          if (first === 'clean-up') {
            await moments(cleaning);
            await until(async () => !(await sql('SELECT file FROM unused_files')).length);
          }
          await moments(put);
          assert.deepEqual(await upload, { status: 503, data: { error: 'We couldn’t save that photo. Please try again.' } });
          await moments(cleaning);
          assert.deepEqual(await rowsOf(play), []);
          await new Promise(done => setTimeout(done, 50));
          await other.remove(9);
          await settle();
          assert.equal((await play.add(1)).status, 200); // Trying again works.
        });
      }
    }
  }
}

test('an upload that takes too long is still saved if its file is there', async () => {
  await moments('forget');
  const group = await newGroup();
  const play = await newPlay(group);
  const upload = play.add(1, 'hold after-put');
  await until(async () => (await moments()).includes('after-put'));
  await sql("UPDATE unused_files SET delete_after = datetime('now', '-1 minute')");
  await moments('after-put');
  assert.equal((await upload).status, 200);
  await play.remove(9);
  await settle();
  assert.deepEqual((await see(group.url, 1)).bytes, jpeg(1));
});
