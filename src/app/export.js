import { toPng } from './clipboard.js';
import { splitFrontMatter } from './front-matter.js';
import { blobOf } from './images.js';
import { zip } from './zip.js';

export const slug = text => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** The Markdown as it is saved: the text of the editor, with or without its front matter. */
export function savedMarkdown(source, article, { saveFrontMatter }) {
    if (saveFrontMatter) return source;
    const { text } = splitFrontMatter(source);
    const body = text.replace(/^\s+/, '');
    // The title was in the front matter, so without it the text needs a heading.
    return /^#\s|^.+\n=+\s*$/m.test(body.split('\n').slice(0, 2).join('\n')) || !article.hasTitle ? body : `# ${article.title}\n\n${body}`;
}

const EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif' };

function imageName(entry, blob, taken) {
    // Medium names an image by a number, so its description says more.
    const isNumbered = /^\d\*/.test(entry.name);
    const base = (isNumbered ? slug(entry.alt) : entry.name.replace(/\.[a-z0-9]+$/i, '').replace(/[^\p{L}\p{N}._-]+/gu, '-')) || slug(entry.label);
    const extension = EXTENSIONS[blob.type.split(';')[0]] || entry.name.split('.').pop();
    let name = `${base}.${extension}`;
    for (let count = 2; taken.has(name.toLowerCase()); count++) name = `${base}-${count}.${extension}`;
    taken.add(name.toLowerCase());
    return `images/${name}`;
}

/**
 * Packs the Markdown and its images. `images` is "png", which also turns the formats few editors take into PNG, or "same".
 * Resolves to the archive and how many images could not be read. Those keep their links.
 */
export async function markdownZip(markdown, article, { name, images }) {
    const taken = new Set();
    let missed = 0;
    const read = await Promise.all(article.images.map(async entry => {
        try {
            const blob = await blobOf(entry);
            return { entry, blob: images === 'png' && !/^image\/(?:png|jpeg|gif)/.test(blob.type) ? await toPng(blob) : blob };
        } catch { missed++; return null; }
    }));
    const files = [];
    const moved = new Map();
    for (const item of read.filter(Boolean)) {
        if (moved.has(item.entry.address)) continue;
        const path = imageName(item.entry, item.blob, taken);
        moved.set(item.entry.address, path);
        files.push({ name: path, bytes: new Uint8Array(await item.blob.arrayBuffer()) });
    }
    // Longer addresses first, so one that begins like another is not cut.
    let text = markdown;
    for (const [address, path] of [...moved].sort(([a], [b]) => b.length - a.length)) text = text.split(address).join(path);
    return { archive: zip([{ name: `${name}.md`, bytes: new TextEncoder().encode(text) }, ...files]), missed, count: files.length };
}

export function download(blob, name) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
