import { kindOfLink } from './read-link.js';

export const counted = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;

export const countBlocks = (type, blocks) => blocks.reduce((sum, block) => sum + (block.type === type ? 1 : 0)
    + (block.blocks ? countBlocks(type, block.blocks) : 0)
    + (block.items ? block.items.reduce((inner, item) => inner + countBlocks(type, item.blocks), 0) : 0), 0);

/** The images a site does not take by link. DEV shows the cover from the front matter, so a cover it can't show is left out. */
export const imagesByHand = (images, site) => images.filter(entry => !entry[site] && !(site === 'dev' && entry.cover));

/** What is written differently because `out` does not have it, such as a table on Medium. */
export function listChanges(article, { out, source }) {
    const has = type => out === 'medium' && countBlocks(type, article.blocks) > 0;
    return [
        has('table') && 'table → list', out !== 'markdown' && /^\[\^[^\]]+\]:/m.test(source) && 'footnote → end note', has('embed') && 'embed tag → link', has('code') && 'code → one block',
    ].filter(Boolean);
}

/**
 * What is left to do by hand (`tasks`) and what is only worth a look (`looks`). Each has a title and perhaps a text. `fix`
 * names what helps: an image, the canonical link, or a line of the Markdown. `out` is medium, dev, markdown or html.
 * `images` are those in use. `hasFile`, `isMissing` and `isUnreachable` say what is known about an image.
 */
export function listTodos(article, { out, images, source, from, withFields = true, hasFile = () => false, isMissing = entry => !entry.src, isUnreachable = () => false }) {
    const tasks = [];
    const looks = [...new Set(article.notes)].map(note => ({ title: note }));
    const lineOf = pattern => source.split('\n').findIndex(line => pattern.test(line)) + 1;
    if (out === 'medium' || out === 'dev') {
        for (const entry of imagesByHand(images, out)) {
            const reason = !entry.src || hasFile(entry) ? 'It isn’t online yet, so there is no link.' : out === 'medium' ? 'Medium imports only JPEG, PNG and GIF by link.' : 'DEV shows only JPEG, PNG, GIF and WebP by link.';
            tasks.push({ title: out === 'medium' ? `Paste ${entry.label.toLowerCase()} over its marker` : `Upload ${entry.label.toLowerCase()}, put its link over the marker`, text: `${entry.name}. ${reason}`, fix: { image: entry } });
        }
        if (out === 'medium' && article.canonical) tasks.push({ title: 'Set the canonical link', text: 'Story settings, Advanced settings.', fix: { copy: 'canonical' } });
        if (out === 'dev' && !withFields) tasks.push({ title: 'Fill in the post’s fields', text: 'The front matter is left out.' });
        if (!article.canonical) looks.push({ title: 'There is no canonical link', text: 'It tells search engines where the original is.', fix: { add: 'canonical' } });
        const missing = images.filter(entry => entry[out] && isUnreachable(entry));
        if (missing.length) looks.push({ title: `${counted(missing.length, 'image')} can’t be reached online`, text: `${missing.map(entry => entry.name).join(', ')}. Publish the article first, or ${missing.length === 1 ? 'it' : 'they'} will be missing.` });
    } else {
        const line = lineOf(/^canonical_url:\s*\S/);
        const own = article.canonical && { medium: 'Medium story', dev: 'DEV post' }[kindOfLink(article.canonical)?.kind];
        if (own && line) looks.push({ title: `The canonical link points at the ${own}`, text: 'Change it if the original lives on your own site.', fix: { line } });
        const missing = article.images.filter(isMissing);
        if (missing.length) looks.push({ title: `${counted(missing.length, 'image')} without a file`, text: missing.map(entry => entry.name).join(', '), fix: { image: missing[0] } });
    }
    if (from === 'medium') {
        let isOpen = false;
        const bare = source.split('\n').findIndex(line => { if (!/^\s*```/.test(line)) return false; isOpen = !isOpen; return isOpen && !/^\s*```+\s*\S/.test(line); }) + 1;
        if (bare) looks.push({ title: 'A code block has no language', text: 'Medium didn’t say which. Add it after the opening fence.', fix: { line: bare } });
    }
    if (article.unresolved.size) looks.push({ title: `${counted(article.unresolved.size, 'relative link')} became plain text`, text: 'A published address completes them.', fix: { add: 'canonical' } });
    if (out === 'medium') {
        if (article.blocks.some(block => block.type === 'list' && block.items.some(item => item.blocks.some(nested => nested.type === 'list')))) looks.push({ title: 'Medium has no nested lists', text: 'Inner items follow their parent on the same level.' });
        if (article.blocks.some(block => block.type === 'image' && block.caption)) looks.push({ title: 'Captions are italic lines under their images', text: 'Medium drops pasted captions. Move them into the caption field if you like.' });
        if (/~~[^\s~][^~]*~~/.test(source.replace(/```[\s\S]*?```|`[^`\n]*`/g, ''))) looks.push({ title: 'Medium has no struck-through text', text: 'It is ordinary text there now.' });
        if (countBlocks('embed', article.blocks)) looks.push({ title: 'Embeds are links', text: 'Press Enter after a link in Medium to turn it into an embed.' });
        const lost = article.blocks.filter(block => block.type === 'liquid' && !block.label && !/^end/.test(block.name));
        if (lost.length) looks.push({ title: `${counted(lost.length, 'DEV tag')} left out`, text: lost.map(block => block.tag).join(' ') });
    }
    return { tasks, looks };
}
