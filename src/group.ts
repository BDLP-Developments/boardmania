// The group on the page: getting it, saving to it, and keeping up with friends.

import * as phone from './phone.ts';
import { toTop } from './keyboard.ts';
import { closeAll, isOnScreen } from './popups.ts';
import { currentFilters, filters, filtersOf, ALL } from './filters.ts';
import { localDate, playersOf, same } from './stats.ts';
import { createStore, ownTurn } from './store.ts';
import type { Change, Group, GroupRequests, NewGroup, Play } from './types.ts';

interface Page {
  view: 'loading' | 'home' | 'missing' | 'offline' | 'group';
  groupId: string | null;
  group: Group | null;
}

export const page = createStore<Page>({ view: 'loading', groupId: null, group: null });

/** The group, in parts of the page that are only there with one. */
export const useGroup = () => page.use().group!;
export const theGroup = () => page.get().group!;
export const theGroupId = () => page.get().groupId!;

/** Whether this link can only look. An older server doesn't say, and with that every link can edit. */
export const watching = (group = theGroup()) => group.canEdit === false;

// ---------- Talking to the server ----------

/** What went wrong with a request, in words the page can show. */
export class RequestError extends Error {
  /** Missing if there was no answer at all. */
  status?: number;
  /** There's no group with this link, any more or at all. */
  noGroup?: boolean;
}

export async function request<Reply>(url: string, method = 'GET', body?: unknown): Promise<Reply> {
  let response: Response;
  let data;
  try {
    const photo = body instanceof Blob;
    response = await fetch(url, {
      method,
      headers: { 'Content-Type': photo ? 'image/jpeg' : 'application/json', ...phone.phoneHeader(url) },
      body: photo ? body : body ? JSON.stringify(body) : undefined,
    });
    data = await response.json();
  } catch {
    throw new RequestError('Can’t reach Boardmania. Check your connection and try again.');
  } finally {
    await ownTurn();
  }
  if (data.noGroup) {
    // If this phone replaced the link, move the page to the new one. They send it again themselves.
    const [, old] = url.match(/groups\/([a-f0-9]{48})/) || [];
    const next = old && phone.nextLink(old);
    if (next) {
      if (page.get().groupId === old && page.get().group) movePage(next);
      data.error = 'This group has a new link now. Please try again.';
    }
  }
  if (!response.ok) throw Object.assign(new RequestError(data.error || 'Something went wrong. Please try again.'), { status: response.status, noGroup: data.noGroup });
  return data;
}

export const addressOf = (id: string) => `/api/groups/${encodeURIComponent(id)}`;

/** Saves something and shows the group as it is afterwards. The reply is the whole group. */
export async function saveToGroup<What extends keyof GroupRequests>(what: What, body: GroupRequests[What]) {
  const id = theGroupId();
  const before = page.get().group;
  const [method, path] = what.split(' ');
  const data = await request<Group>(`${addressOf(id)}/${path}`, method, body);
  if (!isOpen(id)) return;
  if (page.get().group === before) showGroup(data);
  else await catchUp(); // Something else changed meanwhile, so this answer may be too old.
}

/**
 * Friends log games too, so catch up quietly when someone comes back to the page.
 * Says whether the page is now up to date.
 */
export async function catchUp(): Promise<boolean> {
  const { groupId: id, group: before } = page.get();
  if (document.hidden || !before || !id) return false;
  try {
    const data = await request<Group>(addressOf(id));
    if (!isOpen(id) || !page.get().group) return false;
    if (page.get().group !== before) return catchUp(); // A game was logged or removed here meanwhile, so this answer may be too old.
    if (today === localDate() && JSON.stringify(data) === JSON.stringify(before)) return true;
    showGroup(data);
    return true;
  } catch (error) {
    // The link was replaced, so don't let them send it on. A game they're logging stays, and tells them when they save it.
    if (error instanceof RequestError && error.noGroup && isOpen(id)) {
      if (page.get().groupId !== id) return catchUp(); // This phone replaced it, and the page has moved.
      if (!isOnScreen('log')) route();
    }
    return false; // Otherwise the page still shows what it had.
  }
}

// ---------- Showing it ----------

let today = ''; // the day the page was last drawn, because "Today" and "this month" move on
const followers: (() => void)[] = [];

/** For screens that have something to do when the group changes, apart from being drawn again. */
export const onGroupChange = (follow: () => void) => { followers.push(follow); };

