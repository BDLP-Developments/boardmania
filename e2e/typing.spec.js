const { test, expect, GAMES, open, friendChangesHalfway, popup, tapTile } = require('./app');

test('what someone types stays when a friend’s change arrives halfway', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Uno', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  let changes = 0;
  const type = async (box, words, ask) => {
    const name = `Table ${++changes}`;
    await friendChangesHalfway(page, group, name, ask);
    await box.fill(words);
    await expect(page).toHaveTitle(`${name} · Boardmania`); // The friend's change is on the page too.
    await expect(box).toHaveValue(words);
  };

  // Opening it asks for the group too, so that's the answer to hold back.
  await type(page.getByLabel('Something else'), 'Spirit Island', () => page.getByRole('button', { name: 'Log a game' }).click());
  await type(page.getByLabel('Another type'), 'Co-op');
  await page.getByLabel('Someone else').fill('Sam');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  for (const name of ['Sam', 'Kim']) await tapTile(popup(page, 'Who played Spirit Island?'), name);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Add scores' }).click();
  await type(page.getByRole('group', { name: 'Scores' }).getByLabel('Sam'), '71');
  await page.getByRole('button', { name: 'Add a note' }).click();
  await type(page.getByLabel('What happened?'), 'Windy.');
  await page.getByRole('button', { name: 'Close' }).click();
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Leave' }).click();

  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await type(page.getByLabel('Someone new?'), 'Robin');
  await page.getByRole('button', { name: 'Close' }).click();
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Leave' }).click();

  const games = popup(page, 'Can’t decide?');
  await type(games.getByLabel('Another game'), 'Pandemic', async () => {
    await page.getByRole('button', { name: 'Pick a game' }).click(); // Asks for the group as well.
    await page.getByRole('button', { name: 'Skip' }).click();
  });
  await games.getByRole('button', { name: 'Uno' }).click();
  await page.getByRole('button', { name: 'Roll the die' }).click();
  // Only here can the names change while someone's adding one: it starts with the players, and they haven't tapped any yet.
  await type(page.getByLabel('Add someone'), 'Robin', () => page.getByRole('button', { name: 'Log this game' }).click());
});

test('a note stays when a photo turns out halfway not to open', { tag: '@both' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Log a game' }).click();
  await page.getByLabel('Name of the game').fill('Chess');
  await page.getByLabel('Someone else').fill('Sam');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await popup(page, 'Who played Chess?').getByLabel('Add someone').fill('Robin');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Add a note' }).click();
  await page.evaluate(() => { // Says that it can't open the photo once they type.
    const typed = new Promise(done => { window.addEventListener('input', event => { if (event.target.id === 'note') done(); }, true); });
    HTMLImageElement.prototype.decode = async () => {
      await typed;
      throw new Error('Not a picture');
    };
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('Not a picture') });
  await expect(page.getByRole('button', { name: 'Save game' })).toBeDisabled(); // Busy with the photo.
  await page.getByLabel('What happened?').fill('Windy.');
  await expect(popup(page, /^Who won/).getByRole('alert')).toHaveText('We couldn’t open one of those photos. Try another one.');
  await expect(page.getByLabel('What happened?')).toHaveValue('Windy.');
});

test('what someone types stays when they’re just back and an answer from before arrives halfway', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  const outOfSight = hidden => page.evaluate(now => { Object.defineProperty(document, 'hidden', { configurable: true, value: now }); }, hidden);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await friendChangesHalfway(page, group, 'Table 1', async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await outOfSight(true);
  });
  await outOfSight(false);
  await page.getByLabel('Someone new?').fill('Robin');
  await expect(page).toHaveTitle('Table 1 · Boardmania');
  await expect(page.getByLabel('Someone new?')).toHaveValue('Robin');
});
