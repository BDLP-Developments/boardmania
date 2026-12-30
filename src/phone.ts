// What this phone remembers, in localStorage. The names there never change, or phones would forget their groups.
// Nothing here fails if the browser won't keep it, as in some private windows: then it counts until the page is closed.

import { randomId } from './words.ts';

interface KnownGroup {
  id: string;
  name: string;
  watching?: boolean;
}

type Kind = 'me' | 'guest' | 'phone' | 'table' | 'season' | 'replaced' | 'news' | 'theme' | 'timer' | 'game' | 'seats';

const unkept = new Map<string, string>(); // for when the browser won't keep it

export function read(kind: Kind, id: string): string | null {
  const key = `boardmania.${kind}.${id}`;
  const newer = unkept.get(key); // What's saved can be from before the storage was full.
  if (newer !== undefined) return newer;
  try { return localStorage.getItem(key) || null; } catch { return null; }
}

/** Says whether it's still there after the page is closed. */
export function keep(kind: Kind, id: string, value: string): boolean {
  const key = `boardmania.${kind}.${id}`;
  try {
    localStorage.setItem(key, value);
    unkept.delete(key); // Another tab may change it from here on, so a copy here would only get old.
    return true;
  } catch {
    unkept.set(key, value);
    return false;
  }
}

export function drop(kind: Kind, id: string) {
  const key = `boardmania.${kind}.${id}`;
  unkept.delete(key);
  try { localStorage.removeItem(key); } catch { /* Then it isn't there either. */ }
}

// Another tab did get to save it, so that one is newer. This has to hear it before anything that reads it again.
window.addEventListener('storage', ({ key }) => { if (key === null) unkept.clear(); else unkept.delete(key); });

// ---------- Groups this browser has opened ----------

export function myGroups(): KnownGroup[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem('boardmania.groups') ?? 'null');
    return Array.isArray(saved) ? saved.filter(entry => entry && typeof entry.id === 'string' && typeof entry.name === 'string') : [];
  } catch {
    return [];
  }
}

function saveMyGroups(entries: KnownGroup[]) {
  try { localStorage.setItem('boardmania.groups', JSON.stringify(entries.slice(0, 12))); } catch { /* Private browsing: the link still works. */ }
}

export const remember = (group: KnownGroup) => saveMyGroups([group, ...myGroups().filter(({ id }) => id !== group.id)]);
export const forget = (gone: string) => saveMyGroups(myGroups().filter(({ id }) => id !== gone));

// ---------- Who is holding it ----------

/** The name they picked as a player ('me'), or typed as someone else ('guest'). */
export const savedName = (kind: 'me' | 'guest', id: string) => read(kind, id) ?? '';

export function saveName(id: string, name: string, guest: boolean) {
  keep(guest ? 'guest' : 'me', id, name);
  drop(guest ? 'me' : 'guest', id);
}

/** A secret for each group, so the server knows which votes came from this phone. */
export function phoneHeader(url: string): Record<string, string> {
  const [, id] = url.match(/groups\/([a-f0-9]{48})/) || [];
  if (!id) return {};
  if (!read('phone', id)) keep('phone', id, randomId(12));
  return { 'X-Phone': read('phone', id)! };
}

// ---------- Links that were replaced ----------

/**
 * The link this phone replaced an old one with, until or unless the server says the old one is gone. It's kept for good,
 * because losing it could lock everyone out, and so old bookmarks and tabs keep working here.
 */
export const nextLink = (id: string) => read('replaced', id);
export const keepNextLink = (id: string, key: string) => keep('replaced', id, key);

export function newestLink(id: string): string {
  const next = nextLink(id);
  return next ? newestLink(next) : id;
}

/** Everything this phone remembers about a group moves to its new link. */
export function movePhone(from: string, to: string) {
  const mine = myGroups();
  if (mine.some(({ id }) => id === from)) saveMyGroups(mine.filter(({ id }) => id !== to).map(entry => (entry.id === from ? { ...entry, id: to } : entry)));
  for (const kind of ['me', 'guest', 'table', 'phone', 'season', 'game', 'seats'] as const) {
    const value = read(kind, from);
    if (value !== null) keep(kind, to, value);
    drop(kind, from);
  }
}
