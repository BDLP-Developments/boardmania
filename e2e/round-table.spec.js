const { test, expect, GAMES, open, popup, said, tapTile, wordsFit } = require('./app');
const { NOW, at, opener, timer, notice, noticed } = require('./timer');

// Alex, Sam and Kim know Azul.
const table = page => page.locator('#round-table');
const button = (page, name) => table(page).getByRole('button', { name, exact: typeof name === 'string' });
const heading = (page, name) => expect(table(page).getByRole('heading', { name })).toBeVisible();
const back = page => page.getByRole('button', { name: /^Back to Azul/ });
const seats = page => page.evaluate(() => JSON.parse(localStorage.getItem(`boardmania.game.${new URLSearchParams(location.search).get('group')}`))?.game.order);
/** What another tab would do to the game, or to what they've chosen. */
const elsewhere = (page, change) => page.evaluate(`{
  const key = Object.keys(localStorage).find(name => name.startsWith('boardmania.game.'));
  const table = JSON.parse(localStorage.getItem(key));
  (${change})(table);
  localStorage.setItem(key, JSON.stringify(table));
  dispatchEvent(new StorageEvent('storage', { key }));
}`);
const later = async (page, seconds) => { await at(page, seconds); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };

async function setTable(page, group, { names = ['Alex', 'Sam', 'Kim'], start = true } = {}) {
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('boardmania.timer.on', 'yes'); });
  await page.goto(`/?group=${group.id}`);
  await opener(page).click();
  await timer(page).getByRole('button', { name: 'Time a whole game' }).click();
  await heading(page, 'Set the table');
  await button(page, 'Azul').click();
  for (const name of names) await button(page, `${name} is playing`).click();
  if (start) await button(page, 'Start playing').click();
}

