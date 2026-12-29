import { useEffect } from 'react';
import { startGroup } from '../group.ts';
import { onSubmit, Problem, TaskButton } from '../parts/form.tsx';
import { Link } from '../parts/Link.tsx';
import { myGroups } from '../phone.ts';
import { busy, focusOn, setProblem } from '../popups.ts';
import { createStore } from '../store.ts';
import { SettingsButton } from './Settings.tsx';

const naming = createStore({ name: '' }); // The name of a new group, which stays if they look at another one first.

function start() {
  const name = naming.get().name.trim();
  if (!name) {
    setProblem('create-error', 'Give your group a name first.');
    return focusOn('group-name');
  }
  busy('home/start', async () => {
    await startGroup(name);
    naming.set({ name: '' });
  }, error => setProblem('create-error', error.message));
}

/** The groups this phone has opened, and a form to start another. */
export function Home() {
  const { name } = naming.use();
  const mine = myGroups();
  useEffect(() => setProblem('create-error'), []);
  return (
    <main id="home" className="home">
      <SettingsButton />
      <div className="home-art" aria-hidden="true">
        <svg viewBox="0 0 400 270">
          <rect className="table" x="-2000" y="222" width="4400" height="48"/>
          <g className="shadows"><ellipse cx="78" cy="238" rx="50" ry="8"/><ellipse cx="164" cy="247" rx="62" ry="9"/><ellipse cx="256" cy="236" rx="48" ry="8"/><ellipse cx="342" cy="247" rx="44" ry="8"/></g>
          <use href="#shape-2" className="c1" x="28" y="82" width="90" height="158"/>
          <use href="#shape-1" className="c3" x="208" y="78" width="92" height="161"/>
          <use href="#shape-0" className="c0" x="102" y="28" width="126" height="220"/>
          <use href="#crown" x="102" y="28" width="126" height="220"/>
          <g transform="rotate(-8 340 212)"><rect className="die-side" x="304" y="180" width="72" height="72" rx="17"/><rect className="die-face" x="304" y="172" width="72" height="72" rx="17"/><g className="die-pips"><circle cx="322" cy="190" r="7"/><circle cx="358" cy="190" r="7"/><circle cx="340" cy="208" r="7"/><circle cx="322" cy="226" r="7"/><circle cx="358" cy="226" r="7"/></g></g>
        </svg>
      </div>
      <div className="home-copy">
        <h1>Boardmania</h1>
        <p className="lead">Keep score of game night, and of who owes who a rematch.</p>
        <section id="my-groups" hidden={!mine.length}>
          <h2>Your groups</h2>
          <ul id="my-group-list" className="group-list">
            {mine.map(group => <li key={group.id}><Link group={group.id}><span>{group.name}{group.watching && <small>Just watching</small>}</span></Link></li>)}
          </ul>
        </section>
        <form id="create-form" noValidate onSubmit={onSubmit(start)}>
          <label htmlFor="group-name" id="group-name-label">{mine.length ? 'Or start another' : 'Name your group'}</label>
          <input id="group-name" maxLength={60} autoComplete="off" placeholder="Thursday night crew" aria-describedby="create-error" value={name} onChange={event => naming.set({ name: event.target.value })} />
          <Problem id="create-error" />
          <TaskButton id="create" task="home/start">Start a group</TaskButton>
          <p className="hint">No sign-up. Friends join with a link.</p>
        </form>
      </div>
    </main>
  );
}
