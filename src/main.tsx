import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { catchUp, checkDay, route } from './group.ts';
import './keyboard.ts';
import { announceSeason } from './screens/Seasons.tsx';
import { followVotes } from './screens/Vote.tsx';

createRoot(document.getElementById('app')!).render(<App />);

document.addEventListener('visibilitychange', async () => { if (await catchUp()) announceSeason(); });
window.addEventListener('online', catchUp);
window.addEventListener('popstate', route);
followVotes();
setInterval(checkDay, 60000);
route();
