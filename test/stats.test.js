const { test } = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../src/stats.ts');

// A game with the first `winners` players winning.
const play = (game, players, winners = 1, more = {}) => (
  { id: game, game, date: '2026-02-28', players, winners: players.slice(0, winners), team: '', scores: [], places: [], ...more }
);

test('inventory only shows owned games and keeps their play counts', () => {
  const group = {
    plays: [play('Azul', ['Sam']), play('Catan', ['Lee'])],
    games: [{ name: 'root', listed: 'Root' }, { name: 'chess', listed: 'Chess' }],
    owners: [{ game: 'catan', name: 'Lee' }, { game: 'root', name: 'Sam' }],
  };
  const inventory = () => stats.inventoryGames(group).map(({ name, plays }) => [name, plays]);
  assert.deepEqual(inventory(), [['Catan', 1], ['Root', 0]]);
  assert.deepEqual(stats.gamesOf(group).map(({ name }) => name), ['Azul', 'Catan', 'Chess', 'Root']);

  group.owners.push({ game: 'azul', name: 'Sam' }, { game: 'azul', name: 'Lee' }, { game: 'chess', name: 'Lee' });
  assert.deepEqual(inventory(), [['Azul', 1], ['Catan', 1], ['Chess', 0], ['Root', 0]]);
});

test('a day falls in one season, whatever its length', () => {
  assert.deepEqual(stats.seasonOf('2026-12-31', 3), { start: '2026-10-01', end: '2026-12-31', name: 'Oct–Dec 2026' });
  assert.deepEqual(stats.seasonOf('2027-01-01', 3), { start: '2027-01-01', end: '2027-03-31', name: 'Jan–Mar 2027' });
  assert.deepEqual(stats.seasonOf('2026-06-30', 6), { start: '2026-01-01', end: '2026-06-30', name: 'Jan–Jun 2026' });
  assert.deepEqual(stats.seasonOf('2026-07-01', 6), { start: '2026-07-01', end: '2026-12-31', name: 'Jul–Dec 2026' });
  assert.deepEqual(stats.seasonOf('2028-02-29', 12), { start: '2028-01-01', end: '2028-12-31', name: '2028' });
});

test('earlier seasons are the ones with games, latest first, without this one or later ones', () => {
  const plays = ['2026-02-01', '2026-12-28', '2026-08-01', '2025-03-31', '2026-09-30', '2027-05-01'].map(date => play('Azul', ['Sam', 'Kim'], 1, { date }));
  assert.deepEqual(stats.pastSeasons(plays, 3, '2026-12-28').map(({ name }) => name), ['Jul–Sep 2026', 'Jan–Mar 2026', 'Jan–Mar 2025']);
  assert.deepEqual(stats.pastSeasons(plays, 12, '2026-12-31').map(({ name }) => name), ['2025']);
  assert.deepEqual(stats.pastSeasons(plays, 12, '2027-01-01').map(({ name }) => name), ['2026', '2025']);
  assert.deepEqual(stats.pastSeasons([], 3, '2026-12-28'), []);
});

test('the most wins in a finished season takes its trophy, and it follows the games', () => {
  const on = (date, winner, more) => play('Azul', [winner, ...['Sam', 'Kim', 'Lee'].filter(name => name !== winner)], 1, { date, ...more });
  const spring = [on('2026-04-01', 'Sam'), on('2026-05-01', 'Sam'), on('2026-05-02', 'Kim'), on('2026-06-01', 'Lee'), on('2026-06-30', 'Kim')];
  const won = (plays, today = '2026-07-01', months = 3) => stats.seasonChampions(plays, months, today).map(({ name, champions, wins }) => [name, champions.sort(), wins]);
  assert.deepEqual(won(spring), [['Apr–Jun 2026', ['Kim', 'Sam'], 2]]); // A tie shares it.
  assert.deepEqual(won(spring, '2026-06-30'), []); // It isn't over yet.
  assert.deepEqual(won([...spring, on('2026-05-05', 'Sam')]), [['Apr–Jun 2026', ['Sam'], 3]]); // Added later.
  assert.deepEqual(won([...spring.slice(1), on('2026-04-01', 'Kim')]), [['Apr–Jun 2026', ['Kim'], 3]]); // Changed later.
  assert.deepEqual(won(spring.slice(1)), []); // Too few games.
  assert.deepEqual(won(spring.map(entry => ({ ...entry, winners: [] }))), []); // Nobody won anything.
  const summer = ['07', '08', '08', '09', '09'].map(month => on(`2026-${month}-10`, 'Lee'));
  assert.deepEqual(won([...spring, ...summer], '2026-10-01').map(([name]) => name), ['Jul–Sep 2026', 'Apr–Jun 2026']);
  assert.deepEqual(won([...spring, ...summer], '2027-01-01', 12), [['2026', ['Lee'], 6]]);
});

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

test('a picked game keeps its place when a friend renames it', () => {
  const before = { plays: [play('Azul', ['Sam', 'Kim'], 1, { id: 'one' })], games: [{ name: 'root', tags: [], listed: 'Root' }] };
  const known = stats.gamesOnList(before);
  assert.deepEqual(known, [['Azul', 'one'], ['Root', '']]);
  const after = { plays: [play('Azul Duel', ['Sam', 'Kim'], 1, { id: 'one' })], games: [{ name: 'root', tags: [], listed: 'Root' }] };
  assert.deepEqual(stats.currentNames(after, ['azul', 'Root', 'Chess'], known), ['Azul Duel', 'Root', 'Chess']); // Chess was typed.
  assert.deepEqual(stats.currentNames(after, ['Azul', 'Azul Duel'], known), ['Azul Duel']);
  assert.deepEqual(stats.currentNames({ plays: [], games: [] }, ['Azul', 'Root', 'Chess'], known), ['Chess']); // Taken off the list.
  assert.deepEqual(stats.currentNames(after, ['Azul'], null), ['Azul']); // Saved before this was kept.
});