test('a game from setting the table to logging it with the times, whatever goes wrong', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES });
  const changes = [];
  page.on('request', request => { if (request.method() !== 'GET') changes.push(request.url()); });
  await setTable(page, group, { names: ['Alex'], start: false });
  await button(page, 'Alex, tap to take them off').press('ArrowRight');
  await expect(table(page).getByRole('status').first()).toHaveText('Alex sits down'); // Alone, there's nowhere to go.
  await button(page, 'Sam is playing').click();
  await button(page, 'Someone new').click();
  const card = popup(page, 'Someone new');
  await card.getByRole('textbox', { name: 'Name' }).fill('Zed');
  await card.getByRole('button', { name: 'Sit down' }).click();
  await page.reload(); // What they chose is still there.
  await opener(page).click();
  await timer(page).getByRole('button', { name: 'Time a whole game' }).click();
  await page.evaluate(() => { Math.random = () => 0; });
  await button(page, 'Alex starts. Roll for who starts').click();
  await button(page, 'Sam starts. Roll for who starts').click(); // Never the same one again.
  await button(page, 'Sam, tap to take them off').click();
  await button(page, 'Sam is playing').click(); // Now in the last seat.
  await button(page, 'Start playing').click();
  await expect(button(page, 'End Alex’s turn. Then Zed')).toBeFocused();

  await later(page, 20);
  await expect(page.locator('#turn-left')).toHaveText('0:40');
  await button(page, 'End Alex’s turn. Then Zed').click();
  await later(page, 85);
  await expect(page.locator('#turn-left')).toHaveText('+0:05');
  await button(page, 'Skip Zed').click();
  await page.getByRole('button', { name: 'They’re out' }).click();
  await page.evaluate(() => { window.really = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); }; });
  await button(page, 'End Sam’s turn. Then Alex').click(); // Past Zed.
  await later(page, 85); // They were in another app, and the phone was too full to save the turn.
  await expect(button(page, 'End Alex’s turn. Then Sam')).toBeVisible();
  await page.evaluate(() => { Storage.prototype.setItem = window.really; });
  await button(page, 'Undo the last turn').click();
  await button(page, 'Pause').click();
  await later(page, 900);
  await page.reload();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, Sam’s turn, paused');
  await back(page).click();
  await table(page).locator('#round-table-middle').click(); // Goes on, and doesn't pass the turn.
  await later(page, 930);
  await button(page, 'End the game').click();
  await expect(button(page, 'Alex, 20 sec a turn')).toBeVisible();
  await expect(button(page, 'Sam, 30 sec a turn')).toBeVisible();
  await expect(button(page, 'Zed, no turns, out')).toBeVisible();

  await button(page, 'Back').click(); // The X goes back to the game first.
  await button(page, 'End the game').click();
  await button(page, 'Don’t keep it').click();
  await expect(opener(page)).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, which has ended');
  expect(changes).toEqual([]); // Until here it all stays on this phone.

  await back(page).click();
  const last = table(page).getByRole('checkbox', { name: 'Sam’s last turn, 30 sec' });
  await last.uncheck();
  await expect(button(page, 'Sam, no turns')).toBeVisible();
  await last.check();
  await button(page, '1 skipped turn').click();
  await table(page).getByRole('checkbox', { name: 'Zed’s skipped turn, 1:05 min' }).check();
  const winner = popup(page, 'Who won Azul?');
  const logIt = async () => {
    await button(page, 'Log this game').click();
    await expect(winner.getByRole('listitem').filter({ hasText: 'a turn' })).toHaveText(['Sam30 seconds a turn', 'Alex20 seconds a turn', 'Zed1 minute 5 seconds a turn']);
  };
  await logIt();
  await winner.getByRole('button', { name: 'Back' }).click(); // To the table, where it still is.
  await table(page).getByRole('button', { name: 'Close' }).click();
  await back(page).click(); // Closing it didn't start the clock again.
  const save = async () => {
    await logIt();
    await tapTile(winner, 'Zed');
    await winner.getByRole('button', { name: 'Save game' }).click();
    await popup(page, 'Who are you?').getByRole('button', { name: 'Not now' }).click();
    await expect(winner.getByRole('alert')).toContainText('Can’t reach Boardmania.');
    await page.reload();
  };
  await page.route('**/plays', route => route.abort());
  await save();
  await back(page).click(); // It wasn't saved, so it's still there to try again.
  await page.unroute('**/plays');
  await page.route('**/plays', async route => { await route.fetch(); await route.abort(); });
  await save();
  await said(page, 'Azul is in the books.'); // Only the answer got lost, so there's nothing left to log.
  await expect(opener(page)).toBeVisible();
  const [play, ...others] = (await group.read()).plays.filter(({ players }) => players.includes('Zed'));
  expect(others).toEqual([]);
  expect(play).toMatchObject({ game: 'Azul', players: ['Sam', 'Alex', 'Zed'], times: [{ ms: 30000, turns: 1 }, { ms: 20000, turns: 1 }, { ms: 65000, turns: 1 }] });
});

