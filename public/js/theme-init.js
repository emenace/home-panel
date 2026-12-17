(function initTheme() {
  try {
    const saved = localStorage.getItem('hp_theme');
    if (saved === 'dark' || saved === 'light') {
      document.documentElement.dataset.theme = saved;
      return;
    }
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.dataset.theme = 'dark';
    }
  } catch {
    // Keep default light theme when storage is blocked.
  }
})();
