import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { choose, dist, expect, fixture, markdown, PNG, story, test } from './helpers.mjs';

const POST = { name: 'post.md', mimeType: 'text/markdown', buffer: Buffer.from('# Post\n\nText with `code`.\n\n![One](one.webp)') };

test('works after its server is gone', async ({ page, server }) => {
    await page.goto(server.url);
    await expect(page.locator('#offline')).toBeVisible();
    await server.stop();
    await page.reload();
    await page.setInputFiles('#file', fixture('hard.md'));
    await expect(page.locator('#title')).toHaveText('Hard: cases & more');
    await page.locator('#another').click();
    await page.locator('#link').fill('https://example.com/a');
    await page.locator('#convert').click();
    await expect(page.locator('#status')).toContainText('could not be read');
    // What a browser reports without any network.
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: false }));
    await page.locator('#convert').click();
    await expect(page.locator('#status')).toContainText('offline');
});

test('works as a plain file without any server', async ({ page }) => {
    await page.goto(pathToFileURL(dist + 'index.html').href);
    await page.setInputFiles('#file', fixture('theme.html'));
    await expect(page.locator('#title')).toHaveText('Tea at altitude');
});

test('reading a file sends nothing anywhere', async ({ page, app }) => {
    const sent = [];
    await page.goto(app);
    await expect(page.locator('#offline')).toBeVisible();
    page.on('request', request => { if (!/^(?:blob|data):/.test(request.url())) sent.push(request.url()); });
    await page.setInputFiles('#file', POST);
    await choose(page, 'dev');
    expect(sent).toEqual([]);
});

test('reads links directly, through its server, and from the address bar', async ({ page, app, blog }) => {
    const throughServer = [];
    page.on('request', request => { if (request.url().startsWith(app + 'read?')) throughServer.push(request.url()); });
    await page.goto(app);
    await page.locator('#link').fill(blog + '/open/theme.html');
    await page.locator('#link').press('Enter');
    await expect(page.locator('#title')).toHaveText('Tea at altitude');
    expect(throughServer).toHaveLength(0);
    expect(page.url()).toBe(app + '#' + blog + '/open/theme.html');
    await page.reload();
    await expect(page.locator('#title')).toHaveText('Tea at altitude');

    await page.locator('#another').click();
    await page.locator('#link').fill(blog + '/closed/hard.md');
    await page.locator('#convert').click();
    await expect(page.locator('#title')).toHaveText('Hard: cases & more');
    expect(throughServer).toHaveLength(1);

    await page.locator('#another').click();
    await page.locator('#link').fill(blog + '/open/nothing.md');
    await page.locator('#convert').click();
    await expect(page.locator('#status')).toContainText('status 404');
    await page.locator('#link').fill('not a link');
    await page.locator('#convert').click();
    await expect(page.locator('#status')).toContainText('full link');
});

test('copies rich text for Medium and Markdown for DEV', async ({ page, app, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const clipboard = type => page.evaluate(async wanted => (await (await navigator.clipboard.read())[0].getType(wanted)).text(), type);
    await page.goto(app);
    await page.setInputFiles('#file', fixture('hard.md'));
    await page.getByRole('button', { name: 'Copy for Medium' }).click();
    await expect(page.locator('#toast')).toContainText('Story copied');
    const html = await clipboard('text/html');
    expect(html).toContain('data-code-block-lang="kotlin"');
    expect(html).toContain('<h4>What a converter usually gets wrong</h4>');
    // Windows stores its own line ends in the clipboard.
    expect((await clipboard('text/plain')).replace(/\r/g, '')).toContain('val x = "{{ y }}"\n \nval z = 1');
    await choose(page, 'dev');
    await page.getByRole('button', { name: 'Copy for DEV' }).click();
    await expect(page.locator('#toast')).toContainText('Post copied');
    expect((await clipboard('text/plain')).replace(/\r/g, '')).toBe(await markdown(page));

    // A page served without https has no clipboard API.
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
    await page.getByRole('button', { name: 'Copy title' }).click();
    await expect(page.locator('#toast')).toContainText('Title copied');
    await page.evaluate(() => { delete navigator.clipboard; });
    expect(await clipboard('text/plain')).toBe('Hard: cases & more');
});

test('takes images from files by name, one by one or with the article', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', POST);
    await expect(page.locator('.image .missing').first()).toBeVisible();
    await page.locator('[data-images="medium"] .use-file input').setInputFiles({ name: 'other.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.locator('[data-images="medium"] .image img')).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save PNG, image 1' }).click();
    expect((await download).suggestedFilename()).toBe('one.png');

    await page.locator('#another').click();
    await page.setInputFiles('#file', [{ name: 'one.png', mimeType: 'image/png', buffer: PNG }, POST]);
    await expect(page.locator('[data-images="medium"] .image img')).toBeVisible();
});

test('takes a dropped file and pasted text', async ({ page, app }) => {
    await page.goto(app);
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.items.add(new File(['# Dropped\n\nText.'], 'a.md'));
        document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: data }));
        document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    });
    await expect(page.locator('#title')).toHaveText('Dropped');
    await expect(page.locator('#veil')).toBeHidden();
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.setData('text/plain', '# Pasted\n\nText.');
        // Firefox leaves the data out when it is given to the constructor.
        const paste = new ClipboardEvent('paste', { bubbles: true });
        Object.defineProperty(paste, 'clipboardData', { value: data });
        document.body.dispatchEvent(paste);
    });
    await expect(page.locator('#title')).toHaveText('Pasted');
    expect(await story(page)).toBe('<h1>Pasted</h1>\n<p>Text.</p>');
});

for (const colorScheme of ['light', 'dark']) {
    test(`has no accessibility violations in the ${colorScheme} theme and fits a phone`, async ({ page, app }) => {
        await page.emulateMedia({ colorScheme });
        await page.setViewportSize({ width: 320, height: 700 });
        await page.goto(app);
        const check = async () => {
            expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes.map(node => node.html.slice(0, 120))])).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        };
        await check();
        await page.setInputFiles('#file', fixture('hard.md'));
        await check();
        await choose(page, 'dev');
        await check();
    });
}
