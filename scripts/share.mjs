// Draws the picture that a shared link to the site shows, src/site/share.png. Run it by hand after a change here or to the page's colors:
// npm run build && node scripts/share.mjs && npm run build
// It needs the browsers of the tests. Chats show it about 340 pixels wide, so keep the words few and large. The four panels hold what the converter itself makes of one article.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createApp } from '../src/server/server.mjs';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const ARTICLE = `# Hot tea

Drink it *now*.

| Tea | Minutes |
| --- | --- |
| Mint | 5 |
| Black | 4 |
`;
const [css, page] = await Promise.all([readFile(path('../src/app/app.css'), 'utf8'), readFile(path('../src/app/index.html'), 'utf8')]);
const colors = css.slice(css.indexOf(':root {'), css.indexOf('/* theme.js'));
const drawing = name => new RegExp(`<symbol id="i-${name}"([^>]*)>(.*?)</symbol>`).exec(page);
const icon = name => { const [, attributes, shape] = drawing(name); return `<svg${attributes}>${shape}</svg>`; };

const app = await createApp({ directory: path('../dist/') });
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
const converter = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', serviceWorkers: 'block' });
await converter.goto(`http://localhost:${app.address().port}/`);
await converter.setInputFiles('#file', { name: 'tea.md', mimeType: 'text/markdown', buffer: Buffer.from(ARTICLE) });
const result = async (name, selector) => {
    await converter.locator('.tabs').getByRole('button', { name, exact: true }).click();
    return converter.locator(selector).evaluate(shown => shown.innerHTML);
};
const story = await result('Medium', '#story');
const dev = await result('DEV', '#text');
const html = await result('HTML', '#text');
const markdown = await converter.locator('#copy').evaluate(shown => shown.innerHTML);

const rail = await converter.locator('.rail').evaluate(shown => [...shown.querySelectorAll('.btn')].map(button => {
    const symbol = document.getElementById(button.querySelector('use')?.getAttribute('href').slice(1));
    return `<i>${symbol ? `<svg viewBox="${symbol.getAttribute('viewBox')}">${symbol.innerHTML}</svg>` : button.textContent}</i>`;
}).join(''));

const FEATURES = ['Live Markdown editor', 'Files stay in your browser', 'Works offline'];
const card = (name, kind, body) => `<section class="${kind}"><h2>${name}</h2>${body}</section>`;
const picture = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'light' });
await picture.setContent(`<!doctype html><meta charset="utf-8"><style>${colors}
* { box-sizing: border-box; margin: 0; padding: 0; }
body { inline-size: 1200px; block-size: 630px; overflow: hidden; padding: 40px 48px 0; background: var(--paper); color: var(--ink); font: 29px/1.3 var(--sans); }
svg { inline-size: 20px; block-size: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.name { display: flex; align-items: center; gap: 14px; font-size: 33px; font-weight: 650; letter-spacing: -0.01em; }
.name svg { inline-size: 50px; block-size: 50px; stroke: none; }
.ways { display: flex; gap: 10px; margin-inline-start: auto; }
.ways span { padding: 11px 16px; border: 2px solid var(--ink); border-radius: 10px; font-size: 27px; font-weight: 650; letter-spacing: -0.015em; line-height: 1; }
.ways .command { background: var(--ink); color: var(--paper); font-family: var(--mono); letter-spacing: -0.02em; }
h1 { margin-block: 26px 18px; font-size: 68px; font-weight: 700; line-height: 1.06; letter-spacing: -0.032em; }
ul { list-style: none; }
.features { display: flex; color: var(--soft); }
.features li + li { margin-inline-start: 18px; padding-inline-start: 18px; border-inline-start: 2px solid var(--rule); }
main { display: grid; grid-template-columns: 336px 270px 1fr 226px; gap: 14px; margin-block-start: 26px; }
section { block-size: 340px; overflow: hidden; border: 1px solid var(--rule); border-radius: 14px; background: var(--panel); }
h2 { padding: 14px 18px 12px; border-block-end: 1px solid var(--rule); font-size: 28px; line-height: 1; letter-spacing: -0.02em; }
.text { padding: 12px 12px 12px 18px; font: 500 19px/1.55 var(--mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.text div { min-block-size: 1.55em; }
.soft { color: var(--soft); } .bold { font-weight: 700; } .mark { color: var(--mark); }
/* The editor, with its buttons, its line numbers and the cursor. */
.editor { box-shadow: 0 14px 36px rgb(0 0 0 / 0.1); }
.editor .pane { display: flex; }
.rail { display: grid; align-content: start; gap: 9px; padding: 16px 0 0 14px; color: var(--soft); }
.rail i { display: grid; place-items: center; inline-size: 22px; block-size: 22px; font: 700 18px/1 var(--mono); }
.rail i:nth-child(2) { font-style: italic; }
.editor .text { flex: 1; padding-inline: 0; }
.editor .text div { position: relative; padding-inline: 44px 8px; }
.editor .text div::before { content: attr(data-line); position: absolute; inset-inline-start: 0; inline-size: 30px; color: var(--edge); text-align: end; }
.editor .text div:nth-child(3) { background: var(--sunk); }
.editor .text div:nth-child(3)::after { content: ""; display: inline-block; inline-size: 2px; block-size: 23px; margin-inline-start: 1px; background: var(--mark); vertical-align: -4px; }
.story { padding: 16px 18px; font: 21px/1.4 var(--serif); }
.story > * + * { margin-block-start: 11px; }
.story h1 { margin: 0; font: 700 32px/1.1 var(--serif); letter-spacing: 0; }
.story ul { padding-inline-start: 22px; list-style: disc; }
</style><div class="name">${icon('logo')}crosspostrophe<div class="ways"><span class="command">npx crosspostrophe</span><span>MCP for AI assistants</span></div></div>
<h1>Edit an article and move it between<br>Markdown, HTML, Medium and DEV</h1>
<ul class="features">${FEATURES.map(feature => `<li>${feature}</li>`).join('')}</ul>
<main>${card('Markdown', 'editor', `<div class="pane"><div class="rail">${rail}</div><div class="text">${markdown}</div></div>`)}${card('HTML', '', `<div class="text">${html}</div>`)}${card('Medium', '', `<div class="story">${story}</div>`)}${card('DEV', '', `<div class="text">${dev}</div>`)}</main>`);
await picture.screenshot({ path: process.argv[2] ?? path('../src/site/share.png') });
await browser.close();
app.closeAllConnections();
app.close();