test('games nobody has played yet come last, and count once they are', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim'])],
    games: [{ name: 'azul', tags: [], listed: 'AZUL' }, { name: 'root', tags: ['War'], listed: 'Root' }, { name: 'chess', tags: ['Duel'] }, { name: 'ark nova', tags: [], listed: 'Ark Nova' }],
  };
  assert.deepEqual(stats.gamesOf(group).map(({ name, plays }) => [name, plays]), [['Azul', 1], ['Ark Nova', 0], ['Root', 0]]); // Chess only has a tag.
  group.owners = [{ game: 'root', name: 'Sam' }];
  assert.deepEqual(stats.matchingGames(group, 'roto'), ['Root']);
  assert.deepEqual(stats.tagsInUse(group), []); // There's nothing to see for that type yet.
  assert.deepEqual(stats.tagsInUse(group, stats.gamesOf(group)), ['War']);
});

test('owners are shown under the names people use now, players or not', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim'])], games: [],
    owners: [{ game: 'azul', name: 'SAM' }, { game: 'azul', name: 'Lee' }, { game: 'root', name: 'Kim' }],
  };
  assert.deepEqual(stats.ownersOf(group, 'Azul'), ['Lee', 'Sam']);
  assert.deepEqual(stats.ownersOf(group, 'Catan'), []);
  assert.deepEqual(stats.ownersOf({ ...group, owners: undefined }, 'Azul'), []);
});

test('a misspelled name is told apart from another game', () => {
  for (const [a, b] of [['Wingspam', 'Wingspan'], ['Azull', 'Azul'], ['ticket-to-ride', 'Ticket to Ride']]) assert.ok(stats.alike(a, b), a);
  for (const [a, b] of [['Azul', 'Catan'], ['Go', 'Uno'], ['Catan', 'Catan Junior']]) assert.ok(!stats.alike(a, b), a);
});

test('match suggestions use inventory before limiting results and follow owner changes', () => {
  const group = {
    plays: ['Root', ...Array.from({ length: 7 }, (_, i) => 'Root ' + i)].map(game => play(game, ['Sam'])),
    games: [{ name: 'root riverfolk', listed: 'Root Riverfolk' }],
    owners: [{ game: 'root riverfolk', name: 'Lee' }, { game: 'root', name: 'Sam' }],
  };
  assert.deepEqual(stats.recentGames(group), ['Root', 'Root Riverfolk']);
  assert.deepEqual(stats.matchingGames(group, 'roo'), ['Root', 'Root Riverfolk']);
  group.owners.pop();
  assert.deepEqual(stats.recentGames(group), ['Root Riverfolk']);
  assert.deepEqual(stats.matchingGames(group, 'roo'), ['Root Riverfolk']);
  assert.equal(stats.gamesOf(group).length, 9);
});

test('past games are suggested from part of a name, and through typos', () => {
  const plays = ['Ticket to Ride', 'Wingspan', 'The Crew', 'Orléans', 'Go', 'Azul', 'Catan', '7 Wonders'].map(game => play(game, ['Sam']));
  const owners = [...plays.map(({ game }) => game), 'Go Fish', 'Argo'].map(game => ({ game: game.toLowerCase(), name: 'Sam' }));
  const suggest = typed => stats.matchingGames({ plays, games: [], owners }, typed);
  assert.deepEqual(suggest('tick'), ['Ticket to Ride']);
  assert.deepEqual(suggest('ticket-to-ride'), ['Ticket to Ride']);
  assert.deepEqual(suggest('crew'), ['The Crew']);
  assert.deepEqual(suggest('orleans'), ['Orléans']);
  assert.deepEqual(suggest('Wignspan'), ['Wingspan']);
  assert.deepEqual(suggest('Wingspn'), ['Wingspan']);
  assert.deepEqual(suggest('wongs'), ['Wingspan']); // Still typing.
  assert.deepEqual(suggest('Root'), []);
  assert.deepEqual(suggest('G'), ['Go']);
  assert.deepEqual(suggest('  !'), []);
  assert.notEqual(stats.plain('ガス'), stats.plain('カス')); // Two different words.
  assert.notEqual(stats.plain('Uno+'), stats.plain('Uno'));
  assert.notEqual(stats.plain('♟️'), stats.plain('♠️'));
  assert.deepEqual(stats.matchingGames({ plays: [...plays, play('Go Fish', ['Sam']), play('Go Fish', ['Sam']), play('Argo', ['Sam'])], games: [], owners }, 'go'), ['Go Fish', 'Go', 'Argo']);
});

test('streaks follow the order games were played, and same-day games the order they were logged', () => {
  const plays = [
    play('Azul', ['Sam', 'Kim'], 1, { date: '2026-03-02' }),
    play('Azul', ['Kim', 'Sam'], 1, { date: '2026-03-02' }),
    play('Azul', ['Sam', 'Kim'], 2, { date: '2026-03-02' }),
    play('Azul', ['Sam', 'Kim'], 1, { date: '2026-03-01' }), // Logged late.
    play('Azul', ['Kim', 'Lee'], 1, { date: '2026-03-03' }), // Sam sat this one out.
  ];
  assert.deepEqual(stats.streaksOf(plays, 'sam'), { current: 1, best: 2 });
  assert.deepEqual(stats.streaksOf(plays, 'Kim'), { current: 3, best: 3 });
  assert.deepEqual(stats.streaksOf(plays, 'Lee'), { current: 0, best: 0 });
});

test('wins are counted for every type a game has', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim']), play('Azul', ['Kim', 'Sam']), play('Codenames', ['Sam', 'Kim'], 2), play('Chess', ['Sam', 'Kim']), play('Codenames', ['Kim', 'Lee'])],
    games: [{ name: 'azul', tags: ['Tiles', 'Strategy'] }, { name: 'codenames', tags: ['Party'] }],
  };
  assert.deepEqual(stats.winsByTag(group, 'sam'), [{ tag: 'Strategy', plays: 2, wins: 1 }, { tag: 'Tiles', plays: 2, wins: 1 }, { tag: 'Party', plays: 1, wins: 1 }]);
  assert.deepEqual(stats.winsByTag(group, 'Alexandria'), []);
});

