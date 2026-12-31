const { test, expect, GAMES, open, popup, said } = require('./app');

const race = page => page.getByRole('listitem').filter({ hasText: /wins? in/ });

test('filtering the race by date, type and game', { tag: '@both' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await expect(race(page)).toContainText(['Sam3 wins in 5 games', 'Kim2 wins in 4 games', 'Alex1 win in 4 games']);
  await expect(page.getByText('5 games played. Azul hits the table most, 2 times so far.')).toBeVisible();
  await page.getByLabel('Count wins from').selectOption('this month');
  await expect(race(page)).toContainText(['Sam2 wins in 2 games', 'Kim1 win in 1 game', 'Alex0 wins in 1 game']);
  await page.getByLabel('Count wins from').selectOption('last year');
  await expect(page.getByText('No games in this stretch.')).toBeVisible();
  await page.getByLabel('Count wins from').selectOption('pick dates');
  await page.getByRole('textbox', { name: 'From' }).fill('2025-11-01');
  await page.getByRole('textbox', { name: 'To' }).fill('2025-11-30');
  await expect(page.getByText('2 games played. Azul hits the table most')).toBeVisible();
  await page.getByLabel('Count wins from').selectOption('all time');
  await page.getByLabel('Type of game').selectOption('Party');
  await expect(race(page)).toContainText(['Alex1 win in 2 games', 'Sam1 win in 2 games']);
  await expect(page.getByRole('region', { name: 'The Table' }).getByLabel('Game', { exact: true }).getByRole('option')).toHaveText(['every game', 'Uno']);
  await page.getByRole('button', { name: 'Party only. Show all' }).click();
  await page.getByRole('region', { name: 'The Table' }).getByLabel('Game', { exact: true }).selectOption('Azul');
  await expect(page.getByText('2 games played so far.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Uno/ })).toHaveCount(0);
});

test('a long race and many game nights unfold', async ({ page, newGroup }) => {
  const names = ['Ada', 'Ben', 'Cas', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal'];
  const plays = Array.from({ length: 10 }, (_, index) => ({ game: 'Chess', date: `2025-12-${String(index + 1).padStart(2, '0')}`, players: names, winners: [names[index % 8]] }));
  await open(page, await newGroup({ plays }));
  await expect(race(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'Show all 8 players' }).click();
  await expect(race(page)).toHaveCount(8);
  await page.getByRole('button', { name: 'Show the top five' }).click();
  await expect(race(page)).toHaveCount(5);
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(6);
  await page.getByRole('button', { name: 'Show older games' }).click();
  await expect(page.getByRole('heading', { level: 3 })).toHaveCount(10);
});

test('racing in seasons, with a trophy for the last one', { tag: '@both' }, async ({ page, newGroup }) => {
  const autumn = Array.from({ length: 5 }, (_, index) => ({ game: 'Chess', date: `2025-09-0${index + 1}`, players: ['Sam', 'Kim'], winners: [index ? 'Kim' : 'Sam'] }));
  const group = await newGroup({ plays: [...autumn, ...GAMES] });
  await open(page, group);
  await page.getByLabel('Count wins from').selectOption('seasons…');
  const seasons = popup(page, 'Race in seasons');
  await expect(seasons.getByRole('radio', { name: 'No seasons' })).toBeChecked();
  await seasons.getByRole('radio', { name: '3 months' }).click();
  await expect(seasons).toContainText('This season would be Oct–Dec 2025.');
  await seasons.getByRole('button', { name: 'Save' }).click();
  await said(page, 'The race is on for Oct–Dec 2025.');
  await expect(page.getByLabel('Count wins from')).toHaveValue('season');
  await expect(page.getByText(/This season ends December 31\.$/)).toBeVisible();
  await expect(race(page).filter({ hasText: 'Kim' }).getByRole('img', { name: '1 season trophy' })).toBeVisible();

  await page.reload();
  const over = popup(page, 'Kim won Jul–Sep 2025!');
  await expect(over).toContainText('4 wins in a season of 6 games. A new race is on.');
  await over.getByRole('button', { name: 'See the recap' }).click();
  const recap = popup(page, 'The Table recap');
  await expect(recap.getByLabel('Recap of').locator('option:checked')).toHaveText('Jul–Sep 2025');
  await recap.getByRole('button', { name: 'Back' }).click();
  await over.getByRole('button', { name: 'On to the next one' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Count wins from')).toHaveValue('season');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0); // Once is enough.
});

test('Rivals', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Rivals' }).click();
  const rivals = popup(page, 'Rivals');
  await expect(rivals).toContainText('All time');
  await rivals.getByLabel('First player').selectOption('Kim');
  await rivals.getByLabel('Second player').selectOption('Alex');
  await expect(rivals).toContainText('3 games together. Last time was Azul, Fri, Nov 21: Kim beat Alex and Sam.');
  const table = rivals.getByRole('table', { name: 'Who beats who' });
  await expect(table.getByRole('button', { name: 'Kim 1, Alex 1' })).toHaveAttribute('aria-pressed', 'true');
  await table.getByRole('button', { name: 'Sam 2, Alex 1' }).click();
  await expect(rivals.getByLabel('First player')).toHaveValue('Sam');
  await rivals.getByLabel('First player').selectOption('Alex');
  await expect(rivals.getByLabel('Second player')).toHaveValue('Sam');
  const info = rivals.getByRole('button', { name: 'About who beats who' });
  await expect(rivals.getByText('It counts games one of them won and the other didn’t.')).toBeHidden();
  await info.click();
  await expect(rivals).toContainText('It counts games one of them won and the other didn’t.');
  await rivals.getByLabel('Compare').selectOption('by place');
  await expect(rivals).toContainText('It counts who finished higher by points');
});

test('Recap of a period, and of tonight', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Recap' }).click();
  const recap = popup(page, 'The Table recap');
  await expect(recap.getByLabel('Recap of')).toHaveValue('all');
  await expect(recap).toContainText('5 games over 5 game nights');
  await expect(recap.getByRole('listitem').first()).toContainText('Top of the tableSam3 wins');
  await recap.getByLabel('Recap of').selectOption('this month');
  await expect(recap).toContainText('2 games over 2 game nights');
  await recap.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByLabel('Count wins from')).toHaveValue('month'); // The race follows.
  await group.send('POST', 'plays', { game: 'Azul', date: '2025-12-30', players: ['Kim', 'Alex'], winners: ['Alex'] });
  await page.reload();
  await page.getByRole('button', { name: 'Recap' }).click();
  await expect(recap.getByLabel('Recap of')).toHaveValue('tonight');
  await expect(recap).toContainText('Took the title from Kim');
});

// A phone that can share pictures, or only text. It notes what was shared.
const canShare = (page, pictures) => page.addInitScript(pictures => {
  window.shared = [];
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: data => pictures || !data.files });
  Object.defineProperty(navigator, 'share', {
    configurable: true,
    value: async ({ files, text }) => {
      if (!files) return void window.shared.push({ text });
      const [file] = files;
      const { width, height } = await createImageBitmap(file);
      const picture = await new Promise(done => { const reader = new FileReader(); reader.onload = () => done(reader.result); reader.readAsDataURL(file); });
      window.shared.push({ name: file.name, type: file.type, width, height, picture });
    },
  });
}, pictures);

