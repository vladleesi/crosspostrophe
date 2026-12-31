import { expect, file, fixture, pick, PNG, source, test, text } from './helpers.mjs';

// Runs on an iPhone's screen with its touch and its browser engine. See playwright.config.mjs.

const fitsScreen = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('opens an article, shows both sides and takes it out with a thumb', async ({ page, app }) => {
    await page.goto(app);
    const corner = await page.getByRole('link', { name: 'Source on GitHub' }).boundingBox();
    expect(page.viewportSize().width - corner.x - corner.width).toBeLessThanOrEqual(16);
    await page.setInputFiles('#file', fixture('hard.md'));
    await expect(page.locator('#story h1')).toBeVisible();
    await expect(page.locator('#editor')).toBeHidden();
    await page.locator('.views').getByRole('button', { name: 'Article' }).tap();
    await expect(page.locator('#editor')).toBeVisible();
    await expect(page.locator('#story')).toBeHidden();
    await page.locator('.views').getByRole('button', { name: 'Result' }).tap();
    for (const name of ['DEV', 'Markdown', 'HTML', 'Medium']) {
        await page.locator('.tabs').getByRole('button', { name }).tap();
        await expect(page.locator('.tabs').getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
        expect(await fitsScreen(page), name).toBeLessThanOrEqual(0);
    }
    await page.locator('#first').tap();
    await expect(page.locator('#toast')).toContainText('Story copied');
});

test('shows the to-do list and closes it with a tap beside it', async ({ page, app }) => {
    await page.goto(app);
    // Wide letters, as on Linux, make the lower bar taller.
    await page.evaluate(() => document.documentElement.style.setProperty('--sans', 'Verdana, system-ui'));
    await page.setInputFiles('#file', fixture('hard.md'));
    await page.locator('.todo:visible').tap();
    const panel = page.locator('#panel');
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    const screen = page.viewportSize();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
    await page.locator('#story h1').tap();
    await expect(panel).toBeHidden();
});

test('typing does not make an iPhone zoom in, and the result follows', async ({ page, app }) => {
    await page.goto(app);
    // Safari on an iPhone zooms into any field whose text is smaller than 16 pixels, and stays there.
    const size = selector => page.locator(selector).evaluate(field => parseFloat(getComputedStyle(field).fontSize));
    expect(await size('#link')).toBeGreaterThanOrEqual(16);
    await page.getByRole('button', { name: 'write in the editor' }).tap();
    expect(await size('#editor')).toBeGreaterThanOrEqual(16);
    await page.keyboard.type('Written on a phone');
    expect(await source(page)).toContain('title: Written on a phone');
    await page.locator('.views').getByRole('button', { name: 'Result' }).tap();
    await expect(page.locator('#story h1')).toHaveText('Written on a phone');
});

test('formats a selection without losing it to the tap', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('a.md', 'one two\n'));
    await page.locator('.views').getByRole('button', { name: 'Article' }).tap();
    await page.locator('#editor').evaluate(field => { field.focus(); field.setSelectionRange(4, 7); });
    await page.getByRole('toolbar').getByRole('button', { name: 'Bold' }).tap();
    expect(await source(page)).toBe('one **two**\n');
    await expect(page.locator('#editor')).toBeFocused();
});

test('adds a photo from the library to its marker', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('a.md', '# A\n\n![Photo](photo.png)\n'));
    await pick(page, 'Medium');
    const waiting = page.waitForEvent('filechooser');
    await page.locator('#story').getByRole('button', { name: 'Choose file for image 1' }).tap();
    await (await waiting).setFiles({ name: 'IMG_0001.HEIC.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.locator('#story').getByRole('button', { name: /image 1/ })).not.toHaveText('Choose file');
});

test('every button is large enough for a fingertip', async ({ page, app }) => {
    const small = () => page.evaluate(() => [...document.querySelectorAll('button, a.btn, a.mark-button')].filter(item => item.offsetParent && item.id !== 'file')
        .map(item => [item.getAttribute('aria-label') || item.textContent.trim(), item.offsetWidth, item.offsetHeight]).filter(([, width, height]) => width < 40 || height < 44));
    await page.goto(app);
    expect(await small()).toEqual([]);
    await page.setInputFiles('#file', fixture('hard.md'));
    expect(await small()).toEqual([]);
    // The logo stands in the middle of its button, level with the title.
    const middle = selector => page.locator(selector).evaluate(item => { const box = item.getBoundingClientRect(); return box.top + box.height / 2; });
    expect(Math.abs(await middle('#home svg') - await middle('#title'))).toBeLessThanOrEqual(1.5);
    await page.locator('.views').getByRole('button', { name: 'Article' }).tap();
    expect(await small()).toEqual([]);
});

test('fits when the phone is turned', async ({ page, app }) => {
    await page.goto(app);
    const { width, height } = page.viewportSize();
    await page.setViewportSize({ width: height, height: width });
    expect(await fitsScreen(page)).toBeLessThanOrEqual(0);
    await page.setInputFiles('#file', fixture('hard.md'));
    expect(await fitsScreen(page)).toBeLessThanOrEqual(0);
    // The page itself never scrolls here, only its two sides do, so no bar can end up off the screen.
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width, height });
    await pick(page, 'DEV');
    expect(await text(page)).toContain('title: "Hard: cases & more"');
    expect(await fitsScreen(page)).toBeLessThanOrEqual(0);
});