test('a piece moves to another seat by dragging, with the keys or in the list, and the turn stays', { tag: '@both' }, async ({ page, newGroup }) => {
  await setTable(page, await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES }));
  await heading(page, 'Azul');
  const middle = async name => {
    const { x, y, width } = await table(page).locator(`[data-name="${name}"]`).boundingBox();
    return [x + width / 2, y + width / 2];
  };
  const drag = async (name, to, by = [0, 0]) => {
    await page.mouse.move(...await middle(name));
    await page.mouse.down();
    await page.mouse.move(to[0] + by[0], to[1] + by[1], { steps: 8 });
  };
  let kim = [];
  await expect.poll(async () => { const [x, y] = kim; kim = await middle('Kim'); return Math.hypot(kim[0] - x, kim[1] - y); }).toBe(0); // Everyone is in their seat.
  await drag('Sam', kim, [6, 9]);
  await expect.poll(async () => (await middle('Kim'))[0]).toBeGreaterThan(250); // Kim makes room before it's let go.
  expect(await seats(page)).toEqual(['Alex', 'Sam', 'Kim']);
  await page.mouse.up();
  await expect.poll(() => seats(page)).toEqual(['Alex', 'Kim', 'Sam']);
  await expect.poll(async () => Math.hypot(...(await middle('Sam')).map((at, axis) => at - kim[axis]))).toBeLessThan(2); // It snaps into the seat.
  await expect(button(page, 'End Alex’s turn. Then Kim')).toBeVisible();

  await drag('Sam', [195, 390]); // Too far from any seat.
  await page.mouse.up();
  await expect.poll(async () => Math.hypot(...(await middle('Sam')).map((at, axis) => at - kim[axis]))).toBeLessThan(2);
  expect(await seats(page)).toEqual(['Alex', 'Kim', 'Sam']);

  await drag('Sam', [195, 390]);
  await button(page, 'Kim, give them the turn').dispatchEvent('click', { detail: 1 }); // Another finger.
  await elsewhere(page, table => { table.game.order[1] = 'Kimberly'; });
  await expect(button(page, 'Kimberly, give them the turn')).toBeVisible();
  await expect(table(page).locator('[data-held]')).toHaveCount(0); // Broken off, and lifting the finger isn't a tap.
  await page.mouse.up();
  await expect(button(page, 'End Alex’s turn. Then Kimberly')).toBeVisible();
  await elsewhere(page, table => { table.game.order[1] = 'Kim'; });
  await expect.poll(async () => Math.hypot(...(await middle('Sam')).map((at, axis) => at - kim[axis]))).toBeLessThan(2);
  await drag('Sam', [195, 390]);
  await elsewhere(page, table => { table.game.ended = 'running'; });
  await expect(table(page).locator('[data-held]')).toHaveCount(0);
  await page.mouse.up();
  await button(page, 'Keep playing').click();

  await button(page, 'Kim, give them the turn').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => seats(page)).toEqual(['Alex', 'Sam', 'Kim']);
  await button(page, 'Change the order').click();
  const list = popup(page, 'Who goes after who?');
  await list.getByRole('button', { name: 'Move Alex down' }).click();
  await expect(list.getByRole('listitem')).toHaveText([/Sam/, /Alex/, /Kim/]);
  const said = await list.getByRole('status').locator('span').elementHandle();
  await list.getByRole('button', { name: 'Move Alex up' }).click();
  await list.getByRole('button', { name: 'Move Alex down' }).click();
  expect(await said.evaluate(words => words.isConnected)).toBe(false); // The same words again are new to a screen reader.
  await list.getByRole('button', { name: 'Close' }).click();
  await expect(button(page, 'End Alex’s turn. Then Kim')).toBeVisible();
});

const LONG = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk';
test('Pick a game never replaces a timed game without asking, and the same people sit as last time', async ({ page, newGroup }) => {
  await setTable(page, await newGroup({ plays: GAMES, games: ['Azul', 'Uno', LONG].map(game => ({ game, owners: ['Kim'] })) }));
  const close = () => table(page).getByRole('button', { name: 'Close' }).click();
  await close();
  await page.getByRole('button', { name: 'Pick a game' }).click();
  for (const name of ['Alex', 'Kim', 'Sam']) await tapTile(popup(page, 'Who’s here?'), name);
  await page.getByRole('button', { name: 'See the games' }).click();
  await page.evaluate(() => { Math.random = () => 0.99; });
  await page.getByRole('button', { name: 'Roll the die' }).click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName(LONG);
  const timeIt = page.getByRole('button', { name: 'Time this game', exact: true }); // The hourglass is on already.
  await timeIt.click();
  const taken = popup(page, 'You’re still timing Azul');
  expect(await taken.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true); // Also with one long word.
  await taken.getByRole('button', { name: 'Close' }).click();
  expect(await seats(page)).toEqual(['Alex', 'Sam', 'Kim']);
  await timeIt.click();
  await taken.getByRole('button', { name: 'Throw them away' }).click();
  await heading(page, 'Set the table');
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await heading(page, 'Azul');

  await button(page, 'End the game').click();
  await button(page, 'Don’t keep it').click();
  await opener(page).click();
  await timer(page).getByRole('button', { name: 'Time a whole game' }).click();
  await button(page, 'Uno').click();
  for (const name of ['Alex', 'Kim']) await button(page, `${name} is playing`).click();
  await expect(button(page, 'Same as last time')).toHaveCount(0); // Sam was there too.
  await button(page, 'Sam is playing').click();
  await page.setViewportSize({ width: 320, height: 568 });
  const [start, last, order] = await Promise.all(['Start playing', 'Same as last time', 'Change the order'].map(name => button(page, name).boundingBox()));
  expect([last.height, order.height]).toEqual([44, 44]); // Each on one line, next to each other and under the button.
  expect(last.x + last.width <= order.x && start.y + start.height <= last.y).toBe(true);
  expect(await wordsFit(button(page, 'Start playing'))).toBe(true);
  await button(page, 'Same as last time').click();
  await expect(button(page, 'Same as last time')).toHaveCount(0);
  await button(page, 'Start playing').click();
  expect(await seats(page)).toEqual(['Alex', 'Sam', 'Kim']);
});

