import { addImage, addressOf } from './image-entries.js';
import { cleanText, plainText, webUrl } from './links.js';

const INLINE = new Set(('A ABBR B BDI BDO BIG BR CITE CODE DATA DEL DFN EM FONT I IMG INS KBD LABEL MARK PICTURE Q S SAMP SMALL SPAN '
    + 'STRIKE STRONG SUB SUP TIME TT U VAR WBR').split(' '));
const BLOCKS = 'p,div,section,article,h1,h2,h3,h4,h5,h6,ul,ol,dl,pre,table,blockquote,figure,hr,iframe,video,audio,details';
const SKIPPED = new Set('SCRIPT STYLE NOSCRIPT TEMPLATE BUTTON FORM INPUT SELECT NAV FOOTER LINK META'.split(' '));
const CALLOUT = /(?:^|[\s_-])(?:note|callout|admonition|alert|notice|tip|warning|hint)(?:[\s_-]|$)/i;
// Parts of a page template that often sit inside the element with the article's text.
const FURNITURE = /(?:^|\s)(?:share|sharing|sharedaddy|social-share|share-buttons|related|related-posts|newsletter|comments|post-navigation|breadcrumbs?|toc|table-of-contents|screen-reader-text|sr-only|visually-hidden)(?:\s|$)/i;
const GITHUB_ALERT = /^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/;

const isSkipped = el => SKIPPED.has(el.tagName) || el.hidden || el.getAttribute('aria-hidden') === 'true'
    || /display:\s*none/i.test(el.getAttribute('style') || '') || FURNITURE.test(el.className?.baseVal ?? el.className);
const isInline = el => INLINE.has(el.tagName) && !el.querySelector(BLOCKS);
export const isEmoji = img => /(?:^|\s)(?:emoji|wp-smiley)(?:\s|$)/.test(img.className);

/** Reads the children of `parent` into the article's blocks. Every block type here has a writer in medium.js and dev.js. */
export function collectBlocks(parent, article, blocks = article.blocks) {
    const page = parent.ownerDocument;
    let run = null;
    const endRun = () => {
        if (run) addParagraph(run, article, blocks);
        run = null;
    };
    for (const node of parent.childNodes) {
        const isElement = node.nodeType === Node.ELEMENT_NODE;
        if (!isElement && node.nodeType !== Node.TEXT_NODE) continue;
        if (!isElement || isInline(node)) {
            // Loose text and inline elements between blocks form a paragraph of their own.
            if (isElement ? isSkipped(node) : !run && !node.data.trim()) continue;
            (run ||= page.createElement('p')).append(node.cloneNode(true));
            continue;
        }
        endRun();
        if (!isSkipped(node)) collectElement(node, article, blocks);
    }
    endRun();
}

function collectElement(el, article, blocks) {
    const tag = el.tagName;
    if (tag === 'P' && !el.querySelector(BLOCKS)) addParagraph(el, article, blocks);
    else if (/^H[1-6]$/.test(tag)) addHeading(el, article, blocks);
    else if (tag === 'PRE') blocks.push(codeBlock(el, el));
    else if (tag === 'BLOCKQUOTE' || tag === 'DL' || (/^(?:DIV|ASIDE|SECTION)$/.test(tag) && CALLOUT.test(el.className))) addQuote(el, article, blocks);
    else if (tag === 'FIGURE') addFigure(el, article, blocks);
    else if (tag === 'TABLE') blocks.push(tableBlock(el, article));
    else if (tag === 'UL' || tag === 'OL') blocks.push(listBlock(el, article));
    else if (tag === 'HR' || el.getAttribute('role') === 'separator') blocks.push({ type: 'rule' });
    else if (tag === 'IFRAME') addEmbed(el, article, blocks);
    else if (tag === 'HEADER' && el.querySelector('h1')) return;
    else if (tag === 'DETAILS') {
        const summary = el.querySelector(':scope > summary');
        if (summary) blocks.push({ type: 'paragraph', el: labelled(summary) });
        const rest = el.cloneNode(true);
        rest.querySelector(':scope > summary')?.remove();
        collectBlocks(rest, article, blocks);
    } else if (/^(?:VIDEO|AUDIO|CANVAS|OBJECT|EMBED|MATH|SVG)$/i.test(tag)) {
        article.notes.push(`A <${tag.toLowerCase()}> element was left out. Add it by hand.`);
    } else if (isBareCode(el)) blocks.push(codeBlock(el, el));
    else if (isCodeWrapper(el)) blocks.push(codeBlock([...el.querySelectorAll('pre')].at(-1), el));
    else collectBlocks(el, article, blocks);
}

