import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';
import { LinkError, readLink } from './read-link.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cross-origin-opener-policy': 'same-origin' };
const READS_PER_MINUTE = 60;

/** Loads and compresses the built page once, so a request only picks a ready answer. */
async function loadFiles(directory) {
    const files = new Map();
    for (const name of await readdir(directory)) {
        const body = await readFile(join(directory, name));
        const text = extname(name) !== '.png';
        files.set('/' + name, {
            body, type: TYPES[extname(name)] || 'application/octet-stream', etag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`,
            br: text && await promisify(brotliCompress)(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }),
            gzip: text && await promisify(gzip)(body, { level: 9 }),
        });
    }
    files.set('/', files.get('/index.html'));
    return files;
}

function sendFile(request, response, file) {
    const accepted = request.headers['accept-encoding'] || '';
    const encoding = file.br && /\bbr\b/.test(accepted) ? 'br' : file.gzip && /\bgzip\b/.test(accepted) ? 'gzip' : null;
    const headers = { ...SECURITY, 'content-type': file.type, etag: file.etag, 'cache-control': 'no-cache', vary: 'accept-encoding' };
    if (request.headers['if-none-match'] === file.etag) { response.writeHead(304, headers).end(); return; }
    const body = encoding ? file[encoding] : file.body;
    response.writeHead(200, { ...headers, 'content-length': body.length, ...(encoding ? { 'content-encoding': encoding } : {}) });
    response.end(request.method === 'HEAD' ? undefined : body);
}

function createLimiter(limit) {
    const seen = new Map();
    let minute = 0;
    return visitor => {
        const now = Math.floor(Date.now() / 60_000);
        if (now !== minute) { seen.clear(); minute = now; }
        seen.set(visitor, (seen.get(visitor) || 0) + 1);
        return seen.get(visitor) <= limit;
    };
}

/**
 * Creates the server for the built page in `directory`. `links` turns on reading pages for the browser, which it needs
 * for sites that do not let other pages read them. `localLinks` lets that reader open pages on this computer. `articles`
 * holds articles to open in the page, by their secret names. `offline: false` keeps browsers from storing the page, which
 * would otherwise stay on a port that belongs to another program tomorrow.
 */
export async function createApp({ directory, links = true, localLinks = false, readsPerMinute = READS_PER_MINUTE, articles = null, offline = true }) {
    const files = await loadFiles(directory);
    if (!offline) files.delete('/sw.js');
    const allowed = createLimiter(readsPerMinute);

    // A page on another site cannot send this header without a permission this server never gives.
    const isOwnPage = request => request.headers['x-crosspostrophe'] === '1' && ['same-origin', undefined].includes(request.headers['sec-fetch-site']);

    function sendArticle(request, response) {
        // Another site could point its own name at this computer. Its requests still carry that name.
        const isLocal = /^(?:localhost|127\.0\.0\.1):\d+$/.test(request.headers.host || '');
        const article = isLocal && isOwnPage(request) && articles.get(request.headers['x-article']);
        response.writeHead(article ? 200 : 404, { ...SECURITY, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-crosspostrophe': article ? 'ok' : 'error' }).end(article || '{}');
    }

    async function sendLink(request, response, address) {
        const answer = (status, message) => response.writeHead(status, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-crosspostrophe': 'error' }).end(message);
        if (!isOwnPage(request)) return answer(403, 'Only this page can use the link reader.');
        if (!allowed(request.socket.remoteAddress)) return answer(429, 'Too many links in one minute. Wait a little and try again.');
        try {
            const read = await readLink(address, { allowLocal: localLinks });
            // The answer is data for the page's script. Its type and policy keep a browser from running it.
            return response.writeHead(200, {
                ...SECURITY, 'content-type': read.isImage ? 'application/octet-stream' : 'text/plain' + (/charset=[\w-]+/.exec(read.type) ? '; ' + /charset=[\w-]+/.exec(read.type)[0] : ''),
                'content-security-policy': "default-src 'none'; sandbox", 'content-disposition': 'attachment', 'cache-control': 'no-store',
                'content-length': read.body.length, 'x-crosspostrophe': 'ok', 'x-read-type': read.type.replace(/[^\w/;=.+ -]/g, ''), 'x-read-url': read.url,
            }).end(read.body);
        } catch (error) {
            if (!(error instanceof LinkError)) console.error(error);
            return answer(error instanceof LinkError ? error.status : 500, error instanceof LinkError ? error.message : 'The link reader failed.');
        }
    }

    return createServer((request, response) => {
        if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405, { ...SECURITY, allow: 'GET, HEAD' }).end(); return; }
        const url = new URL(request.url.replace(/^\/+/, '/'), 'http://server');
        if (url.pathname === '/read' && links) { sendLink(request, response, url.searchParams.get('url') || ''); return; }
        if (url.pathname === '/article' && articles) { sendArticle(request, response); return; }
        const file = files.get(url.pathname);
        if (file) sendFile(request, response, file);
        else response.writeHead(404, { ...SECURITY, 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
    });
}
