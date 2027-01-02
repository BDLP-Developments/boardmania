const { test, expect, GAMES, open, popup, said, tapTile, wordsFit } = require('./app');

const SHELF = [{ game: 'Root', owners: ['Kim'] }, { game: 'Azul', owners: ['Sam'] }];

test('who’s here, the die, and logging what it chose', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES, games: SHELF }));
  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');
  for (const name of ['Sam', 'Kim']) await tapTile(here, name);
  await here.getByRole('button', { name: 'See the games' }).click();
  const games = popup(page, 'Can’t decide?');
  await expect(games).toContainText('These are the games you own between you.');
  await expect(games.getByRole('button', { name: 'Root' })).toHaveAttribute('aria-pressed', 'true');
  await expect(games.getByRole('button', { name: 'Uno' })).toHaveAttribute('aria-pressed', 'false');
  await games.getByRole('button', { name: 'Azul' }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  await expect(games.getByRole('alert')).toHaveText('Pick at least two games to choose from.');
  await games.getByLabel('Another game').fill('Go');
  await games.getByRole('button', { name: 'Roll the die' }).click();
  const picked = page.getByRole('dialog');
  await expect(picked).toHaveAccessibleName(/^(Root|Go)$/);
  const [first, second] = await picked.getByRole('heading').textContent() === 'Root' ? ['Root', 'Go'] : ['Go', 'Root'];
  await expect(picked).toHaveAccessibleName(first);
  await picked.getByRole('button', { name: 'Roll again' }).click();
  await expect(picked).toHaveAccessibleName(second);
  await picked.getByRole('button', { name: 'Back' }).click();
  await expect(games.getByRole('button', { name: 'Go', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await page.reload(); // It's remembered until tomorrow.
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await expect(here.getByRole('checkbox', { name: 'Kim' })).toBeChecked();
  await here.getByRole('button', { name: 'See the games' }).click();
  await expect(games.getByRole('button', { name: 'Go', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await games.getByRole('button', { name: 'Go', exact: true }).click();
  await games.getByRole('button', { name: 'Root' }).click();
  for (const name of ['Uno', 'Pandemic']) await games.getByRole('button', { name }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  await expect(picked).toHaveAccessibleName(/^(Uno|Pandemic)$/);
  const game = await picked.getByRole('heading').textContent();
  await picked.getByRole('button', { name: 'Log this game' }).click();
  const log = page.getByRole('dialog');
  await expect(popup(page, `Who played ${game}?`)).toBeVisible();
  await expect(log.getByRole('checkbox', { name: 'Sam' })).toBeChecked();
  await expect(log.getByRole('checkbox', { name: 'Alex' })).not.toBeChecked();
});

/** Lets a phone ask for news ten times as often, so there's no waiting for it. How often it does has a test of its own. */
const askSooner = page => page.addInitScript(() => {
  const { setInterval } = window;
  window.setInterval = (ask, ms) => setInterval(ask, ms / 10);
});

test('a vote from two phones, from start to result', { tag: '@both' }, async ({ page, phone, newGroup }) => {
  await askSooner(page);
  const group = await newGroup({ plays: GAMES, games: SHELF });
  await open(page, group);
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Azul' }).last().click();
  await popup(page, 'Can’t decide?').getByRole('button', { name: 'Uno' }).click();
  await page.getByRole('button', { name: 'Let everyone vote' }).click();
  const ballot = popup(page, 'What do you want to play?');
  await expect(ballot).toContainText('Nobody has voted yet.');
  await ballot.getByRole('group', { name: 'Uno' }).getByRole('radio', { name: 'Want' }).click();
  await ballot.getByRole('group', { name: 'Azul' }).getByRole('radio', { name: 'Pass' }).click();

  const kim = await phone();
  await askSooner(kim);
  await open(kim, group);
  await kim.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  await kim.getByRole('group', { name: 'Azul' }).getByRole('radio', { name: 'Pass' }).click();
  await kim.getByRole('button', { name: 'Send my vote' }).click();
  await popup(kim, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await expect(popup(kim, 'The vote is on')).toContainText('Kim voted.');
  await expect(popup(kim, 'The vote is on')).toContainText('1 Pass');
  await kim.reload();
  await kim.getByRole('button', { name: /The vote is on.*1 vote so far\./ }).click();
  await expect(popup(kim, 'The vote is on')).toContainText('Kim voted.');

  await expect(ballot).toContainText('Kim voted.');
  await expect(ballot.getByRole('group', { name: 'Uno' }).getByRole('radio', { name: 'Want' })).toBeChecked(); // Still what they picked.
  await ballot.getByRole('button', { name: 'Send my vote' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  const waiting = popup(page, 'The vote is on');
  await expect(waiting).toContainText('Kim and Sam voted.');
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await expect(ballot).toContainText('Voting as Sam.');
  await ballot.getByRole('button', { name: 'Back' }).click();
  await waiting.getByRole('button', { name: 'Count the votes' }).click();
  await expect(popup(page, 'Uno')).toContainText('1 wanted it.');
  await expect(popup(kim, 'Uno')).toContainText('1 wanted it.');
  await popup(page, 'Uno').getByRole('button', { name: 'Log this game' }).click();
  await expect(popup(page, 'Who played Uno?').getByRole('checkbox', { name: 'Kim' })).toBeChecked();
});

/** Opens a vote between Azul and Uno, and holds back what happens to the next votes this phone sends. */
async function openVote(page, newGroup) {
  const group = await newGroup({ plays: GAMES, games: SHELF });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno'] });
  await open(page, group);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  const ballot = popup(page, 'What do you want to play?');
  const mark = (game, name) => ballot.getByRole('group', { name: game }).getByRole('radio', { name });
  const sends = [];
  await page.route('**/ballot', route => new Promise(answer => { sends.push({ route, answer }); }));
  const sent = async count => { await expect.poll(() => sends.length).toBe(count); return sends[count - 1]; };
  const arrive = async ({ route, answer }) => { await route.continue(); answer(); };
  const banner = page.getByRole('button', { name: /The vote is on|Vote on tonight’s game/ });
  return { group, ballot, mark, sent, arrive, banner, waiting: popup(page, 'The vote is on') };
}

const voteAs = async (page, ballot, name) => {
  await ballot.getByRole('button', { name: 'Send my vote' }).click();
  if (name) await popup(page, 'Who are you?').getByRole('button', { name }).click();
};

/** Lets the page deal with an answer: with this it asks for the whole group, and then it's done. */
async function caughtUp(page, group, answer) {
  const asked = page.waitForEvent('requestfinished', request => request.url().endsWith(group.id));
  await answer();
  await asked;
  for (let turn = 0; turn < 3; turn++) await page.evaluate(() => new Promise(done => { setTimeout(done); }));
}

test('changing a vote before the answer to the first one is here', async ({ page, newGroup }) => {
  await askSooner(page); // News of the vote comes before the answer.
  const { group, ballot, mark, sent, waiting } = await openVote(page, newGroup);
  await mark('Uno', 'Want').click();
  await mark('Azul', 'Pass').click();
  await voteAs(page, ballot, 'Sam');
  const { route, answer } = await sent(1);
  const reply = await route.fetch();
  await expect(waiting).toContainText('Sam voted.');
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await expect(mark('Azul', 'Pass')).toBeChecked();
  await mark('Uno', 'Pass').click();
  await caughtUp(page, group, async () => { await route.fulfill({ response: reply }); answer(); });
  await expect(mark('Azul', 'Pass')).toBeChecked();
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await voteAs(page, ballot);
  const second = await sent(2);
  expect(second.route.request().postDataJSON().marks).toEqual(['pass', 'pass']);
  const secondReply = await second.route.fetch();
  await expect(waiting).toContainText('Uno1 Pass');
  await waiting.getByRole('button', { name: 'Someone else votes on this device' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  for (const game of ['Azul', 'Uno']) await expect(mark(game, 'OK')).toBeChecked(); // Nobody sees what Sam chose.
  await mark('Uno', 'Want').click();
  await caughtUp(page, group, async () => { await second.route.fulfill({ response: secondReply }); second.answer(); });
  await expect(mark('Uno', 'Want')).toBeChecked();

  // The vote ends and another one starts between two looks for news.
  let goOn;
  const started = new Promise(done => { goOn = done; });
  await page.route('**/vote', async look => { await started; await look.continue(); });
  await group.send('POST', 'end-vote', { vote: (await group.read()).vote.id });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno'] });
  goOn();
  await expect(ballot).toContainText('Nobody has voted yet.');
  for (const game of ['Azul', 'Uno']) await expect(mark(game, 'OK')).toBeChecked();
});

test('a vote that doesn’t get through can be sent again, also if the page showed how it’s going meanwhile', async ({ page, request, newGroup, ignore }) => {
  ignore.push(/Failed to load resource.*503/);
  await askSooner(page);
  const { group, ballot, mark, sent, arrive, banner, waiting } = await openVote(page, newGroup);
  const fail = ({ route, answer }, error = 'Try again.') => caughtUp(page, group, async () => { await route.fulfill({ status: 503, json: { error } }); answer(); });
  await mark('Uno', 'Want').click();
  await voteAs(page, ballot, 'Sam');
  await fail(await sent(1));
  await expect(ballot.getByRole('alert')).toHaveText('Try again.');
  await expect(mark('Uno', 'Want')).toBeChecked();
  await voteAs(page, ballot);
  const lost = await sent(2);
  await lost.route.fetch(); // This one does arrive, and only the answer gets lost.
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Uno', 'Pass').click();
  await fail(lost);
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await voteAs(page, ballot);
  const change = await sent(3);
  const kim = { vote: (await group.read()).vote.id, name: 'Kim', marks: ['ok', 'ok'] };
  await request.put(`/api/groups/${group.id}/ballot`, { headers: { 'X-Phone': 'b'.repeat(24) }, data: kim });
  await expect(waiting).toContainText('Kim and Sam voted.');
  await fail(change);
  await expect(ballot.getByRole('alert')).toHaveText('Try again.');
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await ballot.getByRole('button', { name: 'Back' }).click();
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Keep going' }).click();
  await mark('Uno', 'Want').click();
  await ballot.getByRole('button', { name: 'Back' }).click(); // As it was saved, so there's nothing to lose.
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Uno', 'Pass').click();
  await voteAs(page, ballot);
  const unseen = await sent(4);
  await ballot.getByRole('button', { name: 'Back' }).click(); // Nobody has to wait for it.
  await waiting.getByRole('button', { name: 'Close' }).click();
  await fail(unseen);
  await said(page, 'Try again.');
  await banner.click();
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await voteAs(page, ballot);
  const last = await sent(5);
  await last.route.fetch(); // Only the answer gets lost, so there's nothing to send again.
  await expect(waiting).toContainText('Uno1 OK, 1 Pass');
  await fail(last, 'Nothing arrived.');
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Uno', 'Want').click();
  await voteAs(page, ballot);
  await arrive(await sent(6));
  await expect(waiting).toContainText('Uno1 Want, 1 OK');
  expect(await page.getByText('Nothing arrived.').isVisible(), 'a message about the lost answer').toBe(false);
});

test('what someone changes while their vote is being sent stays, to send as well or to leave', async ({ page, newGroup }) => {
  const { ballot, mark, sent, arrive, banner, waiting } = await openVote(page, newGroup);
  await mark('Uno', 'Want').click();
  await voteAs(page, ballot, 'Sam');
  const first = await sent(1);
  await mark('Azul', 'Pass').click();
  await arrive(first);
  await expect(ballot).toContainText('Sam voted.');
  await expect(mark('Azul', 'Pass')).toBeChecked();
  await expect(mark('Uno', 'Want')).toBeChecked();
  await page.keyboard.press('Escape');
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Leave', exact: true }).click();
  await banner.click();
  await expect(waiting).toContainText('Uno1 WantAzul1 OK');
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Azul', 'Pass').click();
  await voteAs(page, ballot);
  const second = await sent(2);
  await mark('Uno', 'Pass').click();
  await arrive(second);
  await expect(ballot.getByRole('button', { name: 'Send my vote' })).toBeEnabled();
  await voteAs(page, ballot);
  await arrive(await sent(3));
  await expect(waiting).toContainText('Azul1 PassUno1 Pass');
});

test('the next person on this phone never sees what someone chose', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource.*503/);
  const { ballot, mark, sent, arrive, banner, waiting } = await openVote(page, newGroup);
  const notYou = async (place, name) => {
    await place.getByRole('button', { name: 'Not you?' }).click();
    await popup(page, 'Who are you?').getByRole('button', { name }).click();
  };
  const startsAfresh = async name => {
    await expect(ballot).toContainText(`Voting as ${name}.`);
    for (const game of ['Azul', 'Uno']) await expect(mark(game, 'OK')).toBeChecked();
  };
  // Only who filled it in under the wrong name keeps it.
  await mark('Uno', 'Want').click();
  await voteAs(page, ballot, 'Kim');
  const first = await sent(1);
  await notYou(ballot, 'Alex'); // While it's being sent.
  await startsAfresh('Alex');
  await mark('Uno', 'Pass').click();
  await notYou(ballot, 'Sam');
  await expect(ballot).toContainText('Voting as Sam.');
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await arrive(first);
  await expect(ballot).toContainText('Kim voted.');
  await expect(ballot.getByRole('button', { name: 'Send my vote' })).toBeEnabled();
  await voteAs(page, ballot);
  await arrive(await sent(2));

  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await ballot.getByRole('button', { name: 'Back' }).click();
  await waiting.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Inventory', exact: true }).click(); // Somewhere else, at a game's stars.
  await popup(page, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  await notYou(popup(page, 'Azul'), 'Alex');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await banner.click();
  await startsAfresh('Alex');

  await notYou(ballot, 'Sam');
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Azul', 'Want').click();
  await notYou(ballot, 'Alex'); // While it's being changed.
  await startsAfresh('Alex');
  await notYou(ballot, 'Sam');
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await notYou(ballot, 'Alex');
  await ballot.getByRole('button', { name: 'Back' }).click(); // Alex has nothing to lose, so it doesn't ask.
  await ballot.getByRole('button', { name: 'Close' }).click();

  await banner.click(); // After closing it while it's being sent, and then that fails.
  await mark('Azul', 'Want').click();
  await voteAs(page, ballot);
  const third = await sent(3);
  await ballot.getByRole('button', { name: 'Close' }).click();
  await third.route.fulfill({ status: 503, json: { error: 'Try again.' } });
  third.answer();
  await said(page, 'Try again.');
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await popup(page, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  await notYou(popup(page, 'Azul'), 'Kim');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await banner.click();
  await expect(waiting).toContainText('Kim and Sam voted.');
});

test('a vote goes to who the page names, also if another tab changes who this phone belongs to', async ({ page, newGroup }) => {
  const { group, ballot, mark, sent, arrive, banner, waiting } = await openVote(page, newGroup);
  await mark('Uno', 'Want').click();
  const tab = await page.context().newPage();
  await open(tab, group);
  await tab.getByRole('button', { name: 'Inventory', exact: true }).click();
  await popup(tab, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  await tab.getByRole('button', { name: '4 stars' }).click();
  await popup(tab, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await expect(popup(tab, 'Azul')).toContainText('4.0 stars from 1 player');

  const renamed = async (from, to) => { // By a friend, on another phone.
    await group.send('POST', 'rename-player', { from, to });
    await caughtUp(page, group, () => page.evaluate(() => window.dispatchEvent(new Event('online'))));
  };
  const sendsFor = async (name, count) => {
    const send = await sent(count);
    expect(send.route.request().postDataJSON().name).toBe(name);
    await arrive(send);
    await expect(waiting).toContainText('Sam voted.');
  };
  await voteAs(page, ballot, 'Sam'); // The page named nobody yet, so it asks.
  await sendsFor('Sam', 1);
  await tab.getByRole('button', { name: 'Not you?' }).click();
  await popup(tab, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await mark('Uno', 'Pass').click();
  await renamed('Alex', 'Alexander'); // Other news doesn't change who it is either.
  await expect(ballot).toContainText('Voting as Sam.');
  await expect(mark('Uno', 'Pass')).toBeChecked();
  await voteAs(page, ballot);
  await sendsFor('Sam', 2);

  await waiting.getByRole('button', { name: 'Close' }).click();
  await banner.click(); // From here on, it's Kim's turn.
  await expect(ballot).toContainText('Voting as Kim.');
  await expect(mark('Uno', 'OK')).toBeChecked();

  for (let back = 0; back < 2; back++) await tab.keyboard.press('Escape'); // Kim gets a new name, so nobody is called Kim any more.
  await tab.getByRole('button', { name: 'Players', exact: true }).click();
  await popup(tab, 'Players').getByRole('button', { name: /^Kim/ }).click();
  await popup(tab, 'Kim').getByRole('button', { name: 'Edit', exact: true }).click();
  await popup(tab, 'Edit Kim').getByLabel('Name').fill('Kimberly');
  await popup(tab, 'Edit Kim').getByRole('button', { name: 'Save name' }).click();
  await said(tab, 'Kim is now Kimberly.');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(ballot).toContainText('Voting as Kimberly.');
  await mark('Uno', 'Want').click();
  await renamed('Kimberly', 'Kim'); // This phone doesn't know who that is now, but it's still the same person voting.
  await expect(ballot.getByText('Voting as')).toBeHidden();
  await expect(mark('Uno', 'Want')).toBeChecked();
  await voteAs(page, ballot, 'Kim');
  await sendsFor('Kim', 3);

  await tab.evaluate(key => { localStorage.setItem(key, 'Alexander'); }, `boardmania.me.${group.id}`);
  await renamed('Alexander', 'Alex'); // That's who the phone belongs to, and not who votes here.
  await expect(waiting).toContainText('Kim and Sam voted.');
  await renamed('Kim', 'Kimmy'); // What was sent doesn't stay for whoever is next.
  await expect(ballot.getByText('Voting as')).toBeHidden();
  await expect(mark('Uno', 'OK')).toBeChecked();
});

test('the ballot says when you’ll see how it’s going, until you’ve voted', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno'] });
  await open(page, group);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  const ballot = popup(page, 'What do you want to play?');
  const hint = ballot.getByText('You’ll see how it’s going once you’ve voted.');
  const waiting = popup(page, 'The vote is on');
  const who = popup(page, 'Who are you?');
  await expect(hint).toBeVisible();
  await ballot.getByRole('button', { name: 'Send my vote' }).click();
  await who.getByRole('button', { name: 'Sam' }).click();

  await waiting.getByRole('button', { name: 'Change my vote' }).click();
  await expect(ballot).toContainText('Voting as Sam.');
  await expect(hint).toHaveCount(0);
  const title = await ballot.getByRole('heading').boundingBox();
  const games = await ballot.locator('#ballot').boundingBox();
  expect(Math.round(games.y - title.y - title.height), 'the space between the title and the games').toBe(18);

  // Someone who hasn't voted takes over halfway through the change.
  await ballot.getByRole('button', { name: 'Not you?' }).click();
  await who.getByRole('button', { name: 'Alex' }).click();
  await expect(ballot).toContainText('Voting as Alex.');
  await expect(hint).toBeVisible();
  await ballot.getByRole('button', { name: 'Not you?' }).click();
  await who.getByRole('button', { name: 'Sam' }).click();
  await expect(ballot).toContainText('Voting as Sam.');
  await expect(hint).toHaveCount(0);
  await ballot.getByRole('button', { name: 'Back' }).click();

  await waiting.getByRole('button', { name: 'Someone else votes on this device' }).click();
  await who.getByRole('button', { name: 'Kim' }).click();
  await expect(ballot).toContainText('Voting as Kim.');
  await expect(hint).toBeVisible();
});

test('calling off a vote', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno'] });
  await open(page, group);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  await page.getByRole('button', { name: 'Send my vote' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Alex' }).click();
  const waiting = popup(page, 'The vote is on');
  await waiting.getByRole('button', { name: 'Call it off' }).click();
  await expect(waiting.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await waiting.getByRole('button', { name: 'Yes, call it off' }).click();
  await said(page, 'The vote is off.');
  await expect(page.getByRole('button', { name: /vote is on/i })).toHaveCount(0);
});

test('quick taps on the ballot all count', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno', 'Pandemic'], ends: '2100-01-01T04:00:00Z' });
  await open(page, group);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  const ballot = popup(page, 'What do you want to play?');
  const taps = [['Azul', 'Want'], ['Uno', 'Pass'], ['Pandemic', 'Want']].map(([game, mark]) => ballot.getByRole('group', { name: game }).getByText(mark));
  const middles = [];
  for (const tap of taps) {
    const box = await tap.boundingBox();
    middles.push([box.x + box.width / 2, box.y + box.height / 2]);
  }
  await Promise.all(middles.map(([x, y]) => page.touchscreen.tap(x, y)));
  for (const [game, mark] of [['Azul', 'Want'], ['Uno', 'Pass'], ['Pandemic', 'Want']]) {
    await expect(ballot.getByRole('group', { name: game }).getByRole('radio', { name: mark })).toBeChecked();
  }
});

test('asks for news often while it matters, and rarely otherwise', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  // The page asks from setInterval. Here the test makes those calls, each once the one before is done. While the page is
  // busy with an answer it skips a turn, so with a real clock it would depend on how quick the machine is.
  await page.addInitScript(() => {
    const regular = [];
    let passed = 0;
    window.setInterval = (run, ms) => regular.push({ run, ms });
    window.nextSecond = async () => {
      passed += 1000;
      for (const { run, ms } of regular) if (passed % ms === 0) await run();
    };
  });
  await open(page, group);
  let asked = [];
  page.on('request', request => {
    if (request.url().includes('/api/')) asked.push(new URL(request.url()).pathname.replace(/.*[0-9a-f]{48}/, ''));
  });
  const second = () => page.evaluate(() => window.nextSecond());
  const during = async seconds => {
    // It may still be busy with what a tap asked for, so count from the first time it asks by itself.
    asked = [];
    await expect(async () => { await second(); expect(asked).not.toEqual([]); }).toPass({ intervals: [0], timeout: 8000 });
    asked = [];
    for (let at = 0; at < seconds; at++) await second();
    return asked;
  };
  expect(await during(32)).toEqual(['/vote', '/vote']); // Every 16 seconds, for a vote a friend may start.

  await page.getByRole('button', { name: 'Pick a game' }).click();
  await expect(popup(page, 'Who’s here?')).toBeVisible();
  expect(await during(8)).toEqual(['', '']); // The whole group, because a friend may change the games.

  await page.getByRole('button', { name: 'Skip' }).click();
  await popup(page, 'Can’t decide?').getByRole('button', { name: 'Uno' }).click();
  await popup(page, 'Can’t decide?').getByRole('button', { name: 'Azul' }).click();
  await page.getByRole('button', { name: 'Let everyone vote' }).click();
  await expect(popup(page, 'What do you want to play?')).toBeVisible();
  expect(await during(8)).toEqual(['/vote', '/vote']);
});

test('rolling for who goes first from games and after a game roll', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES, games: SHELF }));
  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');
  for (const name of ['Sam', 'Kim']) await tapTile(here, name);
  await here.getByRole('button', { name: 'See the games' }).click();
  const games = popup(page, 'Can’t decide?');

  // Roll from under the list of games.
  await games.getByRole('button', { name: 'Who goes first?' }).click();
  const first = page.getByRole('dialog');
  await expect(first).toHaveAccessibleName(/^(Sam|Kim)$/);
  await expect(first).toContainText('Goes first');
  await expect(first.locator('.die.rolling')).toBeVisible();
  await expect(first.locator('.picked-piece .piece')).toBeVisible();
  const heading = first.getByRole('heading', { level: 2 });
  await expect(heading).toHaveAttribute('aria-live', 'polite');
  await expect(heading).toBeFocused();

  // Same person can come up twice in a row, and everyone has the same chance.
  await page.evaluate(() => { Math.random = () => 0; });
  await first.getByRole('button', { name: 'Roll again' }).click();
  const firstRoll = await heading.textContent();
  expect(['Sam', 'Kim']).toContain(firstRoll);
  await first.getByRole('button', { name: 'Roll again' }).click();
  await expect(heading).toHaveText(firstRoll);
  await page.evaluate(() => { Math.random = () => 0.99; });
  await first.getByRole('button', { name: 'Roll again' }).click();
  const secondRoll = await heading.textContent();
  expect(['Sam', 'Kim']).toContain(secondRoll);
  expect(secondRoll).not.toBe(firstRoll);

  // Back returns to the list of games.
  await first.getByRole('button', { name: 'Back' }).click();
  await expect(games).toBeVisible();

  // Roll for a game, then roll for who goes first, then Back returns to the same game without re-rolling.
  await games.getByRole('button', { name: 'Roll the die' }).click();
  const picked = page.getByRole('dialog');
  await expect(picked).toHaveAccessibleName(/^(Root|Azul)$/);
  const chosenGame = await picked.getByRole('heading', { level: 2 }).textContent();
  await picked.getByRole('button', { name: 'Who goes first?' }).click();
  await expect(first).toHaveAccessibleName(/^(Sam|Kim)$/);
  await first.getByRole('button', { name: 'Back' }).click();
  await expect(picked).toHaveAccessibleName(chosenGame);
  await expect(picked.getByRole('heading', { level: 2 })).toHaveText(chosenGame);

  // Time it from there: with this game and these people, and whoever the die chose starts.
  await page.evaluate(() => { Math.random = () => 0.99; });
  await picked.getByRole('button', { name: 'Who goes first?' }).click();
  const starts = await heading.textContent();
  await first.getByRole('button', { name: 'Back' }).click();
  const timeIt = picked.getByRole('button', { name: 'Time this game Turns on this phone’s hourglass' });
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await wordsFit(timeIt)).toBe(true);
  await timeIt.click();
  const table = page.locator('#round-table');
  await expect(table.getByRole('button', { name: chosenGame, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(table.getByRole('button', { name: /tap to take them off$/ })).toHaveCount(2);
  await expect(table.getByRole('button', { name: `${starts} starts. Roll for who starts` })).toBeVisible();
  await table.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /^Timer/ })).toBeVisible(); // The hourglass is on now.
});

test('rolling for who goes first asks who’s here when skipped or fewer than two ticked, and works after a vote', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES, games: SHELF });
  await open(page, group);
  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');

  // Tick only one person, roll a game, then tap Who goes first?
  await tapTile(here, 'Kim');
  await here.getByRole('button', { name: 'See the games' }).click();
  const games = popup(page, 'Can’t decide?');
  await games.getByRole('button', { name: 'Uno' }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  const picked = page.getByRole('dialog');
  await expect(picked).toHaveAccessibleName(/^(Root|Uno)$/);
  const chosenGame = await picked.getByRole('heading', { level: 2 }).textContent();

  await picked.getByRole('button', { name: 'Who goes first?' }).click();
  const firstHere = popup(page, 'Who’s here?');
  await expect(firstHere.getByRole('checkbox', { name: 'Kim' })).toBeChecked();
  await firstHere.getByRole('button', { name: 'Roll the die' }).click();
  await expect(firstHere.getByRole('alert')).toHaveText('Pick at least two people to roll for.');
  await tapTile(firstHere, 'Alex');
  await firstHere.getByRole('button', { name: 'Roll the die' }).click();
  const first = page.getByRole('dialog');
  await expect(first).toHaveAccessibleName(/^(Kim|Alex)$/);
  await first.getByRole('button', { name: 'Back' }).click();
  await expect(firstHere).toBeVisible();
  await firstHere.getByRole('button', { name: 'Back' }).click();
  await expect(picked).toHaveAccessibleName(chosenGame);

  // The die chose Alex between the two of them. With Sam there too, that no longer counts.
  await page.evaluate(() => { Math.random = () => 0.99; });
  await picked.getByRole('button', { name: 'Who goes first?' }).click();
  await expect(first).toHaveAccessibleName('Alex');
  await page.keyboard.press('Escape');
  for (const screen of [picked, games]) await screen.getByRole('button', { name: 'Back' }).click();
  await tapTile(here, 'Sam');
  await here.getByRole('button', { name: 'See the games' }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  await picked.getByRole('button', { name: /^Time this game/ }).click();
  await expect(page.locator('#round-table').getByRole('button', { name: 'Kim starts. Roll for who starts' })).toBeVisible();

  // After a vote is counted (with Who's here skipped/empty), it asks who's here and returns to the vote result.
  const voteGroup = await newGroup({ plays: GAMES });
  await voteGroup.send('POST', 'start-vote', { games: ['Azul', 'Uno'] });
  await open(page, voteGroup);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  const ballot = popup(page, 'What do you want to play?');
  await ballot.getByRole('group', { name: 'Azul' }).getByRole('radio', { name: 'Want' }).click();
  await ballot.getByRole('group', { name: 'Uno' }).getByRole('radio', { name: 'Pass' }).click();
  await ballot.getByRole('button', { name: 'Send my vote' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await popup(page, 'The vote is on').getByRole('button', { name: 'Count the votes' }).click();
  const result = popup(page, 'Azul');
  await expect(result).toContainText('You’re playing');
  await result.getByRole('button', { name: 'Who goes first?' }).click();
  await expect(firstHere).toBeVisible();
  await firstHere.getByRole('button', { name: 'Roll the die' }).click();
  await expect(firstHere.getByRole('alert')).toHaveText('Pick at least two people to roll for.');
  for (const name of ['Sam', 'Alex']) await tapTile(firstHere, name);
  await firstHere.getByRole('button', { name: 'Roll the die' }).click();
  await expect(first).toHaveAccessibleName(/^(Sam|Alex)$/);
  await first.getByRole('button', { name: 'Back' }).click();
  await expect(firstHere).toBeVisible();
  await firstHere.getByRole('button', { name: 'Back' }).click();
  await expect(result).toBeVisible();

  // Now that 2+ people are ticked, rolling again skips the question and Back goes straight to the vote result.
  await result.getByRole('button', { name: 'Who goes first?' }).click();
  await expect(first).toHaveAccessibleName(/^(Sam|Alex)$/);
  await expect(first.getByRole('button', { name: /^Time this game/ })).toBeVisible();
  await first.getByRole('button', { name: 'Back' }).click();
  await expect(result.getByRole('button', { name: /^Time this game/ })).toBeVisible();
});

test('who goes first is hidden with fewer than two players and works on just-watch links', async ({ page, newGroup }) => {
  // One-player group doesn't see "Who goes first?".
  const solo = await newGroup({ players: ['Kim'], games: [{ game: 'Azul', owners: ['Kim'] }, { game: 'Uno', owners: ['Kim'] }] });
  await open(page, solo);
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  const games = popup(page, 'Can’t decide?');
  await expect(games.getByRole('button', { name: 'Who goes first?' })).toHaveCount(0);
  await games.getByRole('button', { name: 'Azul' }).click();
  await games.getByRole('button', { name: 'Uno' }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  const picked = page.getByRole('dialog');
  await expect(picked).toHaveAccessibleName(/^(Azul|Uno)$/);
  await expect(picked.getByRole('button', { name: 'Who goes first?' })).toHaveCount(0);

  // Just-watch link can roll for who goes first without saving anything.
  const group = await newGroup({ plays: GAMES, games: SHELF });
  await open(page, group.viewKey);
  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');
  for (const name of ['Sam', 'Kim']) await tapTile(here, name);
  await here.getByRole('button', { name: 'See the games' }).click();
  await games.getByRole('button', { name: 'Roll the die' }).click();
  await expect(picked).toHaveAccessibleName(/^(Root|Azul)$/);
  await expect(picked.getByRole('button', { name: 'Log this game' })).toBeHidden();
  await expect(picked.getByRole('button', { name: /^Time this game/ })).toBeHidden();
  await picked.getByRole('button', { name: 'Who goes first?' }).click();
  const first = page.getByRole('dialog');
  await expect(first).toHaveAccessibleName(/^(Sam|Kim)$/);
  await expect(first.getByRole('button', { name: /^Time this game/ })).toBeHidden();
  await expect(first.locator('.picked-piece .piece')).toBeVisible();
});

test('reduced motion skips the roll animation and layout fits 320px, 390px, and 1280px', async ({ page, newGroup }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, await newGroup({ plays: GAMES, games: SHELF }));
  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');
  for (const name of ['Sam', 'Kim']) await tapTile(here, name);
  await here.getByRole('button', { name: 'See the games' }).click();
  await popup(page, 'Can’t decide?').getByRole('button', { name: 'Who goes first?' }).click();

  const first = page.getByRole('dialog');
  await expect(first).toHaveAccessibleName(/^(Sam|Kim)$/);
  const animations = await first.evaluate(dialog => ({
    die: getComputedStyle(dialog.querySelector('.die')).animationName,
    piece: getComputedStyle(dialog.querySelector('.picked-piece')).animationName,
    heading: getComputedStyle(dialog.querySelector('h2')).animationName,
    opacity: getComputedStyle(dialog.querySelector('h2')).opacity,
  }));
  expect(animations).toEqual({ die: 'none', piece: 'none', heading: 'none', opacity: '1' });
  await expect(first.getByRole('heading', { level: 2 })).toHaveAttribute('aria-live', 'polite');
  await expect(first.getByRole('heading', { level: 2 })).toBeFocused();

  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const fits = await first.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth);
    expect(fits, `no horizontal overflow at ${width}px`).toBe(true);
    await expect(first.locator('.picked-piece .piece')).toBeVisible();
    await expect(first.getByRole('button', { name: 'Roll again' })).toBeVisible();
  }
});
