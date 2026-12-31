import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { createPages } from '../src/mcp/page.js';
import { createApp } from '../src/server/server.mjs';
import { dist, expect, file, fixture, option, paste, pick, PNG, source, story, test, text } from './helpers.mjs';

const POST = file('post.md', '# Post\n\nText with `code`.\n\n![One](one.webp)');
const image = (name, type = 'image/png') => ({ name, mimeType: type, buffer: PNG });

test('works after its server is gone', async ({ page, server }) => {
    await page.goto(server.url);
    await expect(page.locator('#offline')).toBeVisible();
    await server.stop();
    await page.reload();
    await page.setInputFiles('#file', fixture('hard.md'));
    await expect(page.locator('#title')).toHaveText('Hard: cases & more');
    await page.locator('#another').click();
    await page.locator('#link').fill('https://example.com/a');
    await page.locator('#open').click();
    await expect(page.locator('#card')).toContainText('could not be read');
    // What a browser reports without any network.
    await page.evaluate(() => Object.defineProperty(navigator, 'onLine', { value: false }));
    await page.locator('#open').click();
    await expect(page.locator('#card')).toContainText('You’re offline');
});

test('starts its offline worker only when somebody stays', async ({ page }) => {
    const asked = [];
    const host = await createApp({ directory: dist });
    host.on('request', request => asked.push(request.url));
    await new Promise(resolve => host.listen(0, '127.0.0.1', resolve));
    const address = `http://localhost:${host.address().port}/`;
    try {
        // Safari never finishes a worker whose page is left while it starts, so these visits must not start one.
        for (let visit = 0; visit < 3; visit++) {
            await page.goto(address);
            await page.goto('about:blank');
        }
        expect(asked).toContain('/');
        expect(asked).not.toContain('/sw.js');
        await page.goto(address);
        await expect(page.locator('#offline')).toBeVisible();
        expect(asked).toContain('/sw.js');
    } finally {
        host.closeAllConnections();
        await new Promise(resolve => host.close(resolve));
    }
});

test('works as a plain file without any server', async ({ page }) => {
    await page.goto(pathToFileURL(dist + 'index.html').href);
    await page.setInputFiles('#file', fixture('theme.html'));
    await expect(page.locator('#title')).toHaveText('Tea at altitude');
});

