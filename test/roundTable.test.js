const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/roundTable.ts');
const timed = require('../src/timedGame.ts');

const NOW = Date.parse('2026-02-28T20:00:00Z');
const EVENING = '2026-02-28';
const order = ['Mira', 'Otis', 'Juno', 'Wren', 'Felix'];
const empty = { setup: rules.NOTHING, game: null, seen: [], seenGame: '', rung: 0, log: null };

test('around the table the others make room along the short way, and in rows along the line', () => {
  assert.deepEqual(rules.moved(order, 0, 1, true), ['Otis', 'Mira', 'Juno', 'Wren', 'Felix']);
  assert.deepEqual(rules.moved(order, 0, 4, true), ['Felix', 'Otis', 'Juno', 'Wren', 'Mira']); // Past the top, so only Felix moves.
  assert.deepEqual(rules.moved(order, 4, 1, true), ['Otis', 'Felix', 'Juno', 'Wren', 'Mira']);
  assert.deepEqual(rules.moved(order, 0, 4, false), ['Otis', 'Juno', 'Wren', 'Felix', 'Mira']);
  assert.deepEqual(rules.moved(order, 3, 1, false), ['Mira', 'Wren', 'Otis', 'Juno', 'Felix']);
  assert.deepEqual(rules.moved(order, 2, 2, true), order);
});

