# Boardmania

A mobile-friendly website for keeping score of game night. Start a group, share its link with friends, and log games.

- **Who's winning:** every player has a playing piece, and each win moves it one space along the track. Count wins from all time, this year, this month, or dates you pick (inclusive). Names match in any case; players with the same wins are ordered by games played and then name.
- **Log a game:** three questions, mostly taps. What did you play, who played, and who won. A game can end in a tie, a win or loss for the whole table, or with nobody winning, and scores are optional. A tie or a team win counts as a win for everyone who won.
- **Players:** everyone who has played. Rename someone in every game at once, or merge two entries that are the same person.
- **Game nights:** every game by date. Tap one to see who played, to change it, or to remove it.

## Run locally

Requires Node.js 18 or newer. No packages need to be installed.

```sh
npm start
```

Open http://localhost:3000. Set `PORT` to change the port and `DATA_DIR` to change where data is stored. Run the focused checks with `npm test`.

## Sharing and storage

To share with friends on other devices, deploy the server to a host reachable by everyone (with HTTPS) and use the Invite friends button. There are no accounts: **anyone with a group link can view, add, change, or delete its records**, so share it only with people you trust. Each browser remembers the groups it has opened and lists them on the start page. If nobody has the link any more, the group can’t be opened.

Groups are stored in `data/groups.json` by default, not in browser storage. Use a persistent disk for `DATA_DIR` in production and back it up regularly; ephemeral hosting storage will lose records on restart or redeployment. This simple single-server storage is intended for small friend groups, not multiple server instances.

## Put it online

`render.yaml` describes the whole setup for [Render](https://render.com): one small always-on server over HTTPS, with a 1 GB disk for the records. In Render, choose **New > Blueprint**, pick this repository and approve it. Render lists the cost before anything is created. With the repository connected to Render, every merge to `main` goes live on its own, with a few seconds offline while the server swaps over.

### Backups

Render takes a snapshot of the disk every 24 hours and keeps each one for seven days. To go back to one, open the service's **Disk** page and restore it. This replaces every group's records, and anything logged after the snapshot is lost.

To keep a copy for longer, open the service's **Shell** page, run `wormhole send /var/data/boardmania/groups.json`, and receive it on your computer with [Magic Wormhole](https://magic-wormhole.readthedocs.io). Keep the copy private: it contains the links to every group.

## Fonts

Lilita One and Nunito are served from `public/fonts` under the SIL Open Font License; the license texts are next to the files.
