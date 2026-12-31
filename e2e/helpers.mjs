import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import { createApp } from '../src/server/server.mjs';

export const dist = fileURLToPath(new URL('../dist/', import.meta.url));
export const fixture = name => fileURLToPath(new URL('fixtures/' + name, import.meta.url));
export const readFixture = async name => (await readFile(fixture(name), 'utf8')).replaceAll('\r\n', '\n');
export const file = (name, text, mimeType = 'text/markdown') => ({ name, mimeType, buffer: Buffer.from(text) });
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://localhost:${server.address().port}`)));
const close = server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });

export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** `app` is the address of a running copy. `blog` is another site: under /open/ it lets other pages read it, elsewhere it does not. */
export const test = base.extend({
    server: async ({}, use) => {
        const server = await createApp({ directory: dist, localLinks: true });
        const url = await listen(server) + '/';
        await use({ url, stop: () => close(server) });
        await close(server);
    },
    app: ({ server }, use) => use(server.url),
    blog: async ({}, use) => {
        const server = createServer(async (request, response) => {
            const name = request.url.split('/').pop();
            const open = request.url.startsWith('/open/') ? { 'access-control-allow-origin': '*' } : {};
            if (name.endsWith('.png')) { response.writeHead(200, { ...open, 'content-type': 'image/png' }).end(PNG); return; }
            const body = await readFixture(name).catch(() => null);
            if (body === null) response.writeHead(404, open).end();
            else response.writeHead(200, { ...open, 'content-type': name.endsWith('.html') ? 'text/html' : 'text/plain' }).end(body);
        });
        await use(await listen(server));
        await close(server);
    },
    page: async ({ page }, use) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        // Fixture images live at addresses that do not exist, so no test depends on the network.
        await page.route(url => !['localhost', ''].includes(url.hostname), route => route.abort());
        await use(page);
        expect(errors).toEqual([]);
    },
});
export { expect };

export const pick = (page, name) => page.locator('.tabs').getByRole('button', { name }).click();
export const option = (page, name) => page.locator('#options').getByRole('button', { name }).click();
export const source = page => page.locator('#editor').inputValue();
/** The text of the result pane, as DEV or a file gets it. */
export const text = page => page.locator('#text').evaluate(box => [...box.children].map(line => line.textContent).join('\n'));
/** The HTML that Medium gets, one block per line. */
export const story = async page => {
    await page.evaluate(() => {
        window.copied = null;
        const write = items => { window.copied = items[0].getType('text/html').then(blob => blob.text()); return Promise.resolve(); };
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write } });
    });
    await page.locator('#first').click();
    const html = await page.evaluate(() => window.copied);
    await page.evaluate(() => { delete navigator.clipboard; });
    return html.replace(/(<\/(?:p|h1|h3|h4|pre|ul|ol|blockquote)>|<hr>)(?=<)/g, '$1\n');
};
/** Sends what a real paste would carry. Firefox leaves the data out when it is given to the event's constructor. */
export const paste = (page, data, selector = 'body') => page.locator(selector).evaluate((target, parts) => {
    const transfer = new DataTransfer();
    for (const [type, value] of Object.entries(parts)) transfer.setData(type, value);
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: transfer });
    target.dispatchEvent(event);
}, data);