test('works from a plain static host, at the top of a domain and in a folder', async ({ page }) => {
    const types = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
    // What GitHub Pages and similar hosts do: files only, and no /read.
    const host = createServer(async (request, response) => {
        const name = new URL(request.url, 'http://localhost').pathname.replace(/^\/tools\/post\//, '/').slice(1) || 'index.html';
        const data = await readFile(dist + name).catch(() => null);
        if (data) response.writeHead(200, { 'content-type': types[name.split('.').pop()] }).end(data);
        else response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>Not here</h1><p>No such page.</p>');
    });
    await new Promise(resolve => host.listen(0, '127.0.0.1', resolve));
    const address = `http://localhost:${host.address().port}/`;
    try {
        // The folder comes first: the offline worker of the top address would take the folder's page over too.
        for (const path of ['tools/post/', '']) {
            await page.goto(address + path);
            await expect(page.locator('#offline')).toBeVisible();
            expect(await page.evaluate(async () => (await (await fetch(document.querySelector('link[rel="manifest"]').href)).json()).name)).toBe('crosspostrophe');
            // The host answers /read with a page of its own. That is no article.
            await page.locator('#link').fill('https://closed.example/post');
            await page.locator('#open').click();
            await expect(page.locator('#card')).toContainText('didn’t let this page read the article');
            await page.setInputFiles('#file', POST);
            await expect(page.locator('#title')).toHaveText('Post');
        }
    } finally {
        host.closeAllConnections();
        await new Promise(resolve => host.close(resolve));
    }
});

test('reading a file sends nothing anywhere', async ({ page, app }) => {
    const sent = [];
    await page.goto(app);
    await expect(page.locator('#offline')).toBeVisible();
    page.on('request', request => { if (!/^(?:blob|data):/.test(request.url())) sent.push(request.url()); });
    await page.setInputFiles('#file', POST);
    for (const name of ['DEV', 'Markdown', 'HTML']) await pick(page, name);
    await expect(page.locator('#text')).toContainText('<h1>');
    expect(sent).toEqual([]);
});

test.describe('links', () => {
    // Once the offline worker controls a page, WebKit sends its requests past the answers these tests prepare.
    test.use({ serviceWorkers: 'block' });

    test('are read directly, through the server, and from the address bar', async ({ page, app, blog }) => {
        const throughServer = [];
        page.on('request', request => { if (request.url().startsWith(app + 'read?')) throughServer.push(request.url()); });
        await page.goto(app);
        await page.locator('#link').fill(blog + '/open/theme.html');
        await expect(page.locator('#about-link')).toContainText('Web page');
        await page.locator('#link').press('Enter');
        await expect(page.locator('#title')).toHaveText('Tea at altitude');
        expect(throughServer).toHaveLength(0);
        expect(page.url()).toBe(app + '#' + blog + '/open/theme.html');
        await page.reload();
        await expect(page.locator('#title')).toHaveText('Tea at altitude');

        await page.locator('#another').click();
        await page.locator('#link').fill(blog + '/closed/hard.md');
        await page.locator('#open').click();
        await expect(page.locator('#title')).toHaveText('Hard: cases & more');
        expect(throughServer).toHaveLength(1);

        await page.locator('#another').click();
        await page.locator('#link').fill(blog + '/open/nothing.md');
        await page.locator('#open').click();
        await expect(page.locator('#card')).toContainText('status 404');
        await expect(page.locator('#link')).toHaveValue(blog + '/open/nothing.md');
        await page.locator('#link').fill('not a link');
        await page.locator('#open').click();
        await expect(page.locator('#card')).toContainText('full link');
    });

    test('to a DEV post bring the Markdown its author wrote', async ({ page, app }) => {
        const post = { title: 'Tea: hot', description: 'Water boils…', canonical_url: 'https://example.com/tea', tags: ['food', 'physics'], cover_image: 'https://media2.dev.to/cut.png',
            body_markdown: '---\ntitle: old\ndescription: Why it boils.\ncover_image: https://example.com/cover.png\n---\n\nOne line\nand the next.\n\n{% embed https://youtu.be/abc_def_1 %}\n\n{% raw %}\n```js\na\nb `{{ c }}`\n```\n{% endraw %}\n' };
        await page.route('https://dev.to/api/articles/someone/tea-1a2b', route => route.fulfill({ json: post, headers: { 'access-control-allow-origin': '*' } }));
        await page.goto(app);
        await page.locator('#link').fill('dev.to/someone/tea-1a2b');
        await expect(page.locator('#about-link')).toContainText('DEV post');
        await page.locator('#open').click();
        await expect(page.locator('#from')).toHaveText('Read from DEV');
        expect(await source(page)).toBe('---\ntitle: "Tea: hot"\ndescription: Why it boils.\ntags: [food, physics]\ncanonical_url: https://example.com/tea\ncover: https://example.com/cover.png\n---\n\n'
            + 'One line  \nand the next.\n\n{% embed https://youtu.be/abc_def_1 %}\n\n{% raw %}\n```js\na\nb `{{ c }}`\n```\n{% endraw %}\n');
        await pick(page, 'DEV');
        expect(await text(page)).toContain('One line\nand the next.\n\n{% embed https://youtu.be/abc_def_1 %}\n\n{% raw %}\n```js\na\nb `{{ c }}`\n```\n{% endraw %}');
        await pick(page, 'Medium');
        expect(await story(page)).toContain('<p>One line<br>and the next.</p>\n<p><a href="https://youtu.be/abc_def_1">https://youtu.be/abc_def_1</a></p>');
    });

    test('to a Medium story go through its feed, or offer other ways', async ({ page, app }) => {
        const feed = `<?xml version="1.0"?><rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><item><title><![CDATA[Tea & altitude]]></title><guid>https://medium.com/p/0123456789ab</guid><category><![CDATA[food]]></category>
<content:encoded><![CDATA[<h4>Why water boils early</h4><figure><img alt="" src="https://cdn-images-1.medium.com/max/1024/1*cover-id.png" /></figure><p>Text.</p><h3>Part</h3><pre>a<br>b</pre><img src="https://medium.com/_/stat?event=x" width="1" height="1" alt="">]]></content:encoded></item></channel></rss>`;
        await page.route(app + 'read?*', route => route.fulfill({ body: feed, headers: { 'x-crosspostrophe': 'ok', 'x-read-type': 'text/xml' } }));
        await page.goto(app);
        await page.locator('#link').fill('https://medium.com/@someone/tea-0123456789ab');
        await page.locator('#open').click();
        await expect(page.locator('#title')).toHaveText('Tea & altitude');
        expect(await source(page)).toBe('---\ntitle: Tea & altitude\nsubtitle: Why water boils early\ntags: [food]\ncanonical_url: https://medium.com/@someone/tea-0123456789ab\ncover: https://miro.medium.com/v2/1*cover-id.png\n---\n\nText.\n\n## Part\n\n```\na\nb\n```\n');
        await page.locator('.notes .todo').click();
        await expect(page.locator('#panel')).toContainText('A code block has no language');
        await page.locator('#another').click();
        await page.locator('#link').fill('https://medium.com/@someone/older-ffffffffffff');
        await page.locator('#open').click();
        await expect(page.locator('#card')).toContainText('only the latest stories');
        for (const way of ['Paste it', 'Use your Medium export', 'Run it on your computer']) await expect(page.locator('#card')).toContainText(way);
    });

    test('can be cancelled', async ({ page, app }) => {
        await page.route('https://slow.example/post', () => { /* Never answered. */ });
        await page.goto(app);
        await page.locator('#link').fill('https://slow.example/post');
        await page.locator('#open').click();
        await page.getByRole('button', { name: 'Cancel' }).click();
        await expect(page.locator('#open')).toHaveText('Open');
        await expect(page.locator('#link')).toHaveValue('https://slow.example/post');
        await expect(page.locator('#card')).toBeHidden();
    });
});

test('copies rich text for Medium, Markdown for DEV, and an image', async ({ page, app, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const clipboard = type => page.evaluate(async wanted => (await (await navigator.clipboard.read())[0].getType(wanted)).text(), type);
    await page.goto(app);
    await page.setInputFiles('#file', [POST, image('one.webp', 'image/webp')]);
    await page.getByRole('button', { name: 'Copy for Medium' }).click();
    await expect(page.locator('#toast')).toContainText('Story copied');
    expect(await clipboard('text/html')).toContain('Text with <code>code</code>');
    await page.locator('#story').getByRole('button', { name: 'Copy image 1' }).click();
    await expect(page.locator('#toast')).toContainText('Image 1 copied');
    expect((await clipboard('image/png')).slice(1, 4)).toBe('PNG');
    await pick(page, 'DEV');
    await page.getByRole('button', { name: 'Copy for DEV' }).click();
    await expect(page.locator('#toast')).toContainText('Post copied');
    // Windows stores its own line ends in the clipboard.
    expect((await clipboard('text/plain')).replace(/\r/g, '').trimEnd()).toBe(await text(page));

    // A page served without https has no clipboard API.
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
    await pick(page, 'Markdown');
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await expect(page.locator('#toast')).toContainText('Markdown copied');
    await page.evaluate(() => { delete navigator.clipboard; });
    expect((await clipboard('text/plain')).replace(/\r/g, '')).toBe(POST.buffer.toString());
});

test('saves the Markdown with its images, and the HTML', async ({ page, app, blog }) => {
    const saved = async action => { const waiting = page.waitForEvent('download'); await action(); const download = await waiting; return { name: download.suggestedFilename(), data: await readFile(await download.path()) }; };
    await page.goto(app);
    await page.setInputFiles('#file', [file('My post.md', `---\ntitle: Saved\n---\n\n![One](one.png) and ![Far](${blog}/open/far.png)\n\n![Gone](gone.webp)\n`), image('one.png')]);
    await pick(page, 'Markdown');
    await expect(page.locator('#note')).toHaveText('Zip: the .md file and 2 images');
    // The message goes away after some seconds, which a slow computer may need for the file.
    const [zip] = await Promise.all([
        saved(() => page.locator('#first').click()),
        expect(page.locator('#toast')).toContainText('1 could not be read and stays a link', { timeout: 15_000 }),
    ]);
    expect(zip.name).toBe('my-post.zip');
    const content = zip.data.toString('latin1');
    for (const name of ['my-post.md', 'images/one.png', 'images/far.png']) expect(content).toContain(name);
    expect(content).toContain('![One](images/one.png) and ![Far](images/far.png)\n\n![Gone](gone.webp)');
    await option(page, 'Images');
    await option(page, 'Images');
    await option(page, 'Front matter');
    const plain = await saved(() => page.locator('#first').click());
    expect(plain.name).toBe('my-post.md');
    expect(plain.data.toString()).toMatch(/^# Saved\n\n!\[One\]\(one\.png\)/);
    await pick(page, 'HTML');
    const html = await saved(() => page.getByRole('button', { name: 'Download .html' }).click());
    expect(html.name).toBe('my-post.html');
    expect(html.data.toString()).toContain('<h1>Saved</h1>');
});

test.describe('a press', () => {
    test.use({ serviceWorkers: 'block' });

    for (const [name, target, happened] of [
        ['a button above the result', '#first', page => expect(page.locator('#toast')).toContainText('opied')],
        ['a tab', '[data-out="dev"]', page => expect(page.locator('[data-out="dev"]')).toHaveAttribute('aria-pressed', 'true')],
        ['a button inside the result', '#story .marker button', page => expect(page.locator('#toast')).toContainText(/copied|could not be read/)],
    ]) {
        test(`on ${name} counts, even when an image fails while it is held`, async ({ page, app }) => {
            // WebKit asks for the picture twice, once to check it and once to show it.
            const held = [];
            const asked = new Promise(resolve => page.route('https://slow.example/late.png', route => { held.push(route); resolve(); }));
            await page.goto(app);
            await page.setInputFiles('#file', [file('late.md', '# Late\n\n![Own](own.svg)\n\n![Late](https://slow.example/late.png)\n'), { name: 'own.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>') }]);
            await asked;
            const box = await page.locator(target).first().boundingBox();
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
            await page.mouse.down();
            await page.waitForTimeout(150);
            await Promise.all(held.map(route => route.abort()));
            await page.waitForTimeout(250);
            await page.mouse.up();
            await happened(page);
            await pick(page, 'Medium');
            await expect(page.locator('#story .missing')).toHaveText('late.png, no file yet');
        });
    }
});

test('copies what was typed a moment ago', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('a.md', `# Typed\n\n${'A paragraph of text. '.repeat(2000)}\n\nEnd`));
    const copied = await page.evaluate(() => {
        let html;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: items => { html = items[0].getType('text/html').then(blob => blob.text()); return Promise.resolve(); } } });
        const field = document.getElementById('editor');
        field.value += ' of it';
        field.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('first').click();
        return html;
    });
    expect(copied).toContain('<p>End of it</p>');
});

