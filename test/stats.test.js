const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// stats.js is a plain browser script, so its functions are collected here by name.
const code = fs.readFileSync(path.join(__dirname, '..', 'public', 'stats.js'), 'utf8');
const names = [...code.matchAll(/^function (\w+)/gm)].map(match => match[1]);
const stats = new Function(`${code}\nreturn { ${names.join(', ')} };`)();

// A game with the first `winners` players winning.
const play = (game, players, winners = 1, more = {}) => (
  { id: game, game, date: '2026-02-28', players, winners: players.slice(0, winners), team: '', scores: [], ...more }
);

test('games are counted once whatever their capitals, and tags belong to the game', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim']), play('Wingspan', ['Kim', 'Sam']), play('azul', ['Kim', 'Sam'], 1, { date: '2026-03-01' })],
    games: [{ name: 'azul', tags: ['Tiles', 'Strategy'] }, { name: 'wingspan', tags: ['strategy'] }, { name: 'chess', tags: ['Duel'] }],
  };
  assert.deepEqual(stats.gamesPlayed(group.plays), [{ name: 'Azul', plays: 2, last: '2026-03-01' }, { name: 'Wingspan', plays: 1, last: '2026-02-28' }]);
  assert.deepEqual(stats.tagsOf(group, 'AZUL'), ['Tiles', 'Strategy']);
  assert.deepEqual(stats.tagsOf(group, 'Catan'), []);
  assert.deepEqual(stats.tagsInUse(group), ['Strategy', 'Tiles']); // Nobody has played chess.
  assert.ok(stats.isTagged(group, 'Wingspan', 'Strategy'));
});

test('wins are counted for every type a game has', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim']), play('Azul', ['Kim', 'Sam']), play('Codenames', ['Sam', 'Kim'], 2), play('Chess', ['Sam', 'Kim']), play('Codenames', ['Kim', 'Lee'])],
    games: [{ name: 'azul', tags: ['Tiles', 'Strategy'] }, { name: 'codenames', tags: ['Party'] }],
  };
  assert.deepEqual(stats.winsByTag(group, 'sam'), [{ tag: 'Strategy', plays: 2, wins: 1 }, { tag: 'Tiles', plays: 2, wins: 1 }, { tag: 'Party', plays: 1, wins: 1 }]);
  assert.deepEqual(stats.winsByTag(group, 'Alexandria'), []);
});
