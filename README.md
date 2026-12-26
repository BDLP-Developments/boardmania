# Boardmania

A mobile-friendly website for keeping a shared game-night diary. Create a group, share its link with friends, and log games, players, and an optional winner. The dashboard shows recent plays, a wins leaderboard, and a recap for all time, this year, this month, or a custom date range (inclusive). Names are matched case-insensitively in the recap; ties are broken by games played and then name.

## Run locally

Requires Node.js 18 or newer. No packages need to be installed.

```sh
npm start
```

Open http://localhost:3000. Set `PORT` to change the port and `DATA_DIR` to change where data is stored. Run the focused checks with `npm test`.

## Sharing and storage

To share with friends on other devices, deploy the server to a host reachable by everyone (with HTTPS) and use the Share group button. There are no accounts: **anyone with a group link can view, add, or delete its records**, so share it only with people you trust. Losing the link means losing access to that group.

Groups are stored in `data/groups.json` by default, not in browser storage. Use a persistent disk for `DATA_DIR` in production and back it up regularly; ephemeral hosting storage will lose records on restart or redeployment. This simple single-server storage is intended for small friend groups, not multiple server instances.
