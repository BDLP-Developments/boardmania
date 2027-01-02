# Boardmania

A mobile-friendly website for keeping score of game night. Start a group, share its link with friends, and log games. Tap the pencil next to the group’s name to change it.

- **Who's winning:** every player has a playing piece, and each win moves it one space along the track, with current and best streaks next to it. Count wins from all time, this year, this month, or dates you pick (inclusive). To start fresh every three months, six months or year, choose “seasons” from the same menu: the race then opens on this season, with earlier ones a tap away. Whoever has the most wins when a season ends gets a trophy next to their name, as long as it had five games or more. Names match in any case; players with the same wins are ordered by games played and then name.
- **Log a game:** three questions, mostly taps. What did you play, who played, and who won. For a new title, choose who owns it, its types and how scoring works. Games in your inventory are suggested as you type, so one game doesn’t end up under two names. A game can end in a tie, a win for a team, a win or loss for the whole table, or with nobody winning, and scores, a note about what happened and up to six photos are optional. If you add scores, the winner needs the highest one, or the lowest in games like golf: say so once and it’s remembered for that game. With everyone’s scores, it works out who came 2nd, 3rd and so on. A tie or a team win counts as a win for everyone who won, and nobody else gets one for coming 2nd. Then it says the biggest thing the win changed, like whose streak it ended or who lost the title. If it changed nothing big, but was won by a single point or on a tiebreaker, it says that instead. The game’s own page always does.
- **Inventory:** games someone in your group owns, how often you’ve played each this calendar year, and who holds the title in each: the last to win it, shared after a tie. Solo and team games don’t count. Choose at least one owner when adding a game. You can also set its types, whether the most or the fewest points win, and who owns a copy, so you know who to ask to bring it, and change any of it later under **Edit**. A new name reaches every play of it. Give a game up to five stars and see what everyone else gave it. Types are things like party or engine building: see the race for one type or one game only.
- **Players:** add friends before their first game, so they’re ready to pick when you log one. Tap anyone to see how they do, with a spider web of how often they win each type of game and a graph of how they do in one game over time. If someone keeps beating them, their page names that nemesis: tap the name to compare the two in Rivals, over every game. Choose their piece’s color and shape, rename them in every game at once, or merge two entries that are the same person.
- **Rivals:** compare two players, or see how often everyone beats everyone else. Follows the same period, type and game as the race, unless you open it from a player’s nemesis.
- **Pick a game:** tap who’s here to get the games they own, add or take off any, and the die chooses one. Or let everyone vote from their own phone: each game gets a Want, OK or Pass, and nobody sees how it’s going before they’ve voted. Most Wants wins, fewer Passes breaks a tie, and the die settles the rest. The vote is gone the next morning. Logging the game starts with the same people.
- **Timer:** turn on the hourglass in **Settings**, and it’s next to **Log a game** to time a turn, from 30 seconds to 5 minutes. Turn it over for the next one. It’s on this phone only, and keeps going when you close it or look at something else. A phone that’s locked can’t play its sound, but it says so when you’re back.
- **Bank mode:** each player gets a bank of time to use however they choose throughout the game. Take longer now or save time for later. Up to eight players sit around the oval, with rows for larger groups.
- **Time a whole game:** tap the hourglass, then **Time a whole game**. Or tap **Time this game** in **Pick a game**, which seats who’s here and turns on the hourglass. Seat everyone around the table, or tap **Same as last time**. In **Classic mode**, tap once at the end of each turn. In **Bank mode**, tap the middle to set minutes per player for the whole game. Tap **Start all**, then tap your own piece to pause or resume your clock. Unused time carries over. A piece flashes at zero and the timer rings if sound is on. Logging it afterwards starts with the same game and people, and keeps how long everyone’s turns took. The times can be taken off later, but not typed in.
- **Recap:** a few awards for any period, like most improved and biggest rivalry. Below the awards, browse the game log for all time, six months or one month. After a game night it opens on tonight: who won, what you played and which titles changed hands. An evening lasts until 5 in the morning.
- **Game log in Recap:** every game by date. Tap one to see who played, its photos and who logged or changed it, to write or edit what happened, to change anything else about it, or to remove it.
- **Settings:** the gear at the top. Choose light, dark or the same as the device, and whether to show the hourglass, for this browser only.
- **What’s new:** under the gear, what you can do now that you couldn’t before, day by day, with a dot when there’s something this phone hasn’t shown yet.

## Run locally

Want to help? [CONTRIBUTING.md](CONTRIBUTING.md) says how a change gets from an idea to the live app.