test('says so when the browser blocks copying, and keeps the changes', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', POST);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('no')), write: () => Promise.reject(new Error('no')) } });
        document.execCommand = () => false;
    });
    for (const [name, label] of [['Medium', 'Copy for Medium'], ['DEV', 'Copy for DEV'], ['HTML', 'Copy HTML']]) {
        await pick(page, name);
        await page.getByRole('button', { name: label }).click();
        await expect(page.locator('#toast')).toContainText('The browser blocked copying');
        await page.evaluate(() => { document.getElementById('toast').textContent = ''; });
    }
});

test('works when the browser stores nothing', async ({ page, app }) => {
    await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } }); });
    await page.goto(app);
    await page.setInputFiles('#file', POST);
    await expect(page.locator('#title')).toHaveText('Post');
    await expect(page.locator('.status [data-saved]')).toHaveText('Too long to save here');
    await pick(page, 'DEV');
    await expect(page.locator('#text')).toContainText('title: "Post"');
});

test('takes images later: chosen, dropped, inserted, or for a marker', async ({ page, app }) => {
    const choose = async (action, picture) => { const waiting = page.waitForEvent('filechooser'); await action(); await (await waiting).setFiles(picture); };
    await page.goto(app);
    await page.setInputFiles('#file', file('post.md', '# Post\n\n![One](one.webp)\n\n![Two](two.png)\n'));
    await pick(page, 'Markdown');
    await expect(page.locator('#story .missing')).toHaveCount(2);
    await page.setInputFiles('#file', image('one.png'));
    await expect(page.locator('#story .missing')).toHaveCount(1);
    await page.setInputFiles('#file', image('stranger.png'));
    await expect(page.locator('#toast')).toContainText('stranger.png is not used in this article');
    await pick(page, 'Medium');
    await choose(() => page.locator('#story').getByRole('button', { name: 'Choose file for image 2' }).click(), image('two.png'));
    await pick(page, 'Markdown');
    await expect(page.locator('#story .missing')).toHaveCount(0);
    await page.locator('#editor').evaluate(field => { field.focus(); field.setSelectionRange(field.value.length, field.value.length); });
    await choose(() => page.getByRole('toolbar').getByRole('button', { name: 'Image' }).click(), image('my new (photo).png'));
    expect(await source(page)).toMatch(/!\[my new photo ?\]\(my-new-photo-\.png\)$/);
    await expect(page.locator('#story img')).toHaveCount(3);
});