/** Shows a group as it is now. Every change makes a new object, so catchUp can tell that something changed. */
export function showGroup(group: Group) {
  today = localDate();
  page.set({ group });
  welcomeGuest();
  document.body.classList.toggle('watching-only', watching());
  document.title = `${group.name} · Boardmania`;
  rememberGroup(); // A friend may have changed the group's name.
  filters.set(currentFilters(group));
  for (const follow of followers) follow();
}

/** Midnight may have passed with the page open. */
export function checkDay() {
  const { group } = page.get();
  if (group && today !== localDate()) showGroup({ ...group });
}

const rememberGroup = () => phone.remember({ id: theGroupId(), name: theGroup().name, watching: watching() });

/** `changes` are what a saved game's reply says about who logged and changed it. An older server doesn't send any. */
export function setPlays(plays: Play[], changes: Change[] = []) {
  const group = theGroup();
  const known = (group.changes ?? []).filter(entry => !changes.some(({ play }) => play === entry.play));
  showGroup({ ...group, plays, changes: [...known, ...changes] });
}

// ---------- Getting around ----------

function goHome() {
  document.title = 'Boardmania';
  page.set({ view: 'home', groupId: null, group: null });
}

const entered: (() => void)[] = [];
/** For what happens after someone opens a group. */
export const onEnter = (then: () => void) => { entered.push(then); };

function enterGroup(id: string, group: Group) {
  page.set({ groupId: id, group });
  filters.set({ ...filtersOf(group), ...ALL });
  showGroup(group);
  page.set({ view: 'group' });
  toTop();
  for (const then of entered) then();
}

export async function startGroup(name: string) {
  const { id, ...group } = await request<NewGroup>('/api/groups', 'POST', { name });
  history.pushState({}, '', `/?group=${id}`);
  enterGroup(id, group);
}

let opening = {}; // the latest attempt to open a group

export async function openGroup(id: string): Promise<void> {
  const attempt = opening = {};
  page.set({ view: 'loading', groupId: id, group: null });
  const isLate = () => page.get().groupId !== id || opening !== attempt;
  try {
    const group = await request<Group>(addressOf(id));
    if (!isLate()) enterGroup(id, group);
  } catch (error) {
    if (isLate()) return;
    if (!(error instanceof RequestError)) throw error;
    const missing = error.status === 404;
    const next = phone.nextLink(id);
    if (missing && next) { // This phone replaced the link. One step at a time, because the last try may not have reached the server.
      phone.movePhone(id, next);
      history.replaceState({}, '', `/?group=${next}`);
      return openGroup(next);
    }
    if (missing) phone.forget(id);
    page.set({ view: missing ? 'missing' : 'offline' });
  }
}

export function route() {
  closeAll();
  const id = new URLSearchParams(location.search).get('group');
  if (id) openGroup(id);
  else goHome();
}

export function visit(id?: string) {
  history.pushState({}, '', id ? `/?group=${encodeURIComponent(id)}` : '/');
  if (id) openGroup(id);
  else goHome();
}

/** Whether this group is still on the page, also if it got a new link meanwhile. */
export function isOpen(id: string): boolean {
  const { groupId } = page.get();
  return groupId !== null && phone.newestLink(groupId) === phone.newestLink(id);
}

export function movePage(to: string) {
  phone.movePhone(theGroupId(), to);
  page.set({ groupId: to });
  history.replaceState({}, '', `/?group=${to}`);
  rememberGroup();
}

// ---------- Who is holding this phone ----------

/** The group's own way of writing a name, or '' if nobody has it. */
export const playerCalled = (name: string) => playersOf(theGroup()).find(player => same(player.name) === same(name))?.name || '';

/** The player this phone belongs to in this group, or '' if they haven't said or go by another name now. */
export const whoAmI = () => playerCalled(phone.savedName('me', theGroupId()));

let newNames = (): string[] => [];
/** Someone may be new, in the game they're logging right now. */
export const setNewNames = (names: () => string[]) => { newNames = names; };

/** The name to put on a game they log or change. It can be someone who never plays, so it's kept apart from the players. */
export function signature(): string {
  const me = phone.savedName('me', theGroupId());
  return whoAmI() || newNames().find(name => same(name) === same(me)) || phone.savedName('guest', theGroupId());
}

export function rememberMe(name: string, guest = false) {
  phone.saveName(theGroupId(), name, guest);
  page.set({}); // It's on several screens.
}

/** Someone who typed their name and plays now is a player like the others, so a new name reaches them too. */
function welcomeGuest() {
  const player = playerCalled(phone.savedName('guest', theGroupId()));
  if (player) rememberMe(player);
}

/** Everyone we know, most games first. */
export const regulars = () => playersOf(theGroup()).sort((a, b) => b.plays - a.plays).map(({ name }) => name);
