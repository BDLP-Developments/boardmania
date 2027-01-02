# Working on Boardmania

Instructions for coding agents. The [README](README.md) says what the app does and how it runs, and [How to write a screen](docs/screens.md) how the page is put together. Read that guide before changing anything in `src`. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps from issue to merge, including pull requests on top of each other.

## Never

- **Never merge, deploy or push to `main` unless a maintainer asks.** Every merge puts the change live within minutes.
- **Never test on the live app or its database.** It holds real games. `npm start` and the tests have databases of their own.
- **Never put the live address, group links, backups or anything about real groups in this repository,** its issues or its pull requests. They're public, and a group's play-along link is all it takes to change its records.
- **Never go back to an older version of the live app.** Old code can bring replaced links back to life. Repair it with a new change.

## Commands

Needs Node.js 22.19 or newer. Run `npm ci` first.

| Command | What it does |
|---|---|
| `npm start` | Runs the app on http://localhost:3000 |
| `npm run check` | Looks for type mistakes in `src` |
| `npm test` | Builds the page, then tests the rules and the API |
| `node --test test/stats.test.js` | Runs one file. `test/server.test.js` needs `npm run build` first. |
| `npx playwright install chromium webkit` | Gets the browsers for the screen tests, once |
| `npm run test:screens` | Builds the page, then tests the screens: in WebKit, the ones tagged `@both` in Chromium as well, and the ones tagged `@chromium` only there |
| `npm run test:screens -- --project webkit -g "vote"` | Runs the matching screen tests in one browser |

Pull requests run `check`, `test` and `test:screens`. Run all three before opening one. There's no linter or formatter, so match the code around yours.

