// Puts a pull request online as a preview, or takes it away again, for .github/workflows/preview.yml:
// node .github/preview.js online|remove <number of the pull request>
// It answers in $GITHUB_OUTPUT: "state", and the "url" once it's online.
//   online, removed: it worked. full: no room for another database. off: no token, so there are no previews.
// Each preview has a database of its own, in a Cloudflare account that has nothing else. They share one bucket.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const WORKER = 'boardmania-preview'; // Not the live app's name, so a preview couldn't take its place in any account.
const BUCKET = 'boardmania-preview-photos';
const DATABASES = 10; // What the free plan allows.
// The app takes photos until it counts 9 GB. A preview starts counting here, so it has room for 100 MB of them,
// and ten previews stay far within what the bucket they share holds for free.
const PHOTOS_START_AT = 8_900_000_000;
const SETTINGS = 'wrangler.preview.json';

const [, , action, number] = process.argv;
const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account, GITHUB_OUTPUT: output } = process.env;
const name = `pr-${number}`;
const databaseName = `boardmania-${name}`;

// These logs are public.
const clean = text => text.replaceAll(account, '[account]').replace(/[^\s"<(]+@[^\s">)]+\.[A-Za-z]+/g, '[email]');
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

function findDatabases() {
  const databases = JSON.parse(need('d1', 'list', '--json').stdout);
  // The token should be for an account with only previews. If it isn't, stop before anything changes.
  if (databases.some(database => database.name === 'boardmania')) throw new Error('This account has the live database. Previews need an account of their own.');
  return databases;
}

// Written from scratch, so nothing live gets in, whatever wrangler.jsonc says. From there it only takes what
// says how the app is built and served.
function writeSettings(database) {
  const settings = { name: WORKER, workers_dev: false, preview_urls: true };
  if (database) {
    const { experimental_readRawConfig: read } = require('wrangler');
    const { rawConfig: app } = read({ config: 'wrangler.jsonc' });
    for (const key of ['main', 'compatibility_date', 'compatibility_flags', 'assets']) if (app[key]) settings[key] = app[key];
    const known = ['$schema', 'name', 'workers_dev', 'preview_urls', 'd1_databases', 'r2_buckets', ...Object.keys(settings)];
    const others = Object.keys(app).filter(key => !known.includes(key));
    if (others.length) console.log(`::warning::The preview leaves out these settings from wrangler.jsonc: ${others.join(', ')}. To use them there, add them to .github/preview.js.`);
    const d1 = [{ binding: 'DB', database_name: database.name, database_id: database.uuid }];
    settings.d1_databases = d1; // For the migrations.
    settings.previews = { d1_databases: d1, r2_buckets: [{ binding: 'PHOTOS', bucket_name: BUCKET }] }; // For the app.
  }
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2));
}

function putOnline() {
  const find = databases => databases.find(database => database.name === databaseName);
  let database = find(findDatabases());
  if (!database) {
    const created = wrangler('d1', 'create', databaseName);
    const databases = findDatabases();
    database = find(databases);
    if (!database && databases.length >= DATABASES) {
      console.log(`::warning::No preview: all ${databases.length} databases are in use, and the free plan allows ${DATABASES}. They are ${databases.map(({ name }) => name).join(', ')}. The README says how to remove one.`);
      return answer('state', 'full');
    }
    if (!database) throw new Error(`The database couldn’t be made:\n${created.log}`);
  }
  writeSettings(database);
  console.log(need('d1', 'migrations', 'apply', 'DB', '--remote').log);
  need('d1', 'execute', 'DB', '--remote', '--yes', '--command', `UPDATE photo_totals SET bytes = MAX(bytes, ${PHOTOS_START_AT})`);
  const { stdout } = need('preview', '--name', name, '--ignore-base-config', '--json');
  const url = JSON.parse(stdout).preview.urls?.[0];
  if (!/^https:\/\/[a-z0-9.-]+\/?$/.test(url)) throw new Error('The preview has no address. Does the account have a workers.dev subdomain, and does its Worker have preview links turned on?');
  console.log(`The preview is at ${url}`);
  answer('url', url);
  answer('state', 'online');
}

// What's gone already is fine, so this can run again.
function remove() {
  const there = findDatabases().some(database => database.name === databaseName);
  const removed = wrangler('preview', 'delete', '--name', name, '--skip-confirmation');
  // Cloudflare's numbers for a preview and for a Worker that isn't there.
  const gone = /\[code: (10025|10222|10007|10090)\]/.test(removed.log);
  if (!removed.worked && !gone) throw new Error(`The preview couldn’t be removed:\n${removed.log}`);
  console.log(gone ? 'There was no preview.' : 'The preview is gone.');
  if (there) need('d1', 'delete', databaseName, '--skip-confirmation');
  console.log(there ? 'Its database is gone.' : 'There was no database.');
  answer('state', 'removed');
}

try {
  const run = { online: putOnline, remove }[action];
  if (!run || !/^[1-9]\d*$/.test(number)) throw new Error('Say "online" or "remove", and the number of a pull request.');
  if (token && account) {
    writeSettings();
    run();
  } else { // Never go on without them: on someone's own computer, Wrangler would use their sign-in.
    console.log('::notice::No previews: PREVIEW_CLOUDFLARE_API_TOKEN and PREVIEW_CLOUDFLARE_ACCOUNT_ID aren’t both there. The README says how to make them.');
    answer('state', 'off');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
