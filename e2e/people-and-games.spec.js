const { test, expect, GAMES, open, popup, said, tapTile } = require('./app');

test('adding a player, changing their piece, renaming them, and merging two', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  await players.getByLabel('Someone new?').fill('Robin, Samuel');
  await players.getByRole('button', { name: 'Add' }).click();
  await said(page, 'Robin and Samuel are on the list.');
  await expect(players.getByLabel('Someone new?')).toBeFocused();
  await expect(players.getByRole('listitem')).toContainText(['Alex', 'Kim', 'Robin', 'Sam', 'Samuel']);

  await players.getByRole('button', { name: /Robin/ }).click();
  await expect(popup(page, 'Robin')).toContainText('No games yet.');
  await popup(page, 'Robin').getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = popup(page, 'Edit Robin');
  await edit.getByLabel('Name').fill('Robyn');
  await edit.getByRole('button', { name: 'Change piece' }).click();
  const piece = popup(page, 'Robin’s piece');
  await tapTile(piece, 'Red');
  await tapTile(piece, 'Pawn');
  await expect(piece.getByRole('alert')).toHaveText('Alex has that one. Try another color or shape.');
  await expect(piece.getByRole('button', { name: 'Use this piece' })).toBeHidden();
  await tapTile(piece, 'Cat');
  await piece.getByRole('button', { name: 'Use this piece' }).click();
  await expect(edit.getByLabel('Name')).toHaveValue('Robyn');
  await edit.getByRole('button', { name: 'Save name' }).click();
  await said(page, 'Robin is now Robyn.');
  await expect(popup(page, 'Robyn')).toBeVisible();
  expect((await group.read()).pieces).toEqual([{ name: 'robyn', color: 0, shape: 5 }]);

  await page.getByRole('button', { name: 'Back' }).click();
  await players.getByRole('button', { name: /Samuel/ }).click();
  await popup(page, 'Samuel').getByRole('button', { name: 'Edit', exact: true }).click();
  await popup(page, 'Edit Samuel').getByRole('button', { name: 'Sam', exact: true }).click();
  const merge = popup(page, 'Is Samuel really Sam?');
  await merge.getByRole('button', { name: 'No, keep them apart' }).click();
  await popup(page, 'Edit Samuel').getByRole('button', { name: 'Sam', exact: true }).click();
  await merge.getByRole('button', { name: 'Yes, same person' }).click();
  await said(page, 'Samuel is now part of Sam.');
  await expect(popup(page, 'Sam')).toContainText('3 wins in 5 games, all time');

  await page.getByRole('button', { name: 'Back' }).click();
  await players.getByRole('button', { name: /Robyn/ }).click();
  await popup(page, 'Robyn').getByRole('button', { name: 'Take them off the list' }).click();
  await said(page, 'Robyn is off the list.');
  await expect(players.getByRole('listitem')).toHaveCount(3);
});

test('a player’s page, with how they do by type and over time', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('list').getByRole('button', { name: /^Sam/ }).click();
  const sam = popup(page, 'Sam');
  await expect(sam).toContainText('Champion of Uno');
  await expect(sam.getByRole('img', { name: /Strategy: won 1 of 2/ })).toBeVisible();
  const results = sam.getByRole('slider', { name: 'Results, oldest first' });
  await expect(sam).toContainText('2nd of 3');
  await results.press('ArrowLeft');
  await expect(sam).toContainText('Fri, Nov 7: 1st of 3, 71 points.');
  await expect(results).toHaveAttribute('aria-valuenow', '1');
  await sam.getByLabel('Show').selectOption('by points');
  await expect(sam).toContainText('Fri, Nov 21: 2nd of 3, 52 points.');
  await sam.getByLabel('Game', { exact: true }).selectOption('Pandemic');
  await expect(sam).toContainText('Nothing to draw for Pandemic yet.');
  await sam.getByRole('button', { name: 'Close' }).click();
  await expect(sam).toBeHidden();
});

