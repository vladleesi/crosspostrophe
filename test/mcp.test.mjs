import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../bin/crosspostrophe.mjs', import.meta.url));
const fixture = name => fileURLToPath(new URL('../e2e/fixtures/' + name, import.meta.url));
const read = async name => (await readFile(fixture(name), 'utf8')).replaceAll('\r\n', '\n');
const isOldNode = Number(process.versions.node.split('.')[0]) < 22;

/** Starts the server as an assistant would and speaks its protocol line by line. */
function connect(...flags) {
    const child = spawn(process.execPath, [BIN, 'mcp', ...flags], { stdio: ['pipe', 'pipe', 'pipe'] });
    const waiting = new Map();
    const strays = [];
    let errors = '';
    let id = 0;
    child.stderr.on('data', chunk => { errors += chunk; });
    const closed = new Promise(resolve => child.on('close', code => {
        waiting.forEach(({ reject }) => reject(new Error(`The server stopped with code ${code}. ${errors}`)));
        resolve(code);
    }));
    createInterface({ input: child.stdout }).on('line', line => {
        let message;
        try { message = JSON.parse(line); } catch { strays.push(line); return; }
        waiting.get(message.id)?.resolve(message);
        waiting.delete(message.id);
    });
    const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
    const request = (method, params) => new Promise((resolve, reject) => { waiting.set(++id, { resolve, reject }); send({ id, method, params }); });
    return { send, request, strays, errors: () => errors, closed, stop: () => { child.stdin.end(); return closed; } };
}

const OPENING = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } };
async function open(...flags) {
    const server = connect(...flags);
    const { result } = await server.request('initialize', OPENING);
    server.send({ method: 'notifications/initialized' });
    const convert = async input => {
        const { result: answer, error } = await server.request('tools/call', { name: 'convert_article', arguments: input });
        if (error) throw new Error(error.message);
        const texts = answer.content.map(({ text }) => text);
        return answer.isError ? { error: texts[0] } : { output: texts[0], notes: texts[1] };
    };
    return { ...server, info: result, convert };
}

test('an old Node gets a clear message instead of a crash', { skip: !isOldNode }, async () => {
    const server = connect();
    assert.equal(await server.closed, 1);
    assert.match(server.errors(), /needs Node 22\.22\.2, 24\.15, 26 or newer/);
});

