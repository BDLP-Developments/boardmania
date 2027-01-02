// Everything about previews that needs Wrangler. The README says how they work.
//   node .github/preview.js online|remove <number of the pull request>: for .github/workflows/preview.yml.
//     It answers in $GITHUB_OUTPUT: "state", and the preview's "name" once it's online.
//     online, removed: it worked. migration: no preview, because staging doesn't have its tables.
//   node .github/preview.js migrate: updates the tables of staging when a deploy runs it on main. Anywhere else it
//     only touches the branch's own database.
//   node .github/preview.js mergeable: fails while the branch has a database of its own, or another staging than main.
// The databases are in .github/preview.json. All previews share "staging", unless a branch adds "own" next to it.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');

const WORKER = 'boardmania-preview'; // Not the live app, so a preview can't take its place.
const BUCKET = 'boardmania-preview-photos';
const STAGING = 'boardmania-staging';
// The live database and bucket. Whatever wrangler.jsonc says counts as live too.
const LIVE = ['boardmania', 'b6c5d3a0-a0b0-4daa-8931-6433b25a77f8', 'boardmania-photos'];
// How many bytes of photos fit. The 10 GB that's free is for the whole account, and the live app stops at 9.
const ROOM = 100_000_000;
const OWN_ROOM = 10_000_000; // There can be several of these.
const SETTINGS = 'wrangler.preview.json';

const [, , action, number] = process.argv;
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, GITHUB_OUTPUT: output, GITHUB_REF: ref } = process.env;
const name = `pr-${number}`;

// These logs are public. A preview's address gives away the live one: they only differ at the start.
const clean = text => (account ? text.replaceAll(account, '[account]') : text)
  .replace(/[A-Za-z0-9.-]+\.workers\.dev/g, '[address]').replace(/[^\s"<(]+@[^\s">)]+\.[A-Za-z]+/g, '[email]');
const answer = (key, value) => fs.appendFileSync(output, `${key}=${value}\n`);

// Always with our own settings. Without them, Wrangler would use the live ones in wrangler.jsonc.
function wrangler(...args) {
  const { status, stdout, stderr } = spawnSync('npx', ['wrangler', ...args, '--config', SETTINGS], {
    encoding: 'utf8', maxBuffer: 50_000_000, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' },
  });
  return { worked: status === 0, stdout, log: clean(`${stdout}\n${stderr}`) };
}

function need(...args) {
  const ran = wrangler(...args);
  if (!ran.worked) throw new Error(`"wrangler ${args.slice(0, 3).join(' ')}" didn’t work:\n${ran.log}`);
  return ran;
}

// Stops at anything odd, so a mistake in the file never skips a check.
function databases() {
  const all = JSON.parse(fs.readFileSync('.github/preview.json', 'utf8'));
  if (typeof all?.staging?.name !== 'string' || typeof all.staging.id !== 'string') throw new Error('.github/preview.json needs "staging", with a "name" and an "id".');
  return { staging: all.staging, own: all.own, hasOwn: Object.hasOwn(all, 'own') };
}

const settingsOfApp = () => require('wrangler').experimental_readRawConfig({ config: 'wrangler.jsonc' }).rawConfig;
const plain = value => String(value).trim().toLowerCase();

function stopIfLive(app, ...values) {
  const live = [...LIVE, ...(app.d1_databases ?? []).flatMap(d1 => [d1.database_name, d1.database_id]), ...(app.r2_buckets ?? []).map(r2 => r2.bucket_name)].map(plain);
  for (const value of values) if (live.includes(plain(value))) throw new Error(`Stopped: "${value}" belongs to the live app. A preview never uses anything live.`);
}

const isText = (value, form) => typeof value === 'string' && form.test(value);
function check(app, database) {
  stopIfLive(app, database?.name, database?.id, BUCKET);
  if (!isText(database?.name, /^[a-z0-9-]+$/) || !isText(database.id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)) {
    throw new Error('A database in .github/preview.json needs a "name", and the "id" Cloudflare gave it. The README says how to make one.');
  }
}

const save = settings => fs.writeFileSync(SETTINGS, JSON.stringify({ name: WORKER, workers_dev: false, preview_urls: true, ...settings }, null, 2));

// Written from scratch, so nothing live gets in, whatever wrangler.jsonc says. From there it only takes what
// says how the app is built and served.
function writeSettings(database, room) {
  const app = settingsOfApp();
  check(app, database);
  const settings = {};
  for (const key of ['main', 'compatibility_date', 'compatibility_flags', 'assets']) if (app[key]) settings[key] = app[key];
  const known = ['$schema', 'name', 'workers_dev', 'preview_urls', 'd1_databases', 'r2_buckets', ...Object.keys(settings)];
  const others = Object.keys(app).filter(key => !known.includes(key));
  if (others.length) console.log(`::warning::The preview leaves out these settings from wrangler.jsonc: ${others.join(', ')}. To use them there, add them to .github/preview.js.`);
  const d1 = [{ binding: 'DB', database_name: database.name, database_id: database.id }];
  save({
    ...settings,
    d1_databases: d1, // For the migrations.
    previews: { d1_databases: d1, r2_buckets: [{ binding: 'PHOTOS', bucket_name: BUCKET }], vars: { PHOTO_ROOM: room } }, // For the app.
  });
}