test('hides the drop sign when a file is dragged away', async ({ page, app }) => {
    await page.goto(app);
    const drag = types => page.evaluate(names => {
        const data = new DataTransfer();
        data.items.add(new File(['x'], 'a.md'));
        for (const name of names) document.body.dispatchEvent(new DragEvent(name, { bubbles: true, dataTransfer: data }));
    }, types);
    await drag(['dragenter', 'dragenter', 'dragleave']);
    await expect(page.locator('#veil')).toBeVisible();
    await drag(['dragleave']);
    await expect(page.locator('#veil')).toBeHidden();
});

test('saves the old draft before another article takes its place, and can forget one', async ({ page, app }) => {
    await page.goto(app);
    await page.getByRole('button', { name: 'write in the editor' }).click();
    await page.keyboard.type('Old one');
    await expect(page.locator('#title')).toHaveText('Old one');
    await page.setInputFiles('#file', POST);
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download it and go on' }).click();
    const saved = await waiting;
    expect(saved.suggestedFilename()).toBe('old-one.md');
    expect(await readFile(await saved.path(), 'utf8')).toContain('title: Old one');
    await expect(page.locator('#title')).toHaveText('Post');
    await page.locator('#home').click();
    await page.getByRole('button', { name: 'Forget it' }).click();
    await page.reload();
    await expect(page.locator('#card')).toBeHidden();
});

