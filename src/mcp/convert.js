import './dom.js'; // First, because the converter looks for a document as soon as it loads.
import { open, realpath } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { readArticle } from '../app/article.js';
import { htmlText } from '../app/html.js';
import { mediumStory } from '../app/medium.js';
import { fromHtml, readFileText } from '../app/read-file.js';
import { kindOfLink, LinkError, looksLikeHtml, readLink } from '../app/read-link.js';
import { listChanges, listTodos } from '../app/todos.js';
import { devPost } from '../app/write-markdown.js';
import { LinkError as Refusal, readLink as readPublicLink } from '../server/read-link.mjs';

const MAX_FILE = 5 * 1024 * 1024;
const ARTICLE = /\.(?:x?html?|md|markdown|mdx|txt)$/i;
const OPTIONS = { cover: true, renameSource: true, wholePage: false };

async function readFile(path) {
    // The real path counts, so a link named like an article can't lead to another kind of file.
    const real = await realpath(resolve(path)).catch(() => { throw new Error(`There is no file at ${resolve(path)}.`); });
    if (!ARTICLE.test(real)) throw new Error('Only Markdown, HTML and text files are read: .md, .markdown, .mdx, .html, .htm, .xhtml, .txt.');
    const file = await open(real, 'r');
    try {
        const { size, isFile } = await file.stat().then(stat => ({ size: stat.size, isFile: stat.isFile() }));
        if (!isFile) throw new Error(`${real} is not a file.`);
        if (size > MAX_FILE) throw new Error('This file is larger than 5 MB.');
        return readFileText((await file.readFile('utf8')).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'), basename(real));
    } finally { await file.close(); }
}

/** Reads an address with the same checks the server makes for its visitors. */
const guarded = allowLocal => async url => {
    try {
        const { body, type, url: address } = await readPublicLink(url, { allowLocal });
        return { response: new Response(body, { headers: { 'content-type': type } }), type, url: address };
    } catch (error) {
        if (!(error instanceof Refusal)) throw error;
        throw new LinkError(/status 40[13]/.test(error.message) ? 'blocked' : 'failed', error.message);
    }
};

async function readFromLink(address, { signal, localLinks }) {
    try {
        const { text, files, ...about } = await readLink(address, signal, guarded(localLinks));
        return { text, files, about };
    } catch (error) {
        if (!(error instanceof LinkError) || error.kind !== 'blocked') throw error;
        const ways = kindOfLink(address)?.kind === 'medium' ? 'Use a file from the posts folder of a Medium export instead.' : 'Save the page as an HTML file and convert that file instead.';
        throw new Error(`${error.message} ${ways}`);
    }
}

const readText = text => looksLikeHtml(text) ? fromHtml(text) : { text: text.replace(/\r\n?/g, '\n'), about: { from: 'text' } };

const writers = {
    markdown: (article, source) => source,
    dev: article => devPost(article, OPTIONS),
    medium: article => mediumStory(article, OPTIONS).innerHTML,
    html: article => htmlText(article, OPTIONS),
};

/**
 * Converts the article in `file`, behind `link` or in `text` for `to`: markdown, dev, medium or html. Resolves to its title,
 * the converted text, what was rewritten, what is left to do by hand, and what was read. Throws an Error with a message for the reader.
 */
export async function convert({ file, link, text, to }, { signal, links = true, localLinks = false }) {
    if ([file, link, text].filter(value => value !== undefined).length !== 1) throw new Error('Give exactly one of file, link and text.');
    if (link !== undefined && !links) throw new Error('This server was started with --no-links, so it reads files and text only.');
    const read = file !== undefined ? await readFile(file) : link !== undefined ? await readFromLink(link, { signal, localLinks }) : readText(text);
    const article = readArticle(read.text, read.about);
    if (!article.blocks.length) throw new Error('There is no article text in this source.');
    const output = writers[to](article, read.text);
    const { tasks, looks } = listTodos(article, { out: to, images: article.images, source: read.text, from: read.about.from });
    return { title: article.title, output, changes: listChanges(article, { out: to, source: read.text }), tasks, looks, read };
}
