import { fileNameOf, isPublic, webUrl } from './links.js';

// Checked on 2026-12-30 by pasting: Medium imports a JPEG or PNG link and fails on WebP. DEV shows raster images by link
// through its own image service, and a linked SVG stays broken.
const TAKEN = { medium: /\.(?:jpe?g|png|gif)$/i, dev: /\.(?:jpe?g|png|gif|webp)$/i };
const IMAGE_NAME = /\.(?:jpe?g|png|gif|webp|svg|avif|bmp|tiff?|heic|jxl|ico)$/i;

function linkedOn(site, url) {
    if (!url || !isPublic(url)) return null;
    // Without a telling name, as behind many image services, the link is the best guess.
    return TAKEN[site].test(url.pathname) || !IMAGE_NAME.test(url.pathname) ? url.href : null;
}

/** Medium's image service gives the uploaded original when the size and format are left out of the address. */
export function originalImage(address) {
    const match = /^https:\/\/(?:miro|cdn-images-\d+)\.medium\.com\/(?:.*\/)?(\d\*[\w-]+\.(?:png|jpe?g|gif|webp))(?:\?.*)?$/i.exec(address);
    return match ? 'https://miro.medium.com/v2/' + match[1] : address;
}

export function dataBlob(dataUrl) {
    const match = /^data:(image\/[\w.+-]+)((?:;[^,;]+)*),([\s\S]*)$/i.exec(dataUrl);
    if (!match) return null;
    try {
        const text = /;base64/i.test(match[2]) ? atob(match[3]) : unescape(encodeURIComponent(decodeURIComponent(match[3])));
        return new Blob([Uint8Array.from(text, char => char.charCodeAt(0))], { type: match[1] });
    } catch { return null; }
}

/**
 * Adds an image to the article. `address` may be a link, a data URL or a path that cannot be completed yet.
 * `full` is a larger version the image links to, used where a site refuses the shown one.
 */
export function addImage(article, address, { alt = '', cover = false, full = null } = {}) {
    const number = article.images.filter(entry => !entry.cover).length + 1;
    const embedded = /^data:/i.test(address) ? dataBlob(address) : null;
    if (embedded) {
        // The bytes move into a file beside the article. As text they would fill the editor.
        address = `embedded-${cover ? 'cover' : number}.${embedded.type.split('/')[1].replace('jpeg', 'jpg').replace(/\+.*/, '')}`;
        article.files.set(address, embedded);
    }
    const url = embedded ? null : webUrl(originalImage(address), article.imageBase);
    const largerUrl = full ? webUrl(originalImage(full), article.imageBase) : null;
    const larger = largerUrl && IMAGE_NAME.test(largerUrl.pathname) && largerUrl.href !== url?.href ? largerUrl : null;
    const name = fileNameOf(url ? url.pathname : address);
    const entry = {
        cover, alt, address, name, label: cover ? 'Cover' : 'Image ' + number, src: url ? url.href : null, full: larger?.href || null,
        hint: alt ? (alt.length > 60 ? alt.slice(0, 57).trimEnd() + '…' : alt) : name,
        medium: linkedOn('medium', url) || linkedOn('medium', larger), dev: linkedOn('dev', url) || linkedOn('dev', larger),
    };
    article.images.push(entry);
    return entry;
}

/** The address of an <img>, looking past lazy-loading placeholders. */
export function addressOf(img) {
    const largest = set => set?.split(/,\s+/).map(part => part.trim().split(/\s+/)).sort((a, b) => parseFloat(b[1] || 0) - parseFloat(a[1] || 0))[0]?.[0];
    const src = img.getAttribute('src');
    const lazy = img.getAttribute('data-src') || img.getAttribute('data-lazy-src') || img.getAttribute('data-original');
    if (lazy) return lazy;
    if (src && !/^data:image\/(?:gif|svg)/i.test(src)) return src;
    return largest(img.getAttribute('srcset') || img.getAttribute('data-srcset')) || src;
}
