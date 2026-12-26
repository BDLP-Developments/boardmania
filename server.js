const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');

const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
const dataFile = path.join(dataDir, 'groups.json');
const port = Number(process.env.PORT ?? 3000);
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

fs.mkdirSync(dataDir, { recursive: true });
let groups = {};
if (fs.existsSync(dataFile)) {
  groups = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
}

function save() {
  const temporary = `${dataFile}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(groups), { mode: 0o600 });
  fs.renameSync(temporary, dataFile);
}

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 16384) {
        reject(new Error('Request is too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error('Invalid request.'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && assets[url.pathname]) {
    const [file, type] = assets[url.pathname];
    res.writeHead(200, { 'Content-Type': type });
    fs.createReadStream(path.join(__dirname, 'public', file)).pipe(res);
    return;
  }

  if (req.method !== 'GET' && req.headers.origin) {
    try {
      if (new URL(req.headers.origin).host !== req.headers.host) {
        send(res, 403, { error: 'Request origin not allowed.' });
        return;
      }
    } catch {
      send(res, 403, { error: 'Request origin not allowed.' });
      return;
    }
  }

  try {
    if (req.method === 'POST' && url.pathname === '/api/groups') {
      const body = await readBody(req);
      const name = text(body?.name, 60);
      if (!name) return send(res, 400, { error: 'Enter a group name.' });
      const id = randomBytes(24).toString('hex');
      groups[id] = { name, plays: [] };
      save();
      return send(res, 201, { id, ...groups[id] });
    }

    const match = url.pathname.match(/^\/api\/groups\/([a-f0-9]{48})(?:\/plays(?:\/([a-f0-9]{24}))?)?$/);
    if (!match || !Object.hasOwn(groups, match[1])) return send(res, 404, { error: 'Group not found.' });
    const group = groups[match[1]];

    if (req.method === 'GET' && !url.pathname.includes('/plays')) {
      return send(res, 200, group);
    }
    if (req.method === 'POST' && url.pathname.endsWith('/plays')) {
      const body = await readBody(req);
      const game = text(body?.game, 80);
      const date = text(body?.date, 10);
      const players = Array.isArray(body?.players) ? body.players.map(player => text(player, 40)).filter(Boolean) : [];
      const winner = text(body?.winner, 40);
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
      if (!game || !validDate || players.length < 1 || players.length > 20 || new Set(players.map(player => player.toLowerCase())).size !== players.length || (winner && !players.includes(winner))) {
        return send(res, 400, { error: 'Enter a game, a valid date, and 1–20 different players. The winner must be a player.' });
      }
      const play = { id: randomBytes(12).toString('hex'), game, date, players, winner };
      group.plays.push(play);
      save();
      return send(res, 201, play);
    }
    if (req.method === 'DELETE' && match[2]) {
      const index = group.plays.findIndex(play => play.id === match[2]);
      if (index === -1) return send(res, 404, { error: 'Play not found.' });
      group.plays.splice(index, 1);
      save();
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Not found.' });
  } catch (error) {
    if (!res.destroyed) send(res, error.status || 500, { error: error.status ? error.message : 'Something went wrong. Please try again.' });
    if (!error.status) console.error(error);
  }
});

server.listen(port, () => console.log(`Boardmania is running on http://localhost:${server.address().port}`));