const lastShared = page => page.evaluate(() => window.shared.at(-1) ?? null);

test('Sharing the recap as a picture', { tag: '@both' }, async ({ page, newGroup }, testInfo) => {
  const name = 'The Extremely Long Named Thursday Evening Board Game Society';
  const group = await newGroup({ name, plays: [...GAMES, { game: 'Codenames', date: '2025-12-30', players: ['Kim', 'Alex', 'Sam', 'Jo'], team: 'won', note: 'Everyone guessed the last word together, which never happens.' }] });
  await canShare(page, true);
  await open(page, group, name);
  await page.getByRole('button', { name: 'Recap' }).click();
  const recap = popup(page, `${name} recap`);
  await expect(recap.getByLabel('Recap of')).toHaveValue('tonight');
  // The picture is made when the recap opens, so it may take a tap or two in a test.
  await expect.poll(async () => { await recap.getByRole('button', { name: 'Share it' }).click(); return (await lastShared(page))?.type; }).toBe('image/png');
  const tonight = await lastShared(page);
  expect(tonight).toMatchObject({ name: 'boardmania-recap.png', width: 1080 });
  expect(tonight.height).toBeLessThanOrEqual(1350);
  await testInfo.attach('tonight', { body: Buffer.from(tonight.picture.split(',')[1], 'base64'), contentType: 'image/png' });

  await recap.getByLabel('Recap of').selectOption('all');
  await expect.poll(async () => { await recap.getByRole('button', { name: 'Share it' }).click(); return (await lastShared(page))?.picture !== tonight.picture; }).toBe(true);
  const allTime = await lastShared(page);
  expect(allTime).toMatchObject({ type: 'image/png', width: 1080 });
  expect(allTime.height).toBeLessThanOrEqual(1350);
  await testInfo.attach('all time', { body: Buffer.from(allTime.picture.split(',')[1], 'base64'), contentType: 'image/png' });
  expect(JSON.stringify(await page.evaluate(() => window.shared))).not.toContain(group.viewKey);
});

test('A phone that can only share text sends the recap in words', async ({ page, newGroup }) => {
  await canShare(page, false);
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Recap' }).click();
  await popup(page, 'The Table recap').getByRole('button', { name: 'Share it' }).click();
  await expect.poll(() => lastShared(page)).toEqual({ text: expect.stringContaining('The Table: All time\n5 games over 5 game nights') });
});
