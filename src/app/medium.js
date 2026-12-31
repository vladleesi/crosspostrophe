import { isEmoji } from './blocks.js';
import { cleanText, linkFor, plainText } from './links.js';

// Medium keeps a code block's language when the pasted <pre> names it this way.
const LANGUAGES = {
    kt: 'kotlin', kts: 'kotlin', ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', py: 'python',
    shell: 'bash', sh: 'bash', zsh: 'bash', console: 'bash', html: 'xml', markup: 'xml', svg: 'xml', yml: 'yaml', rs: 'rust', rb: 'ruby',
    golang: 'go', gradle: 'groovy', md: 'markdown', 'c++': 'cpp', cs: 'csharp', 'c#': 'csharp',
};
for (const name of 'kotlin typescript javascript swift java python bash json xml css yaml sql go rust ruby php diff groovy markdown c cpp csharp scss dart scala r lua perl graphql'.split(' ')) LANGUAGES[name] = name;

const DROPPED = new Set(['BUTTON', 'SCRIPT', 'STYLE', 'svg', 'NOSCRIPT']);
const TAGS = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', CITE: 'em' };
const RAISED = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', n: 'ⁿ' };

function inlineNodes(source, context) {
    const out = document.createDocumentFragment();
    for (const node of source.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) { out.append(cleanText(node.data)); continue; }
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = node.tagName;
        if (DROPPED.has(tag)) continue;
        if (tag === 'IMG') { if (isEmoji(node)) out.append(node.alt); continue; }
        if (tag === 'BR') { out.append(document.createElement('br')); continue; }
        if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP' || tag === 'TT') {
            const code = document.createElement('code');
            code.textContent = node.textContent;
            out.append(code);
            continue;
        }
        if (tag === 'SUP' && [...node.textContent.trim()].every(char => RAISED[char])) {
            out.append([...node.textContent.trim()].map(char => RAISED[char]).join(''));
            continue;
        }
        const inner = inlineNodes(node, context);
        let wrapper = TAGS[tag] ? document.createElement(TAGS[tag]) : null;
        if (tag === 'A') {
            const href = linkFor(node.getAttribute('href'), context.article, 'medium', context.options);
            if (href) { wrapper = document.createElement('a'); wrapper.setAttribute('href', href); }
        }
        if (wrapper) { wrapper.append(inner); out.append(wrapper); }
        else if (tag === 'Q') out.append('“', inner, '”');
        else out.append(inner);
    }
    return out;
}

