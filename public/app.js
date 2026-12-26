const $ = selector => document.querySelector(selector);
const welcome = $('#welcome');
const dashboard = $('#dashboard');
const dialog = $('#play-dialog');
let groupId = new URLSearchParams(location.search).get('group');
let group;
let noticeTimer;

function notice(message) {
  const element = $('#notice');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => element.classList.remove('visible'), 4000);
}

async function request(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json' } });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function playerNames() {
  return $('#players').value.split(',').map(name => name.trim()).filter(Boolean);
}

function updateWinners() {
  const select = $('#winner');
  const previous = select.value;
  select.replaceChildren(new Option('No winner recorded', ''));
  playerNames().forEach(name => select.add(new Option(name, name)));
  select.value = playerNames().includes(previous) ? previous : '';
}

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function openPlay() {
  $('#play-form').reset();
  $('#date').value = localDate();
  updateWinners();
  dialog.showModal();
}

function render() {
  welcome.hidden = true;
  dashboard.hidden = false;
  $('#group-title').textContent = group.name;
  document.title = `${group.name} — Boardmania`;
  const today = localDate();
  const period = $('#period').value;
  const from = $('#period-from').value;
  const to = $('#period-to').value;
  $('#custom-period').hidden = period !== 'custom';
  const plays = group.plays.filter(play => {
    if (period === 'all') return true;
    if (period === 'custom') return (!from || play.date >= from) && (!to || play.date <= to);
    return play.date <= today && play.date.startsWith(period === 'year' ? today.slice(0, 4) : today.slice(0, 7));
  })
    .slice().sort((a, b) => b.date.localeCompare(a.date));
  const games = new Map();
  const players = new Map();
  plays.forEach(play => {
    const gameKey = play.game.toLowerCase();
    const game = games.get(gameKey) || { name: play.game, count: 0 };
    game.count++;
    games.set(gameKey, game);
    play.players.forEach(name => {
      const key = name.toLowerCase();
      const player = players.get(key) || { name, plays: 0, wins: 0 };
      player.plays++;
      if (play.winner.toLowerCase() === key) player.wins++;
      players.set(key, player);
    });
  });
  const favorite = [...games.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0];
  $('#stat-plays').textContent = plays.length;
  $('#stat-games').textContent = games.size;
  $('#stat-players').textContent = players.size;
  $('#stat-favorite').textContent = favorite ? favorite.name : '—';
  $('#stat-favorite-detail').textContent = favorite ? `${favorite.count} ${favorite.count === 1 ? 'play' : 'plays'} and counting` : 'Waiting for your first game';
  $('#activity-count').textContent = `${plays.length} ${plays.length === 1 ? 'PLAY' : 'PLAYS'}`;

  const list = $('#play-list');
  list.replaceChildren();
  if (!plays.length) {
    const empty = element('div', 'empty-state');
    empty.append(element('div', 'empty-icon', '✳'), element('strong', '', 'No games here yet'), element('p', '', 'When you log a game, the good times will show up here.'));
    list.append(empty);
  }
  plays.forEach(play => {
    const row = element('article', 'play-row');
    const icon = element('div', 'game-icon', '▦');
    const details = element('div', 'play-details');
    details.append(element('strong', '', play.game), element('p', '', play.players.join(' · ')));
    const meta = element('div', 'play-meta');
    const date = new Date(`${play.date}T00:00:00`);
    meta.append(element('span', '', date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })), element('span', 'winner-label', play.winner ? `♛ ${play.winner}` : 'Just for fun'));
    const remove = element('button', 'delete-button', '×');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Delete ${play.game} played on ${play.date}`);
    remove.addEventListener('click', async () => {
      if (!confirm(`Delete this play of ${play.game}?`)) return;
      try {
        await request(`/api/groups/${groupId}/plays/${play.id}`, { method: 'DELETE' });
        await loadGroup();
        notice('Game removed.');
      } catch (error) { notice(error.message); }
    });
    row.append(icon, details, meta, remove);
    list.append(row);
  });

  const ranking = $('#leaderboard-list');
  ranking.replaceChildren();
  const ranked = [...players.values()].sort((a, b) => b.wins - a.wins || b.plays - a.plays || a.name.localeCompare(b.name));
  if (!ranked.length) ranking.append(element('p', 'ranking-empty', 'Your leaderboard will come to life after your first game.'));
  ranked.forEach((player, index) => {
    const row = element('div', 'ranking-row');
    row.append(element('span', 'rank', String(index + 1).padStart(2, '0')), element('span', 'avatar', player.name.charAt(0).toUpperCase()));
    const details = element('div', 'ranking-details');
    details.append(element('strong', '', player.name), element('span', '', `${player.plays} ${player.plays === 1 ? 'game' : 'games'} played`));
    const wins = element('div', 'wins');
    wins.append(element('strong', '', player.wins), element('span', '', player.wins === 1 ? 'WIN' : 'WINS'));
    row.append(details, wins);
    ranking.append(row);
  });
}

async function loadGroup() {
  group = await request(`/api/groups/${groupId}`);
  render();
}

$('#create-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const result = await request('/api/groups', { method: 'POST', body: JSON.stringify({ name: $('#group-name').value }) });
    groupId = result.id;
    history.pushState({}, '', `/?group=${groupId}`);
    group = result;
    render();
    notice('Your group is ready. Share the link with your friends!');
  } catch (error) { notice(error.message); }
});

$('#play-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await request(`/api/groups/${groupId}/plays`, { method: 'POST', body: JSON.stringify({ game: $('#game').value, date: $('#date').value, players: playerNames(), winner: $('#winner').value }) });
    dialog.close();
    await loadGroup();
    notice('Game added to the books!');
  } catch (error) { notice(error.message); }
});

$('#players').addEventListener('input', updateWinners);
$('#period').addEventListener('change', render);
$('#period-from').addEventListener('change', render);
$('#period-to').addEventListener('change', render);
$('#open-play').addEventListener('click', openPlay);
$('#bottom-log').addEventListener('click', openPlay);
$('#close-play').addEventListener('click', () => dialog.close());
$('#new-group-top').addEventListener('click', () => { location.href = '/'; });
$('#share-button').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    notice('Group link copied! Anyone with the link can view and edit.');
  } catch {
    notice('Copy the link in your address bar to share your group.');
  }
});
window.addEventListener('popstate', () => location.reload());
if (groupId) loadGroup().catch(() => { notice('Group not found. Create a new group or check your link.'); });
