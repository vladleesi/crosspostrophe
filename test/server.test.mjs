import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { brotliDecompressSync, gzipSync } from 'node:zlib';
import { isPublicAddress, readLink } from '../src/server/read-link.mjs';
import { createApp } from '../src/server/server.mjs';

let site;
let siteUrl;
let directory;
const apps = [];

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
async function start(settings = {}) {
    const app = await createApp({ directory, ...settings });
    apps.push(app);
    return listen(app);
}
/** A plain request, because fetch() sets some headers by itself. */
const request = (url, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    get(url, { headers, method }, async response => {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
    }).on('error', reject);
});
const readPath = address => '/read?url=' + encodeURIComponent(address);
const OWN = { 'x-crosspostrophe': '1' };

before(async () => {
    directory = await mkdtemp(join(tmpdir(), 'crosspostrophe-'));
    await writeFile(join(directory, 'index.html'), '<!doctype html><p>' + 'page '.repeat(200));
    site = createServer((incoming, response) => {
        const send = (type, body, headers = {}) => response.writeHead(200, { 'content-type': type, ...headers }).end(body);
        if (incoming.url === '/page') send('text/html; charset=utf-8', '<script>alert(1)</script>é');
        else if (incoming.url === '/packed') send('text/html', gzipSync('packed text'), { 'content-encoding': 'gzip' });
        else if (incoming.url === '/bomb') send('text/html', gzipSync(Buffer.alloc(30 * 1024 * 1024)), { 'content-encoding': 'gzip' });
        else if (incoming.url === '/image') send('image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"/>');
        else if (incoming.url === '/zip') send('application/zip', 'x');
        else if (incoming.url === '/moved') response.writeHead(302, { location: '/page' }).end();
        else if (incoming.url === '/inside') response.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
        else if (incoming.url === '/file') response.writeHead(302, { location: 'file:///etc/passwd' }).end();
        else if (incoming.url === '/loop') response.writeHead(302, { location: '/loop' }).end();
        else response.writeHead(404).end();
    });
    siteUrl = await listen(site);
});
after(async () => {
    for (const server of [site, ...apps]) { server.closeAllConnections(); server.close(); }
    await rm(directory, { recursive: true });
});

test('tells public addresses from private ones', () => {
    for (const address of ['8.8.8.8', '172.32.0.1', '2606:4700::1111']) assert.equal(isPublicAddress(address), true, address);
    for (const address of ['0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.16.0.1', '192.168.0.1', '224.0.0.1', '255.255.255.255',
        '::', '::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1', 'fc00::1', 'fe80::1', 'ff02::1', '2002:7f00:1::', '2001:db8::1', 'example.com', '']) assert.equal(isPublicAddress(address), false, address);
});

test('never reads this computer or its network for a visitor', async () => {
    for (const address of [siteUrl + '/page', 'http://127.0.0.1/', 'http://localhost/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:7f00:1]/',
        'http://10.0.0.1/', 'http://169.254.169.254/', 'https://example.com:8443/']) {
        await assert.rejects(readLink(address), { status: 403 }, address);
    }
    for (const address of ['file:///etc/passwd', 'ftp://example.com/', 'https://user:secret@example.com/', 'nonsense', '']) await assert.rejects(readLink(address), { status: 400 }, address);
});

test('checks every redirect again, also when local links are allowed', async () => {
    const local = { allowLocal: true };
    assert.equal((await readLink(siteUrl + '/moved', local)).url, siteUrl + '/page');
    await assert.rejects(readLink(siteUrl + '/inside', local), { status: 403 });
    await assert.rejects(readLink(siteUrl + '/file', local), { status: 400 });
    await assert.rejects(readLink(siteUrl + '/loop', local), { status: 502 });
});

test('unpacks answers, limits their size and refuses other types', async () => {
    const local = { allowLocal: true };
    assert.equal((await readLink(siteUrl + '/packed', local)).body.toString(), 'packed text');
    await assert.rejects(readLink(siteUrl + '/bomb', local), { status: 413 });
    await assert.rejects(readLink(siteUrl + '/zip', local), { status: 415 });
    await assert.rejects(readLink(siteUrl + '/nothing', local), { status: 502 });
});

