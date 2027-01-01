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
  await expect(page.getByRole('button', { name: 'Azul only. Show all' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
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

test('Recap opens the game log below awards and keeps its range after reading a note', { tag: '@both' }, async ({ page, newGroup }) => {
  const old = { ...GAMES[0], date: '2024-09-01' };
  await open(page, await newGroup({ plays: [old, ...GAMES] }));
  await page.getByRole('button', { name: 'Recap' }).click();
  const recap = popup(page, 'The Table recap');
  await expect(recap.getByRole('button', { name: /Share it|Copy it/ })).toHaveCount(0);
  const log = recap.getByRole('region', { name: 'Game log' });
  await expect(log.getByRole('heading', { level: 3 })).toHaveCount(6);
  await log.getByRole('button', { name: '6 months' }).click();
  await expect(log.getByRole('heading', { level: 3 })).toHaveCount(5);
  await log.getByRole('button', { name: '1 month' }).click();
  await expect(log.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(recap.getByLabel('Recap of')).toHaveValue('all');
  await log.getByRole('button', { name: /^Pandemic/ }).click();
  await expect(popup(page, 'Pandemic')).toContainText('One cube away from losing.');
  await page.keyboard.press('Escape');
  await expect(log.getByRole('button', { name: '1 month' })).toHaveAttribute('aria-pressed', 'true');
  await expect(log.getByRole('button', { name: /^Pandemic/ })).toBeInViewport();
  await log.getByRole('button', { name: 'All time' }).click();
  await expect(log.getByRole('heading', { level: 3 })).toHaveCount(6);
});

test('recent game logs end today and include the last day of a shorter month', async ({ page, newGroup }) => {
  await page.clock.setFixedTime(new Date('2025-03-31T00:30:00+02:00'));
  const dates = ['2024-09-30', '2025-02-27', '2025-02-28', '2025-03-31', '2025-04-01'];
  const plays = dates.map(date => ({ ...GAMES[0], date, game: 'Game ' + date }));
  await open(page, await newGroup({ plays }));
  await page.getByRole('button', { name: 'Recap' }).click();
  const log = page.getByRole('region', { name: 'Game log' });
  const entries = log.getByRole('button', { name: /^Game / });
  await expect(entries).toHaveCount(5);
  await log.getByRole('button', { name: '6 months' }).click();
  await expect(entries).toHaveCount(4);
  await expect(entries.first()).toContainText('Game 2025-03-31');
  await log.getByRole('button', { name: '1 month' }).click();
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText('Game 2025-03-31');
  await expect(entries.last()).toContainText('Game 2025-02-28');
});
