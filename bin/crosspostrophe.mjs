#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createApp } from '../src/server/server.mjs';

const HELP = `crosspostrophe edits an article and moves it between Markdown, HTML, Medium and DEV.

Usage: crosspostrophe [options]      Open the page on this computer.
       crosspostrophe mcp [options]  Give the converter to an AI assistant as an MCP server.

  --port <number>  Port to listen on. Default 8217, or the PORT variable.
  --host <address> Address to listen on. Default 127.0.0.1, or the HOST variable.
  --no-links       Never read links. Files still work.
  --local-links    Also read links to this computer, such as a local preview of your blog.
                   Do not use it on a server that other people can reach.
  --version        Show the version.
  --help           Show this text.`;

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

function fail(message) {
    console.error(message);
    process.exit(1);
}

let values;
let positionals;
try {
    ({ values, positionals } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, host: { type: 'string' }, 'no-links': { type: 'boolean' }, 'local-links': { type: 'boolean' }, version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' } } }));
} catch (error) { fail(`${error.message}\n\n${HELP}`); }
if (values.help) { console.log(HELP); process.exit(0); }
if (values.version) { console.log(version); process.exit(0); }
if (positionals.length > 1 || (positionals.length && positionals[0] !== 'mcp')) fail(`Unknown command: ${positionals.join(' ')}.\n\n${HELP}`);
if (positionals[0] === 'mcp') await startMcp(); else await startPage();

/** From here on standard output belongs to the protocol, so everything else goes to standard error. */
async function startMcp() {
    // These are the versions jsdom supports, which reads the pages.
    const [major, minor, patch] = process.versions.node.split('.').map(Number);
    if (major < 22 || (major === 22 && (minor < 22 || (minor === 22 && patch < 2))) || major === 23 || (major === 24 && minor < 15) || major === 25) {
        fail(`"crosspostrophe mcp" needs Node 22.22.2, 24.15, 26 or newer. This is ${process.versions.node}.`);
    }
    const server = new URL('../dist-mcp/server.mjs', import.meta.url);
    if (!existsSync(server)) fail('The MCP server is not built yet. Run "npm run build" first.');
    const { start } = await import(server);
    start({ version, links: !values['no-links'], localLinks: !!values['local-links'], directory: fileURLToPath(new URL('../dist/', import.meta.url)) });
}

async function startPage() {
    // The character code of the apostrophe. A port of its own matters: the page stays available offline on its address,
    // so on a common port it would later appear in place of another local project.
    const port = Number(values.port ?? (process.env.PORT || 8217));
    // An empty address would mean every network this computer is on.
    const host = values.host || process.env.HOST || '127.0.0.1';
    if (!Number.isInteger(port) || port < 0 || port > 65535) fail('The port must be a number from 0 to 65535.');

    const directory = fileURLToPath(new URL('../dist/', import.meta.url));
    if (!existsSync(directory + 'index.html')) fail('The page is not built yet. Run "npm run build" first.');

    const app = await createApp({ directory, links: !values['no-links'], localLinks: !!values['local-links'] });
    app.on('error', error => fail(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Choose another one with --port.` : error.message));
    app.listen(port, host, () => {
        const name = host === '0.0.0.0' || host === '127.0.0.1' ? 'localhost' : host.includes(':') ? `[${host}]` : host;
        console.log(`crosspostrophe is running at http://${name}:${app.address().port}/`);
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { app.close(() => process.exit(0)); app.closeAllConnections(); });
}
