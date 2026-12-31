import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { readGuides } from '../scripts/build-site.mjs';
import { expect, test as base } from './helpers.mjs';

const folder = fileURLToPath(new URL('../dist-site/', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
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
