// Everything about previews that needs Wrangler. The README says how they work.
//   node .github/preview.js online|remove <number of the pull request>: for .github/workflows/preview.yml.
//     It answers in $GITHUB_OUTPUT: "state", and the preview's "name" once it's online.
//     online, removed: it worked. migration: no preview, because staging doesn't have its tables.
//   node .github/preview.js migrate: updates the tables of staging when a deploy runs it on main. Anywhere else it
//     only touches the branch's own database.
//   node .github/preview.js mergeable: fails while the branch has a database of its own.
// The databases are in .github/preview.json. All previews share "staging", unless a branch fills in "own".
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

const databases = () => JSON.parse(fs.readFileSync('.github/preview.json', 'utf8'));

// Written from scratch, so nothing live gets in, whatever wrangler.jsonc says. From there it only takes what
// says how the app is built and served. Without a database, it's only enough to remove a preview.
function writeSettings(database, room) {
  const settings = { name: WORKER, workers_dev: false, preview_urls: true };
  if (database) {
    const { experimental_readRawConfig: read } = require('wrangler');
    const { rawConfig: app } = read({ config: 'wrangler.jsonc' });
    for (const key of ['main', 'compatibility_date', 'compatibility_flags', 'assets']) if (app[key]) settings[key] = app[key];
    const known = ['$schema', 'name', 'workers_dev', 'preview_urls', 'd1_databases', 'r2_buckets', ...Object.keys(settings)];
    const others = Object.keys(app).filter(key => !known.includes(key));
    if (others.length) console.log(`::warning::The preview leaves out these settings from wrangler.jsonc: ${others.join(', ')}. To use them there, add them to .github/preview.js.`);

    const live = [...LIVE, ...(app.d1_databases ?? []).flatMap(d1 => [d1.database_name, d1.database_id]), ...(app.r2_buckets ?? []).map(r2 => r2.bucket_name)];
    for (const value of [database.name, database.id, BUCKET]) {
      if (live.includes(String(value).trim().toLowerCase())) throw new Error(`Stopped: "${value}" belongs to the live app. A preview never uses anything live.`);
    }
    if (!/^[a-z0-9-]+$/.test(database.name) || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(database.id)) {
      throw new Error('A database in .github/preview.json needs a "name", and the "id" Cloudflare gave it. The README says how to make one.');
    }
    const d1 = [{ binding: 'DB', database_name: database.name, database_id: database.id }];
    settings.d1_databases = d1; // For the migrations.
    settings.previews = { d1_databases: d1, r2_buckets: [{ binding: 'PHOTOS', bucket_name: BUCKET }], vars: { PHOTO_ROOM: room } }; // For the app.
  }
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2));
}

function useOwn({ staging, own }) {
  if (own.name === staging.name || own.id === staging.id) throw new Error('"own" in .github/preview.json is the staging database that every preview shares. Make one only for this branch.');
  writeSettings(own, OWN_ROOM);
}

// Migrations that main doesn't have, or has in another form. Compared with main and not with the pull request's base,
// because a branch below this one may have added them. One that only main has is fine: staging has it too.
function newMigrations() {
  const git = (...args) => {
    const { status, stdout, stderr } = spawnSync('git', args, { encoding: 'utf8' });
    if (status !== 0) throw new Error(`"git ${args[0]}" didn’t work:\n${stderr}`);
    return stdout;
  };
  git('fetch', '--quiet', '--depth=1', 'origin', 'main');
  return git('diff', '--name-only', '--no-renames', '--diff-filter=d', 'FETCH_HEAD', 'HEAD', '--', 'migrations').split('\n').filter(Boolean);
}

function putOnline() {
  const { staging, own } = databases();
  if (own) useOwn({ staging, own });
  else {
    const added = newMigrations();
    if (added.length) {
      console.log(`::notice::No preview: staging doesn’t have ${added.join(', ')} yet. The README says how to give this branch a database of its own.`);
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
  writeSettings();
  const removed = wrangler('preview', 'delete', '--name', name, '--skip-confirmation');
  // Cloudflare's numbers for a preview and for a Worker that isn't there.
  const gone = /\[code: (10025|10222|10007|10090)\]/.test(removed.log);
  if (!removed.worked && !gone) throw new Error(`The preview couldn’t be removed:\n${removed.log}`);
  console.log(gone ? 'There was no preview.' : 'The preview is gone.');
  answer('state', 'removed');
}

function migrate() {
  const { staging, own } = databases();
  if (ref === 'refs/heads/main') {
    if (!staging.id) return console.log('::notice::There’s no staging database yet. The README says how to make it.');
    writeSettings(staging, ROOM);
  } else {
    if (!own) throw new Error('Only a deploy from main changes staging. Fill in "own" in .github/preview.json first. The README says how.');
    useOwn({ staging, own });
  }
  console.log(need('d1', 'migrations', 'apply', 'DB', '--remote').log);
}

function mergeable() {
  const { staging, own } = databases();
  if (own || staging.name !== STAGING) {
    throw new Error(`::error file=.github/preview.json::This branch has a preview database of its own. Before merging, set "own" to null and leave "staging" at ${STAGING}.`);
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
