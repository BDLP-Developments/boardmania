// Things the page has no say in: a browser that translates it, a second tab, and a mistake of our own.
const { test, expect, GAMES, open, popup, said } = require('./app');

/** Does what page translation in Chrome does: puts every piece of text in <font>, also what's drawn later. */
const translate = page => page.evaluate(() => {
  const wrap = root => {
    const texts = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode);
    for (const text of texts) {
      if (!text.data.trim() || !text.parentElement || text.parentElement.closest('font, textarea, script, svg')) continue;
      const font = document.createElement('font');
      font.textContent = text.data;
      text.replaceWith(font);
    }
  };
  wrap(document.body);
  new MutationObserver(changes => {
    for (const { target } of changes) if (target.isConnected) wrap(target);
  }).observe(document.body, { childList: true, subtree: true });
});

test('logging a game while the browser translates the page', { tag: '@chromium' }, async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }], plays: GAMES });
  await open(page, group);
  await translate(page);
  await page.getByRole('button', { name: 'Log a game' }).click();
  await popup(page, 'What did you play?').getByRole('button', { name: 'Azul' }).click();
  for (const name of ['Sam', 'Kim']) await page.locator('#player-tiles label').filter({ hasText: name }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.locator('#winner-tiles label').filter({ hasText: 'Kim' }).click();
  await page.getByRole('button', { name: 'Save game' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Sam' }).click();
  await said(page, /Kim wins Azul/);
  expect((await group.read()).plays).toHaveLength(GAMES.length + 1);
});

test('filters, players and Rivals while the browser translates the page', { tag: '@chromium' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await translate(page);
  for (const game of ['Pandemic', 'Uno', '']) await page.getByLabel('Game', { exact: true }).selectOption(game);
  await page.getByLabel('Game', { exact: true }).selectOption('Azul');
  await expect(page.getByRole('button', { name: 'Azul only. Show all' })).toBeVisible();
  await page.getByRole('button', { name: 'Azul only. Show all' }).click();
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  for (const period of ['tonight', 'month', 'all']) await page.getByLabel('Recap of').selectOption(period);
  await expect(page.getByRole('dialog')).toContainText('5 games over 5 game nights');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await page.locator('#player-list button').filter({ hasText: 'Kim' }).click();
  await expect(page.getByRole('dialog')).toContainText('2 wins in 4 games');
});

test('a nemesis changes while the browser translates the page', { tag: '@chromium' }, async ({ page, newGroup }) => {
  const beats = (winner, loser) => ({ game: 'Azul', date: '2025-12-01', players: [winner, loser], winners: [winner] });
  const group = await newGroup({ plays: [beats('Kim', 'Sam'), beats('Kim', 'Sam'), beats('Kim', 'Sam'), beats('Alex', 'Sam'), beats('Alex', 'Sam')] });
  await open(page, group);
  await translate(page);
  await page.locator('#race button').filter({ hasText: 'Sam' }).click();
  const line = page.locator('#player-nemesis');
  await expect(line).toHaveText('Nemesis: Kim, who leads 3–0');
  await group.send('POST', 'plays', beats('Alex', 'Sam'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(line).toHaveText(/^Nemeses: (Alex and Kim|Kim and Alex), who each lead 3–0$/);
  await group.send('POST', 'plays', beats('Alex', 'Sam'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(line).toHaveText('Nemesis: Alex, who leads 4–0');
});

test('an old tab doesn’t change who this phone belongs to', async ({ page, newGroup, ignore }) => {
  ignore.push(/404/); // The old tab asks for a group that has moved, and then follows it.
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }], plays: GAMES });
  const iAm = async (tab, name) => {
    await tab.getByRole('button', { name: 'Game Inventory', exact: true }).click();
    await tab.locator('#game-list button').filter({ hasText: 'Azul' }).click();
    const other = tab.getByRole('button', { name: 'Not you?' });
    await (await other.isVisible() ? other : tab.getByRole('button', { name: '4 stars' })).click();
    await popup(tab, 'Who are you?').getByRole('button', { name }).click();
    await expect(tab.getByRole('dialog')).toContainText(`rat${name === 'Sam' ? 'ing' : 'e it as'}`);
    await tab.keyboard.press('Escape');
    await tab.keyboard.press('Escape');
  };
  const old = page;
  await open(old, group);
  await iAm(old, 'Sam');
  const tab = await page.context().newPage();
  await open(tab, group);
  await iAm(tab, 'Kim');
  await tab.getByRole('button', { name: 'Invite friends' }).click();
  await tab.getByRole('button', { name: 'Replace a leaked link' }).click();
  await tab.getByRole('button', { name: 'Yes, make a new link' }).click();
  await said(tab, 'Here’s the new link. The old one is gone.');
  const link = new URL(tab.url()).searchParams.get('group');

  await old.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(old).toHaveURL(new RegExp(link));
  expect(await tab.evaluate(id => localStorage.getItem(`boardmania.me.${id}`), link)).toBe('Kim');
});

test('a mistake in the page says so instead of leaving it blank', async ({ page, newGroup, ignore }) => {
  await open(page, await newGroup({ plays: GAMES }));
  ignore.push(/./); // It's made to go wrong here.
  await page.evaluate(() => { for (const lane of document.querySelectorAll('#race > li')) lane.remove(); }); // Now React can't find them.
  await page.getByLabel('Game', { exact: true }).selectOption('Pandemic');
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toBeVisible();
  await page.getByRole('button', { name: 'Load the page again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
});
