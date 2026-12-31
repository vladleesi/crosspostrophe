import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { readGuides } from '../scripts/build-site.mjs';
import { expect, test as base } from './helpers.mjs';

const folder = fileURLToPath(new URL('../dist-site/', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', webmanifest: 'application/manifest+json', webp: 'image/webp', mp4: 'video/mp4' };
const guides = await readGuides();

/** The site as GitHub Pages serves it. */
const test = base.extend({
    site: async ({}, use) => {
        const host = createServer(async (request, response) => {
            const name = new URL(request.url, 'http://localhost').pathname.slice(1).replace(/(^|\/)$/, '$1index.html');
            const data = await readFile(folder + name).catch(() => null);
            response.writeHead(data ? 200 : 404, { 'content-type': data ? TYPES[name.split('.').pop()] : 'text/html' }).end(data || await readFile(folder + '404.html'));
        });
        await new Promise(resolve => host.listen(0, '127.0.0.1', resolve));
        await use(`http://localhost:${host.address().port}/`);
        host.closeAllConnections();
        await new Promise(resolve => host.close(resolve));
    },
});

for (const colorScheme of ['light', 'dark']) {
    test(`every guide is accessible in the ${colorScheme} theme and fits a phone`, async ({ page, site }) => {
        const refused = [];
        page.on('console', message => { if (/Content.Security.Policy/i.test(message.text())) refused.push(message.text()); });
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width: 360, height: 740 });
        for (const { slug, title } of guides) {
            await page.goto(site + slug + '/');
            await expect(page.locator('h1')).toHaveText(title);
            await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), slug).toBeLessThanOrEqual(0);
            expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [slug, id, nodes[0].html])).toEqual([]);
        }
        expect(refused).toEqual([]);
    });
}