test('follows the system’s theme until the reader chooses one', async ({ page, app }) => {
    const theme = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor, document.querySelector('meta[name="theme-color"]').content]);
    const light = ['light', 'rgb(255, 255, 255)', '#ffffff'];
    const dark = ['dark', 'rgb(23, 26, 30)', '#171a1e'];
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(app);
    expect(await theme()).toEqual(light);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(theme).toEqual(dark);
    await page.getByRole('button', { name: 'Switch to the light theme' }).click();
    expect(await theme()).toEqual(light);
    await page.reload();
    expect(await theme()).toEqual(light);
    await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
    expect(await theme()).toEqual(dark);
    // That was the system's own theme, so the page follows it again.
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(theme).toEqual(light);
    await expect(page.getByRole('button', { name: 'Switch to the dark theme' })).toBeVisible();
});

test('no bar runs into its neighbor, whatever the width', async ({ page, app, blog }) => {
    await page.goto(app);
    await page.locator('#link').fill(blog + '/open/theme.html');
    await page.locator('#link').press('Enter');
    await expect(page.locator('#from')).toHaveText('Read from the page');
    // The system font of Linux is wider than that of a Mac. Verdana is about as wide.
    await page.evaluate(() => document.documentElement.style.setProperty('--sans', 'Verdana, system-ui'));
    for (const name of ['Medium', 'DEV', 'Markdown', 'HTML']) {
        await pick(page, name);
        for (const width of [861, 940, 1024, 1101, 1241, 1280, 1366, 1440, 1680, 2200]) {
            await page.setViewportSize({ width, height: 800 });
            const clashes = await page.evaluate(() => ['.doc', '.out', '.status', '.notes'].flatMap(selector => {
                const bar = document.querySelector(selector);
                const box = bar.getBoundingClientRect();
                const parts = [...bar.querySelectorAll('button, a, h1, span:not(.cap):not(.bar):not(#counts *):not(button span):not(a span)')].filter(part => part.id !== 'options' && part.getClientRects().length && part.textContent.trim());
                const boxes = parts.map(part => ({ name: part.textContent.trim().slice(0, 24), rect: part.getBoundingClientRect() })).filter(({ rect }) => rect.width > 1);
                const outside = boxes.filter(({ rect }) => rect.left < box.left - 1 || rect.right > box.right + 1 || rect.bottom > box.bottom + 1).map(({ name }) => `${name} leaves ${selector}`);
                const over = boxes.flatMap((a, index) => boxes.slice(index + 1).filter(b => a.rect.left < b.rect.right - 1 && b.rect.left < a.rect.right - 1 && a.rect.top < b.rect.bottom - 1 && b.rect.top < a.rect.bottom - 1).map(b => `${a.name} over ${b.name}`));
                return [...outside, ...over];
            }));
            expect(clashes, `${name} at ${width}px`).toEqual([]);
            // From a usual laptop on, each bar keeps to one line.
            if (width >= 1241) expect(await page.evaluate(() => [document.querySelector('.out').offsetHeight, document.querySelector('.notes').offsetHeight]), `${name} at ${width}px`).toEqual([40, 28]);
        }
    }
});

test('shows dropped files that fit no image before it opens the article', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', [POST, image('one.png'), image('diagram.png')]);
    await expect(page.locator('#card')).toContainText('1 image did not match');
    await expect(page.locator('#card li').nth(1)).toHaveText('one.pngimage 1');
    await expect(page.locator('#card li').nth(2)).toHaveText('diagram.pngno match');
    await page.locator('#card').getByRole('button', { name: 'Open' }).click();
    await expect(page.locator('#story').getByRole('button', { name: /image 1/ })).toBeVisible();
});