Requires Node.js 22.19 or newer.

```sh
npm install
npm start
```

Open http://localhost:3000. The page updates when you save a file. Records and photos you make here stay in `.wrangler` on your computer, separate from the live app. Run the checks with `npm test`, and look for type mistakes with `npm run check`. `src/types.ts` says what’s in a group, and [How to write a screen](docs/screens.md) how the page is put together.

The screens have tests of their own in `e2e`, which use the app in a real browser, at phone size, the way a player does. Get the browsers once, and then run them:

```sh
npx playwright install chromium webkit
npm run test:screens
```

Most run in WebKit, the browser of the iPhone, and the ones tagged `@both` in Chromium as well. Add `-- --project webkit` for one browser, or `-- -g "vote"` for the tests with that word in their name. They start the app with an empty database, find things by their words and labels, and fail on any error in the browser’s console. They don’t replace a look on a real iPhone, where photos and the keyboard behave differently.

## How it runs

Boardmania is a [Cloudflare Worker](https://developers.cloudflare.com/workers/) (`server.js`) with a [D1](https://developers.cloudflare.com/d1/) database for the records and an [R2](https://developers.cloudflare.com/r2/) bucket for the photos. All three fit what Cloudflare gives for free. The page is drawn with [React](https://react.dev) and built by [Vite](https://vite.dev) from `index.html`, `src` and `public` into `dist`, and Cloudflare serves it from there. Tables are created by the files in `migrations`: to change one, add a new file and leave the old ones as they are.

The page makes each photo smaller before sending it, which also leaves out where it was taken. The photo is then a file in the bucket, with a row in the database that says which game it belongs to. The bucket has no public address, so a photo only opens through a group's link. If R2 is down, games can still be logged.

R2 charges for what goes over its free allowance, so the app stops before that:

- **Room:** new photos are refused before they add up to 9 GB, of the 10 that are free. The 10 GB is for the whole Cloudflare account, so another bucket there shares it.
- **Photos a day:** every group together can add 1,000 a day, counted in UTC.
- **The database:** new photos are also refused once it reaches 400 MB of the free plan's 500, so there's always room to log games.

The counts are in the table `photo_totals`. A removed photo's file is deleted right after it. If that fails, it's tried again the next time anyone adds or removes a photo.

There are no accounts. A group has two links: **anyone with the play-along link can view, add, change, or delete its records**, so share it only with people you trust, and the just-watch link can only view. Both show the photos. If the play-along link leaks, anyone who still has it can replace it under **Invite friends**. A phone asks once who it belongs to and trusts the answer, so “logged by” is a help, not proof. Each browser remembers the groups it has opened and lists them on the start page. If nobody has the link any more, the group can’t be opened.

## Put it online

The live app runs on Lyndon's Cloudflare account. A pull request to `main` runs the tests, through `.github/workflows/test.yml`, which can’t deploy. A merge to `main` runs them again and then puts the new version online, through `.github/workflows/deploy.yml`. Only the screen tests are left out if exactly the same code passed them in the last week. If a test fails, the live app stays as it was. Some changes to only the guides skip the tests and the deploy: [CONTRIBUTING.md](CONTRIBUTING.md#merging) says which.

That needs two secrets in this repository, under **Settings > Secrets and variables > Actions**:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token for that account only, with the **Workers Scripts: Edit** and **D1: Edit** permissions. It doesn't need one for R2: Cloudflare [says](https://developers.cloudflare.com/workers/authorization/#bindings) that putting a Worker online takes no permission for the buckets it uses. The log may warn that it couldn't check whether the bucket exists.
- `CLOUDFLARE_ACCOUNT_ID`: the account's ID.

To put a version online by hand, sign in to that account once with `npx wrangler login`, then run this from an up-to-date `main`:

```sh
npm run deploy
```

It builds the page, updates the tables, and then the app. If the build fails, nothing changes online. The bucket has to exist: without it, the tables are updated but the app isn't.

To run a separate copy on another account:

1. Create a database with `npx wrangler d1 create boardmania` and put its `database_id` in `wrangler.jsonc`. The ID isn't a secret.
2. Add R2 to the account in Cloudflare's dashboard. It's a subscription of its own, which is free up to its allowance.
3. Create the bucket with `npx wrangler r2 bucket create boardmania-photos`. Leave its storage class at Standard, because the free allowance doesn't cover the other one, and don't give it a public address.

### Previews

Every open pull request from a branch in this repository gets its own copy of the app online, so you can try a change on a real phone before it reaches everyone. A comment on the pull request says how to get there, and each push updates the same copy. It goes away when the pull request closes. `.github/workflows/preview.yml` does this, and no merge waits for it.

- **Previews never use anything live.** They're on a Worker of their own, `boardmania-preview`, with one test database, `boardmania-staging`, and one bucket, `boardmania-preview-photos`. If the settings name the live database or bucket, nothing goes online.
- **They share their test records.** Another preview can change or break them, so only use made-up games and photos. Anyone who knows the address can open a preview.
- **Never write a preview's address down in public.** It ends like the live app's, so it gives that away. That's why the comment only says what to replace.
- **Photos stop at about 100 MB** for all previews together, and at 10 MB in a database a branch has for itself. The live app and previews share the 10 GB that's free, and Cloudflare's free daily limits too: a very busy preview could use up what the live app needs that day.
- **No preview** for a fork, which doesn't get the secrets, for docs and chores that skip the tests, or for [a change to the tables](#preview-a-change-to-the-tables). With a merge conflict, GitHub doesn't start the workflow, so solve that first.

#### When the tables of staging change

Only a deploy from `main` updates staging, in the job `staging` of `.github/workflows/deploy.yml`. It runs after the live app is online, so if it fails, the live app is complete and only previews wait. Choose **Re-run failed jobs** then. The next deploy also tries again.

A preview that's already online keeps its older code. Most migrations only add something, and older code doesn't mind. If one removes or renames something, an older preview can break: bring the branch up to date with `main` and push. Running the workflow again isn't enough, because that uses the same code as before. Right after a merge with a migration, a new preview can also be ahead of staging until that deploy is done.

#### Preview a change to the tables

A pull request that adds, changes, renames or deletes a file in `migrations` gets no preview on staging, and its comment says so. Give the branch a database of its own, signed in to Cloudflare with `npx wrangler login`:

1. Make the database, with a name for your branch. It shows an ID:

   ```sh
   npx wrangler d1 create boardmania-votes --update-config=false
   ```

2. Add both to `.github/preview.json` as `own`, and leave `staging` as it is:

   ```json
   {
     "staging": { … },
     "own": { "name": "boardmania-votes", "id": "the ID" }
   }
   ```

3. Make its tables, then commit and push. Do this again after every new migration, also one that comes from `main`:

   ```sh
   node .github/preview.js migrate
   ```

4. Before merging, take `own` out again. Until then the check `checks` fails, so it can't reach `main`. It also fails if `staging` isn't the database that `main` has.
5. Once the pull request is closed, delete the database:

   ```sh
   npx wrangler d1 delete boardmania-votes
   ```

If you change a migration that already ran there, it doesn't run again: delete the database and make a new one. The free plan allows 10 databases in the account, with the live one and staging.

#### Set up previews

This is needed once, in the account of the live app. Keep to this order. The secrets turn previews on, so they come last: before that, staging has no tables and every preview would be broken.

1. Make the staging database. Put the ID it shows in `.github/preview.json`, under `staging`, in a pull request. Don't merge it yet. The ID isn't a secret.

   ```sh
   npx wrangler d1 create boardmania-staging --update-config=false
   ```

2. Make the bucket, without a public address, and have it delete photos after 30 days:

   ```sh
   npx wrangler r2 bucket create boardmania-preview-photos --update-config=false
   npx wrangler r2 bucket lifecycle add boardmania-preview-photos old-photos --expire-days 30
   ```

3. Make the Worker on Cloudflare's dashboard: under **Workers & Pages**, create one from the **Hello World** example and call it `boardmania-preview`. Give it no database or bucket. Then open its **Domains** tab, and under **Worker URL** turn **Production** off and **Preview** on. The token below can't make a Worker, only change this one.
4. Make an account-owned API token, under **Manage account > Settings > Account API tokens**. Start from scratch, choose **Specified Workers** and only `boardmania-preview`, and give it **Editor**. Add nothing else, so nothing for D1, R2 or other Workers.
5. Test that the token may upload the page, because Cloudflare's guides don't agree on that:

   ```sh
   node .github/preview-token.js
   ```

   It asks for the account's ID and the token, which stay hidden, and puts nothing online. If it says "It worked", go on. If not, stop here and don't give the token more access: a wider one could change the live app.
6. Merge the pull request from step 1. Wait until the job `staging` of that deploy is green: it makes the tables.
7. Add two secrets to this repository. Without them, previews are skipped:
   - `PREVIEW_CLOUDFLARE_API_TOKEN`: that token.
   - `PREVIEW_CLOUDFLARE_ACCOUNT_ID`: the account's ID.
8. Bring open pull requests up to date with `main`, and push. Each then gets its preview.

To use another staging database later, first merge an empty `id`, which stops previews, and then the new one.

The token can't open the live database or change the live app. But Cloudflare lets whoever may change a Worker connect it to any database in the account, so someone who can push here could still do that on purpose.

Settings for previews are in `.github/preview.js`, not in `wrangler.jsonc`. If the app starts to use something new from Cloudflare, add it there too, with something only for previews.

#### Empty staging

The bucket deletes photos after 30 days, but the database still counts them. If previews say there's no room for more photos, forget the photos there:

```sh
npx wrangler d1 execute boardmania-staging --remote --command "DELETE FROM photos; DELETE FROM unused_files; UPDATE photo_totals SET bytes = 0"
```

#### Remove a preview by hand

If one stays behind, such as after closing a pull request with a merge conflict, go to **Actions > Preview > Run workflow** and fill in the pull request's number. Or run this, here for number 12:

```sh
gh workflow run preview.yml -R BDLP-Developments/boardmania -f number=12
```

It's fine to do that twice. If it doesn't work, delete the preview `pr-12` of the Worker `boardmania-preview` on Cloudflare's dashboard.

### Old photos

This is only for a separate copy that was online before photos were kept in R2. If any photo is still in its database, `npm run deploy` stops with "Some photos are still in the database". Nothing is lost then: the photos are still there, and the app that was online still is. To move them:

1. Create the bucket, as above. Then put the version from in between online, which opens old photos and saves new ones in the bucket: run `git checkout 3b9624f`, put your own `database_id` in `wrangler.jsonc`, and run `npm ci` and `npm run deploy`. That deploy doesn't stop.
2. See which games have old photos:

   ```sh
   npx wrangler d1 execute boardmania --remote --command "SELECT groups.name, json_extract(plays.details, '$.game') AS game, json_extract(plays.details, '$.date') AS date, COUNT(*) AS photos FROM photos JOIN plays ON plays.group_id = photos.group_id AND plays.id = photos.play_id JOIN groups ON groups.id = photos.group_id WHERE photos.file IS NULL OR length(photos.jpeg) > 0 GROUP BY plays.position"
   ```

3. Open each of those games in the app and save its old photos on your device. Then change the game: take them off, and add them again.
4. Go back to an up-to-date `main` with your own `database_id`, and run `npm ci` and `npm run deploy` again.

### What’s new

The list players see under **What’s new** is written by hand in `src/news.ts`, and goes live with the change it’s about. [AGENTS.md](AGENTS.md#whats-new) says what gets an entry and how to write one.

### Backups

Cloudflare keeps the database's full history for the last 7 days on the free plan, with nothing to turn on. To put every group back to how it was at a given time:

```sh
npx wrangler d1 time-travel restore boardmania --timestamp="2027-01-31T20:00:00Z"
```

Anything logged after that time is lost, but the command prints a bookmark you can restore to if you change your mind. The tables go back too, so run `npm run deploy` from an up-to-date `main` right after it.

**This doesn't bring back photos.** R2 keeps no history, so a photo that was removed is really gone:

- A photo that was removed after that time is back in its game, but it doesn't open. Take it off again.
- A photo that was added after that time is no longer in its game, but its file still takes up room that the app doesn't count. Look up the bucket's size in Cloudflare's dashboard, and tell the app that number in bytes, here 1.2 GB:

  ```sh
  npx wrangler d1 execute boardmania --remote --command "UPDATE photo_totals SET bytes = MAX(bytes, 1200000000)"
  ```

**Don't go back to an older version of the app.** One from before the bucket can't show any photo, and one from before the database stopped keeping photos can't add any. If something is wrong, repair it with a new change.

To keep a copy for longer, copy both the database and the bucket, in that order:

1. Run `npx wrangler d1 export boardmania --remote --output=backup.sql`. It says which photo belongs to which game.
2. Set up [rclone](https://developers.cloudflare.com/r2/examples/rclone/) with an R2 token that can only read this bucket, and run `rclone copy r2:boardmania-photos ../boardmania-photos`. Running it again only gets what's new. Every file it gets counts as one of R2's 10 million free reads a month.

Keep both private: the first contains the links to every group, and the second their photos.

## Fonts

Lilita One and Nunito are served from `public/fonts` under the SIL Open Font License; the license texts are next to the files.