test('the converter works beside the guides, also once it is stored for offline use', async ({ page, site }) => {
    await page.goto(site);
    await expect(page.locator('#offline')).toBeVisible();
    // The offline worker answers for the converter only.
    await page.goto(site + 'medium-tables/');
    await expect(page.locator('h1')).toHaveText(/^Tables on Medium/);
    await page.getByRole('link', { name: 'Open the converter' }).click();
    await expect(page.locator('#link')).toBeVisible();
    const missing = await page.goto(site + 'nothing-here/');
    expect(missing.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('This page does not exist');
});

test('the header stays on screen, the footer too except on a phone, and the start page fits a laptop window', async ({ page, site }) => {
    /** How far the footer's lower edge is from the lower edge of the window, and from the end of the page. */
    const distance = () => page.evaluate(() => {
        const { bottom } = [...document.querySelectorAll('footer')].find(footer => footer.offsetHeight).getBoundingClientRect();
        return { window: Math.abs(Math.round(bottom - innerHeight)), end: Math.abs(Math.round(bottom + scrollY - document.documentElement.scrollHeight)) };
    });
    /** What is drawn at the very top of the window belongs to the header, so nothing scrolls over it. */
    const headerTop = () => page.evaluate(() => {
        const header = document.elementFromPoint(innerWidth / 2, 5).closest('header');
        return header && Math.abs(Math.round(header.getBoundingClientRect().top));
    });
    for (const path of ['', 'medium-formatting/']) {
        for (const [width, height] of [[1440, 900], [1288, 703], [1000, 560]]) {
            await page.setViewportSize({ width, height });
            await page.goto(site + path);
            expect((await distance()).window, `${path} at ${width}`).toBe(0);
            await page.evaluate(() => scrollTo(0, 200));
            expect((await distance()).window, `${path} at ${width}, scrolled`).toBe(0);
            expect(await headerTop(), `${path} at ${width}`).toBe(0);
        }
        await page.setViewportSize({ width: 390, height: 600 });
        await page.goto(site + path);
        const { window, end } = await distance();
        expect(end, `${path} on a phone`).toBe(0);
        expect(window).toBeGreaterThan(0);
        await page.evaluate(() => scrollTo(0, 300));
        expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
        expect(await headerTop(), `${path} on a phone`).toBe(0);
    }
    await page.setViewportSize({ width: 1288, height: 703 });
    await page.goto(site);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
});

test('the bars at the top and at the bottom are equally high on the start page, in the editor and on a guide', async ({ page, site }) => {
    const heights = (...bars) => page.evaluate(names => names.map(name => document.querySelector(name).getBoundingClientRect().height), bars);
    for (const [size, top] of [[{ width: 1288, height: 703 }, 40], [{ width: 390, height: 664 }, 44]]) {
        await page.setViewportSize(size);
        await page.goto(site);
        await expect(page.locator('#offline')).toBeVisible();
        expect(await heights('.top', '.bottom'), `start page at ${size.width}`).toEqual([top, 28]);
        await page.getByRole('button', { name: 'try an example' }).click();
        expect(await heights('.doc'), `editor at ${size.width}`).toEqual([top]);
        // On a phone the editor's lower bar holds its buttons.
        if (size.width > 860) expect(await heights('.out', '.status', '.notes')).toEqual([top, 28, 28]);
        await page.goto(site + 'medium-tables/');
        expect(await heights('header', 'footer'), `guide at ${size.width}`).toEqual([top, 28]);
    }
});

test('every page has the theme button and the link to GitHub, and the theme goes along', async ({ page, site }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    for (const size of [{ width: 1288, height: 703 }, { width: 360, height: 664 }]) {
        await page.setViewportSize(size);
        await page.goto(site);
        await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
        for (const path of ['medium-tables/', 'no-such-page', '']) {
            await page.goto(site + path);
            await expect(page.locator('html'), path).toHaveAttribute('data-theme', 'dark');
            await expect(page.getByRole('link', { name: 'Source on GitHub' }).first(), path).toBeInViewport();
        }
        await page.getByRole('button', { name: 'try an example' }).click();
        await expect(page.getByRole('link', { name: 'Source on GitHub' })).toBeInViewport();
        await page.getByRole('button', { name: 'Switch to the light theme' }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
        await page.goto(site + 'medium-tables/');
        await expect(page.getByRole('button', { name: 'Switch to the dark theme' })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
});

test('the logo, the words beside it and the icons on the right stand at the same place on every page', async ({ page, site }) => {
    /** Where the logo is, where the text after it starts, and where both icons are, from the right. */
    const place = (logo, words) => page.evaluate(selectors => {
        const [mark, name] = selectors.map(selector => document.querySelector(selector));
        const { x, y, width } = mark.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(name);
        const text = [...range.getClientRects()].at(-1);
        const icons = [...document.querySelectorAll('.mark-button')].filter(button => button.getClientRects().length).map(button => button.querySelector('svg').getBoundingClientRect());
        return [x, y, width, text.x, ...icons.flatMap(icon => [innerWidth - icon.right, icon.y, icon.width])].map(Math.round);
    }, [logo, words]);
    for (const [width, margin] of [[1288, 10], [390, 12]]) {
        await page.setViewportSize({ width, height: 703 });
        await page.goto(site);
        const home = await place('.top .logo', '.top .name');
        // The same margin on both sides.
        expect([home[0], home[7]]).toEqual([margin, margin]);
        await page.getByRole('button', { name: 'try an example' }).click();
        expect(await place('.doc .logo', '#title'), `editor at ${width}`).toEqual(home);
        for (const path of ['medium-tables/', 'no-such-page']) {
            await page.goto(site + path);
            expect(await place('.home img', '.home'), `${path} at ${width}`).toEqual(home);
        }
    }
});

test('a step stays one piece of text around its links and bold words', async ({ page, site }) => {
    await page.setViewportSize({ width: 1288, height: 703 });
    await page.goto(site + 'markdown-to-medium/');
    const step = page.locator('ol > li', { hasText: 'Press Copy for Medium.' });
    // One line of 24 pixels, with its bold words in it.
    expect(Math.round((await step.boundingBox()).height)).toBe(24);
});

test('a guide shows its pictures in the theme of the page, and no moving ones to those who asked for less motion', async ({ page, site }) => {
    const seen = () => page.locator('.shots :is(img, video)').evaluateAll(items => items.filter(item => item.offsetParent).map(item => [item.tagName, /-(light|dark)\./.exec(item.getAttribute('src'))[1]].join(' ')));
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await page.goto(site + 'markdown-to-medium/');
    expect(new Set(await seen())).toEqual(new Set(['VIDEO dark', 'IMG dark']));
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await expect.poll(async () => [...new Set(await seen())]).toEqual(['IMG light']);
    for (const image of await page.locator('.shots img.on-light').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate(item => item.naturalWidth)).toBeGreaterThan(100);
    }
});

test('a guide loads one clip, that of the theme on screen, and none for those who asked for less motion', async ({ page, site }) => {
    const loaded = new Set();
    page.on('request', request => { if (/clip-/.test(request.url())) loaded.add(request.url().split('/').pop()); });
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto(site + 'markdown-to-medium/');
    await expect(page.locator('[data-clip] img.on-dark')).toHaveJSProperty('complete', true);
    expect([...loaded]).toEqual(['clip-dark.webp']);
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'no-preference' });
    await expect(page.locator('video')).toHaveAttribute('src', '/pictures/clip-dark.mp4');
    expect([...loaded].filter(name => name.includes('light'))).toEqual([]);
    await page.getByRole('button', { name: 'Switch to the light theme' }).click();
    await expect(page.locator('video')).toHaveAttribute('src', '/pictures/clip-light.mp4');
});

test('a theme chosen in one tab shows in the others and stays when they save something', async ({ page, context, site }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(site);
    const other = await context.newPage();
    await other.emulateMedia({ colorScheme: 'light' });
    await other.goto(site + 'medium-tables/');
    await other.getByRole('button', { name: 'Switch to the dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('button', { name: 'Switch to the light theme' })).toBeVisible();
    await page.getByRole('button', { name: 'try an example' }).click();
    await page.locator('[data-out="dev"]').click();
    await other.reload();
    await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('without JavaScript a guide follows the theme of the system, its pictures too', async ({ browser, site }) => {
    for (const [colorScheme, paper] of [['light', 'rgb(255, 255, 255)'], ['dark', 'rgb(23, 26, 30)']]) {
        const context = await browser.newContext({ javaScriptEnabled: false, colorScheme });
        const page = await context.newPage();
        await page.goto(site + 'markdown-to-medium/');
        await expect(page.locator('body')).toHaveCSS('background-color', paper);
        await expect(page.locator(`[data-clip] img.on-${colorScheme}`)).toBeVisible();
        await expect(page.locator('[data-clip] img:visible')).toHaveCount(1);
        await context.close();
    }
});

test('the pages follow the text size set in the browser', async ({ playwright, browserName, site }) => {
    test.skip(browserName !== 'firefox', 'Only Firefox lets a test set it.');
    const browser = await playwright.firefox.launch({ firefoxUserPrefs: { 'font.size.variable.x-western': 24, 'font.size.monospace.x-western': 24 } });
    try {
        for (const size of [{ width: 320, height: 664 }, { width: 390, height: 664 }, { width: 1288, height: 703 }]) {
            const page = await browser.newPage({ viewport: size });
            // The system font of Linux is wider than that of a Mac. Verdana is about as wide.
            const open = async path => { await page.goto(site + path); await page.evaluate(() => document.documentElement.style.setProperty('--sans', 'Verdana, system-ui')); };
            const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
            await open('medium-tables/');
            await expect(page.locator('body')).toHaveCSS('font-size', '22.5px');
            expect(await tooWide(), `guide at ${size.width}`).toBeLessThanOrEqual(0);
            await open('');
            expect(await tooWide(), `start page at ${size.width}`).toBeLessThanOrEqual(0);
            await page.getByRole('button', { name: 'try an example' }).click();
            await expect(page.getByRole('button', { name: 'Copy for Medium' })).toBeInViewport({ ratio: 1 });
            expect(await tooWide(), `editor at ${size.width}`).toBeLessThanOrEqual(0);
            // The to-do list opens above the lower bar, not over its buttons.
            await page.getByRole('button', { name: /by hand/ }).filter({ visible: true }).first().click();
            const [panel, bar] = await page.evaluate(() => ['#panel', '.out'].map(name => document.querySelector(name).getBoundingClientRect().toJSON()));
            if (size.width < 860) expect(panel.bottom, `to-do list at ${size.width}`).toBeLessThanOrEqual(bar.top);
            expect(panel.top, `to-do list at ${size.width}`).toBeGreaterThanOrEqual(0);
            await page.screenshot({ path: test.info().outputPath(`large-text-${size.width}.png`) });
            await page.close();
        }
    } finally { await browser.close(); }
});