test('answers links only to its own page, as data that a browser will not run', async () => {
    const app = await start({ localLinks: true });
    assert.equal((await request(app + readPath(siteUrl + '/page'))).status, 403);
    assert.equal((await request(app + readPath(siteUrl + '/page'), { ...OWN, 'sec-fetch-site': 'cross-site' })).status, 403);
    const page = await request(app + readPath(siteUrl + '/page'), { ...OWN, 'sec-fetch-site': 'same-origin' });
    assert.equal(page.status, 200);
    assert.equal(page.body.toString(), '<script>alert(1)</script>é');
    assert.equal(page.headers['content-type'], 'text/plain; charset=utf-8');
    assert.equal(page.headers['x-content-type-options'], 'nosniff');
    assert.match(page.headers['content-security-policy'], /sandbox/);
    assert.equal(page.headers['x-read-type'], 'text/html; charset=utf-8');
    assert.equal(page.headers['access-control-allow-origin'], undefined);
    const image = await request(app + readPath(siteUrl + '/image'), OWN);
    assert.equal(image.headers['content-type'], 'application/octet-stream');
    assert.equal(image.headers['x-read-type'], 'image/svg+xml');
});

test('gives an article only to its own page on this computer, and only by its name', async () => {
    const url = await start({ articles: new Map([['secret', '{"text":"Tea"}']]), offline: false });
    const own = { ...OWN, 'x-article': 'secret' };
    const good = await request(url + '/article', own);
    assert.equal(good.status, 200);
    assert.equal(good.body.toString(), '{"text":"Tea"}');
    assert.equal(good.headers['cache-control'], 'no-store');
    assert.equal(good.headers['access-control-allow-origin'], undefined);
    const refused = {
        'without a name': OWN, 'with a wrong name': { ...OWN, 'x-article': 'other' }, 'with a built-in name': { ...OWN, 'x-article': 'constructor' }, 'without the page’s header': { 'x-article': 'secret' },
        'from another site': { ...own, 'sec-fetch-site': 'cross-site' }, 'from another port': { ...own, 'sec-fetch-site': 'same-site' }, 'under another site’s name': { ...own, host: 'evil.example:80' }, 'under a longer name': { ...own, host: 'localhost.evil.example:80' },
    };
    for (const [how, headers] of Object.entries(refused)) {
        const { status, body } = await request(url + '/article', headers);
        assert.deepEqual([status, body.toString()], [404, '{}'], how);
    }
    assert.equal((await request(url + '/article?name=secret', OWN)).status, 404);
    assert.equal((await request(url + '/article', own, 'OPTIONS')).status, 405);
    assert.equal((await request(url + '/sw.js')).status, 404);
    // The page that people host has no such place at all.
    assert.equal((await request(await start() + '/article', own)).body.toString(), 'Not found');
});

test('local links need their option, and the reader can be switched off', async () => {
    assert.equal((await request(await start() + readPath(siteUrl + '/page'), OWN)).status, 403);
    const without = await request(await start({ links: false, localLinks: true }) + readPath(siteUrl + '/page'), OWN);
    assert.equal(without.status, 404);
    assert.equal(without.headers['x-crosspostrophe'], undefined);
});

test('limits how often one visitor can read links', async () => {
    const app = await start({ localLinks: true, readsPerMinute: 2 });
    const statuses = [];
    for (let turn = 0; turn < 5; turn++) statuses.push((await request(app + readPath(siteUrl + '/page'), OWN)).status);
    assert.equal(statuses[0], 200);
    assert.ok(statuses.includes(429));
});

test('serves the page compressed and unchanged pages without a body', async () => {
    const app = await start();
    const plain = await request(app + '/');
    const packed = await request(app + '/', { 'accept-encoding': 'gzip, br' });
    assert.equal(packed.headers['content-encoding'], 'br');
    assert.deepEqual(brotliDecompressSync(packed.body), plain.body);
    assert.equal((await request(app + '/', { 'if-none-match': plain.headers.etag })).status, 304);
    assert.equal((await request(app + '/', {}, 'HEAD')).body.length, 0);
    assert.equal((await request(app + '/', {}, 'POST')).status, 405);
    for (const path of ['/../package.json', '/%2e%2e/package.json', '//example.com/', '/missing']) assert.equal((await request(app + path)).status, 404, path);
});
