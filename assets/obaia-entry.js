(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canonical = path => path.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  const historyVisit = performance.getEntriesByType('navigation')[0]?.type === 'back_forward';
  let seen = false, transition = null;
  try {
    seen = sessionStorage.getItem('obaia-intro-seen') === '1';
    const raw = sessionStorage.getItem('obaia-transition');
    sessionStorage.removeItem('obaia-transition');
    sessionStorage.setItem('obaia-intro-seen', '1');
    if (raw) transition = JSON.parse(raw);
  } catch {}
  if (reduced) return;
  if (!seen) root.classList.add('home-intro-enabled');
  else if (historyVisit || (transition && transition.to === canonical(location.pathname) && Date.now() - transition.at < 30000)) root.classList.add('obaia-arriving');
})();
