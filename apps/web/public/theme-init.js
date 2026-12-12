(() => {
  let s;
  try {
    s = localStorage.getItem('tc-theme');
  } catch {
    s = null;
  }
  const d =
    s === 'dark' || (s !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  const r = document.documentElement;
  r.classList.toggle('dark', Boolean(d));
  r.style.colorScheme = d ? 'dark' : 'light';
})();
