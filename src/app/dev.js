import { isEmoji } from './blocks.js';
import { cleanText, linkFor, plainText } from './links.js';

const escapeText = text => text.replace(/\\/g, '\\\\').replace(/([*`\[\]])/g, '\\$1').replace(/&(?=#?\w+;)/g, '&amp;').replace(/</g, '&lt;')
    .replace(/~~/g, '\\~\\~').replace(/(^|[\s(“"'])_/g, '$1\\_').replace(/_(?=[\s).,;:!?”"']|$)/g, '\\_');
const escapeAddress = address => address.replaceAll('(', '%28').replaceAll(')', '%29');
const isLiquid = text => /\{\{|\{%/.test(text);
const DROPPED = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'svg', 'NOSCRIPT']);
const MARKS = { STRONG: '**', B: '**', EM: '*', I: '*', CITE: '*', DEL: '~~', S: '~~', STRIKE: '~~' };
// Two trailing spaces break the line in every Markdown dialect.
const LINE_BREAK = '  \n';

// DEV allows letters and digits only and has its own names for these.
const TAG_NAMES = { 'c++': 'cpp', 'c#': 'csharp', 'f#': 'fsharp', '.net': 'dotnet' };

export function devTags(tags) {
    return [...new Set(tags.map(tag => TAG_NAMES[tag.trim().toLowerCase()] || tag.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean))].slice(0, 4);
}

function inline(source, context) {
    let out = '';
    for (const node of source.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) { out += escapeText(cleanText(node.data)); continue; }
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = node.tagName;
        if (DROPPED.has(tag)) continue;
        if (tag === 'IMG') { if (isEmoji(node)) out += node.alt; continue; }
        if (tag === 'BR') { out += LINE_BREAK; continue; }
        if (tag === 'CODE' || tag === 'SAMP' || tag === 'TT') {
            const code = node.textContent.replace(/\s*\n\s*/g, ' ');
            if (!code) continue;
            const ticks = '`'.repeat(Math.max(0, ...(code.match(/`+/g) || []).map(run => run.length)) + 1);
            const span = ticks.length > 1 ? ticks + ' ' + code + ' ' + ticks : ticks + code + ticks;
            out += isLiquid(code) ? '{% raw %}' + span + '{% endraw %}' : span;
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
            const href = linkFor(node.getAttribute('href'), context.article, 'dev', context.options);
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
    // A Markdown file may use DEV's own Liquid tags. In a web page the same characters are text.
    return context.article.source === 'html' && isLiquid(text) && !text.includes('{% raw %}') ? '{% raw %}' + text + '{% endraw %}' : text;
}

const indent = text => text.split('\n').map(line => line && '    ' + line).join('\n');

const writers = {
    paragraph: (block, context) => paragraph(block.el, context),
    heading: (block, context) => '#'.repeat(block.level) + ' ' + oneLine(block.el, context),
    caption: (block, context) => '*' + oneLine(block.el, context) + '*',
    rule: () => '---',
    embed: block => block.known ? `{% embed ${block.url} %}` : `[${escapeText(block.url)}](${escapeAddress(block.url)})`,
    quote: (block, context) => write(block.blocks, context).join('\n\n').split('\n').map(line => line ? '> ' + line : '>').join('\n'),
    code(block) {
        const fence = '`'.repeat(Math.max(2, ...(block.text.match(/`+/g) || []).map(run => run.length)) + 1);
        const fenced = fence + block.language + '\n' + block.text + '\n' + fence;
        // DEV reads {{ and {% as Liquid, even inside code, unless the block is marked raw.
        return isLiquid(block.text) ? '{% raw %}\n' + fenced + '\n{% endraw %}' : fenced;
    },
    table(block, context) {
        const cell = source => source ? inline(source, context).trim().replace(/ *\n/g, '<br>').replaceAll('|', '\\|') : '';
        const line = cells => '| ' + cells.join(' | ') + ' |';
        const row = cells => line(block.numeric.map((_, column) => cell(cells[column])));
        return [row(block.head), line(block.numeric.map(right => right ? '---:' : '---')), ...block.rows.map(row)].join('\n');
    },
    image({ entry, caption }, context) {
        const picture = entry.dev ? `![${entry.alt.replace(/([\[\]])/g, '\\$1')}](${escapeAddress(entry.dev)})`
            : `\\[Upload ${entry.label.toLowerCase()} here: ${entry.name}\\]`;
        return caption && plainText(caption) ? picture + '\n\n*' + oneLine(caption, context) + '*' : picture;
    },
    list: (block, context) => block.items.map((item, index) => {
        const box = item.checked === null ? '' : item.checked ? '☑ ' : '☐ ';
        const lead = box + (item.lead ? inline(item.lead, context).trim() : '');
        return (block.ordered ? block.start + index + '. ' : '- ') + lead
            + item.blocks.map(nested => (nested.type === 'list' ? '\n' : '\n\n') + indent(write([nested], context)[0])).join('');
    }).join('\n'),
};

const write = (blocks, context) => blocks.map(block => writers[block.type](block, context));

export function devBody(article, options) {
    const context = { article, options };
    const parts = write(article.blocks, context);
    if (article.lead && plainText(article.lead)) parts.unshift(paragraph(article.lead, context));
    if (article.ending) {
        const holder = document.createElement('span');
        holder.append(article.ending.link.cloneNode(true));
        parts.push('---', article.ending.label + ': ' + oneLine(holder, context));
    }
    return parts.join('\n\n') + '\n';
}

/** The whole post for DEV's basic editor, which reads its fields from the front matter. */
export function devPost(article, options) {
    const tags = devTags(options.tags);
    const front = ['---', 'title: ' + JSON.stringify(article.title), 'published: false'];
    if (article.description) front.push('description: ' + JSON.stringify(article.description));
    if (tags.length) front.push('tags: ' + tags.join(', '));
    if (article.canonical) front.push('canonical_url: ' + article.canonical);
    if (options.cover && article.cover?.dev) front.push('cover_image: ' + article.cover.dev);
    return [...front, '---', '', devBody(article, options)].join('\n');
}
