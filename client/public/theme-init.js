(function () {
  try {
    var saved = localStorage.getItem('tv_theme');
    var theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070812' : '#eef1fb');
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