// Alex beats Sam 3 times and loses once, but Kim leads this month and in Uno.
const RIVALS = [
  ...['2024-03-01', '2024-03-08', '2024-03-15'].map(date => ({ game: 'Azul', date, players: ['Alex', 'Sam'], winners: ['Alex'], scores: [60, 50], tags: ['Strategy'] })),
  { game: 'Azul', date: '2024-03-22', players: ['Alex', 'Sam'], winners: ['Sam'], scores: [40, 50] },
  ...['2025-12-05', '2025-12-12'].map(date => ({ game: 'Uno', date, players: ['Kim', 'Sam'], winners: ['Kim'], tags: ['Cards'] })),
];
const openPlayer = async (page, name) => {
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await page.locator('#player-list button').filter({ hasText: name }).click();
  return popup(page, name);
};
const refresh = page => page.evaluate(() => window.dispatchEvent(new Event('online')));

test('a player’s nemesis, and going to Rivals and back', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: RIVALS }));
  // Everything they can pick for the race, none of which has a game of Alex's in it.
  await page.getByLabel('Type of game').selectOption('Cards');
  await page.getByLabel('Game', { exact: true }).selectOption('Uno');
  await page.getByLabel('Count wins from').selectOption('pick dates');
  await page.getByLabel('From', { exact: true }).fill('2025-12-01');
  await page.getByLabel('To', { exact: true }).fill('2025-12-20');
  const race = page.locator('#race');
  await expect(race.getByRole('listitem')).toHaveCount(2);
  // They like to compare by place.
  await page.getByRole('button', { name: 'Rivals' }).click();
  const rivals = popup(page, 'Rivals');
  await rivals.getByLabel('Compare').selectOption('by place');
  await rivals.getByRole('button', { name: 'Close' }).click();

  const sam = await openPlayer(page, 'Sam');
  await expect(sam.locator('#player-nemesis')).toHaveText('Nemesis: Alex, who leads 3–1');
  await sam.getByRole('button', { name: 'Alex' }).click();
  await expect(sam).toBeHidden();
  await expect(rivals.getByRole('heading', { name: 'Rivals' })).toBeFocused(); // Not a picker: iPhones open one that gets the focus.
  await expect(rivals.locator('#rivals-period')).toHaveText('All time');
  await expect(rivals.getByLabel('First player')).toHaveValue('Alex');
  await expect(rivals.getByLabel('Second player')).toHaveValue('Sam');
  await expect(rivals.locator('#duel-score')).toHaveText('3 – 1');
  await expect(rivals.getByLabel('Compare')).toHaveValue('wins');

  await rivals.getByRole('button', { name: 'Back' }).click();
  await expect(rivals).toBeHidden();
  await expect(sam.getByRole('heading', { name: 'Sam' })).toBeFocused();
  await sam.getByRole('button', { name: 'Back' }).click(); // To the list they came from.
  await popup(page, 'Players').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Count wins from')).toHaveValue('custom');
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2025-12-01');
  await expect(page.getByLabel('To', { exact: true })).toHaveValue('2025-12-20');
  await expect(page.getByLabel('Type of game')).toHaveValue('Cards');
  await expect(page.getByLabel('Game', { exact: true })).toHaveValue('Uno');
  await expect(race.getByRole('listitem')).toHaveCount(2);
  // Opened from the group, it follows the race again.
  await page.getByRole('button', { name: 'Rivals' }).click();
  await expect(rivals.locator('#rivals-period')).toContainText('Uno');
  await expect(rivals.getByLabel('Compare')).toHaveValue('place');
  await expect(rivals.getByLabel('First player')).toHaveValue('Kim');
});

test('a friend’s games change the nemesis while the page is open', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: RIVALS });
  await open(page, group);
  const sam = await openPlayer(page, 'Sam');
  const line = sam.locator('#player-nemesis');
  await expect(line).toHaveText('Nemesis: Alex, who leads 3–1');
  const log = (winner, loser) => group.send('POST', 'plays', { game: 'Uno', date: '2025-12-29', players: [winner, loser], winners: [winner] });
  await log('Kim', 'Sam');
  await refresh(page);
  await expect(line).toHaveText('Nemesis: Kim, who leads 3–0'); // As many losses, but Sam never beat Kim.
  await log('Sam', 'Kim');
  await refresh(page);
  await expect(line).toHaveText(/^Nemeses: (Alex and Kim|Kim and Alex), who each lead 3–1$/);
  await sam.getByRole('button', { name: 'Kim' }).click();
  const rivals = popup(page, 'Rivals');
  await expect(rivals.locator('#duel-score')).toHaveText('3 – 1');
  await log('Sam', 'Kim');
  await log('Sam', 'Kim');
  await log('Sam', 'Alex');
  await log('Sam', 'Alex');
  await refresh(page);
  await expect(rivals.locator('#duel-score')).toHaveText('3 – 3');
  await page.keyboard.press('Escape');
  await expect(sam.getByRole('heading', { name: 'Sam' })).toBeFocused();
  await expect(line).toHaveCount(0); // Nobody leads any more.
});

