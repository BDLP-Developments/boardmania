// Light or dark. This is a file of its own, and comes before the styles, because the right colors have to be there
// before anything is drawn. Until someone chooses in Settings, it follows their phone or computer.
// `src/theme.ts` keeps the choice, under this same name, and tells this file.

(() => {
  const page = document.documentElement;
  const night = matchMedia('(prefers-color-scheme: dark)');
  const bars = [...document.querySelectorAll('meta[name="theme-color"]')].map(bar => ({ bar, dark: bar.media.includes('dark') }));

  // Private windows can refuse to say what was saved. Then nothing was.
  const read = () => { try { return localStorage.getItem('boardmania.theme.choice'); } catch { return null; } };
  const known = saved => (saved === 'light' || saved === 'dark' ? saved : 'device');

  let saved = read();
  let choice = known(saved);

  function show() {
    const theme = choice === 'device' ? (night.matches ? 'dark' : 'light') : choice;
    if (page.dataset.theme === theme) return;
    page.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]').content = theme === 'dark' ? 'dark' : 'only light'; // Or browsers may darken it themselves.
    for (const { bar, dark } of bars) bar.media = dark === (theme === 'dark') ? 'all' : 'not all'; // The bar around the page.
    refreshBars();
  }

  // With a pop-up open, Safari on iPhones keeps the bars around the page as they were. Something new over the whole
  // screen makes it look again, even if nobody can see it and it's gone right after.
  function refreshBars() {
    const popup = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (!popup) return;
    const cover = document.createElement('div');
    cover.style.cssText = 'position: fixed; inset: 0; pointer-events: none';
    requestAnimationFrame(() => {
      popup.append(cover);
      requestAnimationFrame(() => cover.remove());
    });
  }

  function choose(next) {
    saved = read();
    choice = next;
    show();
    window.dispatchEvent(new Event('themechosen'));
  }

  // Another tab may have changed it, also while this one was asleep. If nothing was saved since, the choice made here
  // stands: the browser may not have kept it.
  function lookAgain() {
    const now = read();
    if (now !== saved) choose(known(now));
    else show();
  }

  show();
  night.addEventListener('change', show);
  window.addEventListener('storage', lookAgain);
  window.addEventListener('pageshow', lookAgain);
  document.addEventListener('visibilitychange', lookAgain);

  window.theme = { chosen: () => choice, choose };
})();