test('the Open button has the same room above, below and beside it', async ({ page, app }) => {
    for (const [width, expected] of [[1288, 4], [390, 5]]) {
        await page.setViewportSize({ width, height: 664 });
        await page.goto(app);
        const room = await page.evaluate(() => {
            const [field, open] = ['.link-field', '#open'].map(name => document.querySelector(name).getBoundingClientRect());
            return [open.top - field.top, field.bottom - open.bottom, field.right - open.right].map(Math.round);
        });
        // One of these pixels is the border.
        expect(room, `at ${width}`).toEqual([expected, expected, expected]);
    }
});

test('a click into pasted text puts the cursor there', async ({ page, app, isMobile }) => {
    await page.goto(app);
    const lines = Array.from({ length: 40 }, (_, index) => `Line ${index}`);
    await paste(page, { 'text/plain': lines.join('\n') });
    if (isMobile) await page.locator('[data-view="article"]').first().click();
    const editor = page.locator('#editor');
    const [area, copy] = [await page.locator('#article-scroll').boundingBox(), page.locator('#copy > div')];
    for (const index of [0, 3, 9]) {
        const row = await copy.nth(index).boundingBox();
        // Right of the words, so the cursor lands at the end of the line.
        await page.mouse.click(area.x + area.width - 60, row.y + row.height / 2);
        await expect(editor).toBeFocused();
        await page.keyboard.type('!');
        lines[index] += '!';
        await expect(editor).toHaveValue(lines.join('\n'));
    }
});

test('a page pasted into the empty editor leaves the cursor in the editor', async ({ page, app }) => {
    await page.goto(app);
    await page.getByRole('button', { name: 'write in the editor' }).click();
    await paste(page, { 'text/plain': 'Copied\nText', 'text/html': '<h2>Copied</h2><p>Text</p>' }, '#editor');
    await expect(page.locator('#title')).toHaveText('Copied');
    await expect(page.locator('#editor')).toBeFocused();
    await page.keyboard.type('A');
    await expect(page.locator('#editor')).toHaveValue(/^A/);
});

test('takes a dropped file, and pasted text of every kind', async ({ page, app, blog }) => {
    await page.goto(app);
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.items.add(new File(['# Dropped\n\nText.'], 'a.md'));
        document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: data }));
        document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    });
    await expect(page.locator('#title')).toHaveText('Dropped');
    await expect(page.locator('#veil')).toBeHidden();
    await page.locator('#another').click();
    await paste(page, { 'text/plain': '# Markdown\n\nText.', 'text/html': '<div><span># Markdown</span></div>' });
    await expect(page.locator('#title')).toHaveText('Markdown');
    await page.locator('#another').click();
    await paste(page, { 'text/plain': 'Copied\nA table', 'text/html': '<meta charset="utf-8"><h2>Copied</h2><p>A <b>table</b></p><table><tr><th>a</th></tr><tr><td>1</td></tr></table>' });
    await expect(page.locator('#title')).toHaveText('Copied');
    expect(await source(page)).toBe('---\ntitle: Copied\n---\n\nA **table**\n\n| a |\n| --- |\n| 1 |\n');
    await page.locator('#another').click();
    await paste(page, { 'text/plain': ` ${blog}/open/hard.md\n` });
    await expect(page.locator('#title')).toHaveText('Hard: cases & more');
});

test('keeps a draft and asks before another article replaces its changes', async ({ page, app }) => {
    await page.goto(app);
    await page.getByRole('button', { name: 'write in the editor' }).click();
    await page.keyboard.type('My draft');
    await expect(page.locator('#title')).toHaveText('My draft');
    await expect(page.locator('.status [data-saved]')).toHaveText('Saved in this browser');
    await page.reload();
    await expect(page.locator('#card')).toContainText('You were writing “My draft”');
    await page.setInputFiles('#file', POST);
    await expect(page.locator('#ask')).toContainText('You were writing “My draft”');
    await page.getByRole('button', { name: 'Keep writing' }).last().click();
    await expect(page.locator('#work')).toBeHidden();
    await page.locator('#card').getByRole('button', { name: 'Keep writing' }).click();
    expect(await source(page)).toContain('title: My draft');
    await page.locator('#another').click();
    await page.setInputFiles('#file', POST);
    await page.getByRole('button', { name: 'Go on without it' }).click();
    await expect(page.locator('#title')).toHaveText('Post');
    // Nothing was changed in this one, so the next opens without a question.
    await page.setInputFiles('#file', fixture('hard.md'));
    await expect(page.locator('#title')).toHaveText('Hard: cases & more');
});

