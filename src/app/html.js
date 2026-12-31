import { isEmoji } from './blocks.js';
import { cleanText, linkFor, plainText } from './links.js';

// Elements are built in a document of their own, so a picture is not loaded before it is shown.
const page = document.implementation.createHTMLDocument('');

const DROPPED = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'svg', 'NOSCRIPT', 'INPUT']);
const TAGS = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', CITE: 'cite', DEL: 'del', S: 'del', STRIKE: 'del', KBD: 'kbd', SUP: 'sup', SUB: 'sub', Q: 'q', SAMP: 'samp', MARK: 'mark' };

function inline(source, context) {
    const out = page.createDocumentFragment();
    for (const node of source.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) { out.append(cleanText(node.data)); continue; }
        if (node.nodeType !== Node.ELEMENT_NODE || DROPPED.has(node.tagName)) continue;
        const tag = node.tagName;
        if (tag === 'IMG') { if (isEmoji(node)) out.append(node.alt); continue; }
        if (tag === 'BR') { out.append(page.createElement('br')); continue; }
        if (tag === 'CODE' || tag === 'TT') { out.append(Object.assign(page.createElement('code'), { textContent: node.textContent })); continue; }
        let wrapper = TAGS[tag] ? page.createElement(TAGS[tag]) : null;
        if (tag === 'A') {
            const href = linkFor(node.getAttribute('href'), context.article, 'html', context.options);
            if (href) { wrapper = page.createElement('a'); wrapper.setAttribute('href', href); }
        }
        if (wrapper) { wrapper.append(inline(node, context)); out.append(wrapper); } else out.append(inline(node, context));
    }
    // Text begins and ends without the spaces of the source around it.
    if (out.firstChild?.nodeType === Node.TEXT_NODE && source.nodeType === Node.ELEMENT_NODE && /^(?:P|LI|H\d|TD|TH|FIGCAPTION)$/.test(source.tagName)) out.firstChild.data = out.firstChild.data.trimStart();
    return out;
}

const make = (tag, ...content) => { const element = page.createElement(tag); element.append(...content); return element; };

const writers = {
    paragraph: (block, context) => make('p', inline(block.el, context)),
    heading: (block, context) => make('h' + block.level, inline(block.el, context)),
    caption: (block, context) => make('p', make('em', inline(block.el, context))),
    rule: () => make('hr'),
    liquid: block => block.label ? make('p', make('strong', block.label)) : null,
    embed(block) { const link = make('a', block.url); link.setAttribute('href', block.url); return make('p', link); },
    quote: (block, context) => make('blockquote', ...write(block.blocks, context)),
    code(block) {
        const code = make('code', block.text);
        if (block.language) code.className = 'language-' + block.language;
        return make('pre', code);
    },
    table(block, context) {
        const row = (cells, tag) => make('tr', ...block.numeric.map((isNumeric, column) => {
            const cell = make(tag, cells[column] ? inline(cells[column], context) : '');
            if (isNumeric && context.options.marksNumbers) cell.className = 'right';
            return cell;
        }));
        return make('table', ...(block.head.length ? [make('thead', row(block.head, 'th'))] : []), make('tbody', ...block.rows.map(cells => row(cells, 'td'))));
    },
    image({ entry, caption }, context) {
        const img = make('img');
        img.setAttribute('src', entry.src || entry.address);
        img.setAttribute('alt', entry.alt);
        return make('figure', img, ...(caption && plainText(caption) ? [make('figcaption', inline(caption, context))] : []));
    },
    list(block, context) {
        const list = make(block.ordered ? 'ol' : 'ul', ...block.items.map(item => make('li',
            item.checked === null ? '' : item.checked ? '☑ ' : '☐ ', item.lead ? inline(item.lead, context) : '', ...write(item.blocks, context))));
        if (block.ordered && block.start > 1) list.setAttribute('start', block.start);
        return list;
    },
};
const write = (blocks, context) => blocks.map(block => writers[block.type](block, context)).filter(Boolean);

/** The article as elements with plain tags: no classes besides a code block's language, and no styles. */
export function htmlBody(article, options) {
    const context = { article, options };
    const body = make('div', make('h1', article.title));
    if (article.lead) body.append(make('p', plainText(article.lead)));
    if (article.cover && options.cover) {
        const cover = make('img');
        cover.setAttribute('src', article.cover.src || article.cover.address);
        cover.setAttribute('alt', article.cover.alt);
        body.append(make('figure', cover));
    }
    body.append(...write(article.blocks, context));
    return body;
}

const NESTING = new Set(['UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'BLOCKQUOTE', 'FIGURE']);
function lines(element, depth) {
    const pad = '  '.repeat(depth);
    const isBranch = NESTING.has(element.tagName) || (element.tagName === 'LI' && [...element.children].some(child => NESTING.has(child.tagName) || child.tagName === 'PRE'));
    if (!isBranch) return [pad + element.outerHTML];
    const open = element.cloneNode(false).outerHTML.replace(/<\/\w+>$/, '');
    const close = `</${element.tagName.toLowerCase()}>`;
    if (element.tagName === 'LI') {
        // The item's own text stays on the line of its tag, and its blocks follow below.
        const text = make('div');
        const blocks = [];
        for (const child of element.childNodes) {
            if (child.nodeType === Node.ELEMENT_NODE && (NESTING.has(child.tagName) || /^(?:PRE|P)$/.test(child.tagName))) blocks.push(child);
            else text.append(child.cloneNode(true));
        }
        return [pad + open + text.innerHTML, ...blocks.flatMap(child => lines(child, depth + 1)), pad + close];
    }
    return [pad + open, ...[...element.children].flatMap(child => lines(child, depth + 1)), pad + close];
}

const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The article as HTML text, one block per line. `wholePage` adds the head that a file of its own needs. */
export function htmlText(article, options) {
    const body = [...htmlBody(article, options).children].flatMap(child => lines(child, 0)).join('\n') + '\n';
    if (!options.wholePage) return body;
    const head = ['<!doctype html>', '<html>', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">', `<title>${escapeHtml(article.title)}</title>`];
    if (article.description) head.push(`<meta name="description" content="${escapeHtml(article.description)}">`);
    if (article.canonical) head.push(`<link rel="canonical" href="${escapeHtml(article.canonical)}">`);
    return [...head, '</head>', '<body>', '<article>', body.trimEnd(), '</article>', '</body>', '</html>', ''].join('\n');
}
