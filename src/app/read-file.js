import { readHtml } from './read-html.js';
import { looksLikeHtml } from './read-link.js';
import { sourceMarkdown } from './write-markdown.js';

/** Turns HTML into the Markdown the editor holds. Throws with a message for the reader when it has no article. */
export function fromHtml(html, isPart = false) {
    const read = readHtml(html, { isPart });
    return { text: sourceMarkdown(read), files: read.files, about: { from: read.from || (isPart ? 'copy' : 'file'), leftOut: read.leftOut, notes: read.notes } };
}

/** Reads the text of a Markdown or HTML file. The name decides which of the two it is, or else the text does. */
export function readFileText(text, name) {
    const isHtml = /\.x?html?$/i.test(name) || (!/\.(?:md|markdown|mdx)$/i.test(name) && looksLikeHtml(text));
    const read = isHtml ? fromHtml(text) : { text: /\.mdx$/i.test(name) ? text.replace(/^(?:\s*(?:import|export)\s.*\n)+/, '') : text, about: { from: 'file', leftOut: [] } };
    return { ...read, about: { ...read.about, name } };
}