describe('the MCP server', { skip: isOldNode && 'It needs a newer Node.' }, () => {
    let server;
    before(async () => { server = await open(); });
    after(() => server?.stop());

    test('introduces itself to clients of the older protocol and offers one tool', async () => {
        const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
        assert.equal(server.info.protocolVersion, '2025-06-18');
        assert.deepEqual(server.info.serverInfo, { name: 'crosspostrophe', version });
        const { result } = await server.request('tools/list', {});
        assert.deepEqual(result.tools.map(({ name }) => name), ['convert_article']);
        assert.equal(result.tools[0].annotations.readOnlyHint, true);
        // The README promises this name and these inputs.
        assert.deepEqual(Object.keys(result.tools[0].inputSchema.properties), ['to', 'file', 'link', 'text']);
        assert.deepEqual(result.tools[0].inputSchema.properties.to.enum, ['markdown', 'dev', 'medium', 'html']);
        assert.deepEqual(result.tools[0].inputSchema.required, ['to']);
    });

    test('answers clients of the 2026-07-28 protocol, which has no opening', async () => {
        const modern = connect();
        const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' } };
        const { result: found } = await modern.request('server/discover', { _meta });
        assert.ok(found.supportedVersions.includes('2026-07-28'));
        const { result: listed } = await modern.request('tools/list', { _meta });
        assert.equal(listed.tools.length, 1);
        const { result } = await modern.request('tools/call', { _meta, name: 'convert_article', arguments: { text: '# Tea\n\nHot.', to: 'html' } });
        assert.equal(result.content[0].text, '<h1>Tea</h1>\n<p>Hot.</p>\n');
        assert.equal(await modern.stop(), 0);
        assert.deepEqual(modern.strays, []);
    });

    // The browser tests compare with the same files, so the page and this server give the same result.
    const byLine = html => html.replace(/(<\/(?:p|h1|h3|h4|pre|ul|ol|blockquote)>|<hr>)(?=<)/g, '$1\n');
    for (const [name, outputs] of [['theme.html', { markdown: 'theme.source.md', medium: 'theme.medium.html', dev: 'theme.dev.md' }], ['hard.md', { markdown: 'hard.md', medium: 'hard.medium.html', dev: 'hard.dev.md', html: 'hard.html' }]]) {
        for (const [to, expected] of Object.entries(outputs)) test(`turns ${name} into ${to} exactly as the page does`, async () => {
            const { output } = await server.convert({ file: fixture(name), to });
            assert.equal((to === 'medium' ? byLine(output) : output).trimEnd(), (await read(expected)).trimEnd());
        });
    }

    test('reads a file of a Medium export, and lists what is left to do', async () => {
        const { output, notes } = await server.convert({ file: fixture('medium-export.html'), to: 'markdown' });
        assert.match(output, /^---\ntitle: Tea & altitude\nsubtitle: Why water boils early\n/);
        assert.match(notes, /^Title: Tea & altitude\nWorth a look:\n- The canonical link points at the Medium story/);
        const medium = await server.convert({ text: '# Tea\n\n![Leaf](leaf.svg)\n\nSee [more](./more).', to: 'medium' });
        assert.match(medium.notes, /Left to do by hand:\n- Paste image 1 over its marker\. leaf\.svg\. It isn’t online yet/);
        assert.match(medium.notes, /1 relative link became plain text/);
        assert.match(medium.notes, /"Copy for Medium"/);
        assert.match(medium.notes, /button beside that image that copies it as PNG/);
    });

    test('keeps every heading level, and uses both sizes Medium has', async () => {
        const all = '---\ntitle: Tea\n---\n\n# A\n\n## B\n\n### C\n\n#### D\n\n##### E\n\n###### F\n';
        assert.equal((await server.convert({ text: all, to: 'html' })).output.trim(), '<h1>Tea</h1>\n<h1>A</h1>\n<h2>B</h2>\n<h3>C</h3>\n<h4>D</h4>\n<h5>E</h5>\n<h6>F</h6>');
        assert.match((await server.convert({ text: all, to: 'dev' })).output, /\n# A\n\n## B\n\n### C\n\n#### D\n\n##### E\n\n###### F\n/);
        const sizes = async text => [...(await server.convert({ text, to: 'medium' })).output.matchAll(/<(h\d)>(\w+)/g)].map(match => match.slice(1).join(' ')).join(', ');
        assert.equal(await sizes(all), 'h1 Tea, h3 A, h4 B, h4 C, h4 D, h4 E, h4 F');
        // Without a first level below the title the second one is the larger.
        assert.equal(await sizes('# Tea\n\n## B\n\n### C\n\nHot[^1].\n\n[^1]: Very.'), 'h1 Tea, h3 B, h4 C, h3 Notes');
        // A first level counts inside a list and a quote too.
        assert.equal(await sizes('# Tea\n\n## B\n\n- # In a list'), 'h1 Tea, h4 B, h3 In');
        assert.equal(await sizes('# Tea\n\n## B\n\n> # In a quote'), 'h1 Tea, h4 B, h3 In');
    });

    test('says what it wrote differently', async () => {
        const text = '# Tea\n\nHot[^1] ~~cold~~.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n```\nx\n```\n\n[^1]: Very.';
        const { notes } = await server.convert({ text, to: 'medium' });
        assert.match(notes, /Rewritten, because Medium has no other way: table → list, footnote → end note, code → one block\n/);
        assert.match(notes, /Medium has no struck-through text/);
        const dev = await server.convert({ text, to: 'dev' });
        assert.match(dev.notes, /Rewritten, because DEV has no other way: footnote → end note\n/);
        assert.doesNotMatch(dev.notes, /struck|localhost/);
        assert.doesNotMatch((await server.convert({ text, to: 'markdown' })).notes, /Rewritten/);
        assert.doesNotMatch((await server.convert({ text: 'Tea with `~~code~~`.', to: 'medium' })).notes, /Rewritten|struck/);
    });

    test('opens an article for Medium in the page, for this client only and while it runs', async () => {
        const own = await open();
        const linkIn = notes => /http:\/\/localhost:\d+\/#article=[\w-]{32}(?=,)/.exec(notes)[0];
        const ask = link => fetch(new URL('/article', link), { headers: { 'x-crosspostrophe': '1', 'x-article': link.split('=')[1] } });
        const links = [];
        for (let count = 0; count < 21; count++) links.push(linkIn((await own.convert({ text: `# Tea ${count}\n\nHot.`, to: 'medium' })).notes));
        assert.equal(new Set(links).size, 21);
        const last = await ask(links[20]);
        assert.deepEqual(await last.json(), { text: '# Tea 20\n\nHot.', about: { from: 'text' }, files: [], to: 'medium' });
        // Only the newest twenty are kept.
        assert.equal((await ask(links[1])).status, 200);
        assert.equal((await ask(links[0])).status, 404);
        const page = await fetch(new URL('/', links[0]));
        assert.match(await page.text(), /<title>crosspostrophe/);
        // The open connections above do not keep it alive.
        assert.equal(await own.stop(), 0);
        await assert.rejects(ask(links[20]));
    });

    test('says what the converter had to leave out', async () => {
        const { output, notes } = await server.convert({ text: '<h1>Tea</h1><p>Watch it boil.</p><video src="a.mp4"></video><table><tr><td colspan="2">x</td></tr></table>', to: 'markdown' });
        assert.match(output, /Watch it boil\./);
        assert.match(notes, /A <video> element was left out\. Add it by hand\./);
        assert.match(notes, /A table has merged cells\./);
    });

    test('says what is wrong with a source it cannot use', async context => {
        const folder = await mkdtemp(join(tmpdir(), 'crosspostrophe-'));
        context.after(() => rm(folder, { recursive: true, force: true }));
        const secret = join(folder, 'secret.json');
        await writeFile(secret, '{"key": "value"}');
        const error = async input => (await server.convert({ to: 'dev', ...input })).error;
        assert.match(await error({}), /exactly one of file, link and text/);
        assert.match(await error({ text: 'a', link: 'https://example.com' }), /exactly one/);
        assert.match(await error({ file: join(folder, 'none.md') }), /There is no file at/);
        assert.match(await error({ file: secret }), /Only Markdown, HTML and text files/);
        assert.match(await error({ file: folder }), /Only Markdown, HTML and text files/);
        assert.match(await error({ text: '---\ntitle: Tea\n---\n' }), /no article text/);
        assert.match(await error({ text: '<!doctype html><title>App</title><div id="root"></div>' }), /JavaScript/);
        assert.match(await error({ link: 'not a link' }), /full link/);
        // A server started by an assistant may not open the computer's own network either.
        assert.match(await error({ link: 'http://169.254.169.254/latest' }), /not on the public internet/);
        assert.match(await error({ link: 'http://localhost/post.md' }), /not on the public internet/);
        if (process.platform !== 'win32') {
            await symlink(secret, join(folder, 'post.md'));
            assert.match(await error({ file: join(folder, 'post.md') }), /Only Markdown, HTML and text files/);
        }
        const big = join(folder, 'big.md');
        await writeFile(big, 'a'.repeat(5 * 1024 * 1024 + 1));
        assert.match(await error({ file: big }), /larger than 5 MB/);
    });

    test('reads a local preview only when it is allowed to', async context => {
        const blog = createServer(async (request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(await read('theme.html')));
        await new Promise(resolve => blog.listen(0, '127.0.0.1', resolve));
        const local = await open('--local-links');
        const closed = await open('--no-links');
        context.after(async () => { blog.close(); await Promise.all([local.stop(), closed.stop()]); });
        const link = `http://localhost:${blog.address().port}/theme.html`;
        const { output } = await local.convert({ link, to: 'markdown' });
        assert.match(output, /^---\ntitle: Tea at altitude\n/);
        assert.match((await closed.convert({ link, to: 'markdown' })).error, /--no-links/);
    });

    test('writes nothing but the protocol to its output and stops with its client', async () => {
        const own = await open();
        await own.convert({ file: fixture('hard.md'), to: 'medium' });
        assert.equal(await own.stop(), 0);
        assert.deepEqual(own.strays, []);
        assert.equal(own.errors(), '');
    });
});
