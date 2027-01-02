import { collectBlocks } from './blocks.js';
import { field, splitFrontMatter } from './front-matter.js';
import { addImage } from './image-entries.js';
import { plainText, webUrl } from './links.js';
import { markdownToHtml } from './markdown.js';

export function newArticle(source) {
    return {
        source, title: '', lead: null, description: '', tags: [], canonical: null, linkBase: null, imageBase: null,
        cover: null, coverShown: false, ending: null, blocks: [], images: [], notes: [], leftOut: [],
        // Images that came inside the page itself, by the name the article uses for them.
        files: new Map(),
        // Relative links met while writing, which no address could complete.
        unresolved: new Set(),
    };
}

const COVER_FIELDS = ['cover_image', 'coverImage', 'cover', 'cover.image', 'image', 'featured_image', 'banner', 'hero_image', 'thumbnail', 'params.cover', 'cover.src'];

/** An image followed by a line that is all emphasis: that line is its caption. */
function joinCaptions(blocks) {
    for (let index = 0; index < blocks.length - 1; index++) {
        const [image, next] = [blocks[index], blocks[index + 1]];
        if (image.type !== 'image' || image.caption || next.type !== 'paragraph') continue;
        const only = next.el.children.length === 1 && next.el.firstElementChild.tagName === 'EM' ? next.el.firstElementChild : null;
        if (!only || plainText(only) !== plainText(next.el)) continue;
        image.caption = only;
        blocks.splice(index + 1, 1);
    }
}

/**
 * Reads the Markdown in the editor into an article. `linkBase` and `imageBase` complete relative addresses of a text that
 * was read from a link. Without them the published address in the front matter does. Never fails: an empty text gives an
 * article without blocks.
 */
export function readArticle(source, { linkBase = null, imageBase = null, name = '', notes = [] } = {}) {
    const { data, text } = splitFrontMatter(source);
    const page = new DOMParser().parseFromString(markdownToHtml(text), 'text/html');
    const article = newArticle('markdown');
    // What reading the original already found worth a look. Its Markdown no longer shows it.
    article.notes.push(...notes);
    article.canonical = webUrl(field(data, 'canonical_url', 'canonicalUrl', 'canonicalURL', 'canonical', 'original_url'))?.href || null;
    article.linkBase = linkBase || article.canonical;
    article.imageBase = imageBase || article.canonical;

    const heading = page.querySelector('h1');
    article.title = field(data, 'title') || (heading ? plainText(heading) : '');
    article.hasTitle = !!article.title;
    // Whether the text itself says the title, so that it is there without the front matter too.
    article.titleInText = !!heading && plainText(heading) === article.title;
    if (article.titleInText) heading.remove();
    if (!article.title) article.title = name.replace(/\.[^.]+$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/[-_]+/g, ' ').trim() || 'Untitled';

    const paragraph = value => Object.assign(page.createElement('p'), { textContent: value });
    article.description = field(data, 'description', 'summary', 'excerpt');
    const subtitle = field(data, 'subtitle', 'subheading');
    article.lead = subtitle ? paragraph(subtitle) : null;
    article.subtitle = subtitle || article.description;
    const tags = data.tags ?? data.keywords ?? data['taxonomies.tags'] ?? [];
    article.tags = (Array.isArray(tags) ? tags : tags.split(tags.includes(',') ? ',' : /\s+/)).map(tag => tag.trim()).filter(Boolean);
    const cover = field(data, ...COVER_FIELDS);
    if (cover) {
        article.cover = addImage(article, cover, { cover: true });
        article.coverShown = true;
    }
    if (/\{\{[<%]/.test(text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ''))) article.notes.push('The text has shortcodes ({{< … >}}). They stay as text, so replace them by hand.');
    collectBlocks(page.body, article);
    joinCaptions(article.blocks);
    return article;
}
