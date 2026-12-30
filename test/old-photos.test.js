const { describe, test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// What happens to the photos someone already has when the tables stop keeping photos themselves (migration 0015).
const root = path.join(__dirname, '..');
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'boardmania-tables-'));
const steps = fs.readdirSync(path.join(root, 'migrations')).sort();
const LAST = steps.findIndex(name => name.startsWith('0015'));

// A folder with the first so many migrations, to stop at any point.
function configWith(count) {
  const config = path.join(folder, `${count}.json`);
  fs.mkdirSync(path.join(folder, `${count}`));
  for (const name of steps.slice(0, count)) fs.copyFileSync(path.join(root, 'migrations', name), path.join(folder, `${count}`, name));
  fs.writeFileSync(config, JSON.stringify({ name: 'tables', compatibility_date: '2026-12-01', d1_databases: [{ binding: 'DB', database_name: 'tables', database_id: 'tables', migrations_dir: `${count}` }] }));
  return config;
}

let earlier;
let now;
before(() => { [earlier, now] = [configWith(LAST), configWith(LAST + 1)]; });
after(() => fs.rmSync(folder, { recursive: true, force: true }));

/** A database of its own with the old tables, and what's in them. Starting wrangler is slow, so ask it things together. */
async function database(name, photos) {
  const run = (config, ...command) => new Promise(done => {
    execFile(process.execPath, [wrangler, 'd1', ...command, '--local', '--config', config, '--persist-to', path.join(folder, name)], { cwd: folder, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } },
      (error, stdout, stderr) => done({ ok: !error, output: stdout + stderr, stdout }));
  });
  const sql = async query => {
    const { ok, output, stdout } = await run(now, 'execute', 'DB', '--json', '--command', query);
    assert.ok(ok, output);
    return JSON.parse(stdout).map(({ results }) => results);
  };
  const migrate = config => run(config, 'migrations', 'apply', 'DB');
  const { ok, output } = await migrate(earlier);
  assert.ok(ok, output);
  await sql(`INSERT INTO groups (id, name) VALUES ('g', 'The Table'); INSERT INTO plays (group_id, id, details) VALUES ('g', 'p', '{}'), ('g', 'q', '{}'); ${photos}`);
  return { sql, update: () => migrate(now) };
}

// Everything that has to stay as it is: photos in their order, the count, and files that wait to be deleted.
const EVERYTHING = `SELECT position, group_id, play_id, id, file, size FROM photos ORDER BY position; SELECT * FROM photo_totals; SELECT * FROM unused_files ORDER BY file;
  SELECT * FROM plays; SELECT seq FROM sqlite_sequence WHERE name = 'photos'`;
const TABLES = "SELECT name, sql FROM sqlite_schema WHERE name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name";

// Side by side, as most of the time goes to waiting for wrangler.
describe('the tables stop keeping photos', { concurrency: true }, () => {
  test('photos in R2, their order, the count and the clean-up stay as they are', async () => {
    // One was removed in between, and so was the last one, so the next one still gets a number of its own.
    const { sql, update } = await database('moved', `INSERT INTO photos (group_id, play_id, id, jpeg, file, size) VALUES ('g', 'p', 'c', x'', '3.jpg', 30), ('g', 'q', 'x', x'', '4.jpg', 40), ('g', 'p', 'a', x'', '1.jpg', 10), ('g', 'q', 'b', x'', '2.jpg', 20), ('g', 'q', 'y', x'', '5.jpg', 50);
      DELETE FROM photos WHERE id IN ('x', 'y');
      INSERT INTO unused_files (file, size, delete_after, clean_up) VALUES ('4.jpg', 40, '2026-12-30 10:00:00', 'busy'), ('5.jpg', 50, '2026-12-30 11:00:00', NULL);
      UPDATE photo_totals SET bytes = 150, day = '2026-12-30', uploads = 5`);
    const before = await sql(EVERYTHING);
    const updated = await update();
    assert.ok(updated.ok, updated.output);
    const after = await sql(`${EVERYTHING}; SELECT name FROM pragma_table_info('photos'); ${TABLES}`);
    const [columns, tables] = after.splice(before.length);
    assert.deepEqual(after, before);
    assert.deepEqual(before[0].map(({ id }) => id), ['c', 'a', 'b']);

    assert.deepEqual(columns.map(({ name }) => name), ['position', 'group_id', 'play_id', 'id', 'file', 'size']);
    const names = tables.map(({ name }) => name);
    assert.ok(names.includes('photos_by_play') && !names.includes('photos_in_database') && !names.includes('photo_check'));
    const [, added] = await sql("INSERT INTO photos (group_id, play_id, id, file, size) VALUES ('g', 'p', 'd', '6.jpg', 60); SELECT position FROM photos WHERE id = 'd'");
    assert.equal(added[0].position, 6);
  });

  for (const [name, file] of [['only in the database', 'NULL, NULL'], ['in both places', "'1.jpg', 6"]]) {
    test(`a photo that’s ${name} stops the update, and nothing is lost`, async () => {
      const { sql, update } = await database(name, `INSERT INTO photos (group_id, play_id, id, jpeg, file, size) VALUES ('g', 'p', 'old', x'ffd8ffda0002', ${file}), ('g', 'p', 'new', x'', '2.jpg', 20);
        UPDATE photo_totals SET bytes = 26`);
      const look = () => sql(`${EVERYTHING}; SELECT id, hex(jpeg) AS jpeg FROM photos ORDER BY position; ${TABLES}`);
      const before = await look();
      for (const attempt of [1, 2]) {
        const { ok, output } = await update();
        assert.equal(ok, false, `attempt ${attempt}`);
        assert.match(output, /Some photos are still in the database\. The README says how to move them, under Old photos\./);
        assert.deepEqual(await look(), before);
      }
      // Once it's taken off, as the README says, the update goes on.
      await sql("DELETE FROM photos WHERE id = 'old'");
      const updated = await update();
      assert.ok(updated.ok, updated.output);
      assert.deepEqual((await sql(EVERYTHING))[0].map(({ id }) => id), ['new']);
    });
  }
});