test('someone with more points than a winner is noticed', () => {
  const players = ['Sam', 'Kim', 'Lee'];
  assert.deepEqual(stats.outscored(players, ['kim'], [10, 30, 20]), []);
  assert.deepEqual(stats.outscored(players, ['Sam'], [10, 30, 20]), ['Kim']);
  assert.deepEqual(stats.outscored(players, ['Sam'], [10, 30, 30]), ['Kim', 'Lee']);
  assert.deepEqual(stats.outscored(players, ['Kim', 'Lee'], [10, 30, 20]), ['Kim']); // A tie needs equal scores.
  assert.deepEqual(stats.outscored(players, ['Kim'], [30, 30, 20]), []); // Kim won the tiebreaker.
  assert.deepEqual(stats.outscored(players, ['Sam'], [-5, 0, null]), ['Kim']);
  assert.deepEqual(stats.outscored(players, ['Sam'], [null, 30, 20]), []);
  assert.deepEqual(stats.outscored(players, ['Sam'], [null, null, null]), []);
  assert.deepEqual(stats.outscored(players, [], [10, 30, 20]), []);
});

test('in a game like golf, fewer points beat a winner', () => {
  const players = ['Sam', 'Kim', 'Lee'];
  assert.deepEqual(stats.outscored(players, ['Sam'], [10, 30, 20], true), []);
  assert.deepEqual(stats.outscored(players, ['Kim'], [10, 30, 20], true), ['Sam']);
  assert.deepEqual(stats.outscored(players, ['Sam'], [10, 10, 20], true), []); // Sam won the tiebreaker.
  assert.deepEqual(stats.outscored(players, ['Sam'], [-5, 0, null], true), []);
  const group = { games: [{ name: 'golf', tags: [], lowestWins: true }, { name: 'azul', tags: [] }] };
  assert.deepEqual(['Golf', 'Azul', 'Chess'].map(game => stats.lowestWins(group, game)), [true, false, false]);
});

test('places are told as 1st, 2nd, 3rd', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 20, 21, 22, 111].map(stats.ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '20th', '21st', '22nd', '111th']);
});

test('the average place leaves out games without an order', () => {
  const plays = [play('Azul', ['Sam', 'Kim', 'Lee'], 1, { places: [1, 2, 3] }), play('Azul', ['Kim', 'Sam', 'Lee'], 1, { places: [1, 2, 3] }), play('Azul', ['Sam', 'Kim'])];
  assert.deepEqual(stats.averagePlace(plays, 'kim'), { plays: 2, average: 1.5 });
  assert.equal(stats.averagePlace(plays, 'Alexandria').plays, 0);
});

test('results in a game run from oldest to newest', () => {
  const plays = [
    play('Azul', ['Sam', 'Kim'], 1, { date: '2026-03-02', places: [1, 2] }),
    play('azul', ['Kim', 'Sam', 'Lee'], 1, { date: '2026-03-01', scores: [9, 0, null] }),
    play('Azul', ['Sam', 'Kim'], 1, { date: '2026-03-02', places: [1, 2], scores: [4, 7] }),
    play('Azul', ['Sam', 'Kim']), // Nothing to draw.
    play('Chess', ['Sam', 'Kim'], 1, { places: [1, 2] }),
    play('Azul', ['Kim', 'Lee'], 1, { places: [1, 2] }),
  ];
  assert.deepEqual(stats.resultsIn(plays, 'Sam', 'Azul'), [
    { date: '2026-03-01', place: null, score: 0, players: 3 },
    { date: '2026-03-02', place: 1, score: null, players: 2 },
    { date: '2026-03-02', place: 1, score: 4, players: 2 },
  ]);
});

// A game with everyone's turns: `{ Sam: [seconds per turn, turns] }`, or null for someone without a time.
const timed = (game, turns, more) => play(game, Object.keys(turns), 1, { times: Object.values(turns).map(time => time && { ms: time[0] * time[1] * 1000, turns: time[1] }), ...more });
const ranking = (plays, game = 'Azul') => stats.turnRanking(plays, game).map(({ name, place, seconds }) => [name, place, seconds]);

test('an average turn is all of someone’s time in a game divided by all of their turns', () => {
  const plays = [
    timed('Azul', { Sam: [30, 10], Kim: [20, 4] }),
    timed('azul', { KIM: [40, 4], sam: [50, 30] }), // Another order, and other capitals.
    timed('Chess', { Sam: [500, 40] }), // Only the same game counts.
    timed('Azul', { Sam: null, Lee: null }),
    play('Azul', ['Sam', 'Kim', 'Alex'], 1, { times: [] }),
    play('Azul', ['Sam', 'Kim', 'Alex']), // From an older server.
  ];
  assert.deepEqual(stats.turnAverageOf(plays, 'SAM', 'AZUL'), { name: 'Sam', turns: 40, seconds: 45, toGo: 0 }); // Not 40 seconds.
  assert.deepEqual(stats.turnAverageOf(plays, 'Kim', 'Azul'), { name: 'Kim', turns: 8, seconds: 30, toGo: 2 });
  assert.equal(stats.turnAverageOf(plays, 'Sam', 'Chess').seconds, 500);
  for (const [name, game] of [['Lee', 'Azul'], ['Alex', 'Azul'], ['Nobody', 'Azul'], ['Kim', 'Chess'], ['Sam', 'Root']]) assert.equal(stats.turnAverageOf(plays, name, game), null);
});

