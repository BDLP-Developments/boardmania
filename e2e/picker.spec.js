const { test, expect, GAMES, open, popup, said, tapTile } = require('./app');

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
  await expect(games.getByRole('button', { name: 'Go' })).toHaveAttribute('aria-pressed', 'true');

  await page.reload(); // It's remembered until tomorrow.
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await expect(here.getByRole('checkbox', { name: 'Kim' })).toBeChecked();
  await here.getByRole('button', { name: 'See the games' }).click();
  await expect(games.getByRole('button', { name: 'Go' })).toHaveAttribute('aria-pressed', 'true');
  await games.getByRole('button', { name: 'Go' }).click();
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

test('a vote from two phones, from start to result', async ({ page, phone, newGroup }) => {
  test.slow(); // Phones ask for news every few seconds.
  const group = await newGroup({ plays: GAMES, games: SHELF });
  await open(page, group);
  await page.getByRole('button', { name: 'Pick a game' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await page.getByRole('button', { name: 'Azul' }).last().click();
  await popup(page, 'Can’t decide?').getByRole('button', { name: 'Uno' }).click();
  await page.getByRole('button', { name: 'Let everyone vote' }).click();
  const ballot = popup(page, 'What do you want to play?');
  await expect(ballot).toContainText('Nobody has voted yet.');
  await ballot.getByRole('group', { name: 'Uno' }).getByText('Want').click();
  await ballot.getByRole('group', { name: 'Azul' }).getByText('Pass').click();

  const kim = await phone();
  await open(kim, group);
  await kim.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  await kim.getByRole('group', { name: 'Azul' }).getByText('Pass').click();
  await kim.getByRole('button', { name: 'Send my vote' }).click();
  await popup(kim, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await expect(popup(kim, 'The vote is on')).toContainText('Kim voted.');
  await expect(popup(kim, 'The vote is on')).toContainText('1 Pass');
  await kim.reload();
  await kim.getByRole('button', { name: /The vote is on.*1 vote so far\./ }).click();
  await expect(popup(kim, 'The vote is on')).toContainText('Kim voted.');

  await expect(ballot).toContainText('Kim voted.', { timeout: 10000 });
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
  await expect(popup(kim, 'Uno')).toContainText('1 wanted it.', { timeout: 10000 });
  await popup(page, 'Uno').getByRole('button', { name: 'Log this game' }).click();
  await expect(popup(page, 'Who played Uno?').getByRole('checkbox', { name: 'Kim' })).toBeChecked();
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
