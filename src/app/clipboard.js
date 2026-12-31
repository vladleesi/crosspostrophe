/** Copies through the old command, which also works on a page served without https. */
function copyByCommand({ text, html }) {
    let done = false;
    const onCopy = event => {
        event.preventDefault();
        event.clipboardData.setData('text/plain', text);
        if (html) event.clipboardData.setData('text/html', html);
        done = true;
    };
    document.addEventListener('copy', onCopy, { once: true });
    try { return document.execCommand('copy') && done; } catch { return false; } finally { document.removeEventListener('copy', onCopy); }
}

/** Copies text, with an HTML version for rich editors when given. Resolves to whether it worked. */
export async function copy(content) {
    const { text, html } = content;
    try {
        if (!html) await navigator.clipboard.writeText(text);
        else await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
        return true;
    } catch { return copyByCommand(content); }
}

export const canCopyImages = () => !!(navigator.clipboard?.write && window.ClipboardItem);

/** `png` is a promise, which keeps the click's permission while the image is still being drawn. */
export const copyImage = png => navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);

export async function toPng(blob) {
    // An <img> also decodes SVG, which createImageBitmap refuses.
    const picture = new Image();
    picture.src = URL.createObjectURL(blob);
    try { await picture.decode(); } finally { URL.revokeObjectURL(picture.src); }
    const canvas = document.createElement('canvas');
    canvas.width = picture.naturalWidth || 1200;
    canvas.height = picture.naturalHeight || 800;
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(png => png ? resolve(png) : reject(new Error('The image could not be drawn.')), 'image/png'));
}