function inline(source, context) {
    const out = inlineNodes(source, context);
    const walker = document.createTreeWalker(out, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    if (texts.length) {
        texts[0].data = texts[0].data.replace(/^\s+/, '');
        texts.at(-1).data = texts.at(-1).data.replace(/\s+$/, '');
    }
    return out;
}

function add(story, tag, content) {
    const element = document.createElement(tag);
    if (content !== undefined) element.append(content);
    story.append(element);
    return element;
}

function addImage(story, entry) {
    if (!entry.medium) { add(story, 'p', `[Paste ${entry.label.toLowerCase()} here: ${entry.name}]`); return; }
    const img = document.createElement('img');
    img.setAttribute('src', entry.medium);
    img.setAttribute('alt', entry.alt);
    add(story, 'p', img);
}

function addCaption(story, source, context) {
    const caption = document.createElement('em');
    caption.append(inline(source, context));
    add(story, 'p', caption);
}

function addList(story, block, context) {
    let list = null;
    const addItems = (items, isInner = false) => items.forEach((item, index) => {
        // Another block between two items ends the list on Medium, so the rest starts a new one.
        if (!list) {
            list = add(story, block.ordered ? 'ol' : 'ul');
            const number = block.start + index;
            if (block.ordered && !isInner && number > 1) list.setAttribute('start', number);
        }
        const line = document.createElement('li');
        if (item.checked !== null) line.append(item.checked ? '☑ ' : '☐ ');
        if (item.lead) line.append(inline(item.lead, context));
        list.append(line);
        for (const nested of item.blocks) {
            if (nested.type === 'list') addItems(nested.items, true);
            else if (nested.type === 'paragraph' && line === list?.lastElementChild) line.append(' ', inline(nested.el, context));
            else { list = null; write(story, [nested], context); }
        }
    });
    addItems(block.items);
}

const writers = {
    paragraph: (story, block, context) => add(story, 'p', inline(block.el, context)),
    // Medium has two heading sizes, which its editor calls h3 and h4.
    heading: (story, block, context) => add(story, block.level <= 2 ? 'h3' : 'h4', inline(block.el, context)),
    caption: (story, block, context) => addCaption(story, block.el, context),
    rule: story => add(story, 'hr'),
    list: addList,
    quote: (story, block, context) => block.blocks.forEach(quoted => {
        // One blockquote per paragraph and no <p> inside: a nested paragraph pastes as an extra empty quote.
        if (quoted.type === 'paragraph') add(story, 'blockquote', inline(quoted.el, context));
        else write(story, [quoted], context);
    }),
    embed(story, block) {
        const link = document.createElement('a');
        link.setAttribute('href', block.url);
        link.textContent = block.url;
        add(story, 'p', link);
    },
    code(story, block) {
        const pre = add(story, 'pre');
        const language = LANGUAGES[block.language.toLowerCase()];
        if (language) {
            pre.setAttribute('data-code-block-mode', '2');
            pre.setAttribute('spellcheck', 'false');
            pre.setAttribute('data-code-block-lang', language);
        }
        const content = document.createElement('span');
        content.className = 'pre--content';
        block.text.split('\n').forEach((line, index) => {
            if (index) content.append(document.createElement('br'));
            // Medium splits a pasted code block at an empty line. One space keeps the block whole.
            content.append(line.trim() ? line : ' ');
        });
        pre.append(content);
    },
    table(story, block, context) {
        const list = add(story, 'ul');
        for (const row of block.rows) {
            const item = document.createElement('li');
            const name = document.createElement('strong');
            name.append(inline(row[0], context));
            item.append(name);
            row.slice(1).forEach((cell, index) => {
                const column = block.head[index + 1] ? plainText(block.head[index + 1]) : '';
                if (!/[.!?:]$/.test(item.textContent)) item.append('.');
                item.append(' ', column ? column + ': ' : '', inline(cell, context));
            });
            if (!/[.!?]$/.test(item.textContent)) item.append('.');
            list.append(item);
        }
    },
    image(story, block, context) {
        addImage(story, block.entry);
        // Medium drops a pasted figure caption, so the caption travels as its own italic line.
        if (block.caption && plainText(block.caption)) addCaption(story, block.caption, context);
    },
};

const write = (story, blocks, context) => blocks.forEach(block => writers[block.type](story, block, context));

/** The story as an element whose HTML Medium's editor takes on paste. */
export function mediumStory(article, options) {
    const context = { article, options };
    const story = document.createElement('div');
    add(story, 'h1', article.title);
    // A small heading directly under the title is Medium's subtitle.
    if (article.lead && plainText(article.lead)) add(story, 'h4', inline(article.lead, context));
    if (options.cover && article.cover) addImage(story, article.cover);
    write(story, article.blocks, context);
    if (article.ending) {
        const holder = document.createElement('span');
        holder.append(article.ending.link.cloneNode(true));
        add(story, 'p', article.ending.label + ': ').append(inline(holder, context));
    }
    return story;
}

/** The same story as plain text, for the clipboard's text format. */
export const storyText = story => [...story.children].map(element => {
    if (element.matches('ul, ol')) return [...element.children].map(item => '• ' + item.textContent).join('\n');
    const copy = element.cloneNode(true);
    copy.querySelectorAll('br').forEach(item => item.replaceWith('\n'));
    return copy.textContent;
}).join('\n\n');
