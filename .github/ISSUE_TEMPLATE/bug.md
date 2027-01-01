---
name: Bug
about: Something doesn't work as it should
labels: bug
---

As a …, I want …, so …

## Today

<!-- What happens, step by step, and what should happen instead. Say on which device and browser, and when. -->

**What we don't know:**

## Done when

- [ ] 

## Suggested approach

<!-- Where in the code, and the likely cause. Say if it's a guess. -->

## Not part of this

## Working on this

- **Start with** the [README](https://github.com/BDLP-Developments/boardmania#readme): what the app does, how to run it and how it's put online. `src/screens` draws the page ([how to write a screen](https://github.com/BDLP-Developments/boardmania/blob/main/docs/screens.md)), `src/stats.ts` works things out from the games, `server.js` is the API, and Vite builds the page.
- **Try it on your own computer** with `npm start`, which has its own empty records. Don't test on the live app: it holds real games.
- **Merging to `main` puts it live** within minutes. Work on a branch, run `npm test`, and open a pull request.
- **Keep the look:** playful, uncluttered and easy to use. One X in the corner goes back everywhere, and so does tapping outside a pop-up.
- **Check it** at 320, 390 and 1280 pixels wide, and in Safari on an iPhone or in the iPhone Simulator.
- **Tell players about it:** a main feature they’d notice gets an entry in `src/news.ts`, and small fixes share one. [AGENTS.md](https://github.com/BDLP-Developments/boardmania/blob/main/AGENTS.md#whats-new) says how.
- **Something unclear?** Ask here before building. Under "Still to decide", go with the suggestion unless someone objects.

<!-- Add a label: now, next or later. This repository is public, so leave out the live app's address and anything about real groups. -->
