// The sun and moon button at the top of every page, the guides included.
import { remember } from './store.js';

export function showThemeButtons() {
    const buttons = [...document.querySelectorAll('.theme')];
    const isDark = () => document.documentElement.dataset.theme === 'dark';
    function name() {
        const label = `Switch to the ${isDark() ? 'light' : 'dark'} theme`;
        for (const button of buttons) {
            button.querySelector('use').setAttribute('href', isDark() ? '#i-sun' : '#i-moon');
            button.setAttribute('aria-label', label);
            button.title = label;
        }
    }
    const system = matchMedia('(prefers-color-scheme: dark)');
    for (const button of buttons) {
        button.addEventListener('click', () => {
            const next = isDark() ? 'light' : 'dark';
            // Back at the system's own theme there is nothing to remember, and the page follows the system again.
            remember({ theme: next === (system.matches ? 'dark' : 'light') ? null : next });
            dispatchEvent(new Event('themechange'));
            // Without storage the choice holds until the page is left.
            if (isDark() !== (next === 'dark')) document.documentElement.dataset.theme = next;
            name();
        });
        button.hidden = false;
    }
    // The theme also changes with the system and from another tab.
    new MutationObserver(name).observe(document.documentElement, { attributeFilter: ['data-theme'] });
    name();
}
