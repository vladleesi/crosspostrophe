import { rawFileUrl, webUrl } from './links.js';

const TIMEOUT = 15_000;

/** The server this page came from can read a site that does not let other pages read it. A static host cannot. */
async function throughServer(url) {
    const refusal = 'This site doesn’t let other pages read it. Save the article as a file and load that, or run crosspostrophe on your computer, where it can read such links.';
    if (!/^https?:$/.test(location.protocol)) throw new Error(refusal);
    let response;
    try {
        response = await fetch('read?url=' + encodeURIComponent(url), { headers: { 'x-crosspostrophe': '1' }, signal: AbortSignal.timeout(TIMEOUT) });
    } catch { throw new Error('The link could not be read. Check your connection, or load the article as a file.'); }
    const answer = response.headers.get('x-crosspostrophe');
    if (!answer) throw new Error(refusal);
    if (answer !== 'ok') throw new Error(await response.text());
    return { response, type: response.headers.get('x-read-type') || '', url: response.headers.get('x-read-url') || url };
}

async function read(url) {
    let response;
    try { response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT) }); } catch { return throughServer(url); }
    if (!response.ok) throw new Error(`The site answered with status ${response.status}. Check the link.`);
    return { response, type: response.headers.get('content-type') || '', url: response.url || url };
}

/** Reads an article's text. Resolves to the text, its type, the page's address and the address of the raw file. */
export async function readArticleLink(address) {
    const typed = address.trim();
    const page = webUrl(typed) || (/^[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/.test(typed) ? webUrl('https://' + typed) : null);
    if (!page) throw new Error('Enter the full link to an article, such as https://example.com/article.');
    if (navigator.onLine === false) throw new Error('You’re offline, so links can’t be read. Files still work.');
    const raw = rawFileUrl(page);
    const { response, type, url } = await read(raw.href);
    // A page that moved is resolved from its new place. A raw file keeps the page a reader would open.
    return { text: await response.text(), type, rawUrl: url, sourceUrl: raw.href === page.href ? url : page.href, typed: page.href };
}

/** Reads an image as a Blob. */
export async function readImage(url) {
    const { response, type } = await read(url);
    return new Blob([await response.blob()], { type });
}