test('a rank in a game needs 10 timed turns, and until then it says how many are to go', () => {
  const plays = [timed('Azul', { Sam: [30, 9], Kim: [20, 10], Lee: [5, 1], Alex: [40, 11], Jo: [60, 9], Max: null })];
  assert.deepEqual(stats.turnRanking(plays, 'Azul').map(({ name, place, toGo }) => [name, place, toGo]), [
    ['Kim', 1, 0], ['Alex', 2, 0], ['Jo', null, 1], ['Sam', null, 1], ['Lee', null, 9], // Max was never timed.
  ]);
  const [first] = stats.turnRanking([...plays, timed('Azul', { Lee: [5, 9] })], 'Azul');
  assert.deepEqual(first, { name: 'Lee', turns: 10, seconds: 5, toGo: 0, place: 1 }); // Turns from several games add up.
  assert.deepEqual(stats.turnRanking(plays, 'Chess'), []);
  assert.deepEqual(stats.turnRanking([], 'Azul'), []);
});

test('the same average in whole seconds is a tie, and the next place is skipped', () => {
  const plays = [timed('Azul', { Sam: [30.4, 10], Kim: [29.6, 20], Lee: [31, 10], Alex: [12, 10], Jo: [30, 3] })];
  assert.deepEqual(ranking(plays), [['Alex', 1, 12], ['Kim', 2, 30], ['Sam', 2, 30], ['Lee', 4, 31], ['Jo', null, 30]]);
});

test('the ranking follows the filters of the race', () => {
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) }; // The filters bring along a file that measures words.
  const { EVERYTHING, playsInView } = require('../src/filters.ts');
  delete globalThis.document;
  const group = {
    plays: [
      timed('Azul', { Sam: [10, 10], Kim: [20, 10] }, { date: '2026-01-10' }),
      timed('Azul', { Sam: [50, 10], Kim: [20, 10] }, { date: '2026-02-10' }),
      timed('Chess', { Sam: [90, 10] }, { date: '2026-02-10' }),
    ],
    games: [{ name: 'azul', tags: ['Tiles'] }],
  };
  const inView = chosen => ranking(playsInView(group, { ...EVERYTHING, ...chosen }));
  assert.deepEqual(inView({}), [['Kim', 1, 20], ['Sam', 2, 30]]);
  assert.deepEqual(inView({ period: 'custom', to: '2026-01-31' }), [['Sam', 1, 10], ['Kim', 2, 20]]);
  assert.deepEqual(inView({ period: 'custom', from: '2026-02-01' }), [['Kim', 1, 20], ['Sam', 2, 50]]);
  assert.deepEqual(inView({ tag: 'Tiles' }), inView({}));
  assert.deepEqual(inView({ game: 'Chess' }), []);
});

test('turn times follow a renamed player and a renamed game', () => {
  const plays = [timed('Azul', { Sam: [30, 6], Kim: [20, 10] }), timed('Azul', { Samuel: [50, 6] })];
  assert.deepEqual(ranking(plays), [['Kim', 1, 20], ['Sam', null, 30], ['Samuel', null, 50]]);
  // As the server sends them after Sam and Samuel became one person, and Azul got another name.
  const renamed = plays.map(entry => ({ ...entry, game: 'Azul 2', players: entry.players.map(name => (name === 'Sam' ? 'Samuel' : name)) }));
  assert.deepEqual(ranking(renamed, 'azul 2'), [['Kim', 1, 20], ['Samuel', 2, 40]]);
  assert.deepEqual(ranking(renamed), []);
});

test('a player’s average turns are told for each game they were timed in', () => {
  const plays = [
    timed('Azul', { Sam: [30, 10], Kim: [30, 12], Lee: [65, 10], Alex: [20, 9] }),
    timed('Uno', { Sam: [5, 10], Kim: [4, 7] }),
    timed('uno', { Sam: [5, 1] }), timed('Uno', { Lee: null, Kim: null }), // Uno is played most, so it comes first.
    play('Chess', ['Sam', 'Kim']), play('Chess', ['Sam', 'Kim'], 1, { times: [] }),
  ];
  assert.deepEqual(stats.timedGames(plays), ['Uno', 'Azul']);
  assert.deepEqual(stats.timedGames(plays.slice(-2)), []);
  const told = name => stats.turnsOf(plays, name).map(({ game, turns, seconds, rank }) => `${game}: ${stats.perTurn(seconds)}, ${turns}. ${rank}`);
  assert.deepEqual(told('sam'), ['Uno: 5 seconds a turn, 11. The first with a rank', 'Azul: 30 seconds a turn, 10. Tied for 1st of 3']);
  assert.deepEqual(told('Kim'), ['Uno: 4 seconds a turn, 7. 3 more turns for a rank', 'Azul: 30 seconds a turn, 12. Tied for 1st of 3']);
  assert.deepEqual(told('Lee'), ['Azul: 1 minute 5 seconds a turn, 10. 3rd of 3']);
  assert.deepEqual(told('Alex'), ['Azul: 20 seconds a turn, 9. 1 more turn for a rank']);
  assert.deepEqual(told('Nobody'), []);
  assert.deepEqual([0, 1, 60, 121, 7200].map(stats.perTurn), ['less than a second a turn', '1 second a turn', '1 minute a turn', '2 minutes 1 second a turn', '120 minutes a turn']);
});

test('head-to-head counts games one of them won, or who finished higher', () => {
  const plays = [
    play('Azul', ['Sam', 'Kim', 'Lee'], 1, { places: [1, 2, 3] }),
    play('Azul', ['Sam', 'Kim', 'Lee'], 1, { places: [1, 3, 2], date: '2026-03-05' }),
    play('Codenames', ['Sam', 'Kim', 'Lee'], 2),
    play('Pandemic', ['Sam', 'Kim'], 2, { team: 'won' }),
    play('Chess', ['Kim', 'Sam'], 1),
  ];
  const { together, wins, last } = stats.headToHead(plays, 'sam', 'Kim');
  assert.deepEqual([together, wins, last.date], [5, [2, 1], '2026-03-05']);
  assert.deepEqual(stats.headToHead(plays, 'Kim', 'Lee').wins, [1, 0]); // Only Codenames.
  assert.deepEqual(stats.headToHead(plays, 'Kim', 'Lee', 'place').wins, [2, 1]);
  assert.deepEqual(stats.headToHead(plays, 'Kim', 'Alexandria'), { together: 0, wins: [0, 0], last: null });
  assert.deepEqual(stats.biggestRivalry(plays).names, ['Sam', 'Kim']);
  assert.equal(stats.biggestRivalry([play('Solo', ['Sam'])]), null);
});