test('a second tab follows, through a new name and a new link, and only one makes a sound', async ({ page, context, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES });
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  for (const tab of [page, other]) await notice(tab);
  await setTable(page, group, { start: false });
  await open(other, group);
  await opener(other).click();
  await button(page, 'Start playing').click();
  await back(other).click(); // The hourglass there has closed.
  await button(other, 'End Alex’s turn. Then Sam').click();
  await expect(button(page, 'End Sam’s turn. Then Kim')).toBeVisible();
  await expect.poll(async () => (await noticed(page)).awake).toBe(1);

  await group.send('POST', 'rename-player', { from: 'Sam', to: 'Samuel' });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(button(page, 'End Samuel’s turn. Then Kim')).toBeVisible();
  await expect(button(other, 'End Samuel’s turn. Then Kim')).toBeVisible();

  await other.evaluate(() => window.look('hidden'));
  await at(page, 60.5);
  await expect(page.locator('#turn-left')).toHaveText('+0:00');
  await at(other, 60.5);
  await other.evaluate(() => window.look('visible'));
  await expect(other.locator('#turn-left')).toHaveText('+0:00');
  expect((await noticed(page)).notes + (await noticed(other)).notes).toBe(3);

  await button(page, 'Close').click();
  await page.getByRole('button', { name: 'Invite friends' }).click();
  await page.getByRole('button', { name: 'Replace a leaked link' }).click();
  await page.getByRole('button', { name: 'Yes, make a new link' }).click();
  await expect.poll(() => page.url()).not.toContain(group.id);
  await page.reload();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, Samuel’s turn');
  const satLast = await page.evaluate(() => localStorage.getItem(`boardmania.seats.${new URLSearchParams(location.search).get('group')}`));
  expect(JSON.parse(satLast).map(({ order }) => order)).toEqual([['Alex', 'Samuel', 'Kim']]);
  await button(other, 'End Samuel’s turn. Then Kim').click();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, Kim’s turn');
  await button(other, 'End the game').click();
  await button(other, 'Don’t keep it').click();
  await expect(opener(page)).toBeVisible();
  await other.getByRole('button', { name: 'Bring it back' }).click(); // Also with the old link still in that tab.
  await expect(back(page)).toHaveAccessibleName('Back to Azul, which has ended');
  await other.close();
});

test('a log of the timed game keeps up with a friend and with another tab', async ({ page, context, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES });
  await setTable(page, group);
  await button(page, 'End the game').click();
  await page.reload();
  const other = await context.newPage();
  await open(other, group);
  const winner = tab => popup(tab, /^Who won/);
  const logIt = async tab => { await back(tab).click(); await button(tab, 'Log this game').click(); };
  let answer;
  const waiting = new Promise(resolve => { answer = resolve; });
  await page.route('**/api/groups/*', async route => { await waiting; await route.fallback(); });
  await logIt(page);
  await tapTile(winner(page), 'Sam');
  await group.send('POST', 'rename-player', { from: 'Sam', to: 'Samuel' });
  await group.send('POST', 'rename-game', { from: 'Azul', to: 'Azul Mini' });
  answer();
  await expect(winner(page).getByRole('heading', { name: 'Who won Azul Mini?' })).toBeVisible();
  await expect(winner(page).getByRole('checkbox', { name: 'Samuel' })).toBeChecked(); // Still the one they tapped.

  await back(other).click();
  await button(other, 'Keep playing').click();
  await expect(winner(page)).toBeHidden(); // What it would have saved is old by now.
  await button(other, 'End the game').click();
  await button(other, 'Log this game').click();
  await logIt(page);
  await tapTile(winner(page), 'Kim');
  await winner(page).getByRole('button', { name: 'Save game' }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Not now' }).click();
  await expect(winner(other)).toBeHidden(); // It can't replace the one that's logged.
  await said(other, 'Azul Mini is in the books.');
});