**Every edit of a pull request to `main` starts its checks again,** also of only the description, so write it before you open it. [Merging](CONTRIBUTING.md#merging) says which changes skip the slow checks. `.github/can-skip.sh` decides: never let it skip a kind of file that can reach the app or its tests.

## Where things go

- `server.js`: the API, a Cloudflare Worker in plain JavaScript.
- `migrations`: the database's tables. To change one, add the next numbered file and never edit an old one. Previews then need [one more step](README.md#preview-a-change-to-the-tables).
- `src/screens` and `src/parts`: what's on the page, in React and TypeScript.
- `src/stats.ts` and `src/draft.ts`: working things out. They never touch the page.
- `test`: tests for the rules and the API. `e2e`: what a player does, in a real browser.

## Which test to write

Screen tests are by far the slowest, and every pull request waits for them. So test something in the cheapest place that would notice it breaking:

- **How something is worked out:** a rule test in `test`, with every odd case. That's also where wins, turns, dates and what a phone saved belong.
- **What the server accepts, refuses and keeps:** an API test in `test/server.test.js`. A just-watch link always gets one for whatever it may not do.
- **What only shows on the screen:** a screen test in `e2e`, such as tapping, focus, what covers what, two phones at once, or a lost connection. One test for the way through is enough if a rule test has the odd cases.
- **First look for a test that already goes there,** and add to it. Go through the widths or colors inside one test, not in a test for each.
- **Don't wait for real time.** Move the clock: `later` in `e2e/timer.js` does that for the hourglass.
- **It runs in WebKit.** Only tag it `@both` if browsers do it in their own way, or if losing it would hurt most, such as saving a game. `@chromium` is for what only happens in Chrome.
- **For a bug, see the test fail without the fix.** Before you remove or merge a test, say where what it protected is tested now.

## Easy to break

- **Pages stay open during a deploy.** The server has to accept what an older page sends, and a new page has to cope with fields an older server leaves out.
- **Old games have to keep working.** They were saved with fewer fields: `upgradePlay` in `server.js` fills them in.
- **Don't rename what `src/phone.ts` saves.** People would lose their groups.
- **Just-watch links can't change anything.** Refuse the change in `server.js`, and hide the button with the class `edits`.
- **The security headers refuse inline scripts, inline styles in the HTML, and anything from another site.** Don't loosen `public/_headers` to get around that.
- **Never focus a `<select>` from code.** Safari on iPhones opens it. Focus the title instead.
- **Previews have their own settings.** If you add something to `wrangler.jsonc`, `.github/preview.js` may need it too, but never with a live name or ID. Only `.github/workflows/preview.yml` uses the `PREVIEW_` secrets, and it never uses the others or changes a database.
- **A preview's address gives away the live one.** Keep it out of comments, logs and pictures.
- **All previews share the staging database,** and only a deploy from `main` changes its tables. For a pull request with a migration, [use a database of its own](README.md#preview-a-change-to-the-tables) in `.github/preview.json`, and never change `staging` there. Set `own` back to `null` before merging.
- **Ask before adding a library.** The page has only React, on purpose.

## How it should look and read

- Playful, uncluttered and easy to use, mostly by tapping. It shouldn't look like a business dashboard.
- One X in the corner goes back one step everywhere, and so does tapping outside a pop-up. No Back links.
- Everyday words, on the screen and in comments. Say what someone can do, not how it works.
- Look at every change to the page at 320, 390 and 1280 pixels wide. Say in the pull request whether you also checked Safari on an iPhone or in the Simulator.

## Issues and pull requests

- Work is tracked in [issues](https://github.com/BDLP-Developments/boardmania/issues), where the label `next` or `later` says how soon we want something. Build only what you were asked to: a feature request on its own means writing an issue, using the story template.
- **Before you start on an issue,** [show that you're working on it](CONTRIBUTING.md#show-what-youre-working-on).
- Under "Still to decide" in a story, go with the suggestion unless someone objects.
- Keep a pull request to one story, fill in the template, and write "Closes #…" for the story it finishes.
- **Open it with `gh pr create -R BDLP-Developments/boardmania`.** This repository is a fork, so without `-R` it may go to the original.
- **Show what changed in every pull request,** as the template asks. Give each picture a caption and alt text, and look at it before you use it.
- **Upload pictures, never commit them, on any branch:** every clone would carry them along. Put `![alt text](./after.png)` in the description and add `--attach ./after.png` to `gh pr create` or `gh pr edit`, which swaps in the uploaded address. It only does that for Markdown pictures, not for `<img>`. Issues, comments and reviews take `--attach` too. It needs `gh` 2.99.0 or newer, and 2.107.0 for `gh pr review`. Never take a picture from the live app or a real group.
- If players would notice the change, tell them: see [What's new](#whats-new).
- When reviewing, post each finding as a comment on the pull request, and resolve it once it's fixed.

## Titles and commits

Pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/): `type: what changes`, such as `feat: put adding below the list on Players and Games`.

| Type | When to use it |
|---|---|
| `feat` | Players can do something new, or something works or looks different |
| `fix` | Something was broken and now works |
| `docs` | Only the guides, the README or this file |
| `refactor` | The code is tidier and the app does the same |
| `test` | Only tests |
| `ci` | The workflows in `.github` |
| `chore` | Upkeep that fits nowhere else, such as updating packages |

- **`style`, `perf`, `build` and `revert` work too.** `style` is for how the code is laid out, not how the app looks.
- **A part of the app can go in brackets,** as in `fix(games): …`. Put a `!` before the colon if something stops working as it did.
- **Commits in a branch follow this too.** Only the title is checked, because it becomes the commit on `main`.
- **The issue goes in the description,** as "Closes #…", not in the title.
- **A type doesn't decide what goes into What's new.** The rules below do.

## What's new

The list in `src/news.ts` is what players read under What's new.

- **Every main feature players would notice gets an entry.** That's the part not to miss.
- **It's not one entry per pull request.** Related changes share one. If the feature already has an entry from the last few days, improve that one instead of adding another.
- **Keep bug fixes minimal.** Only ones players would have noticed, in one short line, with several grouped together, such as "Small fixes". Skip the rest.
- **Nothing for** refactors, tests, docs, tooling or small wording changes.
- **Add it at the top,** with the date it goes live, a short title, and one or two everyday sentences about what someone can do:

  ```ts
  { date: '2026-12-28', title: 'Photos of game night', text: 'Add up to six photos to a game, while you log it or later.' },
  ```

- **A new entry brings the dot back.** Editing the words of one doesn't. Don't remove old ones: phones remember how many they've seen, so the next new entry would get no dot. If one no longer holds, give it `gone: true`: that hides it and keeps the count right.
