import { newArticle } from './article.js';
import { collectBlocks } from './blocks.js';
import { addImage, addressOf } from './image-entries.js';
import { fileNameOf, plainText, webUrl } from './links.js';
import { isMedium, readMedium } from './read-medium.js';

const BODY = ['[itemprop="articleBody"]', '.article-body', '.entry-content', '.post-content', '.post-body', '.article-content', '.markdown-body', '.e-content', '.prose'];
const LEAD = '.article-lead, [itemprop="alternativeHeadline"], .article-subtitle, .post-subtitle, .entry-subtitle, .subtitle, .standfirst, .dek';
const COVER = '.article-cover, .post-cover, .wp-post-image, .post-thumbnail, .featured-image, .cover-image, .post-hero';

/** How much running text an element holds, without the parts that frame an article. */
const proseLength = el => [...el.querySelectorAll('p, li, pre')].reduce((sum, item) => {
    const isFrame = item.closest('header, footer, nav, aside') || item.parentElement.closest('p, li, pre');
    return sum + (isFrame ? 0 : item.textContent.trim().length);
}, 0);

function findBody(page) {
    for (const selector of BODY) {
        const found = [...page.querySelectorAll(selector)].filter(el => el.textContent.trim()).sort((a, b) => b.textContent.length - a.textContent.length)[0];
        if (found) return found;
    }
    const articles = [...page.querySelectorAll('article')].sort((a, b) => proseLength(b) - proseLength(a));
    let body = articles.find(el => proseLength(el)) || page.querySelector('main, [role="main"]') || page.body;
    const total = proseLength(body);
    if (!total) return body.textContent.trim() && body !== page.body ? body : null;
    // Step inside for as long as one child holds nearly all the prose. That leaves headers and sidebars outside.
    for (;;) {
        const inner = [...body.children].find(child => /^(?:DIV|SECTION|ARTICLE|MAIN)$/.test(child.tagName) && proseLength(child) >= total * 0.85);
        if (!inner) return body;
        body = inner;
    }
}

/**
 * Reads a web page into an article. `sourceUrl` is where the page was loaded from. `isPart` marks HTML that was copied out of
 * a page, which has no head and may have no title. Throws an Error with a message for the reader when there is no article.
 */
export function readHtml(html, { sourceUrl = null, isPart = false } = {}) {
    const page = new DOMParser().parseFromString(html, 'text/html');
    if (isMedium(page)) return readMedium(page, { sourceUrl });
    const article = newArticle('html');
    const meta = name => page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content')?.trim() || '';
    article.canonical = webUrl(page.querySelector('link[rel="canonical"]')?.getAttribute('href'), sourceUrl)?.href || webUrl(sourceUrl)?.href || null;
    article.linkBase = article.imageBase = article.canonical;

    const body = findBody(page);
    if (!body) throw new Error('No article text found in this page. Pages that draw their text with JavaScript can’t be read from a link or a saved source file.');
    const heading = page.querySelector('article h1') || page.querySelector('main h1') || page.querySelector('h1') || (isPart ? page.querySelector('h2') : null);
    article.title = (heading && plainText(heading)) || meta('og:title') || page.title.trim();
    if (!article.title && !isPart) throw new Error('This page has no title. Add an <h1> or a <title> and load it again.');
    article.description = meta('description') || meta('og:description');
    article.tags = [...page.querySelectorAll('meta[property="article:tag"]')].map(tag => (tag.getAttribute('content') || '').trim()).filter(Boolean);

    const lead = page.querySelector(LEAD);
    if (lead && !body.contains(lead) && plainText(lead) !== article.title) article.lead = lead;

    const shown = page.querySelector(COVER);
    const shownImage = shown && !body.contains(shown) ? (shown.tagName === 'IMG' ? shown : shown.querySelector('img')) : null;
    const social = meta('og:image');
    const coverAddress = social || (shownImage && addressOf(shownImage));
    const firstInBody = body.querySelector('img');
    const isRepeated = coverAddress && firstInBody && fileNameOf(addressOf(firstInBody) || '') === fileNameOf(coverAddress);
    if (coverAddress && !isRepeated) {
        // The social image is usually a JPEG or PNG, which both sites take by link. A page that shows no cover
        // often names the whole site's picture there, so it starts switched off.
        article.cover = addImage(article, coverAddress, { cover: true });
        article.coverShown = !!shownImage;
    }

    collectBlocks(body, article);
    if (!article.blocks.length) throw new Error('No article text found in this page.');

    const series = page.querySelector('nav[aria-label*="series" i]');
    const link = series && !body.contains(series) ? series.querySelector('a[href]') : null;
    const label = link && [...series.querySelectorAll('p, span, strong, h2, h3')].find(el => !el.querySelector('a') && plainText(el) && !link.contains(el));
    if (label) article.ending = { label: plainText(label).replace(/:$/, ''), link };
    return article;
}
