import { Popup } from '../parts/Popup.tsx';
import { newsSince, versions, type Version } from '../news.ts';
import { keep, read } from '../phone.ts';
import { showScreen } from '../popups.ts';
import { createStore } from '../store.ts';
import type { Day } from '../types.ts';
import { dayName } from '../words.ts';

const newest = versions[0].version;

// It's for the whole phone, not for one group. To someone's first visit everything is new, so nothing is marked.
if (!read('news', 'seen')) keep('news', 'seen', newest);

/** How many they haven't seen, and how many were new when they opened the list. */
const news = createStore({ waiting: newsSince(read('news', 'seen')!), marked: 0 });

function openNews() {
  const waiting = newsSince(read('news', 'seen')!); // Another tab may have shown them.
  news.set({ marked: waiting, waiting: 0 });
  if (waiting) keep('news', 'seen', newest);
  showScreen({ popup: 'news', title: 'news-title', show: openNews, first: true });
}

/** Opens the list, with a dot if there's something in it they haven't seen. */
export function NewsLink() {
  const { waiting } = news.use();
  return (
    <button id="open-news" className="link" type="button" aria-label={waiting ? 'What’s new, with something you haven’t seen' : undefined} onClick={openNews}>
      What’s new{waiting > 0 && <i className="dot" />}
    </button>
  );
}

export function News() {
  return <Popup id="news" labelledBy="news-title">{() => <Versions />}</Popup>;
}

function Versions() {
  const { marked } = news.use();
  const days = [...new Set(versions.map(({ date }) => date))];
  return (
    <>
      <h2 id="news-title" tabIndex={-1}>What’s new</h2>
      <p>{`You have version ${newest}.`}</p>
      {days.map(day => <OneDay key={day} day={day} entries={versions.filter(({ date }) => date === day)} marked={marked} />)}
    </>
  );
}

function OneDay({ day, entries, marked }: { day: Day; entries: Version[]; marked: number }) {
  return (
    <section aria-labelledby={`news-${day}`}>
      <h3 id={`news-${day}`}>{dayName(day)}</h3>
      <ul className="news">
        {entries.map(entry => (
          <li key={entry.version}>
            <small>{entry.version}{versions.indexOf(entry) < marked && <b>New</b>}</small>
            <strong>{entry.title}</strong>
            <p>{entry.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
