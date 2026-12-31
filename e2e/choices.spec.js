const { test, expect, GAMES, open, popup, tapTile } = require('./app');

// Safari on an iPhone can lose quick taps on the words of a choice, but hardly on the button itself. These browsers never
// lose one, so this looks at what a finger lands on: in the middle, close to each corner, and
// where a ticked tile has its check mark. `widths` is for the choices with something of their own for the smallest phones.
async function landOnTheButtons(page, choices, many, widths = [390]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 });
    await allLand(choices, many, width);
  }
}

async function allLand(choices, many, width) {
  await expect(choices).toHaveCount(many);
  for (const choice of await choices.all()) {
    await choice.scrollIntoViewIfNeeded();
    const { name, height, missed } = await choice.evaluate(label => {
      const { left, right, top, bottom, height } = label.getBoundingClientRect();
      const button = label.querySelector('input');
      const spots = [[(left + right) / 2, (top + bottom) / 2], ...[left + 7, right - 7].flatMap(x => [top + 7, bottom - 7].map(y => [x, y])), [right - 16, top + 18]];
      return { name: label.textContent || button.ariaLabel, height, missed: spots.filter(([x, y]) => document.elementFromPoint(x, y) !== button).length };
    });
    expect(missed, `spots on “${name}” that miss its button, ${width} wide`).toBe(0);
    expect(height, `how high “${name}” is, ${width} wide`).toBeGreaterThanOrEqual(44);
  }
}

const PHONES = [320, 390];

test('taps on the ballot land on the buttons themselves', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await group.send('POST', 'start-vote', { games: ['Azul', 'Uno', 'Pandemic'], ends: '2100-01-01T04:00:00Z' });
  await open(page, group);
  await page.getByRole('button', { name: /Vote on tonight’s game/ }).click();
  await landOnTheButtons(page, popup(page, 'What do you want to play?').locator('#ballot label'), 9, PHONES);
});

test('taps on the tiles in Log a game land on the buttons themselves', async ({ page, newGroup }) => {
  await open(page, await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }], plays: GAMES }));
  await page.getByRole('button', { name: 'Log a game' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Azul' }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const played = popup(page, 'Who played Azul?');
  for (const name of ['Alex', 'Sam', 'Kim']) await played.getByRole('checkbox', { name, exact: true }).check();
  await landOnTheButtons(page, played.locator('#player-tiles .tile'), 3, PHONES);

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const won = popup(page, 'Who won Azul?');
  await tapTile(won, 'We all won');
  await landOnTheButtons(page, won.locator('#ending-tiles .tile'), 3, PHONES);
  for (const name of ['Sam', 'Kim']) await tapTile(won, name);
  await landOnTheButtons(page, won.locator('#winner-tiles .tile'), 3, PHONES);
  await landOnTheButtons(page, won.locator('#joint-tiles .tile'), 2, PHONES);
});

test('taps on every other choice land on the buttons themselves', async ({ page, newGroup }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  const close = () => page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Pick a game' }).click();
  const here = popup(page, 'Who’s here?');
  await tapTile(here, 'Sam'); // Its check mark is no gap either.
  await landOnTheButtons(page, here.locator('.tile'), 3);
  await close();

  await page.getByRole('button', { name: 'Invite friends' }).click();
  await landOnTheButtons(page, popup(page, 'Invite friends').locator('.kinds label'), 2);
  await close();

  await page.getByLabel('Count wins from').selectOption('seasons…');
  await landOnTheButtons(page, popup(page, 'Race in seasons').locator('.kinds label'), 4);
  await close();

  await page.getByRole('button', { name: /^Settings/ }).click();
  await landOnTheButtons(page, popup(page, 'Settings').locator('.piece-choice'), 3);
  await page.getByRole('switch', { name: 'Hourglass' }).click();
  await close();

  await page.getByRole('button', { name: /^Timer/ }).click();
  await landOnTheButtons(page, popup(page, 'Timer').locator('.kinds label'), 5);
  await close();

  await page.getByRole('button', { name: 'Players' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Kim' }).click();
  await page.getByRole('button', { name: 'Edit this player' }).click();
  await page.getByRole('button', { name: 'Change piece' }).click();
  await landOnTheButtons(page, popup(page, 'Kim’s piece').locator('.piece-choice'), 14);
});
