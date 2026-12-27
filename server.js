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
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/chevron.svg': ['chevron.svg', 'image/svg+xml'],
  '/fonts/lilita-one.woff2': ['fonts/lilita-one.woff2', 'font/woff2'],
  '/fonts/nunito.woff2': ['fonts/nunito.woff2', 'font/woff2'],
};

fs.mkdirSync(dataDir, { recursive: true });
let groups = {};
if (fs.existsSync(dataFile)) {
  groups = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  for (const group of Object.values(groups)) group.plays = group.plays.map(upgradePlay);
}

// Games logged before ties, team games and scores had one `winner`, or '' for nobody.
function upgradePlay({ winner, ...play }) {
  return play.winners ? play : { ...play, winners: winner ? [winner] : [], team: '', scores: [] };
}

// Saves the new groups before they replace the ones in memory, so a failed
// save changes nothing and trying again can't add the same thing twice.
function save(next) {
  const temporary = `${dataFile}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
  fs.renameSync(temporary, dataFile);
  groups = next;
}

function savePlays(id, plays) {
  save({ ...groups, [id]: { ...groups[id], plays } });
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

// Checks a game from the page. Throws a 400 with the reason if something is off.
function readPlay(body) {
  const check = (ok, message) => { if (!ok) throw Object.assign(new Error(message), { status: 400 }); };
  const names = value => (Array.isArray(value) ? value.map(name => text(name, 40)).filter(Boolean) : []);
  const unique = list => new Set(list.map(name => name.toLowerCase())).size === list.length;
  const game = text(body?.game, 80);
  const date = text(body?.date, 10);
  const players = names(body?.players);
  // '' when players compete. 'won' or 'lost' when everyone plays together against the game.
  const team = body?.team ?? '';
  // A page that was opened before ties existed still sends one `winner`.
  let winners = names(body?.winners ?? [body?.winner]);
  // One score per player, in the same order. null means that player has none.
  let scores = body?.scores ?? [];

  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  check(game && validDate && players.length >= 1 && players.length <= 20 && unique(players), 'Enter a game, a valid date, and 1–20 different players.');
  check(['', 'won', 'lost'].includes(team), 'Invalid request.');
  if (team) winners = team === 'won' ? players : [];
  check(unique(winners) && winners.every(name => players.includes(name)), 'Every winner must be one of the players.');
  check(Array.isArray(scores) && (!scores.length || scores.length === players.length) && scores.every(score => score === null || (Number.isFinite(score) && Math.abs(score) <= 1e9)), 'Scores must be numbers, one for each player.');
  if (scores.every(score => score === null)) scores = [];
  return { game, date, players, winners, team, scores };
}

const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const playedIn = (play, name) => play.players.some(player => sameName(player, name));

// Gives a player a new name in every game. If that name is someone else's, the two become one person.
function renamePlayer(plays, from, to) {
  const swap = names => names.map(name => (sameName(name, from) ? to : name));
  return plays.map(play => (playedIn(play, from) ? { ...play, players: swap(play.players), winners: swap(play.winners) } : play));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'");
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    send(res, 400, { error: 'Invalid request.' });
    return;
  }

  if (req.method === 'GET' && assets[url.pathname]) {
    const [file, type] = assets[url.pathname];
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': type === 'font/woff2' ? 'public, max-age=604800' : 'no-cache' });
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
      save({ ...groups, [id]: { name, plays: [] } });
      return send(res, 201, { id, ...groups[id] });
    }

    const match = url.pathname.match(/^\/api\/groups\/([a-f0-9]{48})(?:\/rename-player|\/plays(?:\/([a-f0-9]{24}))?)?$/);
    if (!match || !Object.hasOwn(groups, match[1])) return send(res, 404, { error: 'Group not found.' });
    const id = match[1];

    if (req.method === 'GET' && url.pathname.endsWith(id)) {
      return send(res, 200, groups[id]);
    }
    if (req.method === 'POST' && url.pathname.endsWith('/plays')) {
      const body = await readBody(req);
      const playId = body?.id ?? randomBytes(12).toString('hex');
      if (typeof playId !== 'string' || !/^[a-f0-9]{24}$/.test(playId)) return send(res, 400, { error: 'Invalid request.' });
      const play = { id: playId, ...readPlay(body) };
      const { plays } = groups[id];
      // The page picks the id, so a retry after a lost reply updates the game instead of adding it again.
      const known = plays.some(entry => entry.id === playId);
      savePlays(id, known ? plays.map(entry => (entry.id === playId ? play : entry)) : [...plays, play]);
      return send(res, 201, play);
    }
    if (req.method === 'PUT' && match[2]) {
      const play = { id: match[2], ...readPlay(await readBody(req)) };
      const { plays } = groups[id];
      if (!plays.some(entry => entry.id === play.id)) return send(res, 404, { error: 'Play not found.' });
      savePlays(id, plays.map(entry => (entry.id === play.id ? play : entry)));
      return send(res, 200, play);
    }
    if (req.method === 'POST' && url.pathname.endsWith('/rename-player')) {
      const body = await readBody(req);
      const from = text(body?.from, 40);
      const to = text(body?.to, 40);
      if (!from || !to) return send(res, 400, { error: 'Enter a name.' });
      const { plays } = groups[id];
      if (!plays.some(play => playedIn(play, from))) return send(res, 404, { error: 'That player isn’t in this group any more.' });
      if (!sameName(from, to) && plays.some(play => playedIn(play, to))) {
        if (body.merge !== true) return send(res, 409, { error: `${to} is already in this group.` });
        const both = plays.find(play => playedIn(play, from) && playedIn(play, to));
        if (both) return send(res, 409, { error: `${from} and ${to} played ${both.game} together, so they can’t be the same person.` });
      }
      savePlays(id, renamePlayer(plays, from, to));
      return send(res, 200, groups[id]);
    }
    if (req.method === 'DELETE' && match[2]) {
      const { plays } = groups[id];
      if (!plays.some(play => play.id === match[2])) return send(res, 404, { error: 'Play not found.' });
      savePlays(id, plays.filter(play => play.id !== match[2]));
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'Not found.' });
  } catch (error) {
    if (!res.destroyed) send(res, error.status || 500, { error: error.status ? error.message : 'Something went wrong. Please try again.' });
    if (!error.status) console.error(error);
  }
});

server.listen(port, () => console.log(`Boardmania is running on http://localhost:${server.address().port}`));
