const { test, expect, GAMES, open, popup } = require('./app.js');

const NINE_TYPES = [
  'Strategy', 'Cards', 'Party', 'Word', 'Dice', 'Drafting', 'Engine', 'Bluffing', 'Puzzle',
];

function overlaps(a, b) {
  return a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
}

async function checkTapTarget(button) {
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  return box;
}

test('Rivals info icon unfolds, updates live, resets on reopen, and hides without enough games', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByRole('button', { name: 'Rivals' }).click();
  const rivals = popup(page, 'Rivals');

  const info = rivals.getByRole('button', { name: 'About who beats who' });
  const note = rivals.locator('#grid-hint');
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await expect(info).toHaveAttribute('aria-controls', 'grid-hint');
  await expect(note).toBeHidden();
  await checkTapTarget(info);

  // Keyboard toggle works.
  await info.focus();
  await page.keyboard.press('Enter');
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('Read across. It counts games one of them won and the other didn’t.');

  // Updates live when switching between "by wins" and "by place" while open.
  await rivals.getByLabel('Compare').selectOption('by place');
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toHaveText('Read across. It counts who finished higher by points, or who won if some points are missing.');

  // Tapping again hides it.
  await info.click();
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await expect(note).toBeHidden();

  // Open again, close pop-up, reopen: hidden again.
  await info.click();
  await expect(note).toBeVisible();
  await rivals.getByRole('button', { name: 'Close' }).click();
  await expect(rivals).toHaveCount(0);
  await page.getByRole('button', { name: 'Rivals' }).click();
  await expect(rivals.getByRole('button', { name: 'About who beats who' })).toHaveAttribute('aria-expanded', 'false');
  await expect(rivals.locator('#grid-hint')).toBeHidden();

  // Not enough games in current filter: no info icon.
  await rivals.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Count wins from').selectOption('this month');
  await page.getByLabel('Game', { exact: true }).selectOption('Azul');
  await page.getByRole('button', { name: 'Rivals' }).click();
  const emptyRivals = popup(page, 'Rivals');
  await expect(emptyRivals).toContainText('not enough games to compare anyone.');
  await expect(emptyRivals.getByRole('button', { name: 'About who beats who' })).toHaveCount(0);
});

test('Game champion info icon only shows with a champion and resets on reopen', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES, games: [{ game: 'Catan' }] }));
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  const games = popup(page, 'Games');

  // Azul has a champion (Kim).
  await games.getByRole('button', { name: /Azul/ }).click();
  const azul = popup(page, 'Azul');
  const info = azul.getByRole('button', { name: 'About the champion' });
  const note = azul.locator('#champion-rule');
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await expect(info).toHaveAttribute('aria-controls', 'champion-rule');
  await expect(note).toBeHidden();
  await checkTapTarget(info);

  await info.click();
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('The last to win holds the title, and a tie shares it. Solo and team games don’t count.');

  // Back and reopen resets it to hidden.
  await azul.getByRole('button', { name: 'Back' }).click();
  await games.getByRole('button', { name: /Azul/ }).click();
  await expect(azul.getByRole('button', { name: 'About the champion' })).toHaveAttribute('aria-expanded', 'false');
  await expect(azul.locator('#champion-rule')).toBeHidden();

  // Team-only game (Pandemic) and unplayed game (Catan) have no champion and no info icon.
  await azul.getByRole('button', { name: 'Back' }).click();
  await games.getByRole('button', { name: /Pandemic/ }).click();
  const pandemic = popup(page, 'Pandemic');
  await expect(pandemic.getByRole('button', { name: 'About the champion' })).toHaveCount(0);
  await pandemic.getByRole('button', { name: 'Back' }).click();
  await games.getByRole('button', { name: /Catan/ }).click();
  await expect(popup(page, 'Catan').getByRole('button', { name: 'About the champion' })).toHaveCount(0);
});

