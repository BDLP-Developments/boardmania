// The API, run as a Cloudflare Worker. Cloudflare serves the files in public/ itself,
// with the headers in public/_headers, so only other addresses reach this code.

const headers = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function send(status, data) {
  return new Response(JSON.stringify(data), { status, headers });
}

function randomId(bytes) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(request) {
  const body = await request.text();
  if (body.length > 16384) throw Object.assign(new Error('Request is too large.'), { status: 413 });
  try {
    return JSON.parse(body);
  } catch {
    throw Object.assign(new Error('Invalid request.'), { status: 400 });
  }
}

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// Every game is one row, so two people logging at once can't overwrite each other.
async function readPlays(db, groupId) {
  const { results } = await db.prepare('SELECT id, details FROM plays WHERE group_id = ? ORDER BY position').bind(groupId).all();
  return results.map(row => ({ id: row.id, ...JSON.parse(row.details) }));
}

async function handle(request, db) {
  const { method } = request;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin');
  if (method !== 'GET' && origin && origin !== url.origin) return send(403, { error: 'Request origin not allowed.' });

  if (method === 'POST' && url.pathname === '/api/groups') {
    const body = await readBody(request);
    const name = text(body?.name, 60);
    if (!name) return send(400, { error: 'Enter a group name.' });
    const id = randomId(24);
    await db.prepare('INSERT INTO groups (id, name) VALUES (?, ?)').bind(id, name).run();
    return send(201, { id, name, plays: [] });
  }

  const match = url.pathname.match(/^\/api\/groups\/([a-f0-9]{48})(?:\/plays(?:\/([a-f0-9]{24}))?)?$/);
  const group = match && await db.prepare('SELECT name FROM groups WHERE id = ?').bind(match[1]).first();
  if (!group) return send(404, { error: 'Group not found.' });
  const id = match[1];

  if (method === 'GET' && !url.pathname.includes('/plays')) {
    return send(200, { name: group.name, plays: await readPlays(db, id) });
  }
  if (method === 'POST' && url.pathname.endsWith('/plays')) {
    const body = await readBody(request);
    const game = text(body?.game, 80);
    const date = text(body?.date, 10);
    const players = Array.isArray(body?.players) ? body.players.map(player => text(player, 40)).filter(Boolean) : [];
    const winner = text(body?.winner, 40);
    const playId = body?.id ?? randomId(12);
    if (typeof playId !== 'string' || !/^[a-f0-9]{24}$/.test(playId)) return send(400, { error: 'Invalid request.' });
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
    if (!game || !validDate || players.length < 1 || players.length > 20 || new Set(players.map(player => player.toLowerCase())).size !== players.length || (winner && !players.includes(winner))) {
      return send(400, { error: 'Enter a game, a valid date, and 1–20 different players. The winner must be a player.' });
    }
    const details = { game, date, players, winner };
    // The page picks the id, so a retry after a lost reply updates the game instead of adding it again.
    await db.prepare('INSERT INTO plays (group_id, id, details) VALUES (?, ?, ?) ON CONFLICT (group_id, id) DO UPDATE SET details = excluded.details')
      .bind(id, playId, JSON.stringify(details)).run();
    return send(201, { id: playId, ...details });
  }
  if (method === 'DELETE' && match[2]) {
    const { meta } = await db.prepare('DELETE FROM plays WHERE group_id = ? AND id = ?').bind(id, match[2]).run();
    return meta.changes ? send(200, { ok: true }) : send(404, { error: 'Play not found.' });
  }
  return send(404, { error: 'Not found.' });
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env.DB);
    } catch (error) {
      if (error.status) return send(error.status, { error: error.message });
      console.error(error);
      return send(500, { error: 'Something went wrong. Please try again.' });
    }
  },
};
