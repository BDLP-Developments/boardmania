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

test('adding a game, giving it stars, and editing it', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  const games = popup(page, 'Games');
  await games.getByRole('button', { name: 'Add a game' }).click();
  const add = popup(page, 'Add a game');
  await expect(add.getByLabel('Name', { exact: true })).toBeFocused();
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('Enter the name of a game.');
  await add.getByLabel('Name', { exact: true }).fill('uno');
  await add.getByRole('button', { name: 'Add game' }).click();
  await expect(add.getByRole('alert')).toHaveText('You already have Uno.');
  await add.getByLabel('Name', { exact: true }).fill('Root');
  await add.getByRole('button', { name: 'Strategy' }).click();
  await add.getByRole('button', { name: 'Kim' }).click();
  await add.getByRole('button', { name: 'Add another' }).click();
  await said(page, 'Root is on the list.');
  await expect(add.getByLabel('Name', { exact: true })).toHaveValue('');
  await expect(add.getByRole('button', { name: 'Kim' })).toHaveAttribute('aria-pressed', 'true');
  await expect(add.getByRole('button', { name: 'Strategy' })).toHaveAttribute('aria-pressed', 'false');
  await add.getByLabel('Name', { exact: true }).fill('Wingspan');
  await add.getByLabel('Someone else').fill('Robin');
  await add.getByRole('button', { name: 'Add game' }).click();
  await said(page, 'Wingspan is on the list.');
  await expect(games.getByRole('button', { name: /Wingspan.*Owned by Kim and Robin.*Unplayed/ })).toBeVisible();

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
  await expect(page.getByRole('button', { name: /^Azul Duel/ })).toHaveCount(2);
});

test('two quick taps on the stars, on a slow connection', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.route('**/rating', async route => { await new Promise(done => { setTimeout(done, 400); }); await route.continue(); });
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await popup(page, 'Games').getByRole('button', { name: /Uno/ }).click();
  const uno = popup(page, 'Uno');
  await uno.getByRole('button', { name: '2 stars' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await expect(uno.getByRole('button', { name: '5 stars' })).toBeDisabled();
  await uno.getByRole('button', { name: '5 stars' }).click({ force: true });
  await expect(uno).toContainText('2.0 stars from 1 player');
  expect((await group.read()).ratings).toEqual([{ game: 'uno', player: 'kim', stars: 2 }]);
});

test('a friend’s change shows up without losing what someone is typing', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const players = popup(page, 'Players');
  await players.getByLabel('Someone new?').fill('Rob');
  await group.send('POST', 'add-players', { names: ['Zoe'] });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(players.getByRole('button', { name: /Zoe/ })).toBeVisible();
  await expect(players.getByLabel('Someone new?')).toHaveValue('Rob');
});
