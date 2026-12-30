const { test, expect, GAMES, open, popup } = require('./app');
const { NOW, at, opener, timer, notice, noticed } = require('./timer');

// Alex, Sam and Kim know Azul. The way in is still hidden, so each phone opens the page once with "&timed" at the end.
const table = page => page.locator('#round-table');
const button = (page, name) => table(page).getByRole('button', { name, exact: typeof name === 'string' });
const heading = (page, name) => expect(table(page).getByRole('heading', { name })).toBeVisible();
const back = page => page.getByRole('button', { name: /^Back to Azul/ });
const seats = page => page.evaluate(() => JSON.parse(localStorage.getItem(`boardmania.game.${new URLSearchParams(location.search).get('group')}`))?.game.order);
const later = async (page, seconds) => { await at(page, seconds); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); };

async function setTable(page, group, { names = ['Alex', 'Sam', 'Kim'], start = true } = {}) {
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('boardmania.timer.on', 'yes'); });
  await page.goto(`/?group=${group.id}&timed`);
  await opener(page).click();
  await timer(page).getByRole('button', { name: 'Time a whole game' }).click();
  await heading(page, 'Set the table');
  await button(page, 'Azul').click();
  for (const name of names) await button(page, `${name} is playing`).click();
  if (start) await button(page, 'Start playing').click();
}

test('a game from setting the table to the end, also after reloading', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  const changes = [];
  page.on('request', request => { if (request.method() !== 'GET') changes.push(request.url()); });
  await setTable(page, group, { names: ['Alex', 'Sam'], start: false });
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
  await page.getByRole('button', { name: 'Zed is out' }).click();
  await button(page, 'End Sam’s turn. Then Alex').click(); // Past Zed.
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
  await button(page, 'Don’t keep this game').click();
  await expect(opener(page)).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, which has ended');
  expect(changes).toEqual([]); // It all stays on this phone.
});

test('a piece moves to another seat by dragging, with the keys or in the list, and the turn stays', async ({ page, newGroup }) => {
  await setTable(page, await newGroup({ plays: GAMES }));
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

  await button(page, 'Kim, give them the turn').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => seats(page)).toEqual(['Alex', 'Sam', 'Kim']);
  await button(page, 'Change the order').click();
  const list = popup(page, 'Who goes after who?');
  await list.getByRole('button', { name: 'Move Alex down' }).click();
  await expect(list.getByRole('listitem')).toHaveText([/Sam/, /Alex/, /Kim/]);
  await list.getByRole('button', { name: 'Close' }).click();
  await expect(button(page, 'End Alex’s turn. Then Kim')).toBeVisible();
});

test('a second tab follows, through a new name and a new link, and only one makes a sound', async ({ page, context, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  for (const tab of [page, other]) await notice(tab);
  await setTable(page, group);
  await open(other, group);
  await back(other).click();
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
  await button(other, 'End Samuel’s turn. Then Kim').click();
  await expect(back(page)).toHaveAccessibleName('Back to Azul, Kim’s turn');
  await other.close();
});

test('there’s no way in yet, and never with a link to just watch', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await page.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('boardmania.timer.on', 'yes'); });
  for (const address of [group.id, `${group.viewKey}&timed`]) {
    await page.goto(`/?group=${address}`);
    await opener(page).click();
    await expect(timer(page).getByRole('button', { name: 'Next turn' })).toBeVisible();
    await expect(timer(page).getByRole('button', { name: 'Time a whole game' })).toBeHidden();
  }
});
