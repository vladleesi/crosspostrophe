// Tests the page in the Safari that is installed on this Mac: node --test e2e/safari.mjs
// Playwright's WebKit is close to Safari, but it is not Safari, and it never shows what a copy leaves in the clipboard.
// Needs "safaridriver --enable" once. It replaces what is in the clipboard.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createApp } from '../src/server/server.mjs';

const run = promisify(execFile);
const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
const DRIVER = 'http://localhost:9515';
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(`http://localhost:${server.address().port}`)));
const fixture = name => readFile(fileURLToPath(new URL('fixtures/' + name, import.meta.url)), 'utf8');

let driver;
let session;
let app;
let blog;
let address;
let blogAddress;

async function ask(method, path, body, timeout = 30_000) {
    const response = await fetch(DRIVER + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    const { value } = await response.json();
    if (!response.ok) throw new Error(`${value.error}: ${value.message}`);
    return value;
}
const browser = (method, path, body) => ask(method, `/session/${session}${path}`, body);
const evaluate = (script, ...args) => browser('POST', '/execute/sync', { script: `return (${script}).apply(null, arguments)`, args });
const goTo = url => browser('POST', '/url', { url });
/** Asks until the answer is true. Safari has no way to be told when a page has changed. */
const until = (what, script, ...args) => within(10_000, what, script, ...args);
async function within(time, what, script, ...args) {
    const end = Date.now() + time;
    for (;;) {
        if (await evaluate(script, ...args).catch(() => false)) return;
        if (Date.now() > end) throw new Error(`This never happened: ${what}. The page says: ${await evaluate('() => document.body.innerText.slice(0, 600)')}`);
        await new Promise(resolve => setTimeout(resolve, 100));
    }
}
const shows = (selector, text) => until(`${selector} shows “${text}”`, '(selector, text) => document.querySelector(selector).textContent.includes(text)', selector, text);
/** The page says so itself. Asking for `serviceWorker.ready` instead would hang when Safari never finishes the worker. */
async function readyOffline(time) {
    try { await within(time, 'it is ready offline', `() => !document.getElementById('offline').hidden`); } catch (error) {
        const workers = await evaluate(`() => navigator.serviceWorker.getRegistrations().then(all => all.map(one => ['installing', 'waiting', 'active'].filter(name => one[name])).join('; '))`).catch(problem => problem.message);
        throw new Error(`${error.message}\nThe offline worker is: ${workers || 'missing'}`);
    }
}
/** A real click, which Safari lets use the clipboard. */
async function click(selector) {
    const { [ELEMENT]: id } = await browser('POST', '/element', { using: 'css selector', value: selector });
    await browser('POST', `/element/${id}/click`, {});
}
const open = (data, name = 'post.md', type = 'text/markdown') => evaluate(`(data, name, type) => {
    const files = new DataTransfer();
    files.items.add(new File([data], name, { type }));
    const input = document.getElementById('file');
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
}`, data, name, type);
/** What another program gets from the clipboard. */
async function clipboardHtml() {
    const { stdout } = await run('osascript', ['-e', 'the clipboard as «class HTML»']);
    return Buffer.from(/«data HTML([0-9A-F]*)»/.exec(stdout)[1], 'hex').toString('utf8');
}
const clipboardText = async () => (await run('pbpaste', [], { env: { ...process.env, LC_CTYPE: 'UTF-8' } })).stdout;

before(async () => {
    app = await createApp({ directory: fileURLToPath(new URL('../dist/', import.meta.url)), localLinks: true });
    blog = createServer(async (request, response) => {
        const data = await fixture(request.url.slice(1)).catch(() => null);
        response.writeHead(data ? 200 : 404, { 'content-type': 'text/html' }).end(data || '');
    });
    [address, blogAddress] = await Promise.all([listen(app), listen(blog)]);
    driver = spawn('safaridriver', ['-p', '9515'], { stdio: 'inherit' });
    for (let tries = 0; tries < 50 && !await fetch(DRIVER + '/status').catch(() => null); tries++) await new Promise(resolve => setTimeout(resolve, 100));
    // This starts Safari, which takes long on a Mac that never ran it.
    const start = Date.now();
    const { sessionId, capabilities } = await ask('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari' } } }, 120_000);
    session = sessionId;
    console.log(`Safari ${capabilities.browserVersion} started in ${Math.round((Date.now() - start) / 1000)} s`);
});
after(async () => {
    if (session) await browser('DELETE', '').catch(() => {});
    driver?.kill();
    for (const server of [app, blog]) { server?.closeAllConnections(); server?.close(); }
});

test('gets ready for offline use', async () => {
    await goTo(address);
    // Safari never finishes a first worker whose page is left while it starts. The other tests leave the page, so this comes
    // first, with the time a slow Mac needs.
    await readyOffline(60_000);
});

test('copies a story that other programs get as rich text', async () => {
    await goTo(address);
    await open('# Tea\n\nIt **boils** at `90 °C`.\n\n```js\nlet a = 1;\n\nrun(a);\n```\n\n| Place | Boils |\n| --- | --- |\n| Sea | 100 |\n');
    await shows('#title', 'Tea');
    await click('[data-out="medium"]');
    await click('#first');
    await shows('#toast', 'Story copied');
    const html = await clipboardHtml();
    // Safari cleans what a page puts into the clipboard, so the parts Medium needs are checked one by one.
    for (const part of [/<h1[^>]*>Tea<\/h1>/, /<strong[^>]*>boils<\/strong>/, /<code[^>]*>90 °C<\/code>/, /<pre[^>]*data-code-block-lang="javascript"/, /<li[^>]*><strong[^>]*>Sea<\/strong>\. Boils: 100\./]) assert.match(html, part);
    assert.match(await clipboardText(), /^Tea\n\nIt boils at 90 °C\./);
});

test('copies a post for DEV, and what was typed a moment ago with it', async () => {
    await click('[data-out="dev"]');
    await evaluate(`() => { const field = document.getElementById('editor'); field.value += '\\nThe end.'; field.dispatchEvent(new Event('input', { bubbles: true })); }`);
    await click('#first');
    await shows('#toast', 'Post copied');
    const text = await clipboardText();
    assert.match(text, /^---\ntitle: "Tea"\npublished: false\n---/);
    assert.match(text, /The end\.\s*$/);
});

test('copies an image as PNG', async () => {
    await goTo(address);
    await click('[data-do="example"]');
    await click('[data-out="medium"]');
    await click('#story .marker button');
    await shows('#toast', 'Image 1 copied');
    const { stdout } = await run('osascript', ['-e', 'clipboard info']);
    assert.match(stdout, /PNGf/);
});

test('reads links itself or through the server, and works without it afterwards', async () => {
    await goTo('about:blank');
    await goTo(`${address}/#${blogAddress}/theme.html`);
    await shows('#title', 'Tea at altitude');
    await readyOffline(10_000);
    app.closeAllConnections();
    await new Promise(resolve => app.close(resolve));
    await goTo('about:blank');
    await goTo(address + '/');
    await until('the stored page opens', `() => document.title.includes('crosspostrophe') && !!document.getElementById('link')`);
    await open('# Offline\n\nText.');
    await shows('#title', 'Offline');
});
