# Contributing to Boardmania

Thanks for helping out! This is how a change gets from an idea to the people who play. The [README](README.md) says what the app does and how it runs.

**This repository is public, and the app holds real games.** Never put these in an issue, a pull request, a picture or a test: passwords or keys, the live app's address, a group's link, email addresses, folder paths from your computer, or anything about a real group. Make up players and games instead.

## Where to start

Work is tracked in [issues](https://github.com/BDLP-Developments/boardmania/issues), where the label `next` or `later` says how soon we want something. Pick one, or open a new one with the story or bug template.

- **Start with what a player gets:** "As a …, I want …, so …".
- **Under "Done when",** write what someone can see or do, so anyone can check it.
- **Ask first if it's big or something is unclear.** Comment on the issue before you build. A new library always needs a yes from the owner.
- **For a new screen or look, make a few prototypes first.** Simple pictures or a mockup will do. Share them in a comment on the issue, and the owner picks one.

### Show what you're working on

Every issue can have a [status](https://docs.github.com/en/issues/tracking-your-work-with-issues/learning-about-issues/about-issue-statuses) that says where the work stands: Backlog, Todo, In progress, In review or Done. It's in the menu under the issue's title. GitHub still calls this a preview, so it may change.

1. **Check that nobody is on it.** Look at who's assigned, the status and the comments.
2. **Assign yourself.** An agent assigns whoever it works for.
3. **Set it to In progress.** Assigning someone only moves an issue from Backlog to Todo.
4. **Write "Closes #12" in the pull request to `main`.** GitHub moves the issue to In review when the pull request is ready for review, and to Done when it's merged.

**If you stop,** take yourself off the issue and set it back to Backlog.

**No menu?** Setting a status takes triage access or higher. Comment on the issue when you start, stop or open a pull request, and a maintainer sets it for you.

`gh issue` has no option for the status yet (2.108.0). On the command line, and for agents, this works:

```sh
# See the status
gh api repos/BDLP-Developments/boardmania/issues/<n> --jq .status.name
# Set it
gh api -X PATCH repos/BDLP-Developments/boardmania/issues/<n> -f status='In progress'
# List what's in progress or in review
gh issue list -R BDLP-Developments/boardmania --search 'category:started'
```

## Get it running

You need Node.js 22.19 or newer. If you can't push to this repository, fork it on GitHub first, and clone your fork instead.

```sh
git clone https://github.com/BDLP-Developments/boardmania.git
cd boardmania
npm ci
npm start
```

Open http://localhost:3000. It has a database of its own, so try anything you like there. **Never test on the live app.**

Before you open a pull request, run all the checks:

```sh
npm run check
npm test
npx playwright install chromium webkit
npm run test:screens
```

The third line gets the browsers, and you only need it once. The README says [how to run fewer tests](README.md#run-locally) while you work. Before you change a screen, read [How to write a screen](docs/screens.md).

## Open a pull request

Make a branch from the newest `main`. In a fork, tap **Sync fork** on GitHub first to get it. The checks on your first pull request from there may wait until a maintainer lets them run.

This repository is a fork too, so choose `BDLP-Developments/boardmania` as the base repository, or add `-R BDLP-Developments/boardmania` to `gh pr create`.

- **Keep it small:** one story, or one step of a big one.
- **The title becomes the commit on `main`,** so it has a fixed form, such as `feat: join by scanning a code`. A check looks at it. [Titles and commits](AGENTS.md#titles-and-commits) lists the types.
- **Name the issue in the description.** "Closes #12" closes it at the merge. Write "Part of #12" if there's more to do.
- **Fill in the [template](.github/pull_request_template.md):** what changes for players, how to check it, and pictures.
- **Tell players about main features** in the same pull request, with an entry in What's new. Small fixes share one short line, and changes nobody notices get none. [What's new](AGENTS.md#whats-new) has the rules.

### Try it on your phone

A pull request from a branch in this repository gets a [preview](README.md#previews): its own copy of the app online. A few minutes after you open it, a comment says how to get there from the live app's address. Never write either address in the pull request. Only use made-up games there: all previews share their test records.

**If you add or change a migration,** there's no preview until you [give the branch a database of its own](README.md#preview-a-change-to-the-tables). The check `checks` then fails until you take that out again, before merging.

**If a preview breaks after something else was merged,** bring your branch up to date with `main` and push.

### Pictures

Show what changed, with made-up games. Put before and after next to each other where that helps. Check the page at 320, 390 and 1280 pixels wide, and in light and dark if colors or layout changed. If there's nothing to see, say so and show something else, such as test output.

Pictures are uploaded to GitHub, never committed to any branch, so the repository stays small. Drag them into the description, or use `--attach` with `gh pr create` or `gh pr edit`: [AGENTS.md](AGENTS.md#issues-and-pull-requests) says how.

### One pull request on top of another

If a change needs one that isn't merged yet, start from that branch and choose it as the base. Say in the description what it builds on. This takes write access. From a fork, wait with the second one until the first is merged.

- **Until the base is `main`, only the title is checked.** Run the other checks yourself. It does get a preview.
- **After the lowest one is merged,** its commits are on `main` as one new commit, and the branches above still have the old ones. On GitHub, change the base of the next one to `main`. Any others keep the branch below them as their base. Then do this for each branch, from the bottom up:

  ```sh
  git fetch origin
  git switch <branch>
  git rebase --onto origin/<its base> <old commit>
  git push --force-with-lease
  ```

  The old commit is the newest one in the branch's own `git log` that came from the branch below. Changing the base to `main` starts all the checks, unless there are conflicts, and the push starts them again.

## Review

Every pull request gets at least one review. For now an AI agent does it, and posts what it finds as comments.

Whoever wrote the code fixes what's found, and answers each comment with what changed and in which commit, or why nothing did. A comment is resolved once it's fixed.

## Merging

**Only merge after the owner says so.** The checks `checks`, `screens` and `title` have to be green, and all commits are squashed into one.

If the title's type is `docs` or `chore`, `checks`, `screens` and the deploy are skipped, and GitHub counts that as green. That's only if every changed file is a Markdown file at the top, in `docs` or in `.github`: anything else is always tested.

Every other merge to `main` goes live within minutes, after the tests have run once more. The screen tests only do if something else was merged since they ran, or if that was more than a week ago. If something turns out wrong, repair it with a new pull request. Never put an older version back: that can bring replaced links back to life.

## Working with AI agents

Most of the code here is written by AI agents. [AGENTS.md](AGENTS.md) is their guide, so have yours read it first. It's useful for people too: it lists what's easy to break.

Whoever opens the pull request is responsible for it, whoever or whatever wrote the code. Read it, try it, and be ready to answer questions about it.