// DEV's own tags, one per line. Their addresses matter on Medium, which embeds a plain link.
const EMBEDDED = {
    embed: value => value, gist: value => value, codepen: value => value, codesandbox: value => value.includes('://') ? value : 'https://codesandbox.io/s/' + value,
    youtube: value => value.includes('://') ? value : 'https://www.youtube.com/watch?v=' + value, vimeo: value => value.includes('://') ? value : 'https://vimeo.com/' + value,
    github: value => value.includes('://') ? value : 'https://github.com/' + value,
};

function addLiquid(tag, blocks) {
    const [, name, value] = /^\{%-?\s*(\w+)\s*([\s\S]*?)\s*-?%\}$/.exec(tag) || [];
    // The marks around code that holds braces are written again for DEV where they are needed.
    if (!name || name === 'raw' || name === 'endraw') return;
    const url = EMBEDDED[name] && webUrl(EMBEDDED[name](value.split(/\s+/)[0]));
    blocks.push(url ? { type: 'embed', url: url.href, known: true, tag } : { type: 'liquid', name, label: name === 'details' ? value : '', tag });
}

function addParagraph(el, article, blocks) {
    if (el.dataset.liquid) { addLiquid(el.dataset.liquid, blocks); return; }
    if (el.textContent.trim() || el.querySelector('img.emoji')) blocks.push({ type: 'paragraph', el });
    for (const img of el.querySelectorAll('img')) addImageBlock(img, null, article, blocks);
}

