const { test, expect, GAMES, open, popup, said, tapTile } = require('./app');

const next = page => page.getByRole('button', { name: 'Next', exact: true }).click();
const save = page => page.getByRole('button', { name: 'Save game' }).click();

// Up to the question who won, which is what the tests differ in.
async function upToWinner(page, game, players) {
  await page.getByRole('button', { name: 'Log a game' }).click();
  await popup(page, 'What did you play?').getByRole('textbox', { name: /Name of the game|Something else/ }).fill(game);
  if (await page.locator('#log-owner-name').isVisible()) await page.locator('#log-owner-name').fill('Sam');
  await next(page);
  const who = popup(page, `Who played ${game}?`);
  for (const box of await who.getByRole('checkbox').all()) if (await box.isChecked()) await box.locator('..').click();
  for (const name of players) {
    const known = who.getByRole('checkbox', { name, exact: true });
    if (await known.count()) await known.locator('..').click();
    else {
      await who.getByLabel('Add someone').fill(name);
      await who.getByRole('button', { name: 'Add', exact: true }).last().click();
    }
    await expect(known).toBeChecked();
  }
  await next(page);
  await expect(popup(page, `Who won ${game}?`)).toBeVisible();
}

const tap = (page, name) => tapTile(popup(page, /^Who won/), name);
const notNow = page => popup(page, 'Who are you?').getByRole('button', { name: 'Not now' }).click();

test('logging a first game with one winner', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup();
  await open(page, group);
  await page.getByRole('button', { name: 'Log a game' }).click();
  await expect(page.getByLabel('Name of the game')).toBeFocused();
  await next(page);
  await expect(popup(page, 'What did you play?').getByRole('alert')).toHaveText('Pick a game or type its name.');
  await page.getByLabel('Name of the game').fill('Catan');
  await page.getByRole('button', { name: 'Strategy' }).click();
  await popup(page, 'What did you play?').getByLabel('Another type').fill('Trading');
  await next(page);
  await expect(page.getByRole('alert')).toHaveText('Choose or add at least one owner.');
  await page.getByLabel('Someone else').fill('Sam');
  await next(page);
  await expect(page.getByLabel('Add someone')).toBeFocused();
  await next(page);
  await expect(popup(page, 'Who played Catan?').getByRole('alert')).toHaveText('Tap everyone who played, or add a name.');
  await page.getByLabel('Add someone').fill('Sam, Kim');
  await page.getByLabel('Add someone').press('Enter');
  await page.getByLabel('Add someone').fill('Alex');
  await next(page);
  await save(page);
  await expect(popup(page, 'Who won Catan?').getByRole('alert')).toHaveText('Tap who won, or how it ended.');
  await tap(page, 'Kim');
  const date = page.getByLabel('Played on');
  await date.fill('2025-12-31');
  await save(page);
  await expect(page.getByRole('alert')).toHaveText('Please enter a date no later than today.');
  await expect(date).toBeFocused();
  await date.fill('2025-12-30');
  await save(page);
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  await said(page, 'Kim wins Catan!');
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Catan/ })).toContainText('Kim beat Sam and Alex');
  await expect(page.getByRole('heading', { level: 3, name: 'Today' })).toBeVisible();
  const saved = await group.read();
  expect(saved.plays).toMatchObject([{ game: 'Catan', date: '2025-12-30', players: ['Sam', 'Kim', 'Alex'], winners: ['Kim'], team: '', places: [] }]);
  expect(saved.owners).toMatchObject([{ game: 'catan', name: 'Sam' }]);
  expect(saved.games).toMatchObject([{ name: 'catan', tags: ['Strategy', 'Trading'] }]);
  expect(saved.changes).toMatchObject([{ kind: 'logged', name: 'Sam' }]);
});

