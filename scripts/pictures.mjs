// Takes the pictures of the guides and the README from the built page, in both themes. Run it by hand after the page's look changed:
// npm run build && node scripts/pictures.mjs && npm run build
// It needs the browsers of the tests, ffmpeg and cwebp.
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createApp } from '../src/server/server.mjs';

const path = name => fileURLToPath(new URL(name, import.meta.url));
const out = path('../src/site/pictures/');
const EXPORT = (await readFile(path('../e2e/fixtures/medium-export.html'), 'utf8')).replace(/<figure[\s\S]*?<\/figure>/, '');
const TEA = `---
title: Tea at altitude
description: Why water boils early.
tags: [physics, food]
canonical_url: https://example.com/tea
---

Water boils at a lower temperature in the mountains.

| Town | Altitude | Water boils at |
| --- | --- | --- |
| Lima | 154 m | 99.5 °C |
| La Paz | 3,640 m | 88 °C |
`;
const CODE = `# Code on Medium

\`\`\`js
const cup = 250;

boil(cup);
\`\`\`

\`\`\`
Plain text stays plain.

If it has no language, too.
\`\`\`
`;
const IMAGE = '# Post\n\nThe cache was the only number that moved.\n\n![Cache hits by week](cache-hits.webp)\n';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const app = await createApp({ directory: path('../dist/') });
await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
const home = `http://localhost:${app.address().port}/`;
const browser = await chromium.launch();
const work = await mkdtemp(join(tmpdir(), 'crosspostrophe-'));
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

async function open(theme, { text, name = 'post.md', to = 'Medium', width = 900, height = 600, files = [] }) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: theme, serviceWorkers: 'block' });
    await page.goto(home);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async () => {}, writeText: async () => {} } }));
    if (text) {
        await page.setInputFiles('#file', [{ name, mimeType: 'text/plain', buffer: Buffer.from(text) }, ...files]);
        await page.locator('.tabs').getByRole('button', { name: to }).click();
        await page.evaluate(() => { document.activeElement?.blur(); document.querySelector('#copy > .current')?.classList.remove('current'); });
        await page.mouse.move(0, 0);
    }
    return page;
}

/** Saves one side of the workspace, down to the end of what it shows. */
async function side(page, which, name) {
    const box = await page.evaluate(selector => {
        const pane = document.querySelector(selector).getBoundingClientRect();
        const shown = [...document.querySelectorAll(selector === '.article' ? '#copy > div' : '#story > *, #text > div')].filter(item => item.textContent.trim() || item.querySelector('img')).at(-1).getBoundingClientRect();
        // The line between the panes stays out, and so does the empty line that ends every file.
        const isLeft = selector === '.article';
        return { x: pane.x + (isLeft ? 0 : 1), y: pane.y, width: pane.width - 1, height: Math.min(pane.height, shown.bottom - pane.y + (isLeft ? 5 : 24)) };
    }, which === 'left' ? '.article' : '.result');
    await save(page, name, box);
}
async function save(page, name, clip) {
    const file = join(work, 'shot.png');
    await page.screenshot({ path: file, clip });
    execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', file, '-o', join(out, name + '.webp')]);
}

/** A few seconds of work, frame by frame, so every run gives the same clip. */
async function film(theme) {
    const page = await open(theme, { width: 900, height: 560 });
    let frame = 0;
    const FPS = 12;
    await page.evaluate(() => {
        const pointer = Object.assign(document.createElement('div'), { id: 'pointer' });
        Object.assign(pointer.style, { position: 'fixed', zIndex: 9, left: '450px', top: '430px', width: '22px', height: '22px', borderRadius: '50%', background: '#d6412b', opacity: '0.75', pointerEvents: 'none' });
        document.body.append(pointer);
    });
    const hold = async seconds => { for (let count = 0; count < seconds * FPS; count++) await page.screenshot({ path: join(work, `${theme}-${String(frame++).padStart(4, '0')}.png`) }); };
    let at = [450, 430];
    const go = async locator => {
        const box = await locator.boundingBox();
        const to = [box.x + box.width / 2 - 11, box.y + box.height / 2 - 11];
        for (let step = 1; step <= 6; step++) {
            const part = (1 - Math.cos(Math.PI * step / 6)) / 2;
            await page.locator('#pointer').evaluate((pointer, [x, y]) => { pointer.style.left = x + 'px'; pointer.style.top = y + 'px'; }, at.map((from, axis) => from + (to[axis] - from) * part));
            await hold(1 / FPS);
        }
        at = to;
    };
    const tab = name => page.locator('.tabs').getByRole('button', { name });
    await hold(0.5);
    await go(page.locator('.start').getByRole('button', { name: 'choose a file' }));
    await page.setInputFiles('#file', { name: 'tea.md', mimeType: 'text/markdown', buffer: Buffer.from(TEA) });
    await tab('Medium').click();
    await hold(1.6);
    await page.locator('#editor').evaluate(field => { field.focus(); const end = field.value.indexOf('mountains.') + 10; field.setSelectionRange(end, end); });
    for (const letter of ' So tea takes longer.') { await page.keyboard.type(letter); await page.waitForTimeout(70); await hold(1 / FPS); }
    await page.waitForTimeout(200);
    await hold(0.8);
    await go(page.locator('#first'));
    await page.locator('#first').click();
    await page.waitForTimeout(250);
    // Stands in for the clip until it loads, and for people who asked their system for less motion.
    await save(page, `clip-${theme}`, { x: 0, y: 0, width: 900, height: 560 });
    await hold(2);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', join(work, `${theme}-%04d.png`), '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(out, `clip-${theme}.mp4`)]);
    await page.close();
    return frame / FPS;
}

for (const theme of ['light', 'dark']) {
    const shoot = async (settings, steps) => { const page = await open(theme, settings); await steps(page); await page.close(); };
    await shoot({ text: TEA }, async page => { await side(page, 'left', `table-markdown-${theme}`); await side(page, 'right', `table-medium-${theme}`); });
    await shoot({ text: TEA, to: 'DEV' }, page => side(page, 'right', `post-dev-${theme}`));
    await shoot({ text: CODE }, async page => { await side(page, 'left', `code-markdown-${theme}`); await side(page, 'right', `code-medium-${theme}`); });
    await shoot({ text: IMAGE, files: [{ name: 'cache-hits.webp', mimeType: 'image/png', buffer: PNG }] }, page => side(page, 'right', `marker-${theme}`));
    await shoot({ text: EXPORT, name: 'story.html', to: 'Markdown' }, page => side(page, 'left', `story-markdown-${theme}`));
    await shoot({ width: 1360, height: 800 }, async page => {
        await page.locator('.start').getByRole('button', { name: 'try an example' }).click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: path(`../docs/page-${theme}.png`) });
    });
    console.log(`${theme}: the clip runs ${(await film(theme)).toFixed(1)} s`);
}
await browser.close();
app.closeAllConnections();
app.close();
await rm(work, { recursive: true, force: true });
