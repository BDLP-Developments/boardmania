# How to write a screen

The page is drawn with [React](https://react.dev). There's no router and no other library: a few small files do the rest. This guide uses changing the group's name as its example, in [`src/screens/RenameGroup.tsx`](../src/screens/RenameGroup.tsx).

## Where things are

| Where | What |
|---|---|
| `src/main.tsx`, `src/App.tsx` | Starts the page, and lists every pop-up. |
| `src/screens` | One file for each pop-up or part of the page, with what it draws and what its buttons do. |
| `src/parts` | What several screens draw: pop-ups, tiles, buttons, playing pieces, charts. |
| `src/group.ts` | The group on the page: getting it, saving to it, and keeping up with friends. |
| `src/popups.ts` | Opening pop-ups, going back, and not losing what someone filled in. |
| `src/filters.ts` | Which games count towards the race. |
| `src/stats.ts`, `src/draft.ts` | Working things out: from the games, and while logging one. They never touch the page, so they have quick tests in `test`. |
| `public/theme.js`, `src/theme.ts` | Light or dark. The first is a small file of its own that puts the colors on before anything is drawn. The second keeps what someone chose. |
| `src/phone.ts` | What this phone remembers. Don't rename what it saves: people would lose their groups. |
| `src/timer.ts`, `src/countdown.ts`, `src/sound.ts` | The timer: running it, its rules, and its sound. `src/screens/Timer.tsx` draws it. |
| `src/timedGame.ts`, `src/roundTable.ts` | The rules of a timed game: whose turn it is and how long each took, and where everyone sits at the table. |
| `src/gameTimer.ts`, `src/drag.ts` | Keeping a timed game going on this phone, and dragging the pieces. `src/screens/RoundTable.tsx` draws it, and `src/screens/Log.tsx` logs it. |
| `src/awake.ts` | Keeping the screen on, for both timers. |
| `src/keyboard.ts`, `src/toast.ts` | Room for a phone's keyboard, and the short messages over the page. |
| `src/press.ts` | Ends the look of something pressed once a finger scrolls. `:active` in `styles.css` draws it. |

## The parts of a screen

**1. A function that opens it.** `showScreen` opens the pop-up, puts the focus on the title and remembers the way back. `show` opens the same screen again, for when someone comes back to it.

```tsx
export function editGroupName() {
  release('rename-group/save');
  setProblem('rename-group-error');
  showScreen({ popup: 'rename-group', title: 'rename-group-title', show: editGroupName });
}
```

**2. The pop-up,** which goes in `App.tsx` too, with its id in `PopupId` in `popups.ts`. `Popup` takes care of the X, Escape and a tap outside. What's in it starts afresh every time it opens. A pop-up with several screens gets the name of the one to show, as in `Players.tsx`.

```tsx
export function RenameGroup() {
  return <Popup id="rename-group" labelledBy="rename-group-title">{() => <NameForm />}</Popup>;
}
```

**3. What someone is typing** stays in the form, with `useState`. Never read it from the group again while they type, or a friend's change wipes it. The question before leaving works by itself, because it looks at the boxes in the form.

**4. Saving.** `busy` runs one thing at a time, so a double tap can't save twice, and `TaskButton` with the same name is off meanwhile. `problemIn` says what went wrong next to the button, or over the page if they've left.

```tsx
<form onSubmit={onSubmit(() => busy('rename-group/save', () => saveGroupName(name), problemIn('rename-group-error')))}>
  …
  <Problem id="rename-group-error" />
  <TaskButton id="rename-group-save" task="rename-group/save">Save name</TaskButton>
```

## What to keep in mind

- **The connection can drop at any moment.** The save may have worked while only the answer got lost, so `saveGroupName` looks at the group before it says that something went wrong.
- **After waiting, look again.** They may have closed the pop-up or opened another group. `isOnScreen` and `isOpen` say so.
- **Don't change the page halfway through someone's typing.** Safari can handle an answer when the text is already in the box but the page hasn't heard yet, and drawing the page then puts the old text back. `request` takes care of it. After waiting for something else from the browser, such as opening a photo, use `await ownTurn()` first.
- **Change the group with `showGroup`, `setPlays` or `saveToGroup`,** and never in place. Every change makes a new object, which is how the page knows that something changed.
- **Parts read the group with `useGroup()`, and buttons with `theGroup()`,** which is the latest one at the moment of the tap.
- **Changes are drawn a moment later.** `focusOn` draws them first. For anything else that needs the page to be up to date, use `drawNow`. iPhones only open the keyboard during the tap itself, so give a box the focus before waiting for anything.
- **Just-watch links can't change anything.** Give buttons that do the class `edits`, which hides them.
- **Write a sentence with a changing part as one string,** such as `` {`Edit ${name}`} `` and not `Edit {name}`. When a browser translates the page it replaces the text, and React then can't find the separate pieces.
- **Adding goes below the list,** also in the page itself, so Tab and screen readers reach the list first. If the list can get long and nothing else is under it, put the box or button in a `save-bar`, which stays in sight, as in `Players.tsx` and `Games.tsx`. Give that bar the class `edits`.
- **Keep ids and class names** as they are. `styles.css` and other screens use them.
- **No scripts or styles in the HTML.** The security headers in `public/_headers` refuse them. React's `style` is fine.

## Tests

Add what a player does to `e2e`, and rules to a file without anything of the page in it, with tests in `test`. Then compare with the live look at 320, 390 and 1280 pixels wide, and on an iPhone.