test('on a narrow phone, a tap at the edge of one of three nemeses opens that one', async ({ page, newGroup }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const names = ['Alexandra', 'Charlotte', 'Theodore'];
  await open(page, await newGroup({ plays: names.flatMap(name => Array.from({ length: 3 }, () => ({ game: 'Azul', date: '2025-12-01', players: [name, 'Sam'], winners: [name] }))) }));
  const sam = await openPlayer(page, 'Sam');
  const rivals = popup(page, 'Rivals');
  const tops = new Set();
  for (const name of names) {
    for (const [across, down] of [[0.05, 'top'], [0.95, 'bottom']]) {
      const { x, y, width, height } = await sam.getByRole('button', { name }).boundingBox();
      tops.add(y);
      expect(height).toBeGreaterThanOrEqual(32);
      await page.mouse.click(x + width * across, down === 'top' ? y + 2 : y + height - 2);
      await expect(rivals.getByLabel('First player')).toHaveValue(name);
      await rivals.getByRole('button', { name: 'Back' }).click();
      await expect(rivals).toBeHidden();
    }
  }
  expect(tops.size).toBeGreaterThan(1); // They only get in each other's way on lines of their own.
});

test('adding a game, giving it stars, and editing it', async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Uno', owners: ['Sam'] }, { game: 'Azul', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const games = popup(page, 'Inventory');
  await expect(games.getByRole('button', { name: /Pandemic/ })).toHaveCount(0);
  await games.getByRole('button', { name: 'Add a game' }).click();
  const add = popup(page, 'Add a game');
  await expect(add.getByLabel('Name', { exact: true })).toBeFocused();
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('Enter the name of a game.');
  await add.getByLabel('Name', { exact: true }).fill('uno');
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('Choose or add at least one owner.');
  await expect(add.getByLabel('Someone else')).toBeFocused();
  await add.getByRole('button', { name: 'Kim' }).click();
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('You already have Uno.');
  await add.getByLabel('Name', { exact: true }).fill('Root');
  await add.getByRole('button', { name: 'Strategy' }).click();
  await add.getByRole('button', { name: 'Add another' }).click();
  await said(page, 'Root is on the list.');
  await expect(add.getByLabel('Name', { exact: true })).toHaveValue('');
  await expect(add.getByRole('button', { name: 'Kim' })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByRole('button', { name: 'Strategy' })).toHaveAttribute('aria-pressed', 'false');
  await add.getByLabel('Name', { exact: true }).fill('Wingspan');
  await add.getByLabel('Someone else').fill('Robin');
  await add.getByRole('button', { name: 'Add game' }).click();
  await said(page, 'Wingspan is on the list.');
  await expect(games.getByRole('button', { name: /Wingspan.*Owned by Kim and Robin.*0 plays this year/ })).toBeVisible();

  await games.getByRole('button', { name: /Azul/ }).click();
  const azul = popup(page, 'Azul');
  await expect(azul).toContainText('Kim is the champion');
  await azul.getByRole('button', { name: '4 stars' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  await expect(azul).toContainText('4.0 stars from 1 player');
  await expect(azul.getByRole('button', { name: '4 stars' })).toBeFocused();
  await expect(azul).toContainText('Your rating, Sam. Tap it again to take it back.');
  await azul.getByRole('button', { name: '4 stars' }).click();
  await expect(azul).toContainText('Did you like it?');
  await azul.getByRole('button', { name: '5 stars' }).click();
  await expect(azul).toContainText('5.0 stars from 1 player');

  await azul.getByRole('button', { name: 'Edit', exact: true }).click();
  const edit = popup(page, 'Edit Azul');
  await edit.getByLabel('Name', { exact: true }).fill('Azul Duel');
  await edit.getByRole('button', { name: 'Fewest points' }).click();
  await edit.getByLabel('Another type').fill('Tiles');
  await edit.getByRole('button', { name: 'Save' }).click();
  await said(page, 'Azul is now Azul Duel.');
  await expect(popup(page, 'Azul Duel')).toContainText('The fewest points win.');
  await expect(popup(page, 'Azul Duel')).toContainText('StrategyTiles');
  await page.getByRole('button', { name: 'Back' }).click();
  await games.getByRole('button', { name: /Root/ }).click();
  await popup(page, 'Root').getByRole('button', { name: 'Take it off the list' }).click();
  await said(page, 'Root is off the list.');
  await games.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Azul Duel/ })).toHaveCount(2);
});

