import { showThemeButtons } from '../app/theme-button.js';

showThemeButtons();

// A clip starts as a still picture. Its film is loaded only in the theme on screen, and never for people who asked their
// system for less motion.
const isCalm = matchMedia('(prefers-reduced-motion: reduce)');
for (const figure of document.querySelectorAll('[data-clip]')) {
    const still = figure.querySelector('img');
    const film = Object.assign(document.createElement('video'), { width: still.width, height: still.height, autoplay: true, muted: true, loop: true, playsInline: true, controls: true });
    film.setAttribute('aria-label', still.alt);
    const show = () => {
        figure.classList.toggle('plays', !isCalm.matches);
        if (isCalm.matches) { film.remove(); return; }
        const file = `/pictures/${figure.dataset.clip}-${document.documentElement.dataset.theme}`;
        if (film.getAttribute('src') !== file + '.mp4') {
            film.poster = file + '.webp';
            film.src = file + '.mp4';
        }
        if (!film.isConnected) figure.prepend(film);
    };
    show();
    isCalm.addEventListener('change', show);
    new MutationObserver(show).observe(document.documentElement, { attributeFilter: ['data-theme'] });
}
