const jsQR = require('jsqr');
const { test, expect, GAMES, open, popup, said } = require('./app');

test.use({ deviceScaleFactor: 2 }); // As sharp as a phone. With fewer pixels, jsQR sometimes takes part of a code for one of its corners.

test('starting a group, and opening it again from the start page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a group' }).click();
  await expect(page.getByRole('alert')).toHaveText('Give your group a name first.');
  await page.getByLabel('Name your group').fill('Thursday crew');
  await page.getByRole('button', { name: 'Start a group' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();
  await expect(page.getByText('Nobody’s on the board yet. Log your first game and the race is on.')).toBeVisible();
  await expect(page).toHaveTitle('Thursday crew · Boardmania');

  await page.getByRole('link', { name: 'Boardmania, your groups' }).click();
  await expect(page.getByRole('heading', { name: 'Your groups' })).toBeVisible();
  await expect(page).toHaveTitle('Boardmania');
  await expect(page.getByLabel('Or start another')).toHaveValue('');
  await page.getByRole('link', { name: 'Thursday crew' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Your groups' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: 'Thursday crew' })).toBeVisible();
});

test('a link that isn’t right says so, and a lost connection can be tried again', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  await page.goto(`/?group=${'0'.repeat(48)}`);
  await expect(page.getByRole('heading', { name: 'We can’t find that group' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to the start' }).click();
  await expect(page.getByLabel('Name your group')).toBeVisible();

  const group = await newGroup();
  await page.route('**/api/groups/*', route => route.abort());
  await page.goto(`/?group=${group.id}`);
  await expect(page.getByRole('heading', { name: 'We lost the connection' })).toBeVisible();
  await page.unroute('**/api/groups/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
});

test('changing the group’s name', async ({ page, phone, newGroup }) => {
  const group = await newGroup();
  await open(page, group);
  await page.getByRole('button', { name: 'Change the group’s name' }).click();
  const rename = popup(page, 'Change the group’s name');
  await expect(rename.getByRole('heading')).toBeFocused();
  await rename.getByLabel('Name').fill('');
  await rename.getByRole('button', { name: 'Save name' }).click();
  await expect(rename.getByRole('alert')).toHaveText('Enter a group name.');
  await rename.getByLabel('Name').fill('Night owls');
  await rename.getByLabel('Name').press('Enter');
  await expect(rename).toBeHidden();
  await said(page, 'Your group is now Night owls.');
  await expect(page.getByRole('heading', { level: 1, name: 'Night owls' })).toBeVisible();
  await open(await phone(), group, 'Night owls');
});

test('a name saved while the reply gets lost still counts', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  await open(page, await newGroup());
  await page.route('**/rename', async route => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Change the group’s name' }).click();
  await popup(page, 'Change the group’s name').getByLabel('Name').fill('Night owls');
  await page.getByRole('button', { name: 'Save name' }).click();
  await said(page, 'Your group is now Night owls.');
});

test('inviting friends, and replacing a leaked link', async ({ page, phone, newGroup, ignore }) => {
  const group = await newGroup({ plays: GAMES });
  await open(page, group);
  await page.getByRole('button', { name: 'Invite friends' }).click();
  const invite = popup(page, 'Invite friends');
  await expect(invite.getByLabel('Group link')).toHaveValue(new RegExp(`/\\?group=${group.id}$`));
  await expect(invite).toContainText('Anyone with this link can see, add, change and remove games.');
  await invite.getByRole('radio', { name: 'Just watch' }).click();
  await expect(invite.getByLabel('Group link')).toHaveValue(new RegExp(`/\\?group=${group.viewKey}$`));
  await expect(invite).toContainText('Anyone with this link can look around, but not change anything.');
  await expect(invite.getByRole('button', { name: 'Replace a leaked link' })).toBeHidden();
  await invite.getByRole('radio', { name: 'Play along' }).click();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();

  const replace = popup(page, 'Make a new link?');
  await replace.getByRole('button', { name: 'Keep this one' }).click();
  await expect(popup(page, 'Invite friends')).toBeVisible();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();
  await replace.getByRole('button', { name: 'Back' }).click();
  await invite.getByRole('button', { name: 'Replace a leaked link' }).click();
  await replace.getByRole('button', { name: 'Yes, make a new link' }).click();
  await said(page, 'Here’s the new link. The old one is gone.');
  const link = await invite.getByLabel('Group link').inputValue();
  expect(link).not.toContain(group.id);
  await expect(page).toHaveURL(link);

  // The old one still leads this phone to the new one, and nobody else.
  await page.goto(`/?group=${group.id}`);
  ignore.push(/Failed to load resource/);
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
  await expect(page).toHaveURL(link);
  const stranger = await phone();
  await stranger.goto(`/?group=${group.id}`);
  await expect(stranger.getByRole('heading', { name: 'We can’t find that group' })).toBeVisible();
});

// Reads a code the way a camera would: from a picture of the pop-up it's in, so the code has to stand out from what's around it.
// The link is covered, because jsQR sometimes takes a few of its letters for a corner of the code.
async function scan(page, ignore) {
  ignore.push(/Refused to apply a stylesheet/); // Playwright adds one for a picture in WebKit, and the security headers refuse it.
  await expect(page.getByRole('img', { name: /^Code for/ })).toBeInViewport({ ratio: 1 });
  const picture = (await page.getByRole('dialog').screenshot({ mask: [page.getByLabel('Group link')] })).toString('base64');
  const { pixels, width, height } = await page.evaluate(async base64 => {
    const bytes = Uint8Array.from(atob(base64), letter => letter.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0);
    let letters = ''; // One piece of text gets out of the page much faster than millions of numbers.
    for (const value of context.getImageData(0, 0, image.width, image.height).data) letters += String.fromCharCode(value);
    return { pixels: btoa(letters), width: image.width, height: image.height };
  }, picture);
  // Many cameras can't read a code that's light on dark, so that doesn't count here either.
  return jsQR(Uint8ClampedArray.from(Buffer.from(pixels, 'base64')), width, height, { inversionAttempts: 'dontInvert' })?.data;
}

// The smallest screen in light, and the widest in dark: the code's size comes from the width, and it's dark on white in both.
for (const [width, height, colorScheme] of [[320, 568, 'light'], [1280, 800, 'dark']]) {
  test(`scanning the code opens the link that’s chosen, ${width} wide and ${colorScheme}`, async ({ page, newGroup, baseURL, ignore }) => {
    const group = await newGroup();
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await open(page, group);
    await page.getByRole('button', { name: 'Invite friends' }).click();
    const invite = popup(page, 'Invite friends');
    await expect(invite.getByRole('img', { name: 'Code for the play-along link' })).toBeVisible();
    expect(await scan(page, ignore)).toBe(`${baseURL}/?group=${group.id}`);
    if (width === 1280) return; // The other links are drawn the same way.

    await invite.getByRole('radio', { name: 'Just watch' }).click();
    await expect(invite.getByRole('img', { name: 'Code for the just-watch link' })).toBeVisible();
    expect(await scan(page, ignore)).toBe(`${baseURL}/?group=${group.viewKey}`);

    await invite.getByRole('radio', { name: 'Play along' }).click();
    await invite.getByRole('button', { name: 'Replace a leaked link' }).click();
    await page.getByRole('button', { name: 'Yes, make a new link' }).click();
    await said(page, 'Here’s the new link. The old one is gone.');
    const link = await invite.getByLabel('Group link').inputValue();
    expect(link).not.toContain(group.id);
    expect(await scan(page, ignore)).toBe(link);
  });
}

test('someone who’s watching only gets the code for watching', async ({ page, phone, newGroup, baseURL, ignore }) => {
  const group = await newGroup();
  await open(page, group.viewKey);
  await page.getByRole('button', { name: 'Invite friends' }).click();
  await expect(page.getByRole('img', { name: /^Code for/ })).toHaveAccessibleName('Code for the just-watch link');
  const link = await scan(page, ignore);
  expect(link).toBe(`${baseURL}/?group=${group.viewKey}`);

  const friend = await phone();
  await friend.goto(link);
  await expect(friend.getByText('You’re watching. This link can’t change anything.')).toBeVisible();
});

test('replacing a link when the connection drops halfway', async ({ page, newGroup, ignore }) => {
  ignore.push(/Failed to load resource/);
  const group = await newGroup();
  await open(page, group);
  await page.route('**/new-link', async route => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Invite friends' }).click();
  await page.getByRole('button', { name: 'Replace a leaked link' }).click();
  await page.getByRole('button', { name: 'Yes, make a new link' }).click();
  await said(page, 'Here’s the new link. The old one is gone.');
  await expect(page).not.toHaveURL(new RegExp(group.id));
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'The Table' })).toBeVisible();
});

test('a just-watch link shows everything and offers no way to change it', async ({ page, newGroup }) => {
  const rival = { game: 'Chess', date: '2025-10-03', players: ['Alex', 'Kim'], winners: ['Alex'] };
  const group = await newGroup({ games: [{ game: 'Azul', owners: ['Sam'] }], plays: [...GAMES, rival, rival, rival] });
  await open(page, group.viewKey);
  await expect(page.getByText('You’re watching. This link can’t change anything.')).toBeVisible();
  for (const name of ['Log a game', 'Change the group’s name']) await expect(page.getByRole('button', { name })).toBeHidden();
  await expect(page.getByLabel('Count wins from').locator('option', { hasText: 'seasons…' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Recap', exact: true }).click();
  await page.getByRole('button', { name: /^Pandemic/ }).click();
  const play = popup(page, 'Pandemic');
  await expect(play).toContainText('One cube away from losing.');
  for (const name of ['Edit what happened', 'Change this game', 'Remove this game']) await expect(play.getByRole('button', { name })).toBeHidden();
  await play.getByRole('button', { name: 'Back' }).click();
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(page.getByLabel('Someone new?')).toBeHidden();
  await popup(page, 'Players').getByRole('button', { name: /^Sam/ }).click();
  await expect(popup(page, 'Sam')).toContainText('3 wins in 5 games, all time');
  await expect(popup(page, 'Sam').getByRole('button', { name: 'Edit', exact: true })).toBeHidden();
  await expect(popup(page, 'Sam').getByRole('button', { name: 'Edit this player' })).toBeDisabled();
  await expect(popup(page, 'Sam').locator('#player-nemesis')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await popup(page, 'Players').getByRole('button', { name: /^Kim/ }).click();
  await popup(page, 'Kim').getByRole('button', { name: 'Alex' }).click(); // Kim's nemesis.
  await expect(popup(page, 'Rivals').locator('#duel-score')).toHaveText('4 – 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Inventory', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Add a game' })).toBeHidden();
  await popup(page, 'Inventory').getByRole('button', { name: /Azul/ }).click();
  await expect(popup(page, 'Azul')).toContainText('Kim is the champion');
  await popup(page, 'Azul').getByRole('button', { name: 'About the champion' }).click();
  await expect(popup(page, 'Azul').locator('#champion-rule')).toBeVisible();
  await expect(popup(page, 'Azul')).toContainText('Nobody has rated it yet');
  await expect(popup(page, 'Azul').getByRole('button', { name: '3 stars' })).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Invite friends' }).click();
  await expect(page.getByLabel('Group link')).toHaveValue(new RegExp(group.viewKey));
  await expect(page.getByText('Play along')).toBeHidden();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('link', { name: 'Boardmania, your groups' }).click();
  await expect(page.getByRole('link', { name: 'The Table' })).toContainText('Just watching');
});