test('a nemesis has beaten someone at least three times, and more often than the other way around', () => {
  const beats = (winner, loser, number) => Array.from({ length: number }, () => play('Azul', [winner, loser]));
  const nemeses = (...plays) => stats.nemesesOf(plays.flat(), 'Sam').map(({ name, wins }) => [name, ...wins]);
  assert.deepEqual(nemeses(), []);
  assert.deepEqual(nemeses(beats('Kim', 'Sam', 2)), []); // Too few.
  assert.deepEqual(nemeses(beats('Kim', 'Sam', 3)), [['Kim', 3, 0]]);
  assert.deepEqual(nemeses(beats('Kim', 'Sam', 3), beats('Sam', 'Kim', 3)), []); // Even.
  assert.deepEqual(nemeses(beats('Kim', 'Sam', 5), beats('Sam', 'Kim', 2)), [['Kim', 5, 2]]);
  assert.deepEqual(nemeses(beats('Kim', 'Sam', 6), beats('Sam', 'Kim', 7), beats('Lee', 'Sam', 3)), [['Lee', 3, 0]]); // Kim has more, but doesn't lead.
  assert.deepEqual(stats.nemesesOf(beats('Kim', 'Sam', 3), 'Kim'), []); // The one who wins has none.
  assert.equal(stats.nemesesOf(beats('Kim', 'Sam', 3), 'sam')[0].name, 'Kim'); // Names match in any case.
});

test('equal nemeses: the most losses, then the fewest wins, then up to three are named', () => {
  const record = (rival, lost, won) => [...Array.from({ length: lost }, () => play('Azul', [rival, 'Sam'])), ...Array.from({ length: won }, () => play('Azul', ['Sam', rival]))];
  const names = (...plays) => stats.nemesesOf(plays.flat(), 'Sam').map(({ name }) => name).sort();
  assert.deepEqual(names(record('Kim', 5, 4), record('Lee', 4, 0)), ['Kim']);
  assert.deepEqual(names(record('Kim', 4, 2), record('Lee', 4, 1)), ['Lee']);
  assert.deepEqual(names(record('Kim', 4, 1), record('Lee', 4, 1), record('Alex', 4, 2)), ['Kim', 'Lee']);
  const three = [record('Kim', 3, 1), record('Lee', 3, 1), record('Alex', 3, 1)];
  assert.deepEqual(names(...three), ['Alex', 'Kim', 'Lee']);
  assert.deepEqual(names(...three, record('Robyn', 3, 1)), []); // Too many to name.
  assert.deepEqual(names(...three, record('Robyn', 4, 1)), ['Robyn']);
});

test('a nemesis counts teams, but not games they won or lost together', () => {
  const three = more => Array.from({ length: 3 }, () => play('Codenames', ['Kim', 'Lee', 'Sam', 'Alex'], 2, more));
  assert.deepEqual(stats.nemesesOf(three({ team: 'side' }), 'Sam').map(({ name }) => name).sort(), ['Kim', 'Lee']);
  assert.deepEqual(stats.nemesesOf(three({ team: 'side' }), 'Kim'), []);
  assert.deepEqual(stats.nemesesOf(three({ team: 'won', winners: ['Kim', 'Lee', 'Sam', 'Alex'] }), 'Sam'), []);
  assert.deepEqual(stats.nemesesOf(three({ team: 'lost', winners: [] }), 'Sam'), []);
  assert.deepEqual(stats.nemesesOf(three({ winners: ['Kim', 'Sam'] }), 'Sam'), []); // A tie is a win for both.
});

test('everyone gets a different piece, and choosing one moves as few others as possible', () => {
  const names = ['sam', 'kim', 'lee', 'alexandria', 'jo'];
  const automatic = stats.dealPieces(names, []);
  assert.deepEqual(automatic.get('sam'), { color: 0, shape: 0 });
  assert.deepEqual(automatic.get('lee'), { color: 2, shape: 2 });
  const chosen = stats.dealPieces(names, [{ name: 'jo', color: 2, shape: 2 }, { name: 'gone', color: 1, shape: 1 }]);
  assert.deepEqual(chosen.get('jo'), { color: 2, shape: 2 });
  assert.deepEqual([chosen.get('sam'), chosen.get('alexandria')], [automatic.get('sam'), automatic.get('alexandria')]);
  assert.equal(new Set([...chosen.values()].map(piece => JSON.stringify(piece))).size, names.length);
  const many = Array.from({ length: 31 }, (_, index) => `player ${index}`);
  const busy = stats.dealPieces(many, [{ name: 'player 0', color: 4, shape: 0 }, { name: 'player 1', color: 5, shape: 1 }]);
  assert.equal(new Set([...busy.values()].map(piece => JSON.stringify(piece))).size, 31);
  const crowd = stats.dealPieces(Array.from({ length: 40 }, (_, index) => `player ${index}`), [{ name: 'player 0', color: 3, shape: 3 }]);
  assert.equal(crowd.size, 40);
  assert.ok([...crowd.values()].every(piece => piece.color < 8 && piece.shape < 6));
});

test('ratings show the best first, under the names people use now', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim', 'Lee'])],
    ratings: [{ game: 'azul', player: 'kim', stars: 5 }, { game: 'azul', player: 'gone', stars: 1 }, { game: 'azul', player: 'lee', stars: 2 }, { game: 'chess', player: 'sam', stars: 1 }],
  };
  assert.deepEqual(stats.ratingsOf(group, 'Azul'), [{ name: 'Kim', stars: 5 }, { name: 'Lee', stars: 2 }]);
  assert.equal(stats.averageStars(stats.ratingsOf(group, 'Azul')), 3.5);
  assert.equal(stats.averageStars([]), null);
});