test('on a small phone everything fits, and a message covers no piece and no button', async ({ page, newGroup }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await setTable(page, await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES }));
  const boxes = parts => table(page).locator(parts).evaluateAll(all => all.map(part => part.getBoundingClientRect()).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })));
  for (const count of [8, 12, 20]) {
    await elsewhere(page, `({ game }) => { game.order = Array.from({ length: ${count} }, (_, at) => 'Anne-Sophie van Dijk ' + at); game.who = game.order[0]; game.past = []; }`);
    await expect(table(page).locator('.token')).toHaveCount(count);
    await button(page, 'Skip Anne-Sophie van Dijk 0').click();
    await expect.poll(async () => (await boxes('#toast'))[0].top).toBe(10);
    const [message] = await boxes('#toast');
    for (const { left, right, top, bottom } of await boxes(count > 8 ? '.disc, .tabletop, .dock, .close' : '.disc, .dock, .close')) {
      expect(left >= message.right || right <= message.left || top >= message.bottom || bottom <= message.top, `${count} people`).toBe(true);
    }
    const [top] = await boxes('.tabletop');
    for (const words of await boxes('.tabletop strong, .tabletop small, .turn-left')) expect(words.top >= top.top + 6 && words.bottom <= top.bottom - 6, `${count} people`).toBe(true);
  }

  await later(page, 10);
  await button(page, 'End the game').click();
  await button(page, '1 skipped turn').click();
  await expect(table(page).getByRole('checkbox', { name: /skipped turn/ })).toBeInViewport({ ratio: 0.9 });
});

test('a logged game shows its times, and only someone who plays along can time one or take them off', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: [{ ...GAMES[0], times: [{ ms: 70000, turns: 2 }, null, { ms: 50000, turns: 1 }] }] });
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('boardmania.timer.on', 'yes'); });
  const game = popup(page, 'Azul');
  const show = async key => {
    await page.goto(`/?group=${key}`);
    await page.getByRole('button', { name: 'Recap', exact: true }).click();
    await page.getByRole('button', { name: /^Azul/ }).click();
    await expect(game.getByRole('button', { name: /^Alex/ })).toContainText('35 seconds a turn');
  };
  await show(group.viewKey);
  await expect(game.getByRole('button', { name: 'Change this game' })).toBeHidden();
  await game.getByRole('button', { name: 'Back' }).click();
  await page.keyboard.press('Escape');
  await opener(page).click();
  await expect(timer(page).getByRole('button', { name: 'Next turn' })).toBeVisible();
  await expect(timer(page).getByRole('button', { name: 'Time a whole game' })).toBeHidden();

  await show(group.id);
  await game.getByRole('button', { name: 'Change this game' }).click();
  for (const step of ['Next', 'Next', 'Take off the times', 'Put the times back', 'Take off the times', 'Save changes']) await page.getByRole('button', { name: step, exact: true }).click();
  await popup(page, 'Who are you?').getByRole('button', { name: 'Not now' }).click();
  await said(page, 'Azul is updated.');
  expect((await group.read()).plays[0].times).toEqual([]);
});

