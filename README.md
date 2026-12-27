# Boardmania

A mobile-friendly website for keeping score of game night. Start a group, share its link with friends, and log games.

- **Who's winning:** every player has a playing piece, and each win moves it one space along the track. Count wins from all time, this year, this month, or dates you pick (inclusive). Names match in any case; ties are ordered by games played and then name.
- **Log a game:** three questions, mostly taps. What did you play, who played, and who won.
- **Game nights:** every game by date. Tap one to see who played, or to remove it.

## Run locally

Requires Node.js 18 or newer. No packages need to be installed.

```sh
npm start
```

Open http://localhost:3000. Set `PORT` to change the port and `DATA_DIR` to change where data is stored. Run the focused checks with `npm test`.

## Sharing and storage

To share with friends on other devices, deploy the server to a host reachable by everyone (with HTTPS) and use the Invite friends button. There are no accounts: **anyone with a group link can view, add, or delete its records**, so share it only with people you trust. Each browser remembers the groups it has opened and lists them on the start page. If nobody has the link any more, the group can’t be opened.

Groups are stored in `data/groups.json` by default, not in browser storage. Use a persistent disk for `DATA_DIR` in production and back it up regularly; ephemeral hosting storage will lose records on restart or redeployment. This simple single-server storage is intended for small friend groups, not multiple server instances.

## Fonts

Lilita One and Nunito are served from `public/fonts` under the SIL Open Font License; the license texts are next to the files.