test('every piece has a seat on the screen, and no two overlap', () => {
  for (const [width, top, bottom] of [[320, 122, 326], [347, 122, 321], [320, 122, 412], [390, 122, 625], [390, 66, 710], [1280, 66, 680]]) {
    for (let count = 1; count <= 20; count++) {
      const seats = rules.seatsFor(count, width, top, bottom);
      const at = Array.from({ length: count }, (_, seat) => seats.seat(seat));
      const what = `${count} people at ${width}`;
      for (const { x, y } of at) assert.ok(x >= seats.size / 2 && x <= width - seats.size / 2 && y >= top + seats.size / 2 && y <= bottom - seats.size / 2, what);
      for (const [one, a] of at.entries()) for (const b of at.slice(one + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > seats.size, what);
      if (!seats.around) for (const { y } of at) assert.ok(y === at[0].y || y - at[0].y >= seats.size + 19, what); // Room for the names.
      assert.equal(seats.around, count <= 8, what);
      assert.ok(seats.size >= 24 && seats.top.height >= 44, what);
    }
  }
});

test('a phone gets back the game or what they had chosen, but only the same evening before it starts', () => {
  const setup = { game: 'Azul', order: ['Mira', 'Otis'], first: 'Otis', guests: ['Otis'] };
  const ready = { ...empty, setup, seen: [['Mira', 'a1', 0]], seenGame: 'a1' };
  assert.deepEqual(rules.readTable(rules.savedTable(ready, EVENING), EVENING, NOW), ready);
  assert.deepEqual(rules.readTable(rules.savedTable(ready, EVENING), '2026-03-01', NOW).setup, rules.NOTHING);

  const playing = { ...ready, setup: rules.NOTHING, game: timed.begun('Azul', order, 'Mira', NOW), rung: NOW - 5, log: { id: 'a1'.repeat(12), version: 3 } };
  assert.deepEqual(rules.readTable(rules.savedTable(playing, EVENING), '2026-03-09', NOW), playing);
  for (const saved of [null, '', 'lots', '7', '[]', '{"game":{"game":"Azul"}}', `{"evening":"${EVENING}","setup":7,"seen":"x","rung":"y"}`]) {
    assert.deepEqual(rules.readTable(saved, EVENING, NOW), empty, saved);
  }
  const odd = { evening: EVENING, setup: { game: 7, order: ['Mira', 'mira', '', 9], first: null, guests: {} }, seen: [['Mira', 'a1'], 7] };
  assert.deepEqual(rules.readTable(JSON.stringify(odd), EVENING, NOW), { ...empty, setup: { ...rules.NOTHING, order: ['mira'] } });
});

test('a phone only forgets a timed game once the group has this version of it, or a newer one', () => {
  const id = 'a1'.repeat(12);
  const has = (version, plays, log = { id, version }) => rules.isLogged({ ...empty, log }, plays);
  assert.equal(has(2, [{ id: 'b2' }, { id, version: 2 }]), true);
  assert.equal(has(2, [{ id, version: 3 }]), true); // Another tab was ahead.
  assert.equal(has(2, [{ id, version: 1 }]), false); // They played on, and only the first try got through.
  assert.equal(has(2, [{ id: 'b2', version: 2 }]), false);
  assert.equal(has(1, [{ id }]), true); // From an older server.
  assert.equal(has(2, [{ id }]), false);
  assert.equal(has(2, [{ id, version: 2 }], null), false);
});

test('someone who gets another name keeps their seat and their turns', () => {
  const group = (players, plays, game = 'Azul') => [{ plays: plays.map((names, at) => ({ id: `p${at}`, game, date: EVENING, players: names, winners: [], team: '', scores: [] })), games: [], players: [] }, players];
  const start = timed.takenOut(timed.passed(timed.begun('Azul', ['Mira', 'Otis', 'Zed'], 'Mira', NOW), NOW + 5000), 'Mira', NOW + 6000);
  const known = rules.withNewNames({ ...empty, game: start }, ...group(['Mira', 'Otis'], [['Otis', 'Mira']]));
  assert.deepEqual(known.seen, [['Mira', 'p0', 1], ['Otis', 'p0', 0]]); // Zed is new, and isn't in any game yet.
  assert.equal(rules.withNewNames(known, ...group(['Mira', 'Otis'], [['Otis', 'Mira']])), known); // Nothing changed.

  const { game } = rules.withNewNames(known, ...group(['Mirre', 'Otis'], [['Otis', 'Mirre']], 'Azul 2'));
  assert.deepEqual(game, { ...start, game: 'Azul 2', order: ['Mirre', 'Otis', 'Zed'], out: ['Mirre'], past: [{ who: 'Mirre', ms: 5000 }] });
  const called = (players, plays) => rules.withNewNames(known, ...group(players, plays)).game.order;
  assert.deepEqual(called(['mira', 'Otis', 'ZED'], [['Otis', 'mira']]), ['mira', 'Otis', 'ZED']); // Only other capitals.
  assert.deepEqual(called(['Otis'], []), ['Mira', 'Otis', 'Zed']); // Mira was taken off the list, but still sits here.
  assert.deepEqual(called(['Otis'], [['Otis', 'Otis']]), ['Mira', 'Otis', 'Zed']); // Nobody gets two seats.

  const ready = { ...empty, setup: { game: 'Azul', order: ['Mira', 'Zed'], first: 'Zed', guests: ['Zed'] } };
  assert.deepEqual(rules.renamed(ready, new Map([['Zed', 'Zelda']])).setup, { game: 'Azul', order: ['Mira', 'Zelda'], first: 'Zelda', guests: ['Zelda'] });
});

test('the same people can sit as they did last time, also when someone has another name since', () => {
  const plays = [{ id: 'p0', game: 'Azul', date: EVENING, players: ['Mira', 'Otis', 'Zed'], winners: [], team: '', scores: [] }];
  const group = { plays, games: [], players: [] };
  const sat = (...order) => ({ order, seen: [] });
  const last = (seated, order, now = group) => rules.lastSeats(seated, order, now, now.plays[0].players);
  const seated = rules.withSeated(rules.withSeated(rules.withSeated([], sat('Mira', 'Otis', 'Zed')), sat('Mira', 'Otis')), { order: ['zed', 'Otis', 'Mira'], seen: [['Mira', 'p0', 0]] });
  assert.deepEqual(seated.map(({ order }) => order), [['zed', 'Otis', 'Mira'], ['Mira', 'Otis']]); // Only the last time for the same people.
  assert.deepEqual(rules.readSeated(JSON.stringify(seated)), seated);
  assert.deepEqual(last(seated, ['Otis', 'Zed', 'Mira']), ['Otis', 'Mira', 'Zed']); // Otis stays first, so they still start.
  assert.equal(last(seated, ['Otis', 'Mira', 'Zed']), null); // They sit that way already.
  assert.equal(last(seated, ['Otis', 'Zed', 'Nora']), null);
  assert.deepEqual(last(seated, ['Otis', 'Zed', 'Mirre'], { ...group, plays: [{ ...plays[0], players: ['Mirre', 'Otis', 'Zed'] }] }), ['Otis', 'Mirre', 'Zed']);
  for (const broken of [null, '{', '{}', '[null, {"order": [1]}, {}]']) assert.deepEqual(rules.readSeated(broken), []);
});

test('says how much sand is left, how long ago it ran out, and how long a turn took', () => {
  assert.deepEqual([0, 1, 59000, 59999, 60000, 60999, 61000, 185000].map(spent => rules.sandLeft(spent, 60)), ['1:00', '1:00', '0:01', '0:01', '+0:00', '+0:00', '+0:01', '+2:05']);
  const each = ms => [rules.perTurn({ ms: ms * 3, turns: 3 }), rules.perTurn({ ms: ms * 3, turns: 3 }, true)];
  assert.deepEqual([9440, 9960, 59400, 59600, 65000].map(each), [['9.4s', '9.4 sec'], ['10s', '10 sec'], ['59s', '59 sec'], ['1:00', '1:00 min'], ['1:05', '1:05 min']]);
});
