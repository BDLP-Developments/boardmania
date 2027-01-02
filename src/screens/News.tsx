import { Popup } from '../parts/Popup.tsx';
import { news, seenCount, type News as Entry } from '../news.ts';
import { keep, read } from '../phone.ts';
import { closePopup, showScreen } from '../popups.ts';
import { createStore } from '../store.ts';
import type { Day } from '../types.ts';
import { dayName } from '../words.ts';

// It's for the whole phone, not for one group. 'seen' has a version in it and stays as it is, for pages that are still
// open from before entries were counted.
const seen = () => seenCount(read('news', 'count'), read('news', 'seen'));
keep('news', 'count', String(seen()));

/** How many they haven't seen. None if a newer page showed them more than this one has. */
const unseen = () => Math.max(0, news.length - seen());

/** How many are waiting for them, and how many were new when they opened the list. */
const dot = createStore({ waiting: unseen(), marked: 0 });

function openNews() {
  const waiting = unseen(); // Another tab may have shown them.
  dot.set({ marked: waiting, waiting: 0 });
  if (waiting) keep('news', 'count', String(news.length));
  closePopup('settings'); // The X goes back to it.
  showScreen({ popup: 'news', title: 'news-title', show: openNews });
}

/** Whether there's something in the list they haven't seen. */
export const useUnseen = () => dot.use().waiting > 0;

/** Opens the list, with a dot if there's something in it they haven't seen. */
export function NewsLink() {
  const unseen = useUnseen();
  return (
    <button id="open-news" type="button" aria-label={unseen ? 'What’s new, with something you haven’t seen' : undefined} onClick={openNews}>
      What’s new{unseen && <i className="dot" />}
    </button>
  );
}

export function News() {
  return <Popup id="news" labelledBy="news-title">{() => <Entries />}</Popup>;
}

function Entries() {
  const { marked } = dot.use();
  const listed = news.filter(({ gone }) => !gone);
  const days = [...new Set(listed.map(({ date }) => date))];
  return (
    <>
      <h2 id="news-title" tabIndex={-1}>What’s new</h2>
      {days.map(day => <OneDay key={day} day={day} entries={listed.filter(({ date }) => date === day)} marked={marked} />)}
    </>
  );
}

function OneDay({ day, entries, marked }: { day: Day; entries: Entry[]; marked: number }) {
  return (
    <section aria-labelledby={`news-${day}`}>
      <h3 id={`news-${day}`}>{dayName(day)}</h3>
      <ul className="news">
        {entries.map(entry => (
          <li key={news.indexOf(entry)}>
            {news.indexOf(entry) < marked && <b>New</b>}
            <strong>{entry.title}</strong>
            <p>{entry.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
