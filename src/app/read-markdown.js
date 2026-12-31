import { collectBlocks } from './blocks.js';
import { field, splitFrontMatter } from './front-matter.js';
import { addImage } from './image-entries.js';
import { plainText, webUrl } from './links.js';
import { markdownToHtml } from './markdown.js';
import { newArticle } from './read-html.js';

/** Reads a Markdown file into an article. The options are those of `readHtml`, plus the file's name as a last title. */
export function readMarkdown(source, { address = null, sourceUrl = null, rawUrl = sourceUrl, fileName = '' } = {}) {
    const { data, text } = splitFrontMatter(source);
    // MDX files begin with imports, which are code for the site that shows them.
    const prose = /\.mdx$/i.test(fileName) ? text.replace(/^(?:\s*(?:import|export)\s.*\n)+/, '') : text;
    const page = new DOMParser().parseFromString(markdownToHtml(prose), 'text/html');
    const article = newArticle('markdown');
    const published = webUrl(address) || webUrl(field(data, 'canonical_url', 'canonicalUrl', 'canonicalURL', 'canonical', 'original_url'));
    article.canonical = published?.href || null;
    // Images sit next to the raw file, while links to neighboring files should open the page a reader would see.
    article.linkBase = sourceUrl || article.canonical;
    article.imageBase = rawUrl || article.canonical;

    const heading = page.querySelector('h1');
    article.title = field(data, 'title') || (heading ? plainText(heading) : '');
    if (heading && plainText(heading) === article.title) heading.remove();
    if (!article.title) {
        article.title = fileName.replace(/\.[^.]+$/, '').replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/[-_]+/g, ' ').trim() || 'Untitled';
        article.notes.push('No title found in the file, so its name is used.');
    }
    const subtitle = field(data, 'subtitle', 'subheading');
    if (subtitle) {
        article.lead = page.createElement('p');
        article.lead.textContent = subtitle;
    }
    article.description = field(data, 'description', 'summary', 'excerpt');
    const tags = data.tags ?? data.keywords ?? data['taxonomies.tags'] ?? [];
    article.tags = Array.isArray(tags) ? tags : tags.split(/[,\s]+/);
    const cover = field(data, 'cover_image', 'coverImage', 'cover', 'cover.image', 'image', 'featured_image', 'banner', 'hero_image', 'thumbnail', 'params.cover', 'cover.src');
    if (cover) {
        article.cover = addImage(article, cover, { cover: true });
        article.coverShown = true;
    }
    if (/\{\{[<%]/.test(text.replace(/```[\s\S]*?```|`[^`\n]*`/g, ''))) article.notes.push('The file has shortcodes ({{< … >}}). They stay as text, so replace them by hand.');

    collectBlocks(page.body, article);
    if (!article.blocks.length) throw new Error('This Markdown file has no text.');
    return article;
}

/** Tells Markdown from a web page when neither the file name nor the server says so. */
export const looksLikeHtml = text => /^\s*(?:<!doctype html|<html[\s>]|<head[\s>]|<body[\s>])/i.test(text.replace(/^(?:\uFEFF|\s|<!--[\s\S]*?-->|<\?xml[^>]*>)+/, ''));
