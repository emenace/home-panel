(function () {
  try {
    var saved = localStorage.getItem('hp_theme');
    var preferred =
      saved === 'dark' || saved === 'light'
        ? saved
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    document.documentElement.dataset.theme = preferred;
  } catch {
    document.documentElement.dataset.theme = 'light';
  }
})();

