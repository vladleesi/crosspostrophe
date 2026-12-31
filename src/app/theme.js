// Runs in the head, before anything is drawn, so no page opens in the wrong colors. main.js changes the theme later.
const saved = () => { try { return JSON.parse(localStorage.getItem('crosspostrophe'))?.theme; } catch { return null; } };
const system = matchMedia('(prefers-color-scheme: dark)');
const show = () => {
    const theme = saved() || (system.matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'dark' ? '#171a1e' : '#ffffff';
};
show();
system.addEventListener('change', show);
addEventListener('themechange', show);
// Another tab of this site chose a theme.
addEventListener('storage', event => { if (event.key === 'crosspostrophe') show(); });
