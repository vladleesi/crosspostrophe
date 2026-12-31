import { newArticle } from './article.js';
import { collectBlocks } from './blocks.js';
import { addressOf } from './image-entries.js';
import { plainText, webUrl } from './links.js';

// The marks Medium leaves on its text: `pw-` and `data-selectable-paragraph` on a story's page, `graf` in the editor and
// in the files of an export.
const TEXT = '[data-selectable-paragraph], .pw-post-title, .graf';
const KEPT = TEXT + ', figure, [role="separator"], hr';

/** Whether a page, or a part copied out of one, was written by Medium. */
export const isMedium = page => !!page.querySelector('[data-selectable-paragraph], .pw-post-title, .graf--p, section[data-field="body"]');

/** Removes everything between the parts of a story: the author's card, buttons, counters and proposals. */
function prune(parent) {
    for (const node of [...parent.childNodes]) {
        if (node.nodeType === Node.ELEMENT_NODE && node.matches(KEPT)) continue;
        if (node.nodeType === Node.ELEMENT_NODE && node.querySelector(KEPT)) prune(node);
        else node.remove();
    }
}

/**
 * Fills an article from the elements of a story. Medium has two sizes of heading. Its pages call them h2 and h3, its editor,
 * export and feed h3 and h4, and here they are always levels 2 and 3.
 */
export function readStory(body, article) {
    if (!body.querySelector('h2')) {
        body.querySelectorAll('h3, h4').forEach(heading => {
            const moved = body.ownerDocument.createElement(heading.tagName === 'H3' ? 'h2' : 'h3');
            moved.append(...heading.childNodes);
            heading.replaceWith(moved);
        });
    }
    // Medium shows where a section ends with a rule before the text too.
    collectBlocks(body, article);
    const { blocks } = article;
    while (blocks[0]?.type === 'rule') blocks.shift();
    if (!article.title && blocks[0]?.type === 'heading') article.title = plainText(blocks.shift().el);
    if (!article.lead && blocks[0]?.type === 'heading' && blocks[1] && blocks[1].type !== 'heading') article.lead = blocks.shift().el;
    if (blocks[0]?.type === 'image') {
        const { entry, caption } = blocks[0];
        entry.cover = true;
        entry.label = 'Cover';
        article.images.filter(image => !image.cover).forEach((image, index) => { image.label = 'Image ' + (index + 1); });
        article.cover = entry;
        article.coverShown = true;
        blocks.shift();
        if (caption && plainText(caption)) blocks.unshift({ type: 'caption', el: caption });
    }
    return article;
}

/** Reads a story from Medium's page, a part copied out of it, or a file of the export. */
export function readMedium(page, { sourceUrl = null } = {}) {
    const article = newArticle('html');
    const exported = page.querySelector('section[data-field="body"]');
    const body = exported || [...page.querySelectorAll('article')].find(el => el.querySelector(TEXT)) || page.body;
    const link = page.querySelector('.p-canonical')?.getAttribute('href') || page.querySelector('link[rel="canonical"]')?.getAttribute('href');
    article.canonical = webUrl(link)?.href || webUrl(sourceUrl)?.href || null;
    article.linkBase = article.imageBase = 'https://medium.com/';
    article.from = 'medium';
    article.leftOut = exported ? [] : ['claps', 'responses', 'author card'];

    const title = page.querySelector('.pw-post-title, .graf--title, .p-name');
    article.title = title ? plainText(title) : '';
    const subtitle = '.pw-subtitle-paragraph, .graf--subtitle';
    const lead = body.querySelector(subtitle) || page.querySelector('[data-field="subtitle"]');
    if (lead && plainText(lead) !== article.title) article.lead = lead.cloneNode(true);
    prune(body);
    // The export holds the title twice, above the story and in it.
    body.querySelectorAll('.pw-post-title, .graf--title').forEach(item => item.remove());
    if (article.lead) body.querySelector(subtitle)?.remove();
    // A tracking pixel, and the words for a screen reader inside a picture's button.
    body.querySelectorAll('img').forEach(img => { if (/\/_\/stat\?/.test(addressOf(img) || '')) img.remove(); });
    readStory(body, article);
    if (!article.blocks.length) throw new Error('No text of the story was found in what Medium gave. Select the whole story and copy it again.');
    return article;
}