test('adding a game they played under another spelling keeps its plays, unless it’s another game', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: [{ ...GAMES[2], game: 'Café' }, GAMES[2]] }); // Logged before games had owners.
  await open(page, group);
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const games = popup(page, 'Inventory');
  const add = popup(page, 'Add a game');
  const name = add.getByLabel('Name', { exact: true });
  await games.getByRole('button', { name: 'Add a game' }).click();
  await name.fill('Cafe');
  await add.getByRole('button', { name: 'Sam' }).click();
  await add.getByRole('button', { name: 'Add another' }).click();
  await expect(add.getByRole('alert')).toHaveText('Your group calls this Café, so that’s the name now. Tap again to add it, or change the name back.');
  await expect(name).toHaveValue('Café');
  await add.getByRole('button', { name: 'Add another' }).click();
  await said(page, 'Café is on the list.');
  await name.fill('Cafe');
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('You already have Café.');
  await name.fill('Uno!');
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(name).toHaveValue('Uno');
  await name.fill('Uno!');
  await add.getByRole('button', { name: 'Add game' }).click();
  await said(page, 'Uno! is on the list.');
  await expect(games.getByRole('listitem')).toHaveCount(2);
  await expect(games.getByRole('button', { name: /Café.*Owned by Sam.*1 play this year/ })).toBeVisible();
  await expect(games.getByRole('button', { name: /Uno!.*0 plays this year/ })).toBeVisible();
  await games.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Log a game' }).click();
  await expect(popup(page, 'What did you play?').getByRole('button', { name: 'Café', exact: true })).toBeVisible();
});

test('two quick taps on the stars, on a slow connection', async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Uno', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  let goOn;
  const slow = new Promise(done => { goOn = done; });
  await page.route('**/rating', async route => { await slow; await route.continue(); });
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await popup(page, 'Inventory').getByRole('button', { name: /Uno/ }).click();
  const uno = popup(page, 'Uno');
  await uno.getByRole('button', { name: '2 stars' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await expect(uno.getByRole('button', { name: '5 stars' })).toBeDisabled();
  await uno.getByRole('button', { name: '5 stars' }).click({ force: true });
  goOn();
  await expect(uno).toContainText('2.0 stars from 1 player');
  expect((await group.read()).ratings).toEqual([{ game: 'uno', player: 'kim', stars: 2 }]);
});

test('friends’ changes show up without losing what someone is typing', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  await players.getByLabel('Someone new?').fill('Rob');
  await group.send('POST', 'add-players', { names: ['Zoe'] });
  await group.send('POST', 'plays', { game: 'Chess', date: '2025-12-30', players: ['Kim', 'Alex'], winners: ['Kim'], by: 'Kim' });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(players.getByRole('button', { name: /Zoe/ })).toBeVisible();
  await expect(players.getByLabel('Someone new?')).toHaveValue('Rob');
  await players.getByRole('button', { name: 'Close' }).click();
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.locator('#race').getByRole('button', { name: /^Alex/ })).toContainText('1 win in 5 games');
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Chess/ })).toContainText('Kim beat Alex');
});

const THIRTY = Array.from({ length: 30 }, (_, at) => `Friend ${String(at + 1).padStart(2, '0')}`);
const THIRTY_GAMES = Array.from({ length: 30 }, (_, at) => ({ owners: ['Friend 01'], game: `Game ${String(at + 1).padStart(2, '0')}` }));

// Whether nothing covers it: what someone would touch in its middle is the thing itself.
const inReach = thing => expect.poll(() => thing.evaluate(node => {
  const box = node.getBoundingClientRect();
  return [box.top + 1, box.top + box.height / 2, box.bottom - 1].every(y => node.contains(document.elementFromPoint(box.left + box.width / 2, y)));
})).toBe(true);
const scrolled = dialog => dialog.evaluate(node => node.scrollTop);
const toEnd = dialog => dialog.evaluate(node => { node.scrollTop = node.scrollHeight; });
const isBelow = async (lower, upper) => {
  const [low, high] = [await lower.boundingBox(), await upper.boundingBox()];
  expect(low.y).toBeGreaterThanOrEqual(high.y + high.height);
};