function addHeading(el, article, blocks) {
    const heading = el.cloneNode(true);
    // Permalink marks beside a heading, such as "#" or "¶".
    heading.querySelectorAll('a').forEach(link => { if (/^[#¶§🔗\s]*$/u.test(link.textContent) && !link.querySelector('img')) link.remove(); });
    const text = plainText(heading);
    if (!text || ((el.tagName === 'H1' || !blocks.length) && text === article.title)) return;
    blocks.push({ type: 'heading', level: Math.max(2, Number(el.tagName[1])), el: heading });
}

/** A copy of an element's content set in bold, used for labels that carry a structure the two sites do not have. */
function labelled(source) {
    const line = source.ownerDocument.createElement('p');
    const bold = source.ownerDocument.createElement('strong');
    bold.append(...source.cloneNode(true).childNodes);
    line.append(bold);
    return line;
}

function addQuote(el, article, blocks) {
    const quoted = [];
    if (el.tagName === 'DL') {
        for (const child of el.querySelectorAll('dt, dd')) {
            if (child.tagName === 'DT') quoted.push({ type: 'paragraph', el: labelled(child) });
            else collectBlocks(child, article, quoted);
        }
    } else collectBlocks(el, article, quoted);
    const first = quoted[0]?.type === 'paragraph' && quoted[0].el;
    const alert = first && GITHUB_ALERT.exec(first.textContent);
    if (alert) {
        const label = first.ownerDocument.createElement('p');
        label.textContent = alert[1][0] + alert[1].slice(1).toLowerCase();
        const text = first.cloneNode(true);
        text.firstChild.data = text.firstChild.data.replace(GITHUB_ALERT, '');
        quoted.splice(0, 1, { type: 'paragraph', el: labelled(label) }, ...(plainText(text) ? [{ type: 'paragraph', el: text }] : []));
    }
    if (quoted.length) blocks.push({ type: 'quote', blocks: quoted });
}

function addFigure(el, article, blocks) {
    const caption = el.querySelector('figcaption');
    const imgs = [...el.querySelectorAll('img')];
    const pre = el.querySelector('pre');
    if (pre) blocks.push(codeBlock(pre, el));
    else if (imgs.length && !el.querySelector('table')) {
        imgs.forEach((img, index) => addImageBlock(img, index === imgs.length - 1 ? caption : null, article, blocks));
    } else {
        const rest = el.cloneNode(true);
        rest.querySelectorAll('figcaption').forEach(item => item.remove());
        collectBlocks(rest, article, blocks);
        if (caption && plainText(caption)) blocks.push({ type: 'caption', el: caption });
    }
}

function addImageBlock(img, caption, article, blocks) {
    if (isEmoji(img) || img.getAttribute('width') === '1') return;
    const address = addressOf(img);
    if (!address) return;
    const entry = addImage(article, address, { alt: cleanText(img.getAttribute('alt') || '').trim(), full: img.closest('a')?.getAttribute('href') });
    if (!caption && img.title && article.source === 'markdown') {
        caption = img.ownerDocument.createElement('p');
        caption.textContent = img.title;
    }
    blocks.push({ type: 'image', entry, caption });
}

const languageIn = names => names.map(name => /^(?:lang(?:uage)?|highlight-source|brush:?)-?(.+)$/i.exec(name)?.[1]).find(Boolean);

// Highlighters wrap a block in one or more elements, sometimes with a table that holds the line numbers.
const isCodeWrapper = el => el.tagName === 'DIV' && !!el.querySelector('pre') && /highlight|codeblock|code-block|code_block|rouge|prism/i.test(el.className)
    && !el.querySelector('p, h2, h3, ul, ol, blockquote');

// Some documentation tools put code into a plain <div>, where only its class tells that line breaks matter.
const isBareCode = el => el.tagName === 'DIV' && /(?:^|\s)code-?block(?:\s|$)/i.test(el.className) && !el.querySelector('pre, p, div, ul, table') && /\S/.test(el.textContent);

function codeBlock(pre, wrapper) {
    const copy = pre.cloneNode(true);
    copy.querySelectorAll('button, .lineno, .linenos, .gutter, .line-numbers-rows, .ln, .lnt').forEach(item => item.remove());
    copy.querySelectorAll('br').forEach(item => item.replaceWith('\n'));
    const code = copy.querySelector('code');
    const near = [pre, pre.querySelector('code'), pre.parentElement, wrapper, wrapper.querySelector('[data-lang], [data-language]')].filter(Boolean);
    const language = near.map(el => el.getAttribute('data-lang') || el.getAttribute('data-language') || el.getAttribute('data-code-block-lang') || languageIn([...el.classList])).find(Boolean) || '';
    // One <code> per line is common, so several of them are read together.
    const source = code && copy.querySelectorAll('code').length === 1 ? code : copy;
    return { type: 'code', language: /^(?:text|plain|plaintext|none|fallback)$/i.test(language) ? '' : language, text: source.textContent.replace(/^\n/, '').replace(/\s+$/, '') };
}

function listBlock(el, article) {
    const items = [...el.children].filter(child => child.tagName === 'LI').map(li => {
        const blocks = [];
        const box = li.querySelector('input[type="checkbox"]');
        collectBlocks(li, article, blocks);
        const lead = blocks[0]?.type === 'paragraph' ? blocks.shift().el : null;
        return { lead, blocks, checked: box ? box.hasAttribute('checked') : null };
    });
    return { type: 'list', ordered: el.tagName === 'OL', start: Number(el.getAttribute('start')) || 1, items };
}

function tableBlock(table, article) {
    const rowsOf = section => [...(section?.rows || [])].map(row => [...row.cells]);
    let rows = [...table.tBodies].flatMap(rowsOf);
    let head = rowsOf(table.tHead)[0];
    if (!head && rows[0]?.every(cell => cell.tagName === 'TH')) [head, ...rows] = rows;
    if (table.querySelector('img')) article.notes.push('A table holds images. They were left out, so add them by hand.');
    if (table.querySelector('[colspan]:not([colspan="1"]), [rowspan]:not([rowspan="1"])')) article.notes.push('A table has merged cells. Check its columns.');
    const width = Math.max(head?.length || 0, ...rows.map(row => row.length));
    const isRight = cell => cell && (cell.classList.contains('num') || cell.getAttribute('align') === 'right' || /text-align:\s*right/i.test(cell.getAttribute('style') || ''));
    return { type: 'table', head: head || [], rows, numeric: Array.from({ length: width }, (_, column) => [head || [], ...rows].some(row => isRight(row[column]))) };
}

function addEmbed(frame, article, blocks) {
    const url = webUrl(frame.getAttribute('src') || frame.getAttribute('data-src'), article.linkBase);
    if (!url) return;
    const video = /(?:^|\.)youtube(?:-nocookie)?\.com$/.test(url.hostname) && /^\/embed\/([\w-]{6,})/.exec(url.pathname);
    const vimeo = url.hostname === 'player.vimeo.com' && /^\/video\/(\d+)/.exec(url.pathname);
    const pen = /(?:^|\.)codepen\.io$/.test(url.hostname) && /^\/([^/]+)\/embed\/(?:preview\/)?([^/]+)/.exec(url.pathname);
    const known = video ? 'https://www.youtube.com/watch?v=' + video[1] : vimeo ? 'https://vimeo.com/' + vimeo[1]
        : pen ? `https://codepen.io/${pen[1]}/pen/${pen[2]}` : null;
    blocks.push({ type: 'embed', url: known || url.href, known: !!known });
}
