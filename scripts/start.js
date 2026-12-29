// Starts the app on this computer: Vite serves the page and updates it when a source file is saved,
// and Cloudflare's local runtime answers its requests, with a database of its own in .wrangler.
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const wrangler = path.join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const options = { cwd: root, stdio: 'inherit' };

fs.mkdirSync(path.join(root, 'dist'), { recursive: true }); // Wrangler wants it to be there, though Vite serves the page.
const tables = spawnSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--local'], options);
if (tables.status) process.exit(tables.status);

const running = [
  spawn(process.execPath, [wrangler, 'dev', '--port', '3001', '--show-interactive-dev-session=false'], options),
  spawn(process.execPath, [vite], options),
];
// If one stops, so does the other.
const stop = () => { for (const child of running) child.kill(); };
for (const child of running) child.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