test('with 30 players, adding someone stays in sight below them, and so does what went wrong', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load/);
  await open(page, await newGroup({ players: THIRTY }));
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  const box = players.getByLabel('Someone new?');
  const add = players.getByRole('button', { name: 'Add', exact: true });
  await inReach(box);
  await inReach(add);
  expect(await scrolled(players)).toBe(0);

  // Somewhere down the list, which stays there while they add a few people in a row.
  await players.evaluate(node => { node.scrollTop = 400; });
  await box.click();
  for (const name of ['Zed', 'Zoe']) {
    await box.pressSequentially(name);
    if (name === 'Zed') await add.click();
    else await box.press('Enter');
    await said(page, `${name} is on the list.`);
    await expect(box).toHaveValue('');
    await expect(box).toBeFocused();
    expect(await scrolled(players)).toBe(400);
  }

  await toEnd(players);
  const last = players.getByRole('button', { name: /Zoe/ });
  await inReach(last);
  await isBelow(box, last);

  await page.route('**/add-players', route => route.abort());
  await box.fill('Robin');
  await add.click();
  await expect(players.getByRole('alert')).not.toBeEmpty();
  await inReach(players.getByRole('alert'));
  await inReach(box);
  await expect(box).toHaveValue('Robin');
  await toEnd(players);
  await inReach(last); // It hides no names.
  await last.click();
  await expect(popup(page, 'Zoe')).toBeVisible();
});

