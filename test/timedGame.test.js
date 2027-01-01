const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/timedGame.ts');

const NOW = Date.parse('2026-02-28T20:00:00Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const at = seconds => NOW + seconds * SECOND;
const order = ['Mira', 'Otis', 'Juno', 'Wren'];
const start = rules.begun('Azul', order, 'Mira', NOW);
const passes = (game, ...moments) => moments.reduce((next, seconds) => rules.passed(next, at(seconds)), game);

/** A game that has ended, with these turns of [who, seconds]. The last one is the last turn. */
function over(...turns) {
  const [who, seconds] = turns.pop();
  return { ...start, who, past: turns.map(([name, time]) => ({ who: name, ms: time * SECOND })), spent: seconds * SECOND, since: undefined, ended: 'running' };
}
const totals = game => rules.totalsFor(game, order).map(total => total && [total.ms / SECOND, total.turns]);

test('a game starts with the player they chose, and goes round the table', () => {
  assert.deepEqual(start, { game: 'Azul', order, out: [], who: 'Mira', past: [], spent: 0, since: NOW });
  assert.equal(rules.spentOn(start, at(12)), 12 * SECOND);

  const second = rules.passed(start, at(12));
  assert.deepEqual(second, { ...start, who: 'Otis', past: [{ who: 'Mira', ms: 12 * SECOND }], since: at(12) });
  assert.equal(rules.spentOn(second, at(20)), 8 * SECOND);
  assert.deepEqual(start.past, []); // Nothing changes in place.

  const round = passes(start, 12, 20, 30, 45);
  assert.equal(round.who, 'Mira');
  assert.deepEqual(round.past.map(({ who, ms }) => [who, ms / SECOND]), [['Mira', 12], ['Otis', 8], ['Juno', 10], ['Wren', 15]]);
  assert.equal(rules.nextOf(rules.begun('Azul', order, 'Wren', NOW)), 'Mira');
});

test('someone who plays alone gets every turn', () => {
  const alone = passes(rules.begun('Azul', ['Mira'], 'Mira', NOW), 10, 30);
  assert.equal(alone.who, 'Mira');
  assert.deepEqual(alone.past.map(({ ms }) => ms / SECOND), [10, 20]);
});

test('anyone can get the turn, and it goes on from where they sit', () => {
  const given = rules.givenTo(start, 'Juno', at(9));
  assert.equal(given.who, 'Juno');
  assert.deepEqual(given.past, [{ who: 'Mira', ms: 9 * SECOND }]);
  assert.equal(rules.nextOf(given), 'Wren');
  assert.equal(rules.givenTo(start, 'Mira', at(9)), start); // It's already theirs.
  assert.equal(rules.givenTo(start, 'Felix', at(9)), start); // Isn't playing.
});

test('the order can change halfway, and the turn and its time stay', () => {
  const playing = passes(start, 12);
  const moved = rules.reordered(playing, ['Otis', 'Wren', 'Mira', 'Juno']);
  assert.deepEqual(moved, { ...playing, order: ['Otis', 'Wren', 'Mira', 'Juno'] });
  assert.equal(rules.spentOn(moved, at(20)), 8 * SECOND);
  assert.equal(rules.nextOf(moved), 'Wren');
  for (const wrong of [['Otis', 'Wren', 'Mira'], ['Otis', 'Wren', 'Mira', 'Felix'], ['Otis', 'Otis', 'Mira', 'Juno'], [...order, 'Felix']]) {
    assert.equal(rules.reordered(playing, wrong), playing, wrong.join());
  }
});

test('a skipped turn is remembered, but doesn’t count', () => {
  const skipped = rules.skipped(start, at(40));
  assert.equal(skipped.who, 'Otis');
  assert.equal(rules.spentOn(skipped, at(40)), 0);
  assert.deepEqual(skipped.past, [{ who: 'Mira', ms: 40 * SECOND, skipped: true }]);
  assert.deepEqual(totals(rules.ended(skipped, at(50))), [null, [10, 1], null, null]);
});

test('someone who is out gets no more turns, until they’re back', () => {
  const without = rules.takenOut(start, 'Otis', at(5));
  assert.deepEqual(without, { ...start, out: ['Otis'] }); // Mira's turn goes on.
  assert.equal(rules.nextOf(without), 'Juno');
  assert.equal(rules.takenOut(without, 'Otis', at(6)), without);
  assert.equal(rules.takenOut(start, 'Felix', at(5)), start);

  assert.deepEqual(rules.broughtBack(without, 'Otis'), start);
  assert.equal(rules.broughtBack(without, 'Juno'), without);

  const given = rules.givenTo(without, 'Otis', at(9)); // Giving them the turn also brings them back.
  assert.deepEqual([given.who, given.out], ['Otis', []]);
  assert.deepEqual(given.past, [{ who: 'Mira', ms: 9 * SECOND, broughtBack: true }]);
});

test('someone who stops in their own turn ends it, and it counts', () => {
  const stopped = rules.takenOut(start, 'Mira', at(7));
  assert.deepEqual([stopped.who, stopped.out], ['Otis', ['Mira']]);
  assert.deepEqual(stopped.past, [{ who: 'Mira', ms: 7 * SECOND }]);

  const last = ['Otis', 'Juno'].reduce((game, name) => rules.takenOut(game, name, at(9)), stopped);
  assert.equal(last.who, 'Wren');
  assert.equal(rules.takenOut(last, 'Wren', at(9)), last); // Somebody has to have the turn.
  assert.equal(rules.passed(last, at(20)).who, 'Wren');
});

test('undo gives the turn back with the time since then', () => {
  assert.equal(rules.undone(start, at(5)), start); // There's nothing to undo.
  const undone = rules.undone(passes(start, 12), at(15));
  assert.deepEqual(undone, { ...start, spent: 15 * SECOND, since: at(15) });
  assert.equal(rules.spentOn(undone, at(20)), 20 * SECOND);
  assert.deepEqual(rules.undone(rules.undone(passes(start, 12, 20), at(22)), at(30)), { ...start, spent: 30 * SECOND, since: at(30) });
  assert.deepEqual(rules.undone(rules.skipped(start, at(12)), at(15)), undone); // It isn't skipped anymore.
});

test('undo also puts back who was out', () => {
  assert.deepEqual(rules.undone(rules.takenOut(start, 'Mira', at(7)), at(8)).out, []);
  const without = rules.takenOut(start, 'Otis', at(5));
  assert.deepEqual(rules.undone(rules.givenTo(without, 'Otis', at(9)), at(10)), { ...without, spent: 10 * SECOND, since: at(10) });
  // Someone who went out in the meantime stays out, unless they get the turn back.
  assert.deepEqual(rules.undone(rules.takenOut(passes(start, 12), 'Wren', at(13)), at(15)).out, ['Wren']);
  const back = rules.undone(rules.takenOut(passes(start, 12), 'Mira', at(13)), at(15));
  assert.deepEqual([back.who, back.out], ['Mira', []]);
});

test('a pause doesn’t count', () => {
  const paused = rules.paused(start, at(10));
  assert.equal(paused.since, undefined);
  assert.equal(rules.spentOn(paused, at(900)), 10 * SECOND);
  assert.equal(rules.paused(paused, at(900)), paused);
  const again = rules.resumed(paused, at(900));
  assert.equal(rules.spentOn(again, at(905)), 15 * SECOND);
  assert.equal(rules.resumed(again, at(950)), again); // A second tap changes nothing.
});

test('a paused game stays paused when the turn changes', () => {
  const paused = rules.paused(start, at(10));
  const next = rules.passed(paused, at(500));
  assert.deepEqual([next.who, next.since, next.spent], ['Otis', undefined, 0]);
  assert.deepEqual(next.past, [{ who: 'Mira', ms: 10 * SECOND }]);
  assert.deepEqual(rules.undone(next, at(900)), paused);
});

test('the game ends, and they can go back to it as it was', () => {
  const playing = passes(start, 12);
  const ended = rules.ended(playing, at(20));
  assert.deepEqual([ended.ended, ended.since, ended.spent], ['running', undefined, 8 * SECOND]);
  assert.equal(rules.ended(ended, at(30)), ended);
  const back = rules.reopened(rules.answered(ended, 1, false), at(100));
  assert.deepEqual(back, { ...playing, spent: 8 * SECOND, since: at(100) }); // Their answer is gone, because the turn goes on.
  assert.equal(rules.reopened(playing, at(100)), playing);

  const paused = rules.paused(playing, at(20));
  assert.equal(rules.ended(paused, at(30)).ended, 'paused');
  assert.deepEqual(rules.reopened(rules.ended(paused, at(30)), at(100)), paused);
});

test('nothing changes after the end until they go back', () => {
  const ended = rules.ended(rules.takenOut(passes(start, 12), 'Wren', at(13)), at(20));
  const taps = {
    passed: rules.passed(ended, at(30)), skipped: rules.skipped(ended, at(30)), undone: rules.undone(ended, at(30)),
    givenTo: rules.givenTo(ended, 'Juno', at(30)), takenOut: rules.takenOut(ended, 'Juno', at(30)), broughtBack: rules.broughtBack(ended, 'Wren'),
    reordered: rules.reordered(ended, [...order].reverse()), resumed: rules.resumed(ended, at(30)), paused: rules.paused(ended, at(30)),
  };
  for (const [tap, after] of Object.entries(taps)) assert.equal(after, ended, tap);
  const playing = passes(start, 12);
  assert.equal(rules.answered(playing, 0, false), playing); // They're only asked at the end.
});

test('the last turn counts, unless it was only a tap', () => {
  const last = seconds => rules.questionsOf(over(['Mira', 20], ['Otis', 30], ['Juno', seconds]));
  assert.deepEqual(last(3), [{ at: 2, who: 'Juno', ms: 3 * SECOND, why: 'last', counts: true }]);
  assert.equal(last(2.999)[0].counts, false);
  const slip = over(['Mira', 20], ['Otis', 30], ['Juno', 1]);
  assert.deepEqual(totals(slip), [[20, 1], [30, 1], null, null]);
  assert.deepEqual(totals(rules.answered(slip, 2, true)), [[20, 1], [30, 1], [1, 1], null]);
  assert.deepEqual(totals(rules.answered(over(['Mira', 20], ['Otis', 30]), 1, false)), [[20, 1], null, null, null]);
});

test('a forgotten turn is over 5 minutes and over 4 times the middle one', () => {
  const forgotten = (...turns) => rules.questionsOf(over(...turns, ['Wren', 60])).filter(({ why }) => why === 'forgotten').map(({ at: place }) => place);
  assert.deepEqual(forgotten(['Mira', 60], ['Otis', 301], ['Juno', 60]), [1]);
  assert.deepEqual(forgotten(['Mira', 60], ['Otis', 300], ['Juno', 60]), []);
  assert.deepEqual(forgotten(['Mira', 100], ['Otis', 400], ['Juno', 100], ['Juno', 100]), []); // Exactly 4 times.
  assert.deepEqual(forgotten(['Mira', 100], ['Otis', 401], ['Juno', 100], ['Juno', 100]), [1]);
  assert.deepEqual(forgotten(['Mira', 600], ['Otis', 700], ['Juno', 800]), []); // They all think for long.
  assert.deepEqual(forgotten(['Mira', 301]), [0]); // Two turns are too few to compare.
  assert.deepEqual(forgotten(['Mira', 299]), []);
  assert.deepEqual(rules.questionsOf(over(['Mira', 400], ['Otis', 500])).map(({ why }) => why), ['forgotten', 'forgotten']);
  assert.deepEqual(rules.questionsOf(over(['Mira', 400])).map(({ why }) => why), ['forgotten']);
  assert.deepEqual(forgotten(['Mira', 60], ['Otis', 400], ['Juno', 400]), [1, 2]); // Of an even number, the shorter middle one.

  // A last turn that was only a tap says nothing about it either.
  const beforeTap = (...turns) => rules.questionsOf(over(...turns, ['Wren', 1])).map(({ at: place, why }) => [place, why]);
  assert.deepEqual(beforeTap(['Mira', 400], ['Otis', 500]), [[0, 'forgotten'], [1, 'forgotten'], [2, 'last']]); // Still too few to compare.
  assert.deepEqual(beforeTap(['Mira', 100], ['Otis', 450], ['Juno', 450]), [[3, 'last']]); // The middle one is 450.
  assert.deepEqual(rules.questionsOf(over(['Mira', 100], ['Otis', 450], ['Juno', 450], ['Wren', 3])).map(({ why }) => why), ['forgotten', 'forgotten', 'last']);

  // Skipped turns say nothing about how long a turn takes.
  const game = over(['Mira', 400], ['Otis', 1], ['Otis', 1], ['Otis', 1], ['Juno', 400], ['Wren', 400]);
  game.past = game.past.map(turn => (turn.who === 'Otis' ? { ...turn, skipped: true } : turn));
  assert.deepEqual(rules.questionsOf(game).map(({ why }) => why), ['skipped', 'skipped', 'skipped', 'last']);
});

test('forgotten and skipped turns only count if they say so', () => {
  const game = over(['Mira', 20], ['Otis', 1200], ['Juno', 30], ['Wren', 40], ['Mira', 25]);
  game.past[3].skipped = true;
  assert.deepEqual(rules.questionsOf(game).map(({ at: place, who, why, counts }) => [place, who, why, counts]), [
    [1, 'Otis', 'forgotten', false], [3, 'Wren', 'skipped', false], [4, 'Mira', 'last', true],
  ]);
  assert.deepEqual(totals(game), [[45, 2], null, [30, 1], null]);
  const all = rules.answered(rules.answered(game, 1, true), 3, true);
  assert.deepEqual(rules.questionsOf(all).map(({ counts }) => counts), [true, true, true]);
  assert.deepEqual(totals(all), [[45, 2], [1200, 1], [30, 1], [40, 1]]);
  assert.deepEqual(totals(rules.answered(all, 1, false)), [[45, 2], null, [30, 1], [40, 1]]); // They changed their mind.

  // A skipped turn stays a skipped one, however long it took.
  const long = over(['Mira', 20], ['Otis', 1200], ['Juno', 30], ['Wren', 40]);
  long.past[1].skipped = true;
  assert.deepEqual(rules.questionsOf(long).map(({ who, why }) => [who, why]), [['Otis', 'skipped'], ['Wren', 'last']]);

  // The same when the last turn is the forgotten one.
  assert.deepEqual(totals(over(['Mira', 20], ['Otis', 30], ['Juno', 1200])), [[20, 1], [30, 1], null, null]);
});

test('the totals follow the players of the logged game', () => {
  const game = over(['Mira', 20], ['Otis', 30], ['Mira', 25], ['Juno', 10]);
  assert.deepEqual(rules.totalsFor(game, ['Felix', 'juno', 'Mira']), [null, { ms: 10 * SECOND, turns: 1 }, { ms: 45 * SECOND, turns: 2 }]);
  assert.deepEqual(rules.totalsFor(game, ['Felix']), [null]);
  // Going out takes nothing away.
  assert.deepEqual(totals({ ...game, out: ['Otis'] }), [[45, 2], [30, 1], [10, 1], null]);
});

test('the totals never go over what the server takes', () => {
  const many = Array.from({ length: 1001 }, () => ['Mira', 10]);
  assert.deepEqual(totals(over(...many, ['Otis', 10])), [[10000, 1000], [10, 1], null, null]);
  const hours = Array.from({ length: 4 }, () => ['Mira', 7 * 3600]);
  assert.deepEqual(totals(over(...hours, ['Mira', 10])), [[21 * 3600, 3], null, null, null]);
  const whole = Array.from({ length: 4 }, () => ['Mira', 6 * 3600]);
  assert.deepEqual(totals(over(...whole, ['Otis', 10])), [[24 * 3600, 4], [10, 1], null, null]);
});

test('one turn is never longer than a day', () => {
  assert.equal(rules.spentOn(start, NOW + 3 * DAY), DAY);
  const long = rules.passed(start, NOW + 3 * DAY);
  assert.equal(long.past[0].ms, DAY);
  assert.equal(rules.undone(long, NOW + 3 * DAY + HOUR).spent, DAY);
});

test('a clock that was put back never takes time off', () => {
  const paused = rules.resumed(rules.paused(start, at(10)), at(60));
  assert.equal(rules.spentOn(paused, NOW - HOUR), 10 * SECOND);
  const put = rules.sensible(paused, NOW - HOUR);
  assert.deepEqual(put, { ...paused, since: NOW - HOUR });
  assert.equal(rules.spentOn(put, NOW - HOUR + 5 * SECOND), 15 * SECOND); // It goes on straight away.
  assert.equal(rules.sensible(paused, at(60)), paused);
  assert.deepEqual(rules.readTimedGame(JSON.stringify(paused), NOW - HOUR), put);
});

test('a phone gets back the game it saved', () => {
  const read = game => rules.readTimedGame(JSON.stringify(game), at(2000));
  const without = rules.takenOut(rules.skipped(start, at(5)), 'Wren', at(6));
  const ended = rules.ended(rules.givenTo(without, 'Wren', at(20)), at(30));
  for (const game of [start, without, rules.paused(without, at(9)), ended, rules.answered(rules.answered(ended, 0, true), 2, false), rules.ended(rules.paused(start, at(5)), at(9))]) {
    assert.deepEqual(read(game), game);
  }
  const quick = rules.passed(start, NOW); // Twice within the same millisecond.
  assert.deepEqual(read(quick), quick);
  const full = rules.begun('Azul', Array.from({ length: 20 }, (_, more) => `Guest ${more}`), 'Guest 0', NOW); // As many as a game can have.
  assert.deepEqual(read(full), full);
  // Nobody touched it since yesterday. The turns before that are still there.
  const old = rules.readTimedGame(JSON.stringify(passes(start, 12, 20, 30)), NOW + 2 * DAY);
  assert.deepEqual(totals(rules.ended(old, NOW + 2 * DAY)), [[12, 1], [8, 1], [10, 1], null]);
});

test('a phone that saved something else has no game', () => {
  for (const saved of [null, '', 'lots', 'null', '7', '[]', '{}', '{"game":']) assert.equal(rules.readTimedGame(saved, NOW), null, saved);
  for (const wrong of [
    { game: '' }, { game: ' ' }, { game: 7 }, { order: [] }, { order: 'Mira' }, { order: ['Mira', 7] }, { order: ['Mira', ''] }, { order: ['Mira', 'mira'] },
    { order: ['Mira', ...Array.from({ length: 20 }, (_, more) => `Guest ${more}`)] }, { who: 'Felix' }, { who: null },
  ]) {
    assert.equal(rules.readTimedGame(JSON.stringify({ ...start, ...wrong }), NOW), null, JSON.stringify(wrong));
  }
});

test('one broken part doesn’t lose the rest of the game', () => {
  const game = passes(start, 12, 20);
  const read = more => rules.readTimedGame(JSON.stringify({ ...game, ...more }), at(30));
  assert.deepEqual(rules.readTimedGame('{"game":"Azul","order":["Mira","Otis"],"who":"Otis"}', NOW), { game: 'Azul', order: ['Mira', 'Otis'], out: [], who: 'Otis', past: [], spent: 0 });
  for (const bad of [null, 7, {}, { who: 'Felix', ms: 5 }, { who: 'Mira' }, { who: 'Mira', ms: -1 }, { who: 'Mira', ms: 1.5 }, { who: 'Mira', ms: '5' }, { who: 'Mira', ms: DAY + 1 }]) {
    assert.deepEqual(read({ past: [...game.past, bad] }), game, JSON.stringify(bad));
  }
  assert.deepEqual(read({ past: [{ who: 'Mira', ms: DAY, skipped: 'yes', broughtBack: 1, counts: 'no', more: 1 }] }).past, [{ who: 'Mira', ms: DAY }]);
  assert.deepEqual(read({ past: 'none' }).past, []);
  assert.deepEqual(read({ out: ['Wren', 'Felix', 'Juno', 'Wren'] }).out, ['Wren']); // It's Juno's turn, so Juno is in.
  assert.deepEqual(read({ out: 'Wren' }).out, []);
  for (const spent of [-5, 1.5, '9', null, DAY + 1]) assert.equal(read({ spent }).spent, 0);
  for (const since of ['now', -1, 1.5, null]) assert.equal('since' in read({ since }), false); // Then it's paused.
  assert.deepEqual(read({ ended: 'maybe', counts: false }), game);
  const { since, ...rest } = game;
  assert.deepEqual(read({ ended: 'running', counts: 'no' }), { ...rest, ended: 'running' }); // It can't be over and running.
});

test('a whole game comes out right', () => {
  const taps = [
    [45, rules.passed], [80, rules.skipped], [140, rules.passed], [170, rules.passed], [175, rules.undone], [200, rules.passed],
    [230, rules.paused], [530, rules.resumed], [560, (game, now) => rules.givenTo(game, 'Juno', now)], [600, (game, now) => rules.takenOut(game, 'Juno', now)],
    [650, rules.passed], [690, rules.passed], [1890, rules.passed], [1891, rules.ended],
  ];
  const game = taps.reduce((next, [seconds, tap]) => tap(next, at(seconds)), start);
  assert.deepEqual(rules.questionsOf(game).map(({ who, why, counts }) => [who, why, counts]), [
    ['Otis', 'skipped', false], ['Otis', 'forgotten', false], ['Wren', 'last', false],
  ]);
  assert.deepEqual(totals(game), [[145, 3], null, [100, 2], [110, 2]]);
});

test('asks about the last turn and forgotten ones, but not about a last tap or a skipped turn', () => {
  const asks = last => {
    let game = rules.begun('Azul', ['Sam', 'Kim'], 'Sam', 0);
    let now = 0;
    for (const seconds of [20, 30, 900, 25]) game = rules.passed(game, now += seconds * 1000);
    game = rules.skipped(game, now += 4000);
    return rules.doubtsOf(rules.ended(game, now + last)).map(({ at, why, counts }) => [at, why, counts]);
  };
  assert.deepEqual(asks(8000), [[2, 'forgotten', false], [5, 'last', true]]);
  assert.deepEqual(asks(2000), [[2, 'forgotten', false]]);
});

const { newBank, remaining, tapBank, toggleAll } = require('../src/bank.ts');

test('a bank lasts across turns and Pause all only resumes the clocks it stopped', () => {
  const ready = [10, 2, 5, 10].map(newBank);
  assert.equal(tapBank(ready, 0, NOW), ready);
  const running = toggleAll(ready, NOW);
  const onePaused = tapBank(running, 0, at(135));
  assert.equal(remaining(onePaused[0], at(160)), 465000);
  assert.equal(remaining(onePaused[1], at(160)), 0);
  assert.equal(tapBank(onePaused, 1, at(160)), onePaused);
  const held = toggleAll(onePaused, at(160));
  assert.equal(tapBank(held, 2, at(165)), held);
  const again = toggleAll(held, at(170));
  assert.deepEqual(again.map(b => remaining(b, at(175))), [465000, 0, 135000, 435000]);
  const banks = tapBank(again, 0, at(175));
  const game = rules.ended({ ...start, since: undefined, banks }, at(180));
  assert.deepEqual(totals(game), [[140, 2], [120, 1], [170, 1], [170, 1]]);
  assert.deepEqual(rules.questionsOf(game), []);
  const loaded = rules.readTimedGame(JSON.stringify(game), at(230));
  const back = rules.reopened(loaded, at(240));
  assert.deepEqual(totals(rules.ended(back, at(250))), [[150, 2], [120, 1], [180, 1], [180, 1]]);
});

test('all 20 banks survive reloading, and an invalid bank cannot become a classic timer', () => {
  const names = Array.from({ length: 20 }, (_, i) => 'Player ' + i);
  const banks = toggleAll(names.map(() => newBank(1)), NOW);
  const game = { ...rules.begun('Uno', names, names[0], NOW), since: undefined, banks: tapBank(banks, 19, at(12)) };
  const back = rules.readTimedGame(JSON.stringify(game), at(40));
  assert.equal(rules.reordered(back, names.toReversed()), back);
  assert.equal(remaining(back.banks[19], at(70)), 48000);
  assert.equal(remaining(back.banks[0], at(70)), 0);
  const held = rules.ended({ ...back, banks: toggleAll(back.banks, at(40)) }, at(42));
  assert.equal(rules.reopened(held, at(50)).banks[0].since, undefined);
  assert.equal(rules.readTimedGame(JSON.stringify({ ...game, banks: [] }), NOW), null);
});