test('Player wins-by-type info icon only shows with more than 8 types', async ({ page, newGroup }) => {
  const plays = NINE_TYPES.map((tag, index) => ({
    game: `Game ${index + 1}`,
    date: `2025-11-0${index + 1}`,
    players: ['Sam', 'Kim'],
    winners: ['Sam'],
    tags: [tag],
  }));
  // Alex plays only 2 typed games, Pat plays 1 untyped game.
  plays.push(
    { game: 'Game 1', date: '2025-11-12', players: ['Alex', 'Kim'], winners: ['Alex'] },
    { game: 'Game 2', date: '2025-11-13', players: ['Alex', 'Kim'], winners: ['Alex'] },
    { game: 'Untyped', date: '2025-11-14', players: ['Pat', 'Kim'], winners: ['Pat'] },
  );
  await open(page, await newGroup({ plays }));

  // Sam has 9 types -> icon shown, text hidden at first.
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  const list = popup(page, 'Players');
  await list.getByRole('button', { name: /Sam/ }).click();
  const sam = popup(page, 'Sam');
  const info = sam.getByRole('button', { name: 'About wins by type of game' });
  const note = sam.locator('#web-rule');
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await expect(info).toHaveAttribute('aria-controls', 'web-rule');
  await expect(note).toBeHidden();
  await checkTapTarget(info);

  await info.click();
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('These are the 8 types Sam plays most.');

  // Back and reopen resets it to hidden.
  await sam.getByRole('button', { name: 'Back' }).click();
  await list.getByRole('button', { name: /Sam/ }).click();
  await expect(sam.getByRole('button', { name: 'About wins by type of game' })).toHaveAttribute('aria-expanded', 'false');
  await expect(sam.locator('#web-rule')).toBeHidden();

  // Alex has 2 types -> no info icon.
  await sam.getByRole('button', { name: 'Back' }).click();
  await list.getByRole('button', { name: /Alex/ }).click();
  await expect(popup(page, 'Alex').getByRole('button', { name: 'About wins by type of game' })).toHaveCount(0);

  // Pat has 0 typed games -> empty-state hint stays in view.
  await popup(page, 'Alex').getByRole('button', { name: 'Back' }).click();
  await list.getByRole('button', { name: /Pat/ }).click();
  await expect(popup(page, 'Pat')).toContainText('Say what type each game is, under Games, to see what Pat is good at.');
});