test('Bank mode gives a new fifth player their own clock and rings when it runs out', { tag: '@both' }, async ({ page, newGroup }) => {
  await notice(page);
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }], plays: GAMES });
  await setTable(page, group, { start: false });
  await expect(button(page, 'Classic mode')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Bank mode').click();
  await button(page, 'Someone new').click();
  await page.getByLabel('Name', { exact: true }).fill('Robin, Lee');
  await page.getByRole('button', { name: 'Sit down' }).click();
  await button(page, 'Adjust time per player').click();
  const limits = popup(page, 'Bank mode');
  await limits.getByLabel('Lee').fill('1');
  await limits.getByRole('button', { name: 'Save times' }).click();
  await button(page, 'Start playing').click();
  const clocks = table(page).locator('.bank-seat');
  await expect(clocks).toHaveCount(5);
  await button(page, 'Start all').click();
  await button(page, 'Turn icons').click();
  // Corner clocks are turned at an angle, so their labels stick out the most.
  await clocks.evaluateAll(all => Promise.all(all.flatMap(clock => clock.getAnimations().map(({ finished }) => finished))));
  expect(await clocks.locator('small').evaluateAll(labels => labels.map(label => {
    const { left, right } = label.getBoundingClientRect();
    return left >= 0 && right <= innerWidth;
  }))).toEqual(Array(5).fill(true));
  await button(page, 'Face me').click();
  await later(page, 15);
  const alex = clocks.filter({ hasText: 'Alex' });
  await alex.click();
  await later(page, 60);
  await expect(alex).toContainText('9:45');
  await expect(clocks.filter({ hasText: 'Sam' })).toContainText('9:00');
  await expect(table(page).locator('.flashing')).toContainText('Lee');
  expect((await noticed(page)).notes).toBe(3);
  await button(page, 'Got it').click();
  await expect(table(page).locator('.flashing')).toHaveCount(0);
  await alex.click();
  await later(page, 65);
  await expect(alex).toContainText('9:40');
  await button(page, 'End the game').click();
  await button(page, 'Keep playing').click();
  await expect(alex).toContainText('9:40');
});

test('20 players can start either mode, and the last clock is reachable on a small phone', async ({ page, newGroup }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const mode of ['Classic mode', 'Bank mode']) {
    const group = await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES });
    await setTable(page, group, { start: false });
    await button(page, mode).click();
    await button(page, 'Someone new').click();
    await page.getByLabel('Name', { exact: true }).fill(Array.from({ length: 17 }, (_, i) => 'Guest ' + (i + 1)).join(', '));
    await page.getByRole('button', { name: 'Sit down' }).click();
    await expect(table(page).locator('.token')).toHaveCount(20);
    await button(page, 'Start playing').click();
    if (mode === 'Classic mode') {
      await expect(button(page, 'End Alex’s turn. Then Sam')).toBeVisible();
    } else {
      await button(page, 'Start all').click();
      const last = table(page).locator('.bank-seat').last();
      await last.click();
      await later(page, 10);
      await page.reload();
      await back(page).click();
      await expect(last).toContainText('Guest 17');
      await expect(last).toContainText('10:00');
      await expect(table(page).locator('.bank-seat').first()).toContainText('9:50');
    }
  }
});

test('Bank mode keeps eight clocks around the oval, including on a small phone', { tag: '@both' }, async ({ page, newGroup }) => {
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Kim'] }], plays: GAMES });
  await setTable(page, group, { start: false });
  await button(page, 'Bank mode').click();
  await button(page, 'Someone new').click();
  await page.getByLabel('Name', { exact: true }).fill('Jo, Mia, Lee, Ben, May');
  await page.getByRole('button', { name: 'Sit down' }).click();
  await button(page, 'Start playing').click();
  await button(page, 'Start all').click();
  const seats = table(page).locator('.bank-field:not(.rows) .bank-seat');
  for (const [width, height] of [[390, 844], [320, 568], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await expect(seats).toHaveCount(8);
    await expect.poll(() => seats.evaluateAll(buttons => buttons.every(button => {
      const { x, y, width, height } = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    }))).toBe(true);
  }
  // Turned, everyone's piece is nearer the middle than their time. Upright, it's above it.
  const turned = () => seats.evaluateAll(buttons => {
    const middle = element => { const { x, y, width, height } = element.getBoundingClientRect(); return [x + width / 2, y + height / 2]; };
    const [x, y] = middle(document.querySelector('.bank-field'));
    const far = element => { const [left, top] = middle(element); return Math.hypot(left - x, top - y); };
    return buttons.map(button => far(button.querySelector('.piece')) < far(button.querySelector('span')));
  });
  const upright = () => seats.evaluateAll(buttons => buttons.every(button => button.style.transform.endsWith('rotate(0deg)')));
  await button(page, 'Turn icons').click();
  await expect.poll(turned).toEqual(Array(8).fill(true));
  await button(page, 'Face me').click();
  expect(await upright()).toBe(true);
  await seats.last().click();
  await expect(seats.last()).toContainText('Paused');
  await expect(seats.first()).toContainText('Running');
});