test('a tie, a team win, and every other way a game can end', { tag: '@both' }, async ({ page, newGroup }) => {
  test.slow();
  const group = await newGroup({ plays: GAMES });
  await open(page, group);

  await upToWinner(page, 'Chess', ['Sam', 'Kim', 'Alex']);
  await tap(page, 'Sam');
  await tap(page, 'Kim');
  await save(page);
  await expect(popup(page, /^Who won/).getByRole('alert')).toHaveText('Did they tie, or win as a team? Tap one.');
  await tap(page, 'They tied');
  await save(page);
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await said(page, 'Sam and Kim tie at Chess!');

  await upToWinner(page, 'Codenames', ['Sam', 'Kim', 'Alex']);
  await expect(page.getByText('Logging this as Kim.')).toBeVisible();
  await tap(page, 'Sam');
  await tap(page, 'Alex');
  await tap(page, 'They won as a team');
  await save(page);
  await said(page, 'Sam and Alex win Codenames as a team and end Kim’s streak of 3!');

  for (const [game, ending, words] of [
    ['Hanabi', 'We all won', 'You beat Hanabi together!'],
    ['Spirit Island', 'We all lost', 'Spirit Island won this time. Rematch?'],
    ['Dixit', 'Nobody won', 'Dixit is in the books.'],
  ]) {
    await upToWinner(page, game, ['Sam', 'Kim', 'Alex']);
    await tap(page, ending);
    await save(page);
    await said(page, words);
  }
  await upToWinner(page, 'Solitaire', ['Sam']);
  await expect(popup(page, /^Who won/).getByText('We all won')).toBeHidden();
  await tap(page, 'The game won');
  await save(page);
  await said(page, 'Solitaire won this time. Rematch?');

  const { plays } = await group.read();
  expect(plays.slice(5).map(({ game, winners, team }) => [game, [...winners].sort(), team])).toEqual([
    ['Chess', ['Kim', 'Sam'], ''], ['Codenames', ['Alex', 'Sam'], 'side'], ['Hanabi', ['Alex', 'Kim', 'Sam'], 'won'],
    ['Spirit Island', [], 'lost'], ['Dixit', [], ''], ['Solitaire', [], 'lost'],
  ]);
});

test('scores and a note, with the winner needing the best score', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await upToWinner(page, 'Golf', ['Sam', 'Kim', 'Alex']);
  await tap(page, 'Kim');
  await page.getByRole('button', { name: 'Add scores' }).click();
  const scores = page.getByRole('group', { name: 'Scores' });
  await expect(scores.getByRole('spinbutton').first()).toBeFocused();
  await scores.getByLabel('Sam').fill('80');
  await scores.getByLabel('Kim').fill('70');
  await scores.getByLabel('Alex').fill('90');
  await page.getByRole('button', { name: 'Add a note' }).click();
  await popup(page, /^Who won/).getByLabel('What happened?').fill('Windy.');
  await save(page);
  await expect(popup(page, /^Who won/).getByRole('alert')).toHaveText('Alex has the most points. Change who won, fix the scores, or tap “Fewest points”.');
  await scores.getByRole('button', { name: 'Fewest points' }).click();
  await save(page);
  await notNow(page);
  await said(page, 'Kim wins Golf!');
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Golf/ }).click();
  const play = popup(page, 'Golf');
  await expect(play.getByRole('listitem')).toContainText(['Kim won70', 'Sam2nd80', 'Alex3rd90']);
  await expect(play).toContainText('Windy.');
  expect((await group.read()).games.find(({ name }) => name === 'golf').lowestWins).toBe(true);
});