test('Seasons info icon keeps intro and warning in view and never triggers Leave without saving', async ({ page, newGroup }) => {
  await open(page, await newGroup({ plays: GAMES }));
  await page.getByLabel('Count wins from').selectOption('seasons…');
  const seasons = popup(page, 'Race in seasons');

  // Intro and length-change warning stay in view.
  await expect(seasons).toContainText('Everyone starts from zero each season, and the most wins takes a trophy. Past games count too, and none are lost.');
  await expect(seasons).toContainText('If you change the length, trophies are worked out again.');

  const info = seasons.getByRole('button', { name: 'About racing in seasons' });
  const note = seasons.locator('#seasons-rule');
  await expect(info).toHaveAttribute('aria-expanded', 'false');
  await expect(info).toHaveAttribute('aria-controls', 'seasons-rule');
  await expect(note).toBeHidden();
  await checkTapTarget(info);

  // Opening does not submit the form and reveals the trophy threshold.
  await info.click();
  await expect(info).toHaveAttribute('aria-expanded', 'true');
  await expect(note).toBeVisible();
  await expect(note).toHaveText('A trophy takes a season of at least 5 games.');

  // Closing with X does not trigger "Leave without saving?".
  await seasons.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Reopening hides it again, and Escape after opening does not trigger "Leave without saving?".
  await page.getByLabel('Count wins from').selectOption('seasons…');
  await expect(seasons.locator('#seasons-rule')).toBeHidden();
  await seasons.getByRole('button', { name: 'About racing in seasons' }).click();
  await expect(seasons.locator('#seasons-rule')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('Just-watch links show and toggle info icons on every screen they can open', async ({ page, newGroup }) => {
  const plays = NINE_TYPES.map((tag, index) => ({
    game: `Game ${index + 1}`,
    date: `2025-11-0${index + 1}`,
    players: ['Sam', 'Kim'],
    winners: ['Sam'],
    tags: [tag],
  }));
  const group = await newGroup({ plays });
  await open(page, group.viewKey);
  await expect(page.getByText('You’re watching. This link can’t change anything.')).toBeVisible();

  // Rivals
  await page.getByRole('button', { name: 'Rivals', exact: true }).click();
  const rivals = popup(page, 'Rivals');
  await rivals.getByRole('button', { name: 'About who beats who' }).click();
  await expect(rivals.locator('#grid-hint')).toBeVisible();
  await rivals.getByRole('button', { name: 'Close' }).click();

  // Game with champion
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await popup(page, 'Games').getByRole('button', { name: /Game 1/ }).click();
  const game = popup(page, 'Game 1');
  await game.getByRole('button', { name: 'About the champion' }).click();
  await expect(game.locator('#champion-rule')).toBeVisible();
  await game.getByRole('button', { name: 'Back' }).click();
  await popup(page, 'Games').getByRole('button', { name: 'Close' }).click();

  // Player with >8 types
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await popup(page, 'Players').getByRole('button', { name: /Sam/ }).click();
  const player = popup(page, 'Sam');
  await player.getByRole('button', { name: 'About wins by type of game' }).click();
  await expect(player.locator('#web-rule')).toBeVisible();
});

for (const width of [320, 390, 1280]) {
  test(`No overlap and >=44px tap targets at ${width}px width`, async ({ page, newGroup }) => {
    await page.setViewportSize({ width, height: 800 });
    const longChamp = 'BartholomewSuperLongChampionName';
    const plays = NINE_TYPES.map((tag, index) => ({
      game: `Game ${index + 1}`,
      date: `2025-11-0${index + 1}`,
      players: [longChamp, 'Kim'],
      winners: [longChamp],
      tags: [tag],
    }));
    await open(page, await newGroup({ plays }));

    // 1. Rivals
    await page.getByRole('button', { name: 'Rivals', exact: true }).click();
    const rivals = popup(page, 'Rivals');
    const rivalsInfo = rivals.getByRole('button', { name: 'About who beats who' });
    const rivalsInfoBox = await checkTapTarget(rivalsInfo);
    const rivalsTitleBox = await rivals.locator('#grid-title').boundingBox();
    const rivalsSelectBox = await rivals.locator('#rivals-by').boundingBox();
    const rivalsDialogBox = await rivals.boundingBox();
    expect(overlaps(rivalsInfoBox, rivalsTitleBox)).toBe(false);
    expect(overlaps(rivalsInfoBox, rivalsSelectBox)).toBe(false);
    expect(rivalsInfoBox.x + rivalsInfoBox.width).toBeLessThanOrEqual(rivalsDialogBox.x + rivalsDialogBox.width + 1);
    await rivalsInfo.click();
    const rivalsNoteBox = await rivals.locator('#grid-hint').boundingBox();
    expect(rivalsNoteBox.x + rivalsNoteBox.width).toBeLessThanOrEqual(rivalsDialogBox.x + rivalsDialogBox.width + 1);
    await rivals.getByRole('button', { name: 'Close' }).click();

    // 2. Game with long champion name
    await page.getByRole('button', { name: 'Games', exact: true }).click();
    await popup(page, 'Games').getByRole('button', { name: /Game 1/ }).click();
    const game = popup(page, 'Game 1');
    const champInfo = game.getByRole('button', { name: 'About the champion' });
    const champInfoBox = await checkTapTarget(champInfo);
    const champTitleBox = await game.locator('#champion-title').boundingBox();
    const champDialogBox = await game.boundingBox();
    expect(overlaps(champInfoBox, champTitleBox)).toBe(false);
    expect(champInfoBox.x + champInfoBox.width).toBeLessThanOrEqual(champDialogBox.x + champDialogBox.width + 1);
    await champInfo.click();
    const champNoteBox = await game.locator('#champion-rule').boundingBox();
    expect(champNoteBox.x + champNoteBox.width).toBeLessThanOrEqual(champDialogBox.x + champDialogBox.width + 1);
    await game.getByRole('button', { name: 'Back' }).click();
    await popup(page, 'Games').getByRole('button', { name: 'Close' }).click();

    // 3. Player with >8 types
    await page.getByRole('button', { name: 'Players' }).click();
    await popup(page, 'Players').getByRole('button', { name: new RegExp(longChamp) }).click();
    const player = popup(page, longChamp);
    const webInfo = player.getByRole('button', { name: 'About wins by type of game' });
    const webInfoBox = await checkTapTarget(webInfo);
    const webTitleBox = await player.locator('#web-title').boundingBox();
    const playerDialogBox = await player.boundingBox();
    expect(overlaps(webInfoBox, webTitleBox)).toBe(false);
    expect(webInfoBox.x + webInfoBox.width).toBeLessThanOrEqual(playerDialogBox.x + playerDialogBox.width + 1);
    await webInfo.click();
    await player.getByRole('button', { name: 'Back' }).click();
    await popup(page, 'Players').getByRole('button', { name: 'Close' }).click();

    // 4. Seasons (must not overlap title or corner X)
    await page.getByLabel('Count wins from').selectOption('seasons…');
    const seasons = popup(page, 'Race in seasons');
    const seasonsInfo = seasons.getByRole('button', { name: 'About racing in seasons' });
    const seasonsInfoBox = await checkTapTarget(seasonsInfo);
    const seasonsTitleBox = await seasons.locator('#seasons-title').boundingBox();
    const seasonsCloseBox = await seasons.getByRole('button', { name: 'Close' }).boundingBox();
    const seasonsDialogBox = await seasons.boundingBox();
    expect(overlaps(seasonsInfoBox, seasonsTitleBox)).toBe(false);
    expect(overlaps(seasonsInfoBox, seasonsCloseBox)).toBe(false);
    expect(seasonsInfoBox.x + seasonsInfoBox.width).toBeLessThanOrEqual(seasonsDialogBox.x + seasonsDialogBox.width + 1);
    await seasonsInfo.click();
    const seasonsNoteBox = await seasons.locator('#seasons-rule').boundingBox();
    expect(seasonsNoteBox.x + seasonsNoteBox.width).toBeLessThanOrEqual(seasonsDialogBox.x + seasonsDialogBox.width + 1);
  });
}