test('with 30 games, adding one stays in sight below them', async ({ page, newGroup }) => {
  await open(page, await newGroup({ games: THIRTY_GAMES }));
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const games = popup(page, 'Inventory');
  const add = games.getByRole('button', { name: 'Add a game' });
  await inReach(add);
  expect(await scrolled(games)).toBe(0);
  await toEnd(games);
  const last = games.getByRole('button', { name: /Game 30/ });
  await inReach(last);
  await isBelow(add, last);
  await last.click();
  await expect(popup(page, 'Game 30')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await add.click();
  await expect(popup(page, 'Add a game').getByLabel('Name', { exact: true })).toBeFocused();
});

test('Tab goes down the list of players first, and never behind what’s below it', async ({ page, newGroup, browserName }) => {
  const next = browserName === 'webkit' ? 'Alt+Tab' : 'Tab'; // Safari only goes to buttons with Option held.
  await open(page, await newGroup({ players: THIRTY }));
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  await expect(players.getByRole('heading', { name: 'Players' })).toBeFocused();
  for (const name of THIRTY) {
    await page.keyboard.press(next);
    const button = players.getByRole('button', { name: new RegExp(name) });
    await expect(button).toBeFocused();
    await inReach(button);
  }
  await page.keyboard.press(next);
  const box = players.getByLabel('Someone new?');
  await expect(box).toBeFocused();
  await inReach(box);
});

test('an empty list has adding right under it, and a just-watch link has no bar', async ({ page, phone, newGroup }) => {
  const empty = await newGroup();
  await open(page, empty);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  await isBelow(players.getByText('Someone new?'), players.getByText('Nobody here yet.'));
  await inReach(players.getByLabel('Someone new?'));
  await players.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  const games = popup(page, 'Inventory');
  await isBelow(games.getByRole('button', { name: 'Add a game' }), games.getByText('No games here yet.'));

  const watcher = await phone();
  const { viewKey } = await newGroup({ players: THIRTY, games: THIRTY_GAMES });
  await open(watcher, viewKey);
  for (const [what, last] of [['Players', /Friend 30/], ['Inventory', /Game 30/]]) {
    await watcher.getByRole('button', { name: what, exact: true }).click();
    const dialog = popup(watcher, what);
    await expect(dialog.getByLabel('Someone new?')).toBeHidden();
    await expect(dialog.getByRole('button', { name: /^Add/ })).toBeHidden();
    await expect(dialog.locator('.save-bar')).toBeHidden();
    await toEnd(dialog);
    await inReach(dialog.getByRole('button', { name: last }));
    await dialog.getByRole('button', { name: 'Close' }).click();
  }
});

// Sam and Kim have a rank in Azul, and Alex needs more turns. Nobody was timed in Uno.
const TIMED = [
  { game: 'Azul', date: '2025-12-05', players: ['Sam', 'Kim', 'Alex', 'Lee'], winners: ['Sam'], times: [{ ms: 700000, turns: 20 }, { ms: 650000, turns: 10 }, { ms: 60000, turns: 3 }, null] },
  { game: 'Uno', date: '2025-12-12', players: ['Sam', 'Kim'], winners: ['Kim'] },
];

test('average turns and the ranking for a game, with a link to just watch', async ({ page, newGroup }) => {
  const { viewKey } = await newGroup({ plays: TIMED });
  await open(page, viewKey);
  const sam = await openPlayer(page, 'Sam');
  await expect(sam.getByRole('list', { name: 'Average turn' }).getByRole('listitem')).toHaveText(['Azul35 seconds a turn1st of 2. 20 turns timed.']);
  await sam.getByRole('button', { name: /^Azul/ }).click();
  const ranking = popup(page, 'Turn times');
  await expect(ranking.getByRole('heading', { name: 'Turn times' })).toBeFocused();
  await expect(ranking.getByRole('group', { name: 'Game' }).getByRole('button')).toHaveText(['Azul']); // Not Uno.
  await expect(ranking.getByRole('list', { name: 'From quickest to slowest' }).getByRole('button')).toHaveText(['35sSSam1st', '1:05KKim2nd']);
  await expect(ranking.getByRole('button', { name: 'Kim, 2nd, 1 minute 5 seconds a turn' })).toBeVisible();
  await expect(ranking.getByRole('list', { name: 'Not enough turns for a rank yet' }).getByRole('listitem')).toHaveText(['AAlex20 seconds a turn7 more turns for a rank']);
  await ranking.getByRole('button', { name: /Alex/ }).click();
  await expect(ranking).toBeHidden();
  await popup(page, 'Alex').getByRole('button', { name: /^Azul/ }).click();
  await ranking.getByRole('button', { name: 'Back' }).click();
  await expect(popup(page, 'Alex').getByRole('heading', { name: 'Alex' })).toBeFocused();
  await popup(page, 'Alex').getByRole('button', { name: 'Back' }).click(); // To the list they came from.
  await page.locator('#player-list button').filter({ hasText: 'Lee' }).click();
  await expect(popup(page, 'Lee').locator('#player-wins')).toBeVisible();
  await expect(popup(page, 'Lee')).not.toContainText('Average turn');
});

test.describe('on a computer with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 844 }, hasTouch: false });

  test('the ranking opens with its game in sight, and the header covers nothing', { tag: '@chromium' }, async ({ page, newGroup }) => {
    const names = ['Azul', 'Catan', 'Everdell', 'Pandemic', 'Root', 'Terraforming Mars', 'Ticket to Ride', 'Wingspan'];
    await open(page, await newGroup({ games: names.map(game => ({ game, owners: ['Sam'] })), plays: names.map(game => ({ ...TIMED[0], game })) }));
    await page.getByRole('button', { name: 'Inventory', exact: true }).click();
    await popup(page, 'Inventory').getByRole('button', { name: /Wingspan/ }).click();
    await popup(page, 'Wingspan').getByRole('button', { name: 'See the turn times' }).click();
    const ranking = popup(page, 'Turn times');
    await expect(ranking.getByRole('button', { name: 'Wingspan' })).toBeInViewport({ ratio: 0.99 });
    const [header, room] = await ranking.evaluate(dialog => [dialog.querySelector('header').offsetHeight, parseFloat(getComputedStyle(dialog).scrollPaddingTop)]);
    expect(header).toBeLessThanOrEqual(room); // Whatever gets the focus stops below it.
  });
});

test('Inventory counts plays this calendar year and keeps the lifetime total on the game', { tag: '@both' }, async ({ page, newGroup }) => {
  const plays = [
    { ...GAMES[0], date: '2024-12-31' },
    { ...GAMES[1], date: '2025-01-01', winners: ['Alex', 'Kim'], scores: [66, 52, 66] },
  ];
  await open(page, await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays }));
  await page.getByLabel('Count wins from').selectOption('this month');
  await page.getByRole('button', { name: 'Inventory' }).click();
  await popup(page, 'Inventory').getByRole('button', { name: /Azul.*1 play this year/ }).click();
  await expect(popup(page, 'Azul')).toContainText('2 plays. Last played');
});
