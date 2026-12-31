import { newArticle } from './article.js';
import { fileNameOf, rawFileUrl, webUrl } from './links.js';
import { readHtml } from './read-html.js';
import { readStory } from './read-medium.js';
import { frontMatter, sourceMarkdown } from './write-markdown.js';
import { field, splitFrontMatter } from './front-matter.js';

const TIMEOUT = 15_000;

/** A link that could not be read. `kind` tells the page which ways out to offer. */
export class LinkError extends Error {
    constructor(kind, message) { super(message); this.kind = kind; }
}

/** What a link points to, judged by its address alone. */
export function kindOfLink(address) {
    const typed = address.trim();
    const url = webUrl(typed) || (/^[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/.test(typed) ? webUrl('https://' + typed) : null);
    if (!url) return null;
    const host = url.hostname.replace(/^www\./, '');
    if (/(?:^|\.)medium\.com$/.test(host) && /-?[0-9a-f]{8,12}\/?$/.test(url.pathname)) return { kind: 'medium', url };
    if (host === 'dev.to' && /^\/[\w-]+\/[\w-]+\/?$/.test(url.pathname)) return { kind: 'dev', url };
    if (rawFileUrl(url).href !== url.href || /\.(?:md|markdown|mdx)$/i.test(url.pathname)) return { kind: 'repository', url };
    return { kind: 'page', url };
}

/** The server this page came from can read a site that does not let other pages read it. A static host cannot. */
async function throughServer(url, signal) {
    const refusal = new LinkError('blocked', 'This site didn’t let this page read the article.');
    if (!/^https?:$/.test(location.protocol)) throw refusal;
    let response;
    try {
        response = await fetch('read?url=' + encodeURIComponent(url), { headers: { 'x-crosspostrophe': '1' }, signal });
    } catch (error) {
        if (signal.aborted) throw error;
        throw new LinkError('failed', 'The link could not be read. Check your connection, or load the article as a file.');
    }
    const answer = response.headers.get('x-crosspostrophe');
    if (!answer) throw refusal;
    if (answer !== 'ok') throw new LinkError(/status 40[13]/.test(await response.clone().text()) ? 'blocked' : 'failed', await response.text());
    return { response, type: response.headers.get('x-read-type') || '', url: response.headers.get('x-read-url') || url };
}

/** Reads an address from the page. The site may not allow that, and then the server helps, if there is one. */
async function readFromPage(url, signal) {
    if (navigator.onLine === false) throw new LinkError('offline', 'You’re offline, so links can’t be read. Files, pasted text and the editor still work.');
    let response;
    try { response = await fetch(url, { credentials: 'omit', signal }); } catch (error) {
        if (signal.aborted) throw error;
        return throughServer(url, signal);
    }
    if (!response.ok) throw new LinkError('failed', `The site answered with status ${response.status}. Check the link.`);
    return { response, type: response.headers.get('content-type') || '', url: response.url || url };
}

/** Tells a web page from Markdown when neither the name nor the server says so. */
export const looksLikeHtml = text => /^\s*(?:<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(text.replace(/^(?:\uFEFF|\s|<!--[\s\S]*?-->|<\?xml[^>]*>)+/, ''));

/** DEV ends a line where its author pressed Enter. Ordinary Markdown needs two spaces for that. */
function keepLineEnds(text) {
    const isText = line => line.trim() && !/^\s*(?:[#>|]|[-*+] |\d+[.)] |```|~~~|<|\{%|!\[|\[\^)|^\s{4}|^\s*(?:-{3,}|\*{3,})\s*$/.test(line);
    let fence = '';
    const lines = text.split('\n');
    return lines.map((line, index) => {
        const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
        if (mark && (!fence || line.trim().startsWith(fence))) { fence = fence ? '' : mark; return line; }
        return !fence && isText(line) && isText(lines[index + 1] || '') && !/ {2}$/.test(line) ? line.trimEnd() + '  ' : line;
    }).join('\n');
}

async function readDevPost(url, signal, read) {
    const [, user, slug] = url.pathname.split('/');
    const { response } = await read(`https://dev.to/api/articles/${user}/${slug}`, signal);
    const post = await response.json();
    const { data, text } = splitFrontMatter(post.body_markdown || '');
    // A description that DEV cut out of the text by itself ends in dots.
    const description = /(?:\.{3}|…)$/.test(post.description || '') ? '' : post.description;
    const markdown = frontMatter({
        title: post.title, subtitle: field(data, 'subtitle'), description: field(data, 'description') || description, tags: Array.isArray(post.tags) ? post.tags : [],
        canonical: post.canonical_url || url.href, cover: field(data, 'cover_image') || post.cover_image || '',
    }) + '\n' + keepLineEnds(text.trim()) + '\n';
    return { text: markdown, from: 'dev', leftOut: ['comments', 'reactions'], linkBase: url.href, imageBase: url.href };
}

/** Medium does not open its pages to other programs. Its feed is meant for them and holds an author's latest stories. */
async function readMediumStory(url, signal, read) {
    const id = /([0-9a-f]{8,12})\/?$/.exec(url.pathname)[1];
    const [, first] = url.pathname.split('/');
    const isOwnHost = !/^(?:www\.)?medium\.com$/.test(url.hostname);
    if (!isOwnHost && first === 'p') throw new LinkError('blocked', 'This short link doesn’t say who wrote the story.');
    const { response } = await read(isOwnHost ? `${url.origin}/feed` : `https://medium.com/feed/${first}`, signal);
    const feed = new DOMParser().parseFromString(await response.text(), 'text/xml');
    const item = [...feed.querySelectorAll('item')].find(entry => entry.querySelector('guid')?.textContent.trim().endsWith(id));
    if (!item) throw new LinkError('blocked', 'Medium’s feed holds only the latest stories, and this one isn’t among them.');
    const html = item.getElementsByTagName('content:encoded')[0]?.textContent;
    if (!html) throw new LinkError('blocked', 'This story is for members only, so Medium’s feed holds just its beginning.');
    const article = newArticle('html');
    article.title = item.querySelector('title').textContent.trim();
    article.tags = [...item.querySelectorAll('category')].map(tag => tag.textContent.trim());
    article.canonical = url.origin + url.pathname;
    article.linkBase = article.imageBase = 'https://medium.com/';
    readStory(new DOMParser().parseFromString(html, 'text/html').body, article);
    return { text: sourceMarkdown(article), files: article.files, from: 'medium', leftOut: ['claps', 'responses', 'author card'], notes: article.notes };
}

async function readPage(url, signal, read) {
    const raw = rawFileUrl(url);
    const { response, type, url: address } = await read(raw.href, signal);
    const text = await response.text();
    const isMarkdownName = /\.(?:md|markdown|mdx|txt)$/i.test(new URL(address).pathname);
    if (looksLikeHtml(text) || (/html/i.test(type) && !isMarkdownName)) {
        const article = readHtml(text, { sourceUrl: address });
        return { text: sourceMarkdown(article), files: article.files, from: article.from || 'page', leftOut: article.leftOut, notes: article.notes };
    }
    // Images sit next to the raw file, while links to neighboring files should open the page a reader would see.
    return { text, from: 'repository', name: fileNameOf(address), linkBase: raw.href === url.href ? address : url.href, imageBase: address };
}

/**
 * Reads the article behind a link as Markdown. Resolves to its text, where it is from and what completes its relative
 * addresses. Rejects with a LinkError, or with an AbortError when `signal` stops it. `read` fetches one address, and outside
 * of a browser it has to be given.
 */
export async function readLink(address, signal, read = readFromPage) {
    const found = kindOfLink(address);
    if (!found) throw new LinkError('typed', 'Enter the full link to an article, such as https://example.com/article.');
    const limit = AbortSignal.timeout(TIMEOUT);
    const both = AbortSignal.any ? AbortSignal.any([signal, limit]) : signal;
    try {
        const article = await { medium: readMediumStory, dev: readDevPost, repository: readPage, page: readPage }[found.kind](found.url, both, read);
        return { ...article, url: found.url.href };
    } catch (error) {
        if (error instanceof LinkError || signal.aborted) throw error;
        if (limit.aborted) throw new LinkError('failed', `${found.url.hostname} took longer than 15 seconds to answer.`);
        throw new LinkError('failed', error.message);
    }
}

/** Reads an image as a Blob. */
export async function readImage(url) {
    const { response, type } = await readFromPage(url, AbortSignal.timeout(TIMEOUT));
    return new Blob([await response.blob()], { type });
}
