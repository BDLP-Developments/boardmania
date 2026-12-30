const { test, expect, GAMES, open, friendChangesHalfway, popup, tapTile } = require('./app');

test('what someone types stays when a friend’s change arrives halfway', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  let changes = 0;
  const type = async (box, words) => {
    const name = `Table ${++changes}`;
    await friendChangesHalfway(page, group, name);
    await box.fill(words);
    await expect(page).toHaveTitle(`${name} · Boardmania`); // The friend's change is on the page too.
    await expect(box).toHaveValue(words);
  };

  await page.getByRole('button', { name: 'Log a game' }).click();
  await type(page.getByLabel('Something else'), 'Spirit Island');
  await type(page.getByLabel('Another type'), 'Co-op');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const who = popup(page, 'Who played Spirit Island?');
  for (const box of await who.getByRole('checkbox').all()) if (await box.isChecked()) await box.locator('..').click();
  for (const name of ['Sam', 'Kim']) await tapTile(who, name);
  await type(who.getByLabel('Add someone'), 'Robin');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Add scores' }).click();
  await type(page.getByRole('group', { name: 'Scores' }).getByLabel('Sam'), '71');
  await page.getByRole('button', { name: 'Add a note' }).click();
  await type(page.getByLabel('What happened?'), 'Windy.');
  await page.getByRole('button', { name: 'Close' }).click();
  await popup(page, 'Leave without saving?').getByRole('button', { name: 'Leave' }).click();

  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await type(page.getByLabel('Someone new?'), 'Robin');
});

test('a note stays when a photo turns out halfway not to open', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Log a game' }).click();
  await page.getByLabel('Something else').fill('Chess');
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