function useOwn({ staging, own }) {
  writeSettings(own, OWN_ROOM);
  if (own.name === plain(staging.name) || own.id === plain(staging.id)) throw new Error('"own" in .github/preview.json is the staging database that every preview shares. Make one only for this branch.');
}

function git(...args) {
  const { status, stdout, stderr } = spawnSync('git', args, { encoding: 'utf8' });
  if (status !== 0) throw new Error(`"git ${args[0]}" didn’t work:\n${stderr}`);
  return stdout;
}

// Migrations that this branch adds, changes or deletes. Compared with main and not with the pull request's base,
// because a branch below this one may have done it. One that main added later is fine, so a file that's missing here
// only counts if it was there when the branch last had everything from main.
function changedMigrations() {
  git('fetch', '--quiet', 'origin', 'main');
  const files = (filter, ...commits) => git('diff', '--name-only', '--no-renames', `--diff-filter=${filter}`, ...commits, '--', 'migrations').split('\n').filter(Boolean);
  const deleted = files('D', 'FETCH_HEAD...HEAD');
  return [...files('d', 'FETCH_HEAD', 'HEAD'), ...files('D', 'FETCH_HEAD', 'HEAD').filter(file => deleted.includes(file))];
}

function putOnline() {
  const { staging, own, hasOwn } = databases();
  if (hasOwn) useOwn({ staging, own });
  else {
    const changed = changedMigrations();
    if (changed.length) {
      console.log(`::notice::No preview: this branch adds, changes or deletes ${changed.join(', ')}, and staging doesn’t. The README says how to give this branch a database of its own.`);
      return answer('state', 'migration');
    }
    writeSettings(staging, ROOM);
  }
  const { stdout } = need('preview', '--name', name, '--ignore-base-config', '--json');
  const url = JSON.parse(stdout).preview.urls?.[0];
  // The comment says how to get there from the live address, so it has to start like this.
  if (!url?.startsWith(`https://${name}-${WORKER}.`)) throw new Error(`The preview isn’t at an address that starts with ${name}-${WORKER}. Does its Worker have preview links turned on?`);
  console.log(`${name}-${WORKER} is online.`);
  answer('name', `${name}-${WORKER}`);
  answer('state', 'online');
}

// What's gone already is fine, so this can run again. What was saved stays in the database.
function remove() {
  save(); // Needs no database, so this works whatever .github/preview.json says.
  const removed = wrangler('preview', 'delete', '--name', name, '--skip-confirmation');
  // Cloudflare's numbers for a preview and for a Worker that isn't there.
  const gone = /\[code: (10025|10222|10007|10090)\]/.test(removed.log);
  if (!removed.worked && !gone) throw new Error(`The preview couldn’t be removed:\n${removed.log}`);
  console.log(gone ? 'There was no preview.' : 'The preview is gone.');
  answer('state', 'removed');
}

function migrate() {
  const { staging, own, hasOwn } = databases();
  if (ref === 'refs/heads/main') {
    if (!staging.id) return console.log('::notice::There’s no staging database yet. The README says how to make it.');
    writeSettings(staging, ROOM);
  } else {
    if (!hasOwn) throw new Error('Only a deploy from main changes staging. Add "own" to .github/preview.json first. The README says how.');
    useOwn({ staging, own });
  }
  console.log(need('d1', 'migrations', 'apply', 'DB', '--remote').log);
}

function mergeable() {
  const stop = words => { throw new Error(`::error file=.github/preview.json::${words}`); };
  const { staging, hasOwn } = databases();
  if (hasOwn) stop('This branch has a preview database of its own. Take out "own" before merging.');
  if (staging.name !== STAGING) stop(`"staging" has to be ${STAGING}. A database for only this branch goes in "own", and not on main.`);
  if (staging.id) { // Empty means no previews, which is always safe.
    check(settingsOfApp(), staging);
    git('fetch', '--quiet', 'origin', 'main');
    let main;
    try {
      main = JSON.parse(git('show', 'FETCH_HEAD:.github/preview.json')).staging;
    } catch {} // It isn't there yet, or is broken and this may repair it.
    if (main?.id && main.id !== staging.id) stop('"staging" isn’t the database that main has. Bring the branch up to date, and put it back. The README says how to really change it.');
  }
  console.log('Previews use the staging database.');
}

try {
  if (action === 'migrate') migrate();
  else if (action === 'mergeable') mergeable();
  else {
    const run = { online: putOnline, remove }[action];
    if (!run || !/^[1-9]\d*$/.test(number)) throw new Error('Say "online" or "remove" and the number of a pull request, or "migrate" or "mergeable".');
    // On someone's own computer, Wrangler would use their sign-in instead, which can do far more.
    if (!token || !account) throw new Error('CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID have to be there.');
    run();
  }
} catch (error) {
  console.error(clean(error.message));
  process.exitCode = 1;
}
