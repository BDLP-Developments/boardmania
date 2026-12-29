import { useState } from 'react';
import { catchUp, isOpen, page, saveToGroup, theGroup, theGroupId } from '../group.ts';
import { onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { Popup } from '../parts/Popup.tsx';
import { busy, closePopup, problemIn, release, setProblem, showScreen } from '../popups.ts';
import { toast } from '../toast.ts';

export function editGroupName() {
  release('rename-group/save');
  setProblem('rename-group-error');
  showScreen({ popup: 'rename-group', title: 'rename-group-title', show: editGroupName });
}

async function saveGroupName(typed: string) {
  const id = theGroupId();
  const name = typed.trim();
  setProblem('rename-group-error');
  if (!name) throw new Error('Enter a group name.');
  if (name === theGroup().name) return closePopup('rename-group');
  try {
    await saveToGroup('POST rename', { name });
  } catch (error) {
    // The reply may be all that got lost, so look before saying anything.
    await catchUp();
    if (!isOpen(id) || !page.get().group) return;
    if (theGroup().name !== name) throw error;
  }
  if (!isOpen(id) || !page.get().group) return;
  closePopup('rename-group');
  toast(`Your group is now ${theGroup().name}.`);
}

export function RenameGroup() {
  return <Popup id="rename-group" labelledBy="rename-group-title">{() => <NameForm />}</Popup>;
}

function NameForm() {
  const [name, setName] = useState(theGroup().name); // It's theirs once it's open, so a friend's change can't wipe it.
  return (
    <form id="rename-group-form" noValidate onSubmit={onSubmit(() => busy('rename-group/save', () => saveGroupName(name), problemIn('rename-group-error')))}>
      <h2 id="rename-group-title" tabIndex={-1}>Change the group’s name</h2>
      <p>Everyone sees the new name. Your links keep working.</p>
      <label htmlFor="rename-group-name">Name</label>
      <input id="rename-group-name" maxLength={60} autoComplete="off" enterKeyHint="done" aria-describedby="rename-group-error" value={name} onChange={event => setName(event.target.value)} />
      <Problem id="rename-group-error" />
      <div className="actions"><TaskButton id="rename-group-save" task="rename-group/save">Save name</TaskButton></div>
    </form>
  );
}
