import { isEmoji } from './blocks.js';
import { cleanText, linkFor, plainText } from './links.js';

// The same blocks are written in two dialects. `dev` is what DEV's editor takes. `source` is the article as this app
// keeps it: ordinary Markdown that reads back into the same blocks.
const escapeText = (text, dialect) => {
    const escaped = text.replace(/\\/g, '\\\\').replace(/([*`\[\]])/g, '\\$1').replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;')
        .replace(/(^|[\s(“"'])_/g, '$1\\_').replace(/_(?=[\s).,;:!?”"']|$)/g, '\\_');
    // One tilde already strikes text through in GitHub's Markdown, and DEV needs two.
    return dialect === 'source' ? escaped.replace(/~/g, '\\~').replace(/\{(?=%)/g, '\\{') : escaped.replace(/~~/g, '\\~\\~');
};
// GitHub's Markdown turns a bare address into a link. In the page it was text.
const escapeBareLinks = text => text.replace(/\b(https?):\/\//gi, '$1\\://').replace(/\bwww\.(?=\w)/gi, match => match.slice(0, 3) + '\\.').replace(/(?<=\w)@(?=\w)/g, '\\@');
const escapeAddress = address => address.replaceAll('(', '%28').replaceAll(')', '%29').replaceAll(' ', '%20');
const escapeAlt = alt => alt.replace(/([\[\]])/g, '\\$1');
const isLiquid = text => /\{\{|\{%/.test(text);
const DROPPED = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'svg', 'NOSCRIPT']);
const MARKS = { STRONG: '**', B: '**', EM: '*', I: '*', CITE: '*', DEL: '~~', S: '~~', STRIKE: '~~' };
// Two trailing spaces break the line in ordinary Markdown. DEV breaks at every line end, so there they would add an empty line.
const LINE_BREAK = { source: '  \n', dev: '\n' };
// DEV allows letters and digits only and has its own names for these.
const TAG_NAMES = { 'c++': 'cpp', 'c#': 'csharp', 'f#': 'fsharp', '.net': 'dotnet' };

export function devTags(tags) {
    return [...new Set(tags.map(tag => TAG_NAMES[tag.trim().toLowerCase()] || tag.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean))].slice(0, 4);
}

function addressOf(node, { article, dialect, options }) {
    const href = node.getAttribute('href');
    const complete = linkFor(href, article, dialect, options);
    // The source keeps a link that nothing can complete yet. A published address may do it later.
    return complete || (dialect === 'source' && href && !/^\s*(?:javascript|data|vbscript):/i.test(href) ? href : null);
}

function inline(source, context) {
    let out = '';
    for (const node of source.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
            const text = escapeText(cleanText(node.data), context.dialect);
            out += context.dialect === 'source' && !node.parentElement?.closest('a') ? escapeBareLinks(text) : text;
            continue;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = node.tagName;
        if (DROPPED.has(tag)) continue;
        if (tag === 'IMG') { if (isEmoji(node)) out += node.alt; continue; }
        if (tag === 'BR') { out += LINE_BREAK[context.dialect]; continue; }
        if (tag === 'CODE' || tag === 'SAMP' || tag === 'TT') {
            const code = node.textContent.replace(/\s*\n\s*/g, ' ');
            if (!code) continue;
            const ticks = '`'.repeat(Math.max(0, ...(code.match(/`+/g) || []).map(run => run.length)) + 1);
            const span = ticks.length > 1 ? ticks + ' ' + code + ' ' + ticks : ticks + code + ticks;
            out += context.dialect === 'dev' && isLiquid(code) ? '{% raw %}' + span + '{% endraw %}' : span;
            continue;
        }
        const inner = inline(node, context);
        // Emphasis marks must touch the words, so spaces at the edges move outside them.
        const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
        if (!core) { out += inner; continue; }
        if (MARKS[tag]) out += before + MARKS[tag] + core + MARKS[tag] + after;
        else if (tag === 'KBD' || tag === 'SUP' || tag === 'SUB') out += `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
        else if (tag === 'Q') out += '“' + inner + '”';
        else if (tag === 'A') {
            const href = addressOf(node, context);
            out += href ? before + '[' + core + '](' + escapeAddress(href) + ')' + after : inner;
        } else out += inner;
    }
    return out;
}

const oneLine = (source, context) => inline(source, context).trim().replace(/\s*\n/g, ' ');

// A paragraph that starts like a heading, a list or a quote would become one.
function paragraph(source, context) {
    const text = inline(source, context).trim().split('\n').map(line => line.replace(/^ +/, '')
        .replace(/^(\d+)([.)]) /, '$1\\$2 ').replace(/^([#>+-])(?=\s|$)/, '\\$1').replace(/^(?=(?:-{3,}|={3,})\s*$)/, '\\')).join('\n');
    return context.dialect === 'dev' && isLiquid(text) && !text.includes('{% raw %}') ? '{% raw %}' + text + '{% endraw %}' : text;
}

const indent = text => text.split('\n').map(line => line && '    ' + line).join('\n');

function picture(entry, { dialect }) {
    if (dialect === 'source') {
        const image = `![${escapeAlt(entry.alt)}](${escapeAddress(entry.src || entry.address)})`;
        return entry.full ? `[${image}](${escapeAddress(entry.full)})` : image;
    }
    return entry.dev ? `![${escapeAlt(entry.alt)}](${escapeAddress(entry.dev)})` : `\\[Upload ${entry.label.toLowerCase()} here: ${entry.hint}\\]`;
}

const writers = {
    paragraph: (block, context) => paragraph(block.el, context),
    heading: (block, context) => '#'.repeat(block.level) + ' ' + oneLine(block.el, context),
    caption: (block, context) => '*' + oneLine(block.el, context) + '*',
    rule: () => '---',
    embed: block => block.tag || (block.known ? `{% embed ${block.url} %}` : `[${escapeText(block.url)}](${escapeAddress(block.url)})`),
    liquid: block => block.tag,
    quote: (block, context) => write(block.blocks, context).join('\n\n').split('\n').map(line => line ? '> ' + line : '>').join('\n'),
    code(block, { dialect }) {
        const fence = '`'.repeat(Math.max(2, ...(block.text.match(/`+/g) || []).map(run => run.length)) + 1);
        const fenced = fence + block.language + '\n' + block.text + '\n' + fence;
        // DEV reads {{ and {% as Liquid, even inside code, unless the block is marked raw.
        return dialect === 'dev' && isLiquid(block.text) ? '{% raw %}\n' + fenced + '\n{% endraw %}' : fenced;
    },
    table(block, context) {
        const cell = source => source ? inline(source, context).trim().replace(/ *\n/g, '<br>').replaceAll('|', '\\|') : '';
        const line = cells => '| ' + cells.join(' | ') + ' |';
        const row = cells => line(block.numeric.map((_, column) => cell(cells[column])));
        return [row(block.head), line(block.numeric.map(right => right ? '---:' : '---')), ...block.rows.map(row)].join('\n');
    },
    image({ entry, caption }, context) {
        const image = picture(entry, context);
        return caption && plainText(caption) ? image + '\n\n*' + oneLine(caption, context) + '*' : image;
    },
    list: (block, context) => block.items.map((item, index) => {
        const box = item.checked === null ? '' : context.dialect === 'source' ? (item.checked ? '[x] ' : '[ ] ') : item.checked ? '☑ ' : '☐ ';
        const lead = box + (item.lead ? inline(item.lead, context).trim() : '');
        return (block.ordered ? block.start + index + '. ' : '- ') + lead
            + item.blocks.map(nested => (nested.type === 'list' ? '\n' : '\n\n') + indent(write([nested], context)[0])).join('');
    }).join('\n'),
};

const write = (blocks, context) => blocks.map(block => writers[block.type](block, context));

export function devBody(article, options) {
    const context = { article, options, dialect: 'dev' };
    const parts = write(article.blocks, context);
    if (article.lead && plainText(article.lead)) parts.unshift(paragraph(article.lead, context));
    return parts.join('\n\n') + '\n';
}

/** The whole post for DEV, which reads its fields from the front matter in both of its editors. */
export function devPost(article, options) {
    const tags = devTags(article.tags);
    const front = ['---', 'title: ' + JSON.stringify(article.title), 'published: false'];
    if (article.description) front.push('description: ' + JSON.stringify(article.description));
    if (tags.length) front.push('tags: ' + tags.join(', '));
    if (article.canonical) front.push('canonical_url: ' + article.canonical);
    if (options.cover && article.cover?.dev) front.push('cover_image: ' + article.cover.dev);
    return [...front, '---', '', devBody(article, options)].join('\n');
}

const plainYaml = /^[\p{L}\p{N}(/][^#:"'\n]*(?::(?=\S)[^#:"'\n]*)*$/u;
const yaml = value => plainYaml.test(value) && !/\s$/.test(value) && !/^(?:true|false|null|yes|no|[\d.]+)$/i.test(value) ? value : JSON.stringify(value);

/** Front matter for the fields that hold something. */
export function frontMatter({ title, subtitle, description, tags = [], canonical, cover }) {
    const lines = [['title', title], ['subtitle', subtitle], ['description', description], ['tags', tags.length && tags], ['canonical_url', canonical], ['cover', cover]]
        .filter(([, value]) => value)
        .map(([name, value]) => `${name}: ${Array.isArray(value) ? '[' + value.map(item => yaml(item).includes(',') ? JSON.stringify(item) : yaml(item)).join(', ') + ']' : yaml(value)}`);
    return ['---', ...lines, '---', ''].join('\n');
}

/** An article read from a page, as the Markdown this app edits. */
export function sourceMarkdown(article) {
    const context = { article, options: {}, dialect: 'source' };
    const parts = write(article.blocks, context);
    if (article.ending) {
        const holder = document.createElement('span');
        holder.append(article.ending.link.cloneNode(true));
        parts.push('---', escapeText(article.ending.label) + ': ' + oneLine(holder, context));
    }
    const cover = article.cover && article.coverShown ? article.cover.src || article.cover.address : '';
    return frontMatter({ title: article.title, subtitle: article.lead ? plainText(article.lead) : '', description: article.description, tags: article.tags, canonical: article.canonical, cover })
        + '\n' + parts.join('\n\n') + '\n';
}
