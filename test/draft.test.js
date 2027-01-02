const { test } = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../src/draft.ts');

const play = (game, players, winners, more = {}) => (
  { id: `${game}-${players.length}`, game, date: '2026-02-28', players, winners, team: '', scores: [], ...more }
);
const group = (plays = [], games = []) => ({ name: 'The Table', plays, games: games.map(game => ({ tags: [], ...game })), players: [], pieces: [] });

// A game with everyone in `names` playing, unless it says otherwise.
const draft = ({ names = ['Sam', 'Kim', 'Alex'], playing = names, winners = [], scores = {}, ...more } = {}) => ({
  editing: false, was: '', game: 'Azul', names, ending: '', joint: '', scoring: null, date: '2026-02-28', note: '', carried: [],
  playing: new Set(playing.map(name => name.toLowerCase())),
  winners: new Set(winners.map(name => name.toLowerCase())),
  scores: new Map(Object.entries(scores).map(([name, score]) => [name.toLowerCase(), String(score)])),
  ...more,
});

test('someone who isn’t playing after all can’t have won', () => {
  const settled = rules.settled(draft({ playing: ['Sam', 'Kim'], winners: ['Sam', 'Alex'] }));
  assert.deepEqual([...settled.winners], ['sam']);
  assert.equal(rules.settled(draft({ playing: ['Sam'], ending: 'won' })).ending, ''); // "We all won" takes more than one.
  assert.equal(rules.settled(draft({ playing: ['Sam'], ending: 'lost' })).ending, 'lost');
});

test('several winners tied or won as a team, and a game they won as a team before is one again', () => {
  const both = draft({ winners: ['Sam', 'Kim'] });
  assert.equal(rules.jointWin(group(), both), ''); // It has to ask.
  assert.equal(rules.jointWin(group(), { ...both, joint: 'tie' }), 'tie');
  assert.equal(rules.jointWin(group([play('azul', ['Sam', 'Kim', 'Alex'], ['Sam', 'Kim'], { team: 'side' })]), both), 'side');
  assert.equal(rules.jointWin(group([play('Azul', ['Sam', 'Kim', 'Alex'], ['Sam', 'Kim'])]), both), '');
  assert.equal(rules.jointWin(group(), draft({ winners: ['Sam'], joint: 'side' })), '');
});

test('says how the game ended the way the server keeps it', () => {
  const team = some => rules.detailsOf(group(), draft(some)).team;
  assert.equal(team({ winners: ['Sam'] }), '');
  assert.equal(team({ winners: ['Sam', 'Kim'], joint: 'tie' }), '');
  assert.equal(team({ winners: ['Sam', 'Kim'], joint: 'side' }), 'side');
  assert.equal(team({ winners: ['Sam', 'Kim', 'Alex'], joint: 'side' }), 'won'); // A team with everyone in it beat the game.
  assert.equal(team({ ending: 'won' }), 'won');
  assert.equal(team({ ending: 'lost' }), 'lost');
  assert.equal(team({ ending: 'nobody' }), '');
});

test('scores go along in the order of the players, and not at all if there are none', () => {
  const details = some => rules.detailsOf(group(), draft({ winners: ['Kim'], ...some }));
  assert.deepEqual(details({ scores: { Kim: 9, Sam: 0, Alex: '' } }).scores, [0, 9, null]);
  assert.deepEqual(details({ scores: { Kim: '' } }).scores, []);
  assert.deepEqual(details({ playing: ['Kim', 'Alex'], scores: { Sam: 50, Kim: 9 } }), {
    game: 'Azul', date: '2026-02-28', players: ['Kim', 'Alex'], winners: ['Kim'], team: '', scores: [9, null], note: '',
  });
  assert.equal(details({ note: `  ${'x'.repeat(600)}` }).note.length, 500);
});

test('the winner needs the best score, unless a team won', () => {
  const problem = (some, before) => rules.scoreProblem(group(before), draft({ winners: ['Sam'], ...some }));
  assert.equal(problem({ scores: { Sam: 9, Kim: 5 } }), '');
  assert.equal(problem({ scores: { Sam: 9, Kim: 9 } }), '');
  assert.equal(problem({ scores: { Sam: 5, Kim: 9 } }), 'Kim has the most points. Change who won, fix the scores, or tap “Fewest points”.');
  assert.equal(problem({ scores: { Sam: 5, Kim: 9, Alex: 2 } }), 'Kim has the most points. Change who won, or fix the scores.');
  assert.equal(problem({ scores: { Sam: 5, Kim: 9 }, scoring: { game: 'azul', lowest: true } }), '');
  assert.equal(problem({ scores: { Sam: 9, Kim: 5 }, scoring: { game: 'Azul', lowest: true } }), 'Kim has the fewest points. Change who won, fix the scores, or tap “Most points”.');
  assert.equal(problem({ winners: ['Sam', 'Alex'], joint: 'side', scores: { Sam: 1, Kim: 9 } }), '');
});