test('a close finish is called out, unless the win changed something bigger, and its page always says so', async ({ page, phone, newGroup }) => {
  const group = await newGroup({
    games: [{ game: 'Golf', owners: ['Sam'], lowestWins: true }],
    plays: [{ game: 'Azul', date: '2025-12-01', players: ['Alex', 'Sam'], winners: ['Alex'], scores: [80, 60], by: 'Sam' }],
  });
  await open(page, group);
  const log = async (game, points) => {
    await upToWinner(page, game, Object.keys(points));
    await tap(page, 'Sam');
    await page.getByRole('button', { name: 'Add scores' }).click();
    for (const [name, score] of Object.entries(points)) await page.getByRole('group', { name: 'Scores' }).getByLabel(name).fill(score);
    await save(page);
  };
  await log('Golf', { Alex: '2.3', Sam: '1.3' });
  await notNow(page);
  await said(page, 'Sam wins Golf by a single point!');
  await log('Azul', { Alex: '70', Sam: '71' });
  await said(page, 'Sam wins Azul and takes the title from Alex!');

  const watcher = await phone();
  await open(watcher, group.viewKey);
  await watcher.getByRole('button', { name: 'Recap', exact: true }).click();
  for (const game of ['Golf', 'Azul']) {
    await watcher.getByRole('button', { name: new RegExp(`^${game}`) }).first().click();
    await expect(popup(watcher, game).locator('#play-date')).toHaveText('Today · Won by a single point');
    await watcher.keyboard.press('Escape');
  }
});

test('suggests games the group knows, and says what a win changed', async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Pandemic', owners: ['Sam'] }, { game: 'Azul', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Log a game' }).click();
  await expect(popup(page, 'What did you play?').getByRole('button', { name: 'Uno' })).toHaveCount(0);
  await page.getByLabel('Something else').fill('pandemc');
  await expect(page.getByText('Is it one of these?')).toBeVisible();
  await page.getByLabel('Something else').fill('azu');
  await popup(page, 'What did you play?').getByRole('button', { name: 'Azul' }).last().click();
  const who = popup(page, 'Who played Azul?');
  for (const name of ['Sam', 'Kim']) {
    const box = who.getByRole('checkbox', { name });
    if (!await box.isChecked()) await box.locator('..').click();
  }
  const alex = who.getByRole('checkbox', { name: 'Alex' });
  if (await alex.isChecked()) await alex.locator('..').click();
  await next(page);
  await tap(page, 'Sam');
  await save(page);
  await notNow(page);
  await said(page, 'Sam wins Azul and takes the title from Kim!');
});

test('losing the connection while saving leaves exactly one game', { tag: '@both' }, async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await upToWinner(page, 'Chess', ['Sam', 'Kim']);
  await tap(page, 'Kim');
  await page.route('**/plays', route => route.abort()); // It never arrives.
  await save(page);
  await notNow(page);
  await expect(popup(page, /^Who won/).getByRole('alert')).toHaveText('Can’t reach Boardmania. Check your connection and try again.');
  expect((await group.read()).owners).toEqual([]); // Or Inventory would have it with 0 plays.
  await page.unroute('**/plays');
  await page.route('**/plays', async route => { await route.fetch(); await route.abort(); }); // Only the reply gets lost.
  await save(page);
  await expect.poll(async () => (await group.read()).plays.length).toBe(GAMES.length + 1);
  await expect(page.getByRole('button', { name: 'Save game' })).toBeEnabled();
  await expect(popup(page, /^Who won/).getByRole('alert')).toHaveText('Can’t reach Boardmania. Check your connection and try again.');
  await page.unroute('**/plays');
  await page.route('**/api/groups/*', route => route.abort()); // From here on the page only knows what it saved itself.
  await save(page);
  await said(page, /^Kim wins Chess/);
  expect((await group.read()).plays.filter(({ game }) => game === 'Chess')).toHaveLength(1);
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Chess/ })).toHaveCount(1);
  await popup(page, 'Recap').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await expect(popup(page, 'Inventory').getByRole('button', { name: /Chess.*Owned by Sam.*1 play this year/ })).toBeVisible();
});

