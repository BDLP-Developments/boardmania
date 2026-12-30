import { openGroup, page, theGroupId } from './group.ts';
import { Link } from './parts/Link.tsx';
import { Games } from './screens/Games.tsx';
import { GroupPage } from './screens/GroupPage.tsx';
import { Home } from './screens/Home.tsx';
import { Invite } from './screens/Invite.tsx';
import { Leave } from './screens/Leave.tsx';
import { Log } from './screens/Log.tsx';
import { Me } from './screens/Me.tsx';
import { News } from './screens/News.tsx';
import { Photos } from './screens/Photos.tsx';
import { Picker } from './screens/Picker.tsx';
import { OneGame } from './screens/Play.tsx';
import { Players } from './screens/Players.tsx';
import { Recap } from './screens/Recap.tsx';
import { RenameGroup } from './screens/RenameGroup.tsx';
import { Rivals } from './screens/Rivals.tsx';
import { RoundTable, TableGame, TableOrder, TablePlayer, TableTaken } from './screens/RoundTable.tsx';
import { SeasonOver, Seasons } from './screens/Seasons.tsx';
import { Settings } from './screens/Settings.tsx';
import { Timer } from './screens/Timer.tsx';
import { TurnTimes } from './screens/TurnTimes.tsx';

export function App() {
  return (
    <>
      <View />
      <Log />
      <OneGame />
      <Photos />
      <Players />
      <Games />
      <Rivals />
      <Picker />
      <Me />
      <Recap />
      <Seasons />
      <SeasonOver />
      <RenameGroup />
      <Invite />
      <Settings />
      <News />
      <Timer />
      <RoundTable />
      <TableGame />
      <TablePlayer />
      <TableOrder />
      <TableTaken />
      <TurnTimes />
      <Leave />
    </>
  );
}

/** What's behind the pop-ups. */
function View() {
  const { view } = page.use();
  switch (view) {
    case 'loading': return <p id="loading" className="loading">Setting up the table…</p>;
    case 'home': return <Home />;
    case 'group': return <GroupPage />;
    default: return <Oops missing={view === 'missing'} />;
  }
}

function Oops({ missing }: { missing: boolean }) {
  return (
    <main id="oops" className="oops">
      <h1 id="oops-title">{missing ? 'We can’t find that group' : 'We lost the connection'}</h1>
      <p id="oops-text">{missing ? 'Check that you have the whole link. If it was replaced, ask a friend for the new one.' : 'Your games are safe. Give it a moment and try again.'}</p>
      {missing ? <Link id="oops-home" className="button">Go to the start</Link> : <button id="oops-retry" className="button" type="button" onClick={() => openGroup(theGroupId())}>Try again</button>}
    </main>
  );
}