test('the last to win a game holds its title, and a tie shares it', () => {
  const on = (date, players, winners, more) => play('Azul', players, winners, { date, ...more });
  const plays = [
    on('2026-01-01', ['Sam', 'Kim'], 1),
    on('2026-01-03', ['Kim', 'Sam'], 1),
    on('2026-01-02', ['Sam', 'Kim'], 1), // Logged late.
    on('2026-01-04', ['Kim', 'Lee'], 1),
    on('2026-01-05', ['Lee', 'Sam'], 2, { team: 'won' }),
    on('2026-01-06', ['Lee'], 1),
    on('2026-01-07', ['Lee', 'Sam'], 0),
  ];
  assert.deepEqual(stats.championsOf(plays, 'azul'), [{ name: 'Kim', since: '2026-01-03', defended: 1 }]);
  const tied = [...plays, on('2026-01-08', ['Lee', 'Kim', 'Sam'], 2)];
  assert.deepEqual(stats.championsOf(tied, 'Azul'), [{ name: 'Lee', since: '2026-01-08', defended: 0 }, { name: 'Kim', since: '2026-01-03', defended: 2 }]);
  assert.deepEqual(stats.titlesOf(tied, 'kim'), ['Azul']);
  assert.deepEqual(stats.titlesOf(tied, 'Sam'), []);
  assert.deepEqual(stats.championsOf([on('2026-01-01', ['Sam'], 1)], 'Azul'), []);
});

test('a winning team gets its wins, and leaves the title alone', () => {
  const plays = [
    play('Codenames', ['Alex', 'Sam'], 1, { date: '2026-01-01' }),
    play('Codenames', ['Sam', 'Priya', 'Alex', 'Jo'], 2, { date: '2026-01-02', team: 'side' }),
  ];
  assert.deepEqual(stats.championsOf(plays, 'Codenames').map(({ name }) => name), ['Alex']);
  assert.deepEqual(stats.standings(plays).map(({ name, wins }) => [name, wins]), [['Alex', 1], ['Sam', 1], ['Priya', 1], ['Jo', 0]]);
  assert.deepEqual(stats.streaksOf(plays, 'Priya'), { current: 1, best: 1 });
  assert.deepEqual(stats.headToHead(plays, 'Sam', 'Alex').wins, [1, 1]);
  assert.deepEqual(stats.headToHead(plays, 'Sam', 'Priya').wins, [0, 0]);
});

test('a win says the one biggest thing it changed, and only what’s still true', () => {
  let made = 0;
  const on = (day, players, winners = 1, more = {}) => play('Azul', players, winners, { id: String(made++), date: `2026-01-${String(day).padStart(2, '0')}`, ...more });
  const said = (earlier, latest) => stats.whatChanged([...earlier, latest], latest);

  // Titles
  const sams = [on(1, ['Sam', 'Alex'])];
  assert.equal(said([], on(1, ['Sam', 'Alex'])), ''); // Nobody had it before.
  assert.equal(said(sams, on(2, ['sam', 'Alex'])), '');
  assert.equal(said(sams, on(2, ['Alex', 'Kim'])), 'and takes the title from Sam');
  assert.equal(said(sams, on(2, ['Alex', 'Kim'], 1, { game: 'Root' })), '');
  assert.equal(said(sams, on(2, ['Alex', 'Kim', 'Lee'], 2)), 'and take the title from Sam');
  assert.equal(said(sams, on(2, ['Alex', 'Sam'], 2)), 'and now share the title');
  assert.equal(said([on(1, ['Sam', 'Alex'], 2)], on(2, ['Sam', 'Alex'])), 'and has the title alone now');
  assert.equal(said([on(3, ['Sam', 'Alex'])], on(2, ['Alex', 'Sam'])), ''); // Sam won it back since.
  assert.equal(said(sams, on(1, ['Alex', 'Sam'])), 'and takes the title from Sam'); // Later that day.
  assert.equal(said(sams, on(2, ['Alex'])), '');
  assert.equal(said(sams, on(2, ['Alex', 'Kim', 'Sam'], 2, { team: 'side' })), '');
  assert.equal(said(sams, on(2, ['Alex', 'Sam'], 2, { team: 'won' })), '');
  assert.equal(said(sams, on(2, ['Alex', 'Sam'], 0)), '');

  // Leads, once both have won a few
  const level = [on(1, ['Sam', 'Alex']), on(2, ['Alex', 'Sam']), on(3, ['Sam', 'Alex']), on(4, ['Alex', 'Sam'])];
  assert.equal(said(level, on(5, ['Sam', 'Alex'])), 'and now leads Alex 3–2');
  assert.equal(said(level, on(1, ['Sam', 'Alex'])), 'and now leads Alex 3–2'); // True whenever it was.
  assert.equal(said(level.slice(0, 2), on(5, ['Alex', 'Sam'])), ''); // 2–1 is too early.
  assert.equal(said([...level, on(5, ['Sam', 'Alex'])], on(6, ['Sam', 'Alex'])), ''); // Already ahead.

  // Streaks, which come before the rest
  const streak = [1, 2, 3, 4].map(day => on(day, ['Priya', 'Sam', 'Alex']));
  assert.equal(said(streak, on(5, ['Sam', 'Priya'])), 'and ends Priya’s streak of 4');
  assert.equal(said(streak, on(5, ['Sam', 'Alex', 'Priya'], 2, { team: 'side' })), 'and end Priya’s streak of 4');
  assert.equal(said(streak, on(5, ['Sam', 'Priya'], 2)), 'and now share the title'); // Priya won too.
  assert.equal(said(streak, on(2, ['Sam', 'Priya'])), ''); // Priya has won since.
  assert.equal(said(streak.slice(0, 2), on(5, ['Sam', 'Priya'])), 'and takes the title from Priya'); // Two isn't a streak yet.
});

