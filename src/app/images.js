import { toPng } from './clipboard.js';
import { readImage } from './read-link.js';

// Files the reader gave for images, and what is known about the links of the others. Both outlive an edit of the text.
const files = new Map();
const urls = new Map();
const reachable = new Map();

const stem = name => name.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
const key = entry => entry.name.toLowerCase();

export function forgetFiles() {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    files.clear();
    urls.clear();
}
export function setFile(name, file) {
    const id = name.toLowerCase();
    if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
    files.set(id, file);
}

/** Whether a file fits an image of the article: the same name, whatever the format. */
export const fits = (entry, file) => stem(entry.name) === stem(file.name);
export const fileOf = entry => files.get(key(entry)) || null;
export const isMissing = entry => !fileOf(entry) && (!entry.src || reachable.get(entry.src) === false);
export const isUnreachable = entry => !!entry.src && reachable.get(entry.src) === false;

/** An address that shows the image on this page, or null when there is nothing to show. */
export function pictureUrl(entry) {
    const file = fileOf(entry);
    if (!file) return isMissing(entry) ? null : entry.src;
    if (!urls.has(key(entry))) urls.set(key(entry), URL.createObjectURL(file));
    return urls.get(key(entry));
}

/** Finds images that are not online yet, before their links fail elsewhere. Calls `onMissing` when one is found. */
export function checkImages(entries, onMissing) {
    if (navigator.onLine === false) return;
    for (const { src } of entries) {
        if (!src || reachable.has(src)) continue;
        reachable.set(src, null);
        const probe = new Image();
        probe.fetchPriority = 'low';
        probe.onload = () => reachable.set(src, true);
        probe.onerror = () => { reachable.set(src, false); onMissing(); };
        probe.src = src;
    }
}

export const blobOf = async entry => fileOf(entry) || (entry.src ? readImage(entry.src) : Promise.reject(new Error('There is no file for this image yet.')));
export const pngOf = async entry => toPng(await blobOf(entry));