test('another spelling of a game asks only what the group hasn’t said about it, and keeps the answer', async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Café', owners: ['Sam'], lowestWins: true }], plays: [{ ...GAMES[2], game: 'Orléans' }] }); // Nobody owns Orléans.
  await open(page, group);
  const what = popup(page, 'What did you play?');
  const logIt = async game => {
    await next(page);
    for (const name of ['Sam', 'Alex']) {
      const box = popup(page, `Who played ${game}?`).getByRole('checkbox', { name });
      if (!await box.isChecked()) await box.locator('..').click();
    }
    await next(page);
    await tap(page, 'Sam');
    await save(page);
    if (game === 'Café') await notNow(page); // It only asks once.
    await said(page, new RegExp(`^Sam wins ${game}`));
  };
  await page.getByRole('button', { name: 'Log a game' }).click();
  await what.getByLabel('Something else').fill('Cafes'); // Another game, so far.
  await expect(what.getByText('Who has a copy?')).toBeVisible();
  await what.getByLabel('Something else').fill('Cafe');
  await expect(what.getByText('Who has a copy?')).toBeHidden();
  await expect(what.getByText('Who wins?')).toBeHidden();
  await logIt('Café');

  await page.getByRole('button', { name: 'Log a game' }).click();
  await what.getByLabel('Something else').fill('Orleans');
  await what.getByRole('button', { name: 'Fewest points' }).click();
  await what.getByRole('button', { name: 'Sam', exact: true }).click();
  await logIt('Orléans');
  const { games, owners } = await group.read();
  expect(games.find(({ name }) => name === 'café').lowestWins).toBe(true);
  expect(games.find(({ name }) => name === 'orléans').lowestWins).toBe(true);
  expect(owners).toEqual([{ game: 'café', name: 'Sam' }, { game: 'orléans', name: 'Sam' }]);
});

test('opening a logged game, changing it, and removing it', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Uno', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Uno.*Sam beat Alex/ }).click();
  const play = popup(page, 'Uno');
  await expect(play).toContainText('Fri, Dec 5');
  await expect(play).toContainText('Logged by Sam');
  await play.getByRole('button', { name: 'Change this game' }).click();
  const form = popup(page, 'What did you play?');
  await expect(form).toHaveAccessibleName('What did you play?');
  await expect(form.getByRole('button', { name: 'Uno' })).toHaveAttribute('aria-pressed', 'true');
  await next(page);
  await next(page);
  await tap(page, 'Sam');
  await tap(page, 'Alex');
  const date = page.getByLabel('Played on');
  await date.fill('2025-12-31');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alert')).toHaveText('Please enter a date no later than today.');
  await expect(date).toBeFocused();
  await page.getByLabel('Played on').fill('2025-12-06');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await popup(page, 'Who are you?').getByLabel('Someone else').fill('Robin');
  await popup(page, 'Who are you?').getByRole('button', { name: 'That’s me' }).click();
  await said(page, 'Uno is updated.');
  await page.getByRole('button', { name: /^Uno.*Alex beat Sam$/ }).click();
  await expect(play).toContainText('Sat, Dec 6');
  await expect(play).toContainText('Changed by Robin');
  await play.getByRole('button', { name: 'Remove this game' }).click();
  await expect(play.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await play.getByRole('button', { name: 'Keep it' }).click();
  await play.getByRole('button', { name: 'Remove this game' }).click();
  await play.getByRole('button', { name: 'Yes, remove it' }).click();
  await said(page, 'Uno is off the board.');
  expect((await group.read()).plays).toHaveLength(4);
});

test('a note is kept until it’s saved', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Pandemic/ }).click();
  const play = popup(page, 'Pandemic');
  await play.getByRole('button', { name: 'Edit what happened' }).click();
  await expect(play.getByLabel('What happened?')).toBeFocused();
  await expect(play.getByLabel('What happened?')).toHaveValue('One cube away from losing.');
  await play.getByLabel('What happened?').fill('Two cubes');
  await play.getByRole('button', { name: 'Back' }).click();
  await expect(play.getByRole('button', { name: 'Finish what you were writing' })).toBeFocused();
  await play.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: /^Pandemic/ }).click();
  await play.getByRole('button', { name: 'Finish what you were writing' }).click();
  await expect(play.getByLabel('What happened?')).toHaveValue('Two cubes');
  await play.getByRole('button', { name: 'Save' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await said(page, 'Your note is saved.');
  await expect(play).toContainText('Two cubes');
  await expect(play).toContainText('Changed by Kim');
});

