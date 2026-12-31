#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createApp } from '../src/server/server.mjs';

const HELP = `crosspostrophe turns an HTML or Markdown article into a Medium story and a DEV post.

Usage: crosspostrophe [options]

  --port <number>  Port to listen on. Default 8217, or the PORT variable.
  --host <address> Address to listen on. Default 127.0.0.1, or the HOST variable.
  --no-links       Never read links for the browser. Files still work.
  --local-links    Also read links to this computer, such as a local preview of your blog.
                   Do not use it on a server that other people can reach.
  --help           Show this text.`;

function fail(message) {
    console.error(message);
    process.exit(1);
}

let values;
try {
    ({ values } = parseArgs({ options: { port: { type: 'string' }, host: { type: 'string' }, 'no-links': { type: 'boolean' }, 'local-links': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }));
} catch (error) { fail(`${error.message}\n\n${HELP}`); }
if (values.help) { console.log(HELP); process.exit(0); }

// The character code of the apostrophe. A port of its own matters: the page stays available offline on its address,
// so on a common port it would later appear in place of another local project.
const port = Number(values.port ?? process.env.PORT ?? 8217);
const host = values.host ?? process.env.HOST ?? '127.0.0.1';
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