test('a win by exactly one point or on a tiebreaker is a close finish', () => {
  const close = (scores, { winners = ['Sam'], players = ['Sam', 'Kim', 'Alex'].slice(0, scores.length), lowest, ...more } = {}) => (
    stats.closeFinish(play('Azul', players, 0, { scores, winners, ...more }), lowest)
  );
  const [point, tiebreaker] = ['by a single point', 'on a tiebreaker'];

  // One winner, one point better than the next player
  assert.equal(close([71, 60, 70]), point);
  assert.equal(close([60, 71, 70], { winners: ['Kim'] }), point); // Whoever is nearest, wherever they sat.
  assert.equal(close([0, -1]), point);
  assert.equal(close([71, 70], { winners: ['sam'] }), point);
  assert.equal(close([72, 70]), '');

  // One winner, same points as the next player
  assert.equal(close([71, 71, 70]), tiebreaker);
  assert.equal(close([0, 0]), tiebreaker);

  // Points with decimals
  assert.equal(close([2.5, 2]), '');
  assert.equal(close([3.5, 2]), '');
  assert.equal(close([2.3, 1.3]), point); // 0.9999999999999998 to a computer.
  assert.equal(close([1.1, 0.1]), point);
  assert.equal(close([999999999.3, 999999998.3]), point);
  assert.equal(close([2.01, 1]), '');
  assert.equal(close([1.99, 1]), '');
  assert.equal(close([2.01, 2]), '');

  // Several winners who tied, a team, everyone against the game, nobody, and playing alone
  assert.equal(close([71, 71, 70], { winners: ['Sam', 'Kim'] }), '');
  assert.equal(close([71, 71, 70], { winners: ['Sam', 'Kim'], team: 'side' }), '');
  assert.equal(close([71, 70], { team: 'side' }), '');
  assert.equal(close([71, 70], { winners: ['Sam', 'Kim'], team: 'won' }), '');
  assert.equal(close([71, 70], { winners: [], team: 'lost' }), '');
  assert.equal(close([71, 70], { winners: [] }), '');
  assert.equal(close([71]), '');
  assert.equal(close([1], { team: 'won' }), '');

  // Without everyone's points
  assert.equal(close([], { players: ['Sam', 'Kim'] }), '');
  assert.equal(close([71, 70, null]), '');
  assert.equal(close([null, 70, 71]), '');
  assert.equal(close([1, null]), ''); // No points isn't zero points.
});

test('a close finish goes by the lowest score where that wins, and says nothing if the winner was beaten', () => {
  const close = (scores, lowest) => stats.closeFinish(play('Golf', ['Sam', 'Kim', 'Alex'].slice(0, scores.length), 1, { scores }), lowest);
  assert.equal(close([70, 90, 71], true), 'by a single point');
  assert.equal(close([1.3, 2.3], true), 'by a single point');
  assert.equal(close([70, 70, 90], true), 'on a tiebreaker');
  assert.equal(close([70, 72], true), '');

  assert.equal(close([71, 70], true), '');
  assert.equal(close([70, 71], false), '');
  assert.equal(close([70, 69, 71], false), ''); // One better than Kim, but Alex had more.
  assert.equal(close([70, 70, 71], false), '');
});

test('a recap only gives awards somebody earned', () => {
  const group = { ratings: [{ game: 'azul', player: 'sam', stars: 5 }, { game: 'azul', player: 'kim', stars: 4 }] };
  const on = (day, players, more = {}) => play('Azul', players, 1, { date: `2026-01-0${day}`, places: [1, 2, 3], note: '', ...more });
  group.plays = [
    on(1, ['Sam', 'Lee', 'Kim']), on(2, ['Sam', 'Lee', 'Kim'], { note: 'Lee spilled the tea.' }), on(3, ['Sam', 'Lee', 'Kim']),
    on(4, ['Kim', 'Lee', 'Sam']), on(5, ['Kim', 'Sam', 'Lee']), on(6, ['Sam', 'Kim']  , { places: [1, 2] }),
  ];
  const awards = Object.fromEntries(stats.recapAwards(group, group.plays).map(({ title, headline, words }) => [title, `${headline}: ${words}`]));
  assert.deepEqual(awards, {
    'Top of the table': 'Sam: 4 wins',
    'Most improved': 'Kim: Won 0 of the first 3, then 2 of the last 3',
    'Biggest rivalry': 'Sam vs. Kim: 4 – 2 in 6 games together',
    'So close': 'Lee: Came 2nd 4 times',
    'Most played': 'Azul: 6 times',
    'Best loved': 'Azul: 4.5 stars from 2 players',
    'One for the books': 'Azul: “Lee spilled the tea.”',
  });
  assert.deepEqual(stats.recapAwards(group, []), []);
  const one = stats.recapAwards({ plays: [on(1, ['Sam', 'Lee', 'Kim'])], ratings: [] }, [on(1, ['Sam', 'Lee', 'Kim'])]);
  assert.deepEqual(one.map(({ title }) => title), ['Top of the table']);

  const four = ['Sam', 'Lee', 'Kim', 'Ann'];
  const together = (game, day, players = four, note = '') => play(game, players, players.length, { date: `2026-02-0${day}`, places: [], note });
  const tied = [together('Azul', 1), together('Zoo', 2), together('Azul', 3), together('Zoo', 4, four, `${'x'.repeat(156)}🎲 and more`)];
  const shared = Object.fromEntries(stats.recapAwards({ plays: tied, ratings: [] }, tied).map(({ title, headline, words }) => [title, `${headline}: ${words}`]));
  assert.equal(shared['Top of the table'], '4 players tied: 4 wins each');
  assert.equal(shared['Most played'], 'Azul and Zoo: 2 times each');
  assert.equal(shared['One for the books'], `Zoo: “${'x'.repeat(156)}🎲…”`);

  // Playing the most isn't being there most of the time.
  const pairs = [['A', 'B'], ['A', 'C'], ['A', 'D'], ['E', 'F'], ['G', 'H'], ['I', 'J'], ['K', 'L']].map((players, day) => together('Go', day + 1, players));
  const titles = plays => stats.recapAwards({ plays, ratings: [] }, plays).map(({ title }) => title);
  assert.ok(!titles(pairs).includes('Always at the table'));
  assert.ok(titles(pairs.slice(0, 6)).includes('Always at the table'));
});

