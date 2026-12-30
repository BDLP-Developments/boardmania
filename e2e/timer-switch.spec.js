const { test, expect, GAMES, open, gear } = require('./app');
const { NOW, at, later, opener, timer, button, left, close, choice, closeSettings, notice, notes, awake } = require('./timer');

for (const kind of ['play-along', 'just-watch']) {
  test(`shows and hides it with a ${kind} link, and is remembered`, async ({ page, newGroup }) => {
    const group = await newGroup({ plays: GAMES });
    const changes = [];
    page.on('request', request => { if (request.method() !== 'GET') changes.push(request.url()); });
    await open(page, kind === 'just-watch' ? group.viewKey : group);
    const log = page.getByRole('button', { name: 'Log a game' });
    const widths = async () => (kind === 'just-watch' ? null : (await log.boundingBox()).width);
    await expect(opener(page)).toHaveCount(0);
    if (kind === 'just-watch') await expect(log).toHaveCount(0);
    else expect(await widths()).toBe(350); // All of the 390 but the edges, as without a timer.

    await gear(page).click();
    await expect(choice(page)).not.toBeChecked();
    await expect(choice(page)).toHaveAccessibleDescription(/^Time each turn/);
    await choice(page).click();
    await expect(choice(page)).toBeChecked();
    await closeSettings(page);
    await expect(opener(page)).toHaveAccessibleName('Timer');
    if (kind === 'play-along') expect(await widths()).toBeLessThan(300);

    await page.reload();
    await opener(page).click();
    await left(page, '1:00');
    await button(page, 'Start').click();
    await later(page, 5);
    await left(page, '0:55');
    await close(page);
    await expect(opener(page)).toHaveText('0:55');
    await gear(page).click();
    await expect(choice(page)).toBeChecked();
    await choice(page).focus();
    await page.keyboard.press('Space');
    await expect(choice(page)).not.toBeChecked();
    await closeSettings(page);
    await expect(opener(page)).toHaveCount(0);
    if (kind === 'play-along') expect(await widths()).toBe(350);
    await page.reload();
    await expect(gear(page)).toBeVisible();
    await expect(opener(page)).toHaveCount(0);
    expect(changes).toEqual([]);
  });
}

test('turning it off stops and forgets a running timer, in every tab', async ({ page, context, newGroup }) => {
  const group = await newGroup();
  const other = await context.newPage();
  await other.clock.setFixedTime(NOW);
  for (const tab of [page, other]) { await notice(tab); await open(tab, group); }
  await gear(page).click();
  await choice(page).click();
  await closeSettings(page);
  await opener(other).click(); // It followed along.
  await button(other, 'Start').click();
  await awake(other, 1);
  await expect(opener(page)).toHaveText('1:00');

  await gear(page).click();
  await choice(page).click();
  await expect(other.getByRole('dialog')).toHaveCount(0);
  await expect(opener(other)).toHaveCount(0);
  await awake(other, 0);
  for (const tab of [page, other]) await at(tab, 61);
  await page.waitForTimeout(1200);
  for (const tab of [page, other]) {
    expect(await notes(tab)).toBe(0);
    await expect(tab.locator('#toast')).not.toHaveClass(/on/);
  }
  await choice(page).click();
  await closeSettings(page);
  await expect(opener(page)).toHaveAccessibleName('Timer'); // Ready for a new turn.
  await other.close();
});

test('fits on the smallest phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await gear(page).click();
  await choice(page).click();
  const box = page.locator('#settings');
  expect(await box.evaluate(node => [node.scrollWidth - node.clientWidth, node.scrollHeight - node.clientHeight])).toEqual([0, 0]);
});
