import { useEffect, useRef } from 'react';
import { addressOf, catchUp, isOpen, movePage, page, request, showGroup, theGroup, theGroupId, useGroup, watching } from '../group.ts';
import { Code } from '../parts/Code.tsx';
import { Problem, TaskButton } from '../parts/form.tsx';
import { Popup } from '../parts/Popup.tsx';
import { keepNextLink, nextLink } from '../phone.ts';
import { busy, closePopup, isOnScreen, problemIn, release, setProblem, showScreen } from '../popups.ts';
import { createStore } from '../store.ts';
import { toast } from '../toast.ts';
import type { Group } from '../types.ts';
import { randomId } from '../words.ts';

const invite = createStore<{ kind: 'edit' | 'view' }>({ kind: 'edit' });

export function openInvite() {
  invite.set({ kind: 'edit' });
  showLink();
  catchUp(); // They may be about to share a link that was replaced.
}

const showLink = () => showScreen({ popup: 'invite', screen: 'link', title: 'invite-title', show: showLink });

function askToReplace() {
  release('invite/replace');
  setProblem('replace-error');
  showScreen({ popup: 'invite', screen: 'replace', title: 'replace-title', show: askToReplace });
}

async function replaceLink() {
  const id = theGroupId();
  // Trying again sends the same key, in case the first try did reach the server.
  const key = nextLink(id) || randomId(24);
  keepNextLink(id, key); // Before asking, so a lost connection can't lock the group out.
  try {
    const group = await request<Group>(`${addressOf(id)}/new-link`, 'POST', { key });
    if (theGroupId() === id && page.get().group) {
      movePage(key);
      showGroup(group);
    }
  } catch (error) {
    // The reply may be all that got lost, or they replaced it in another tab. Then the page has moved.
    if (!await catchUp() || theGroupId() === id) throw error;
  }
  if (!isOpen(id)) return;
  if (!isOnScreen('invite')) return toast('The link is replaced. Find the new one under Invite friends.');
  showLink();
  toast('Here’s the new link. The old one is gone.');
}

async function shareInvite(url: string) {
  try {
    await navigator.share({ title: `${theGroup().name} on Boardmania`, url });
    closePopup('invite');
  } catch { /* They closed the share sheet. The link is still on screen. */ }
}

async function copyInvite(box: HTMLInputElement) {
  try {
    await navigator.clipboard.writeText(box.value);
    closePopup('invite');
    toast('Link copied. Send it to your friends!');
  } catch {
    box.focus();
    box.select();
  }
}

export function Invite() {
  return (
    <Popup id="invite" labelledBy={{ link: 'invite-title', replace: 'replace-title' }}>
      {screen => (screen === 'link' ? <TheLink /> : <Replace />)}
    </Popup>
  );
}

function TheLink() {
  const { viewKey } = useGroup();
  const { groupId } = page.use();
  const { kind } = invite.use();
  const box = useRef<HTMLInputElement>(null);
  const watch = watching() || kind === 'view';
  const url = `${location.origin}/?group=${encodeURIComponent(watch && viewKey ? viewKey : groupId!)}`;
  useEffect(() => { box.current!.scrollLeft = box.current!.scrollWidth; }, [url]); // The end is what tells the two links apart.
  return (
    <div id="invite-link-part">
      <h2 id="invite-title" tabIndex={-1}>Invite friends</h2>
      <div id="invite-kinds" className="kinds edits" role="radiogroup" aria-label="What the link can do" hidden={!viewKey /* An older server only has the one link. */}>
        <label><input type="radio" name="kind" value="edit" checked={kind === 'edit'} onChange={() => invite.set({ kind: 'edit' })} /><span>Play along</span></label>
        <label><input type="radio" name="kind" value="view" checked={kind === 'view'} onChange={() => invite.set({ kind: 'view' })} /><span>Just watch</span></label>
      </div>
      <p id="invite-words" aria-live="polite">{watch ? 'Anyone with this link can look around, but not change anything.' : 'Anyone with this link can see, add, change and remove games.'}</p>
      <figure className="code-card">
        <Code id="invite-code" link={url} label={watch ? 'Code for the just-watch link' : 'Code for the play-along link'} />
        <figcaption>Point a phone’s camera here to join.</figcaption>
      </figure>
      <input ref={box} id="invite-link" readOnly aria-label="Group link" value={url} />
      <div className="actions">
        <button id="invite-share" className="button" type="button" hidden={!('share' in navigator)} onClick={() => shareInvite(url)}>Share link</button>
        <button id="invite-copy" className="button" type="button" onClick={() => copyInvite(box.current!)}>Copy link</button>
        <button id="invite-replace" className="link edits" type="button" hidden={watch || !viewKey} onClick={askToReplace}>Replace a leaked link</button>
      </div>
    </div>
  );
}

function Replace() {
  return (
    <div id="replace-part">
      <h2 id="replace-title" tabIndex={-1}>Make a new link?</h2>
      <p>The play-along link stops working for everyone, so send your friends the new one. Whoever had it can still watch, because the just-watch link stays the same.</p>
      <Problem id="replace-error" />
      <div className="actions">
        <TaskButton id="replace-yes" task="invite/replace" onClick={() => busy('invite/replace', replaceLink, problemIn('replace-error'))}>Yes, make a new link</TaskButton>
        <button id="replace-no" className="link" type="button" onClick={showLink}>Keep this one</button>
      </div>
    </div>
  );
}