test('people who haven’t played yet are players too, once each, and stay out of the standings', () => {
  const group = {
    plays: [play('Azul', ['Sam', 'Kim'])],
    games: [{ name: 'root', tags: [], listed: 'Root' }],
    players: [{ name: 'Lee' }, { name: 'sam' }],
    owners: [{ game: 'azul', name: 'LEE' }, { game: 'root', name: 'Lee' }, { game: 'root', name: 'Max' }],
    ratings: [{ game: 'azul', player: 'lee', stars: 3 }, { game: 'azul', player: 'gone', stars: 5 }],
  };
  assert.deepEqual(stats.playersOf(group).map(({ name, plays }) => [name, plays]), [['Sam', 1], ['Kim', 1], ['Lee', 0], ['Max', 0]]);
  assert.deepEqual(stats.ownersOf(group, 'Azul'), ['Lee']);
  assert.deepEqual(stats.ownedGames(group, 'lee'), ['Azul', 'Root']);
  assert.deepEqual(stats.ratingsOf(group, 'Azul'), [{ name: 'Lee', stars: 3 }]);
  assert.equal(stats.standings(group.plays).length, 2);
  assert.deepEqual(stats.playersOf({ plays: group.plays, games: [] }).length, 2); // From an older server.
});

test('an evening lasts until 5 in the morning', () => {
  const at = (day, hour) => new Date(2026, 1, day, hour, 30);
  assert.equal(stats.eveningAt(at(27, 20)), '2026-02-27');
  assert.equal(stats.eveningAt(at(28, 4)), '2026-02-27');
  assert.equal(stats.eveningAt(at(28, 5)), '2026-02-28');
  for (const [day, hour] of [[27, 20], [28, 4]]) assert.equal(stats.eveningEnd(at(day, hour)).getTime(), new Date(2026, 1, 28, 5).getTime());
  const evening = (date, time) => stats.eveningOf({ changes: [{ play: 'Azul', kind: 'logged', at: time.toISOString() }] }, play('Azul', ['Sam'], 1, { date }));
  assert.equal(evening('2026-02-28', at(28, 1)), '2026-02-27'); // Logged after midnight.
  assert.equal(evening('2026-02-28', at(28, 21)), '2026-02-28');
  assert.equal(evening('2026-02-20', at(28, 1)), '2026-02-20'); // An older game, logged late.
  assert.equal(stats.eveningOf({}, play('Azul', ['Sam'])), '2026-02-28'); // Nobody knows when it was logged.
});

test('the recap of an evening says who won, what was played and which titles changed hands', () => {
  const old = [play('Azul', ['Sam', 'Kim']), play('Go', ['Lee', 'Kim'], 2), play('Root', ['Sam', 'Kim'])];
  const tonight = [play('Azul', ['Kim', 'Sam']), play('Go', ['Kim', 'Lee']), play('Root', ['Kim', 'Sam'], 2, { note: 'Close one.' }), play('Uno', ['Kim', 'Sam'])];
  const recap = (plays, before = old) => stats.nightAwards({ plays: [...before, ...plays] }, plays, ({ winners }) => `${winners[0]} won`).map(({ title, headline, words }) => `${title}: ${headline}: ${words}`);
  assert.deepEqual(recap(tonight), [
    'Winner of the night: Kim: 4 wins',
    'What we played: Azul, Go, Root, and Uno: Azul: Kim won. Go: Kim won. Root: Kim won. Uno: Kim won.',
    'Azul champion: Kim: Took the title from Sam',
    'Go champion: Kim: Doesn’t share the title with Lee any more',
    'Root champion: Kim: Now shares the title with Sam',
    'One for the books: Root: “Close one.”',
  ]);
  assert.deepEqual(recap([play('Azul', ['Sam', 'Kim'])]), ['Winner of the night: Sam: 1 win', 'What we played: Azul: Sam won.']); // Sam still has it.
  assert.deepEqual(recap([]), []);
});

test('long names break only at spaces or hyphens, and get room on tiles and past games', () => {
  assert.deepEqual(stats.nameWords('Bartholomew-James'), ['Bartholomew-', 'James']);
  assert.deepEqual(stats.nameWords('Wilhelmina-Mummmmert'), ['Wilhelmina-', 'Mummmmert']);
  assert.deepEqual(stats.nameWords('Sir Reginald III'), ['Sir', 'Reginald', 'III']);
  assert.deepEqual(stats.nameWords('   '), []);

  assert.equal(stats.tileClass(40), 'tile'); // Short names stay as they are.
  assert.equal(stats.tileClass(61), 'tile long'); // Shrinks to 14px so it fits 88px #here-tiles columns (e.g. Margaret, Benjamin).
  assert.equal(stats.tileClass(75), 'tile long'); // Fits in one tile at 14px.
  assert.equal(stats.tileClass(80), 'tile wide'); // Wider than an 88px tile at 14px, so it spans two columns at 17px.
  assert.equal(stats.tileClass(102), 'tile wide'); // Spans two columns at 17px (e.g. Christopherson).
  assert.equal(stats.tileClass(140), 'tile long wide'); // Spans two columns at 14px (e.g. Wilhelminamargaret).
  assert.equal(stats.tileClass(221), 'tile tight'); // Spans the full row at 12px for very wide words.

  assert.deepEqual(stats.playNameFit(102), { kind: '', width: 0 }); // Fits inside the default 170px.
  assert.deepEqual(stats.playNameFit(140), { kind: '', width: 172 }); // Widens past 170px at 17px.
  assert.deepEqual(stats.playNameFit(221), { kind: 'long', width: 223 }); // Drops to 14px so it fits on a 320px phone.
  assert.deepEqual(stats.playNameFit(235), { kind: 'tight', width: 204 }); // Past the 320px card inner width at 14px.
  assert.deepEqual(stats.playNameFit(283), { kind: 'tight', width: 245 }); // Drops to 12px for the widest words.
});