test('a game that was saved with odd scores can still get a new date', () => {
  const old = { players: ['Sam', 'Kim'], winners: ['Sam'], scores: [5, 9], team: '' };
  const editing = { editing: true, was: 'Azul', names: ['Kim', 'Sam'], winners: ['Sam'], scores: { Sam: 5, Kim: 9 }, resultBefore: rules.resultOf(old) };
  assert.equal(rules.scoreProblem(group(), draft(editing)), '');
  assert.notEqual(rules.scoreProblem(group(), draft({ ...editing, scores: { Sam: 5, Kim: 10 } })), '');
  assert.notEqual(rules.scoreProblem(group(), draft({ ...editing, scoring: { game: 'Azul', lowest: false } })), '');
});

test('a later date is a mistake, unless the game was saved with it', () => {
  const problem = some => rules.dateProblem(draft(some), '2026-02-28');
  assert.equal(problem({ date: '' }), 'Pick the day you played.');
  assert.equal(problem({ date: '2026-02-28' }), '');
  assert.equal(problem({ date: '2026-03-01' }), 'Please enter a date no later than today.');
  const editing = { editing: true, dateBefore: '2026-03-02' };
  assert.equal(problem({ ...editing, date: '2026-03-02' }), '');
  assert.equal(problem({ ...editing, date: '2026-02-27' }), '');
  for (const date of ['2026-03-01', '2026-03-03']) assert.equal(problem({ ...editing, date }), 'Please enter a date no later than today.');
});

test('knows whether the fewest points win, also while the name is being corrected', () => {
  const golf = group([play('Golf', ['Sam', 'Kim'], ['Sam'])], [{ name: 'golf', lowestWins: true }]);
  assert.equal(rules.draftLowest(golf, draft({ game: 'GOLF' })), true);
  assert.equal(rules.draftLowest(golf, draft({ game: 'Golff', editing: true, was: 'Golf' })), true);
  assert.equal(rules.draftLowest(golf, draft({ game: 'Golff' })), false);
  assert.equal(rules.draftLowest(golf, draft({ game: 'Golf', scoring: { game: 'golf', lowest: false } })), false);
  assert.equal(rules.draftLowest(golf, draft({ game: 'Golf', scoring: { game: 'Azul', lowest: false } })), true); // That was about another one.
});

test('uses the group’s own way of writing a game', () => {
  const known = group([play('Uno!', ['Sam', 'Kim'], ['Sam']), play('Uno', ['Sam', 'Kim'], ['Sam']), play('Ticket to Ride', ['Sam', 'Kim'], ['Sam'])]);
  assert.equal(rules.spelling(known, draft(), 'uno!'), 'Uno!');
  assert.equal(rules.spelling(known, draft(), 'uno'), 'Uno');
  assert.equal(rules.spelling(known, draft(), 'ticket to ride!'), 'Ticket to Ride');
  assert.equal(rules.spelling(known, draft({ editing: true }), 'uno'), 'uno'); // They're fixing it.
  assert.equal(rules.spelling(known, draft(), 'Chess'), 'Chess');
});

test('sends only what changed about the game itself', () => {
  const known = group([play('Azul', ['Sam', 'Kim'], ['Sam'])], [{ name: 'azul', tags: ['Strategy'] }]);
  const extras = (some, tags = []) => rules.extrasOf(known, draft(some), tags);
  assert.deepEqual(extras({}), {});
  assert.deepEqual(extras({}, ['Party']), {}); // It has a type already.
  assert.deepEqual(extras({ game: 'Chess' }, ['Strategy']), { tags: ['Strategy'] });
  assert.deepEqual(extras({ scoring: { game: 'Azul', lowest: true } }), { lowestWins: true });
  assert.deepEqual(extras({ scoring: { game: 'Azul', lowest: false } }), {});
  assert.deepEqual(extras({ editing: true, was: 'Azzul' }), { misspelled: true });
  assert.deepEqual(extras({ editing: true, was: 'Chess' }), {}); // Another game, not a typo.
});

test('turn times stay with the right people, and only go along if there are any', () => {
  const [sam, kim] = [{ ms: 60000, turns: 3 }, { ms: 20000, turns: 2 }];
  const timed = { players: ['Kim', 'Sam', 'Zed'], times: [kim, sam, null] };
  const times = some => rules.detailsOf(group(), draft({ names: ['Sam', 'Kim', 'Zed', 'Alex'], playing: ['Sam', 'Kim', 'Zed'], timed, ...some })).times;
  assert.deepEqual(times(), [sam, kim, null]);
  assert.deepEqual(times({ playing: ['Sam', 'Zed'] }), [sam, null]); // Kim wasn't there after all.
  assert.deepEqual(times({ playing: ['Sam', 'Zed', 'Alex'] }), [sam, null, kim]); // It was Alex and not Kim.
  assert.deepEqual(times({ playing: ['Zed', 'Alex'] }), undefined); // Nobody can tell whose were Alex's.
  assert.deepEqual(times({ timed: null }), undefined); // Just as without a timer.
  assert.deepEqual(times({ untimed: true }), undefined);
  assert.deepEqual(times({ editing: true, was: 'Azul' }), undefined); // The server keeps what it has.
  assert.deepEqual(times({ editing: true, was: 'Azul', untimed: true }), []);
});