test.describe('the editor', () => {
    test('formats the selection, and the browser can undo it', async ({ page, app }) => {
        await page.goto(app);
        await page.setInputFiles('#file', file('a.md', 'one two\nthree\n'));
        const select = (from, to) => page.locator('#editor').evaluate((field, [start, end]) => { field.focus(); field.setSelectionRange(start, end); }, [from, to]);
        const press = name => page.getByRole('toolbar').getByRole('button', { name }).click();
        await select(4, 7);
        await press('Bold');
        expect(await source(page)).toBe('one **two**\nthree\n');
        await press('Bold');
        expect(await source(page)).toBe('one two\nthree\n');
        await press('Link');
        expect(await source(page)).toBe('one [two](https://)\nthree\n');
        await page.keyboard.press('ControlOrMeta+z');
        expect(await source(page)).toBe('one two\nthree\n');
        await select(0, 10);
        await press('List');
        expect(await source(page)).toBe('- one two\n- three\n');
        await press('Code');
        expect(await source(page)).toBe('```\n- one two\n- three\n```\n\n');
        await select(0, 0);
        await press('Heading');
        expect(await source(page)).toMatch(/^## ```/);
    });

    test('has a toolbar that is one stop for the Tab key and moves with the arrows', async ({ page, app }) => {
        await page.goto(app);
        await page.setInputFiles('#file', file('a.md', 'one two\n'));
        const toolbar = page.getByRole('toolbar');
        await expect(toolbar.locator('[tabindex="0"]')).toHaveCount(1);
        await toolbar.getByRole('button', { name: 'Bold' }).focus();
        for (const [key, name] of [['ArrowDown', 'Italic'], ['ArrowRight', 'Heading'], ['ArrowUp', 'Italic'], ['Home', 'Bold'], ['ArrowLeft', 'List'], ['ArrowDown', 'Bold'], ['End', 'List']]) {
            await page.keyboard.press(key);
            await expect(toolbar.getByRole('button', { name })).toBeFocused();
        }
        await expect(toolbar.locator('[tabindex="0"]')).toHaveAttribute('aria-label', 'List');
        await page.keyboard.press('Enter');
        expect(await source(page)).toBe('- one two\n');
    });

    test('has the usual keys, and leaves the browser its others', async ({ page, app }) => {
        await page.goto(app);
        await page.setInputFiles('#file', file('a.md', 'one two\n'));
        const select = (from, to) => page.locator('#editor').evaluate((field, [start, end]) => { field.focus(); field.setSelectionRange(start, end); }, [from, to]);
        await select(0, 3);
        await page.keyboard.press('ControlOrMeta+b');
        expect(await source(page)).toBe('**one** two\n');
        await page.keyboard.press('ControlOrMeta+b');
        await page.keyboard.press('ControlOrMeta+i');
        expect(await source(page)).toBe('*one* two\n');
        await select(6, 9);
        await page.keyboard.press('ControlOrMeta+k');
        await page.keyboard.type('example.com');
        expect(await source(page)).toBe('*one* [two](example.com)\n');
        await select(0, 5);
        await page.getByRole('toolbar').getByRole('button', { name: 'Code' }).click();
        expect(await source(page)).toBe('`*one*` [two](example.com)\n');
    });

    test('lays the text exactly over its colored copy at any width', async ({ page, app }) => {
        const long = 'word '.repeat(60) + 'averyveryverylongwordwithoutanybreak'.repeat(6) + ' **bold text that is long enough to wrap somewhere in the middle of it** [link](https://example.com/a/very/long/address/that/has/to/break) end';
        await page.goto(app);
        await page.setInputFiles('#file', file('long.md', `# ${long}\n\n${long}\n\n- ${long}\n\n\`\`\`\n\tcode ${long}\n\`\`\`\n\n| ${long} | b |\n\n${'日本語の文章です。'.repeat(30)}\n\n`));
        for (const width of [1440, 1113, 900, 390]) {
            await page.setViewportSize({ width, height: 800 });
            if (width < 860) await page.locator('.views').getByRole('button', { name: 'Article' }).click();
            const [field, copy] = await page.locator('#editor').evaluate(area => {
                const twin = document.getElementById('copy').getBoundingClientRect().height;
                area.style.blockSize = '0';
                const own = area.scrollHeight;
                area.style.blockSize = '';
                return [own, twin];
            });
            expect(Math.abs(field - copy), `${width}px: ${field} and ${copy}`).toBeLessThanOrEqual(2);
        }
    });

    test('numbers its lines right after lines were added, removed and pasted', async ({ page, app }) => {
        const numbers = () => page.locator('#copy').evaluate(copy => [...copy.children].map(line => Number(line.dataset.line)));
        const upTo = count => Array.from({ length: count }, (_, index) => index + 1);
        await page.goto(app);
        await page.setInputFiles('#file', file('a.md', 'one\n\ntwo\n\nthree\n\nfour'));
        expect(await numbers()).toEqual(upTo(7));
        const change = (from, to, words) => page.locator('#editor').evaluate((field, [start, end, value]) => { field.focus(); field.setSelectionRange(start, end); document.execCommand('insertText', false, value); }, [from, to, words]);
        await change(5, 5, 'new\n\nlines\n');
        expect(await numbers()).toEqual(upTo(10));
        await change(0, 12, 'x');
        expect(await numbers()).toEqual(upTo((await source(page)).split('\n').length));
    });

    test('shows the result while typing', async ({ page, app }) => {
        await page.goto(app);
        await page.setInputFiles('#file', POST);
        await page.locator('#editor').evaluate(field => { field.focus(); field.setSelectionRange(field.value.length, field.value.length); });
        await page.keyboard.type('\n\n## New part');
        await expect(page.locator('#story h3')).toHaveText('New part');
        await expect(page.locator('#position')).toHaveText('Ln 7, Col 12');
        await expect(page.locator('#copy > div').nth(6)).toHaveClass('current');
    });
});

for (const colorScheme of ['light', 'dark']) {
    test(`has no accessibility violations in the ${colorScheme} theme and fits a phone`, async ({ page, app }) => {
        await page.emulateMedia({ colorScheme });
        const check = async () => {
            expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id, nodes }) => [id, nodes.map(node => node.html.slice(0, 120))])).toEqual([]);
            expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        };
        await page.goto(app);
        for (const size of [{ width: 1440, height: 900 }, { width: 320, height: 640 }]) {
            await page.setViewportSize(size);
            await check();
            await page.setInputFiles('#file', fixture('hard.md'));
            await pick(page, 'Medium');
            await expect(page.locator('#story h1')).toBeVisible();
            await page.locator('.todo:visible').first().click();
            await check();
            await page.keyboard.press('Escape');
            await expect(page.locator('#panel')).toBeHidden();
            await pick(page, 'DEV');
            await check();
            if (size.width < 860) {
                await page.locator('.views').getByRole('button', { name: 'Article' }).click();
                await check();
            }
            await page.locator('#home').click();
        }
    });
}