// A picture this browser draws itself, so the app has something real to shrink.
async function picture(page, colour) {
  const data = await page.evaluate(fill => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [2000, 1200];
    const pen = canvas.getContext('2d');
    pen.fillStyle = fill;
    pen.fillRect(0, 0, 2000, 1200);
    return canvas.toDataURL('image/png').split(',')[1];
  }, colour);
  return { name: `${colour}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

test('adding photos to a game, and looking at them', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await upToWinner(page, 'Chess', ['Sam', 'Kim']);
  await tap(page, 'Kim');
  const form = popup(page, /^Who won/);
  await page.locator('input[type=file]').setInputFiles([await picture(page, 'red'), await picture(page, 'green'), await picture(page, 'blue')]);
  await expect(form.getByRole('img', { name: /^Photo/ })).toHaveCount(3);
  await form.getByRole('button', { name: 'Take off photo 2' }).click();
  await expect(form.getByRole('img', { name: /^Photo/ })).toHaveCount(2);
  await expect(form.getByRole('button', { name: 'Take off photo 2' })).toBeFocused();
  await save(page);
  await notNow(page);
  await said(page, /^Kim wins Chess/);
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  const row = page.getByRole('button', { name: /^Chess/ });
  await expect(row).toContainText('2 photos');
  await row.click();
  await popup(page, 'Chess').getByRole('button', { name: 'Chess, photo 1 of 2' }).click();
  const viewer = popup(page, 'Photos');
  await expect(viewer.getByRole('img', { name: 'Chess, photo 1 of 2' })).toBeInViewport();
  await page.keyboard.press('ArrowRight');
  await expect(viewer.getByRole('img', { name: 'Chess, photo 2 of 2' })).toBeInViewport({ ratio: .9 });
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await popup(page, 'Chess').getByRole('button', { name: 'Back' }).click();
  expect((await group.read()).photos).toHaveLength(2);
});

test('photos are sent while the page is out of sight, where timers may hardly run', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await upToWinner(page, 'Chess', ['Sam', 'Kim']);
  await tap(page, 'Kim');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true });
    window.setTimeout = () => 0;
  });
  await page.locator('input[type=file]').setInputFiles([await picture(page, 'red'), await picture(page, 'green'), await picture(page, 'blue')]);
  await expect(popup(page, /^Who won/).getByRole('img', { name: /^Photo/ })).toHaveCount(3);
  await save(page);
  await notNow(page);
  await expect.poll(async () => (await group.read()).photos.length).toBe(3);
});

test('playing again in one tap from the toast and from tonight’s games', async ({ page, newGroup }) => {
  test.slow();
  const group = await newGroup({ plays: GAMES });
  await open(page, group);

  // Round 1: lowest-score-wins game with a first-time player, scores, note and a photo.
  await upToWinner(page, 'Golf', ['Sam', 'Kim', 'Zoe']);
  await tap(page, 'Kim');
  await page.getByRole('button', { name: 'Add scores' }).click();
  const scores = page.getByRole('group', { name: 'Scores' });
  await scores.getByLabel('Sam').fill('80');
  await scores.getByLabel('Kim').fill('70');
  await scores.getByLabel('Zoe').fill('90');
  await scores.getByRole('button', { name: 'Fewest points' }).click();
  await page.getByRole('button', { name: 'Add a note' }).click();
  await popup(page, /^Who won/).getByLabel('What happened?').fill('Round 1 note');
  await page.locator('input[type=file]').setInputFiles([await picture(page, 'red')]);
  await save(page);
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  await said(page, 'Kim wins Golf!');

  // Play again from the post-save toast opens step 3 cleanly and closes without a prompt if untouched.
  const again = page.getByRole('button', { name: 'Play again' });
  await expect(again).toBeVisible();
  await again.focus();
  await page.keyboard.press('Enter');
  const form = popup(page, 'Who won Golf?');
  await expect(form).toBeVisible();
  for (const name of ['Sam', 'Kim', 'Zoe']) await expect(form.getByRole('checkbox', { name, exact: true })).not.toBeChecked();
  await expect(form.getByRole('button', { name: 'Add scores' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Add a note' })).toBeVisible();
  await expect(form.getByRole('img', { name: /^Photo/ })).toHaveCount(0);
  await expect(form.getByLabel('Played on')).toHaveValue('2025-12-30');
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(form).toBeHidden();
  await expect(popup(page, 'Leave without saving?')).toBeHidden();

  // Round 2: open Round 1 from the game log in Recap (logged this evening) and tap Play again.
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Golf/ }).first().click();
  const play = popup(page, 'Golf');
  await expect(play.getByRole('button', { name: 'Play again' })).toBeVisible();
  await play.getByRole('button', { name: 'Play again' }).click();
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Add scores' }).click();
  await expect(form.getByRole('button', { name: 'Fewest points' })).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('group', { name: 'Scores' }).getByLabel('Sam').fill('65');
  await form.getByRole('group', { name: 'Scores' }).getByLabel('Kim').fill('75');
  await form.getByRole('group', { name: 'Scores' }).getByLabel('Zoe').fill('85');
  await tap(page, 'Sam');
  await form.getByRole('button', { name: 'Not you?' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Kim' }).click();
  await save(page);
  await said(page, /^Sam wins Golf/);

  // Round 3: tap Play again in the toast, step back to verify Game and Players can still be changed, then save.
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Players' }).click();
  await expect(popup(page, 'Who played Golf?')).toBeVisible();
  await popup(page, 'Who played Golf?').getByRole('button', { name: 'Game' }).click();
  await expect(popup(page, 'What did you play?')).toBeVisible();
  await next(page);
  await next(page);
  await tap(page, 'Zoe');
  await save(page);
  await said(page, /^Zoe wins Golf/);

  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Golf/ })).toHaveCount(3);
  const saved = await group.read();
  const golfs = saved.plays.filter(({ game }) => game === 'Golf');
  expect(golfs).toHaveLength(3);
  expect(new Set(golfs.map(({ id }) => id)).size).toBe(3);
  expect(golfs.map(({ winners }) => winners)).toEqual([['Kim'], ['Sam'], ['Zoe']]);
  expect(golfs[1].note).toBe('');
  expect(golfs[2].scores).toEqual([]);
  const logged = saved.changes.filter(change => change.kind === 'logged' && golfs.some(({ id }) => id === change.play));
  expect(logged.map(({ name }) => name)).toEqual(['Sam', 'Kim', 'Kim']);
});

test('Play again works for team wins, skips edited and old games, and hides on just-watch links', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);

  // Team win -> Play again starts empty and remembers team mode on the next round.
  await upToWinner(page, 'Codenames', ['Sam', 'Kim', 'Alex']);
  await tap(page, 'Sam');
  await tap(page, 'Alex');
  await tap(page, 'They won as a team');
  await save(page);
  await notNow(page);
  await said(page, /^Sam and Alex win Codenames as a team/);
  await page.getByRole('button', { name: 'Play again' }).click();
  const form = popup(page, 'Who won Codenames?');
  await expect(form).toBeVisible();
  await expect(form.getByRole('checkbox', { name: 'Sam', exact: true })).not.toBeChecked();
  await tap(page, 'Kim');
  await tap(page, 'Alex');
  await expect(form.getByRole('radio', { name: 'They won as a team' })).toBeChecked();
  await save(page);
  await said(page, /^Alex and Kim win Codenames as a team/);

  // Old game does not offer Play again on its popup or after editing.
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Uno.*Sam beat Alex/ }).click();
  const old = popup(page, 'Uno');
  await expect(old.getByRole('button', { name: 'Play again' })).toBeHidden();
  await old.getByRole('button', { name: 'Change this game' }).click();
  await next(page);
  await next(page);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await said(page, 'Uno is updated.');
  await expect(page.getByRole('button', { name: 'Play again' })).toBeHidden();

  // Just-watch link hides Play again even on a game logged this evening.
  await open(page, group.viewKey);
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Codenames/ }).first().click();
  const watchPlay = popup(page, 'Codenames');
  await expect(watchPlay).toBeVisible();
  await expect(watchPlay.getByRole('button', { name: 'Play again' })).toBeHidden();
});

