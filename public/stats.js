// Works things out from the logged games. Nothing here touches the page, so the tests can run it too.

// Names match in any case.
function same(name) {
  return name.toLowerCase();
}

function wonBy(play, name) {
  return play.winners.some(winner => same(winner) === same(name));
}

function standings(plays) {
  const players = new Map();
  for (const play of plays) {
    for (const name of play.players) {
      const player = players.get(same(name)) || { name, plays: 0, wins: 0 };
      player.plays++;
      if (wonBy(play, name)) player.wins++;
      players.set(same(name), player);
    }
  }
  return [...players.values()].sort((a, b) => b.wins - a.wins || b.plays - a.plays || a.name.localeCompare(b.name));
}

// Every game that was played, most played first.
function gamesPlayed(plays) {
  const games = new Map();
  for (const { game, date } of plays) {
    const entry = games.get(same(game)) || { name: game, plays: 0, last: date };
    entry.plays++;
    if (date > entry.last) entry.last = date;
    games.set(same(game), entry);
  }
  return [...games.values()].sort((a, b) => b.plays - a.plays || a.name.localeCompare(b.name));
}

// A game's tags belong to the game, not to one time it was played.
function tagsOf(group, game) {
  return group.games.find(entry => entry.name === same(game))?.tags || [];
}

function isTagged(group, game, tag) {
  return tagsOf(group, game).some(other => same(other) === same(tag));
}

// The tags on games that were played, most used first.
function tagsInUse(group) {
  const tags = new Map();
  for (const { name } of gamesPlayed(group.plays)) {
    for (const tag of tagsOf(group, name)) {
      const entry = tags.get(same(tag)) || { tag, games: 0 };
      entry.games++;
      tags.set(same(tag), entry);
    }
  }
  return [...tags.values()].sort((a, b) => b.games - a.games || a.tag.localeCompare(b.tag)).map(({ tag }) => tag);
}

// How often a player wins each type of game. A game with two types counts for both.
function winsByTag(group, name) {
  const tags = new Map();
  for (const play of group.plays) {
    if (!play.players.some(player => same(player) === same(name))) continue;
    for (const tag of tagsOf(group, play.game)) {
      const entry = tags.get(same(tag)) || { tag, plays: 0, wins: 0 };
      entry.plays++;
      if (wonBy(play, name)) entry.wins++;
      tags.set(same(tag), entry);
    }
  }
  return [...tags.values()].sort((a, b) => b.plays - a.plays || a.tag.localeCompare(b.tag));
}