test.describe('an article from an assistant', () => {
    const article = { text: '# Tea\n\nHot ~~water~~.\n\n![Leaf](leaf.png)', about: { from: 'file', name: 'tea.md' }, to: 'medium' };

    test('opens ready to copy, and stays in its tab', async ({ page }) => {
        const show = createPages({ directory: dist });
        const link = await show({ ...article, files: new Map([['leaf.png', new Blob([PNG], { type: 'image/png' })]]) });
        await page.goto(link);
        await expect(page.locator('#title')).toHaveText('Tea');
        // The secret name does not stay in the address or the history.
        await expect(page).toHaveURL(new URL(link).origin + '/');
        expect(await story(page)).toContain('<h1>Tea</h1>\n<p>Hot water.</p>');
        await expect(page.locator('#toast')).toContainText('click into the title');
        await expect(page.locator('[data-saved]').last()).toHaveText('Saved in this tab');
        await page.locator('#editor').evaluate(field => { field.focus(); field.setSelectionRange(5, 5); });
        await page.keyboard.type(' time');
        await expect(page.locator('#story h1')).toHaveText('Tea time');
        // The image came with the article, so nothing is missing.
        await pick(page, 'Markdown');
        await expect(page.locator('#story img')).toHaveAttribute('src', /^blob:/);
        await page.reload();
        await expect(page.locator('body')).toContainText('Tea time');
        expect(await page.evaluate(() => localStorage.getItem('crosspostrophe-draft'))).toBeNull();
        expect(await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations())?.length || 0)).toBe(0);
    });

    test('that is gone says so and leaves the page usable', async ({ page, app }) => {
        await page.goto(app + '#article=unknown');
        await expect(page.locator('#card')).toContainText('Ask your assistant for a new link');
        await expect(page).toHaveURL(app);
        await page.setInputFiles('#file', POST);
        await expect(page.locator('#title')).toHaveText('Post');
        await expect(page.locator('[data-saved]').last()).toHaveText('Saved in this browser');
    });
});
