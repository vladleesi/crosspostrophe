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

function blobOf(dataUrl) {
    const match = /^data:(image\/[\w.+-]+)((?:;[^,;]+)*),([\s\S]*)$/i.exec(dataUrl);
    if (!match) return null;
    try {
        const text = /;base64/i.test(match[2]) ? atob(match[3]) : unescape(encodeURIComponent(decodeURIComponent(match[3])));
        return new Blob([Uint8Array.from(text, char => char.charCodeAt(0))], { type: match[1] });
    } catch { return null; }
}

/**
 * Adds an image to the article. `address` may be a link, a data URL or a path that cannot be resolved yet.
 * `full` is a larger version the image links to, used where a site refuses the shown one.
 */
export function addImage(article, address, { alt = '', cover = false, full = null } = {}) {
    const local = /^data:/i.test(address) ? blobOf(address) : null;
    const url = local ? null : webUrl(address, article.imageBase);
    const number = article.images.filter(entry => !entry.cover).length + 1;
    const larger = full && IMAGE_NAME.test(webUrl(full, article.imageBase)?.pathname || '') ? webUrl(full, article.imageBase) : null;
    const entry = {
        cover, alt, local, label: cover ? 'Cover' : 'Image ' + number,
        name: local ? 'embedded-image' : fileNameOf(url ? url.pathname : address),
        src: url ? url.href : null, reachable: null,
        medium: linkedOn('medium', url) || linkedOn('medium', larger),
        dev: linkedOn('dev', url) || linkedOn('dev', larger),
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
