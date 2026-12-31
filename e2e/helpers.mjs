import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import { createApp } from '../src/server/server.mjs';

export const dist = fileURLToPath(new URL('../dist/', import.meta.url));
export const fixture = name => fileURLToPath(new URL('fixtures/' + name, import.meta.url));
export const readFixture = name => readFile(fixture(name), 'utf8');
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

export const choose = (page, site) => page.locator(`input[name="site"][value="${site}"]`).check({ force: true });
export const mode = (page, value) => page.locator(`input[name="dev-mode"][value="${value}"]`).check();
export const markdown = page => page.locator('#markdown').inputValue();
export const story = page => page.locator('#story').evaluate(element => {
    const copy = element.cloneNode(true);
    copy.querySelectorAll('img').forEach(img => img.removeAttribute('loading'));
    copy.querySelectorAll('[aria-level]').forEach(item => item.removeAttribute('aria-level'));
    copy.querySelectorAll('.marker').forEach(item => item.removeAttribute('class'));
    return copy.innerHTML.replace(/(<\/(?:p|h1|h3|h4|pre|ul|ol|blockquote)>)(?=<)/g, '$1\n');
});
