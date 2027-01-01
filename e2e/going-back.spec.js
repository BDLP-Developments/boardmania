const { test, expect, GAMES, open, popup } = require('./app');

const outside = page => page.mouse.click(5, 5);

test('the X, a tap outside and Escape go back one step', { tag: '@both' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  for (const back of [() => page.getByRole('dialog').getByRole('button', { name: /^(Back|Close)$/ }).click(), () => outside(page), () => page.keyboard.press('Escape')]) {
    await page.getByRole('button', { name: 'Players', exact: true }).click();
    await popup(page, 'Players').getByRole('button', { name: /^Kim/ }).click();
    await popup(page, 'Kim').getByRole('button', { name: 'Edit', exact: true }).click();
    await popup(page, 'Edit Kim').getByRole('button', { name: 'Change piece' }).click();
    await expect(popup(page, 'Kim’s piece').getByRole('heading')).toBeFocused();
    for (const title of ['Edit Kim', 'Kim', 'Players']) {
      await back();
      await expect(popup(page, title)).toBeVisible();
      await expect(popup(page, title).getByRole('heading', { name: title, exact: true })).toBeFocused();
    }
    await back();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('from one pop-up to another, and back again', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Pandemic/ }).click();
  await popup(page, 'Pandemic').getByRole('button', { name: 'Pandemic', exact: true }).click();
  await expect(popup(page, 'Pandemic')).toContainText('1 play. Last played: Fri, Dec 12.');
  await page.getByRole('button', { name: 'Back' }).click();
  await popup(page, 'Pandemic').getByRole('button', { name: /^Kim/ }).click();
  await expect(popup(page, 'Kim')).toContainText('2 wins in 4 games');
  await page.keyboard.press('Escape');
  await expect(popup(page, 'Pandemic')).toContainText('One cube away');
  await popup(page, 'Pandemic').getByRole('button', { name: 'Change this game' }).click();
  await expect(popup(page, 'What did you play?')).toBeVisible();
  await popup(page, 'What did you play?').getByRole('button', { name: 'Close' }).click();
  await expect(popup(page, 'Pandemic')).toContainText('One cube away');
  await page.keyboard.press('Escape');
  await expect(popup(page, 'The Table recap')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('asks before leaving something that isn’t saved', async ({ page, newGroup }) => {
  await open(page, await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }, { game: 'Uno', owners: ['Sam'] }], plays: GAMES }));
  const leave = popup(page, 'Leave without saving?');

  await page.getByRole('button', { name: 'Change the group’s name' }).click();
  const rename = popup(page, 'Change the group’s name');
  await rename.getByLabel('Name').fill('Night owls');
  await page.keyboard.press('Escape');
  await leave.getByRole('button', { name: 'Keep going' }).click();
  await expect(rename.getByLabel('Name')).toHaveValue('Night owls');
  await outside(page);
  await leave.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();

  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await popup(page, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  await popup(page, 'Azul').getByRole('button', { name: 'Edit', exact: true }).click();
  await popup(page, 'Edit Azul').getByRole('button', { name: 'Party' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await leave.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(popup(page, 'Azul')).toBeVisible();
  await popup(page, 'Azul').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(popup(page, 'Edit Azul').getByRole('button', { name: 'Party' })).toHaveAttribute('aria-pressed', 'false');
  for (let step = 0; step < 3; step++) await page.keyboard.press('Escape'); // Nothing changed, so it doesn't ask.
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Log a game' }).click();
  await popup(page, 'What did you play?').getByRole('button', { name: 'Uno' }).click();
  await popup(page, 'Who played Uno?').getByRole('button', { name: 'Close' }).click();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await popup(page, 'Players').getByRole('button', { name: /^Kim/ }).click();
  await popup(page, 'Kim').getByRole('button', { name: 'Edit', exact: true }).click();
  await popup(page, 'Edit Kim').getByLabel('Name').fill('Kimberly');
  await popup(page, 'Edit Kim').getByRole('button', { name: 'Change piece' }).click();
  await page.keyboard.press('Escape');
  await expect(leave).toBeVisible(); // The name they typed waits behind the piece.
});

test('a pop-up opened right after another closed has nothing to go back to', { tag: '@both' }, async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(popup(page, 'Players')).toBeVisible();
  await page.evaluate(async () => { // Quicker than the browser says that the first one closed.
    document.getElementById('players-close').click();
    await null;
    const period = document.getElementById('period');
    period.value = 'settings';
    period.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await popup(page, 'Race in seasons').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
