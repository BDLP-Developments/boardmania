// What's new in Boardmania, for the people who play. The newest is first, and new ones go at the top.
// AGENTS.md says what gets an entry, and how to write one.

import type { Day } from './types.ts';

export interface News {
  /** The day it goes live. */
  date: Day;
  /** A few words for what it is. */
  title: string;
  /** What someone can do now and where, in a sentence or two, without technical words. */
  text: string;
  /** It no longer holds, so the list leaves it out. It stays in here, because phones remember how many they've seen. */
  gone?: true;
}

export const news: News[] = [
  { date: '2027-01-01', title: 'Your game log is in Recap', text: 'It moved there from your group’s page. Tap Recap and scroll past the awards to find past games, with a month, six months or all time to choose from.' },
  { date: '2027-01-01', title: 'Small fixes', text: 'Recap closes with one tap again, and today’s game saves right after midnight. Turned clocks in Bank mode face the players at the sides too, a game you add to Inventory keeps the times you already played it, and no grey box flashes over what you tap on an iPhone.' },
  { date: '2027-01-01', title: 'More room at the table', text: 'In Bank mode, each player gets a bank of time to use however they choose throughout the game. Up to eight clocks now fit around the table.' },
  { date: '2027-01-01', title: 'Bank time for a whole game', text: 'Choose Bank mode when you set the table. Start all the clocks together, then tap your own piece to pause or resume. Classic mode still gives you fresh time each turn.' },
  { date: '2026-12-31', title: 'Game Inventory', text: 'See how many times you’ve played each game this year. Tap a game for its all-time total. When you log a game, suggestions come from your group’s collection. For a new game, choose or add an owner as you log it.' },
  { date: '2026-12-30', title: 'Who takes the longest turns?', text: 'Turn on the hourglass under the gear at the top, tap it, and choose Time a whole game, or start from Pick a game. Log it afterwards, and a player’s page shows their average turn and a game’s page who’s quickest.' },
  { date: '2026-12-29', title: 'An hourglass for slow turns', text: 'Turn on the hourglass under the gear at the top. Then tap it next to Log a game to time a turn, and turn it over for the next one.' },
  { date: '2026-12-29', title: 'Scan to join', text: 'Tap Invite friends and let someone point their phone’s camera at the code. It opens your group, to play along or just watch.' },
  { date: '2026-12-29', title: 'Choose light or dark', text: 'Tap the gear at the top to choose light or dark, or leave it the same as your phone or computer. What’s new is in there now too.' },
  { date: '2026-12-29', title: 'Meet your nemesis', text: 'Tap a player to see who beats them most. Tap that name to compare the two in Rivals.' },
  { date: '2026-12-29', title: 'Close finishes', text: 'Add everyone’s points, and a win by a single point or on a tiebreaker gets called out. Open the game later and it still says so.' },
  { date: '2026-12-29', title: 'Adding is always in reach', text: 'In Players and Games, the place to add someone or a game is now at the bottom. It stays in sight, however long the list is.' },
  { date: '2026-12-29', title: 'Dark mode', text: 'When your phone or computer is set to dark, Boardmania is too.' },
  { date: '2026-12-29', title: 'Help when you want it', text: 'Some explanations now stay out of the way. Tap the i next to a title, like in Rivals, to read one.' },
  { date: '2026-12-29', title: 'Play again', text: 'Playing another round? Tap Play again after you log a game, or on one from tonight. The game and players are already filled in.' },
  { date: '2026-12-29', title: 'Who goes first?', text: 'In Pick a game, let the die choose who starts.' },
  { date: '2026-12-29', title: 'An icon for your Home Screen', text: 'Add Boardmania to the Home Screen on your iPhone, and it gets its own icon and name.' },
  { date: '2026-12-29', title: 'What’s new', text: 'This list. A dot at the top of your group says when there’s something you haven’t seen.' },
  { date: '2026-12-29', title: 'Clearer picks in Pick a game', text: 'It’s easier to see at a glance which games are picked.' },
  { date: '2026-12-28', title: 'Share the recap as a picture', text: 'Sharing a recap now sends a picture your friends can look at right in the chat.', gone: true },
  { date: '2026-12-28', title: 'Everyone fits on the Winner step', text: 'On a computer, the last question when you log a game fits better, and a soft fade shows when there’s more below.' },
  { date: '2026-12-28', title: 'Long names stay whole', text: 'Long player names no longer break in the middle of a word.' },
  { date: '2026-12-28', title: 'Small fixes on phones', text: 'Save stays in view while you write what happened, and Pick a game notices when a friend renames a game.' },
  { date: '2026-12-28', title: 'Season trophies', text: 'Whoever has the most wins when a season ends gets a trophy next to their name. It takes a season of at least five games.' },
  { date: '2026-12-28', title: 'Race in seasons', text: 'Start fresh every three months, six months or year. Choose “seasons” in the menu next to the race.' },
  { date: '2026-12-28', title: 'Renaming a game works again', text: 'It saved the new name, but showed an error.' },
  { date: '2026-12-28', title: 'Photos open cleanly', text: 'A large photo no longer has a yellow outline on iPhones.' },
  { date: '2026-12-28', title: 'One X to go back', text: 'The X in the corner always takes you back one step, wherever you are.' },
  { date: '2026-12-28', title: 'Recap tonight', text: 'After a game night, Recap opens on tonight: who won, what you played and which titles changed hands.' },
  { date: '2026-12-28', title: 'Vote on tonight’s game', text: 'In Pick a game, everyone can vote Want, OK or Pass from their own phone.' },
  { date: '2026-12-28', title: 'Start from who’s here', text: 'In Pick a game, tap who’s at the table to choose from the games they own.' },
  { date: '2026-12-28', title: 'Photos of game night', text: 'Add up to six photos to a game, while you log it or later.' },
  { date: '2026-12-28', title: 'Tap outside to close', text: 'Tap next to a pop-up to close it. It asks first if you’d lose something.' },
  { date: '2026-12-28', title: 'Edit what happened', text: 'Tap a past game to write or change its story, without going through the rest.' },
  { date: '2026-12-28', title: 'Lowest score wins', text: 'For games like golf, say that the fewest points win. It’s remembered for that game.' },
  { date: '2026-12-28', title: 'Edit a game in one place', text: 'A game’s name, types and owners are all under Edit, and you can fill them in when you add one too.' },
  { date: '2026-12-28', title: 'What a win changed', text: 'After you log a game, see the biggest thing it changed, like whose streak it ended.' },
  { date: '2026-12-28', title: 'Team wins', text: 'When several people win, say whether they tied or won as a team.' },
  { date: '2026-12-27', title: 'Pop-ups stay above the keyboard', text: 'On iPhones, the box you’re typing in no longer slides out of sight.' },
  { date: '2026-12-27', title: 'Edit a player in one place', text: 'A player’s name and piece are both under Edit on their page.' },
  { date: '2026-12-27', title: 'Add players early', text: 'Add friends under Players before their first game, so they’re ready to pick.' },
  { date: '2026-12-27', title: 'Rename your group', text: 'Tap the pencil next to the group’s name. Your links keep working.' },
  { date: '2026-12-27', title: 'Rivals fits on phones', text: 'The table of who beats who no longer runs off the screen.' },
  { date: '2026-12-27', title: 'Places from points', text: 'Fill in everyone’s points, and it works out who came 2nd and 3rd.' },
  { date: '2026-12-27', title: 'A check on the winner', text: 'If the winner doesn’t have the best score, it asks you to have another look.' },
  { date: '2026-12-27', title: 'Rename a game', text: 'A new name reaches every time you played it.' },
  { date: '2026-12-27', title: 'Add games faster', text: 'The keyboard stays open, so you can add one game after another.' },
  { date: '2026-12-27', title: 'See one game only', text: 'Choose a game above the race to see who’s ahead in it.' },
  { date: '2026-12-27', title: 'Who owns what', text: 'Say who has a copy of each game, so you know who to ask to bring it.' },
  { date: '2026-12-27', title: 'Games you haven’t played yet', text: 'Add them under Games, and Pick a game can choose them too.' },
  { date: '2026-12-27', title: 'A better fit on iPhones', text: 'Dates fit the screen, and the buttons stay above the keyboard while you log a game.' },
  { date: '2026-12-27', title: 'Every game under “Getting better?”', text: 'The menu left some games out. Now they’re all there, and say what to add to see a graph.' },
  { date: '2026-12-27', title: 'Buttons at the top', text: 'Players, Games, Rivals, Pick a game and Recap moved up, right under the group’s name.' },
  { date: '2026-12-27', title: 'Lots of little things', text: 'Small fixes all over, after a first look at the live app.' },
  { date: '2026-12-27', title: 'An X on every pop-up', text: 'It closes them, and it’s always in the same corner.' },
  { date: '2026-12-27', title: 'A link just to watch', text: 'Under Invite friends, share a link that can see everything and change nothing.' },
  { date: '2026-12-27', title: 'Recap', text: 'A few awards for any stretch of time.' },
  { date: '2026-12-27', title: 'Champions', text: 'The last to win a game holds its title, until someone takes it.' },
  { date: '2026-12-27', title: 'Who logged it', text: 'Tap a past game to see who logged or changed it.' },
  { date: '2026-12-27', title: 'Rate games', text: 'Give a game up to five stars, and see what everyone else gave it.' },
  { date: '2026-12-27', title: 'A stray tap in Rivals', text: 'Tapping a square no longer opens a list of players as well.' },
  { date: '2026-12-27', title: 'Choose your piece', text: 'Pick a color and a shape on your page under Players.' },
  { date: '2026-12-27', title: 'Write what happened', text: 'Add a note to a game, for the stories worth keeping.' },
  { date: '2026-12-27', title: 'Rivals', text: 'Compare two players, or see how often everyone beats everyone else.' },
  { date: '2026-12-27', title: 'Getting better?', text: 'A graph on each player’s page shows how they do in one game over time.' },
  { date: '2026-12-27', title: '2nd, 3rd and so on', text: 'Record where everyone finished, not only who won.' },
  { date: '2026-12-27', title: 'What everyone is good at', text: 'A spider web on each player’s page shows which types of game they win.' },
  { date: '2026-12-27', title: 'Types of games', text: 'Say whether a game is a party game, strategy or something else, and see the race for one type.' },
  { date: '2026-12-27', title: 'Win streaks', text: 'See everyone’s current and best streak next to the race.' },
  { date: '2026-12-27', title: 'Fewer names to type', text: 'Games you’ve played are suggested as you type.' },
  { date: '2026-12-27', title: 'Pick a game', text: 'Can’t decide? Let the die choose.' },
  { date: '2026-12-27', title: 'Change a logged game', text: 'Tap a past game to correct anything about it.' },
  { date: '2026-12-27', title: 'Players', text: 'See everyone in your group, fix a name in every game at once, or merge two that are the same person.' },
  { date: '2026-12-27', title: 'Scores, ties and co-op', text: 'Add scores, let several people win, or win and lose together against the game.' },
  { date: '2026-12-27', title: 'Boardmania goes online', text: 'Everyone can open the group on their own phone, from one link.' },
  { date: '2026-12-27', title: 'The race', text: 'Every player gets a playing piece, and every win moves it one space ahead.' },
  { date: '2026-12-26', title: 'The very first version', text: 'Start a group, share its link, and log what you played, who was there and who won.' },
];

/**
 * How many entries this phone has seen. A phone from before they were counted has saved the version it saw instead,
 * 1.46 to 1.51, and 1.46 was the 60th entry. To someone's first visit everything is new, so nothing counts as unseen.
 */
export function seenCount(saved: string | null, oldVersion: string | null, all = news.length): number {
  if (saved && /^\d+$/.test(saved)) return Number(saved);
  const [, old] = oldVersion?.match(/^1\.(\d+)$/) ?? [];
  return old ? Number(old) + 14 : all;
}
