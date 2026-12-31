import { canCopyImages, copy, copyImage, toPng } from './clipboard.js';
import { devBody, devPost, devTags } from './dev.js';
import { EXAMPLE } from './example.js';
import { webUrl } from './links.js';
import { mediumStory, storyText } from './medium.js';
import { readHtml } from './read-html.js';
import { readArticleLink, readImage } from './read-link.js';
import { looksLikeHtml, readMarkdown } from './read-markdown.js';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const counted = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;

// ---- Remembered choices ----------------------------------------------------------------------------------------

const STORE = 'crosspostrophe';
const choices = { site: 'medium', devMode: 'body', renameSource: true };
try { Object.assign(choices, JSON.parse(localStorage.getItem(STORE))); } catch { /* A browser may refuse storage. The defaults then stay. */ }
function remember(change) {
    Object.assign(choices, change);
    try { localStorage.setItem(STORE, JSON.stringify(choices)); } catch { /* See above. */ }
}

// ---- State -----------------------------------------------------------------------------------------------------

/** What was loaded: its text and how to read it again when the published address changes. */
let source = null;
let article = null;
let loading = 0;

const options = () => ({
    cover: $('cover').checked, renameSource: choices.renameSource,
    tags: $('tags').value.split(',').map(tag => tag.trim()).filter(Boolean),
});
const devText = () => choices.devMode === 'front' ? devPost(article, options()) : devBody(article, options());
const usedImages = () => article.images.filter(entry => !entry.cover || $('cover').checked);
const byHand = site => usedImages().filter(entry => !entry[site]);

// ---- Messages --------------------------------------------------------------------------------------------------

let toastTimer;
let lastToast = '';
function toast(message) {
    clearTimeout(toastTimer);
    // A screen reader skips the same text twice in a row, so a repeat gets an invisible difference.
    lastToast = message === lastToast ? message + '\u00a0' : message;
    $('toast').textContent = lastToast;
    toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4500);
}

function showStatus(message, isError = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', isError);
}

function fail(message) {
    if (article) toast(message);
    else showStatus(message, true);
}

// ---- Loading ---------------------------------------------------------------------------------------------------

function read(address) {
    const { text, kind, ...rest } = source;
    return kind === 'html' ? readHtml(text, { ...rest, address }) : readMarkdown(text, { ...rest, address });
}

function open(next) {
    const before = source;
    source = next;
    let opened;
    try { opened = read(null); } catch (error) {
        source = before;
        fail(error.message);
        return false;
    }
    forgetImages();
    article = opened;
    showStatus('');
    $('address').value = article.canonical || '';
    $('cover').checked = article.coverShown;
    $('tags').value = devTags(article.tags).join(', ');
    $('start').hidden = true;
    $('result').hidden = false;
    showArticle();
    scrollTo(0, 0);
    $('title').focus({ preventScroll: true });
    return true;
}

async function openLink(address) {
    const turn = ++loading;
    if (!article) showStatus('Reading the article…');
    $('convert').disabled = true;
    try {
        const { text, type, rawUrl, sourceUrl, typed } = await readArticleLink(address);
        if (turn !== loading) return;
        const isMarkdownName = /\.(?:md|markdown|mdx|txt)$/i.test(new URL(rawUrl).pathname);
        const kind = looksLikeHtml(text) || (/html/i.test(type) && !isMarkdownName) ? 'html' : 'markdown';
        const fileName = new URL(rawUrl).pathname.split('/').pop();
        // With the link in the address bar a reload brings the article back.
        if (open({ text, kind, sourceUrl, rawUrl, fileName })) history.replaceState(null, '', '#' + typed);
    } catch (error) {
        if (turn === loading) fail(error.message);
    } finally {
        if (turn === loading) $('convert').disabled = false;
    }
}

const isArticleFile = file => /\.(?:x?html?|md|markdown|mdx|txt)$/i.test(file.name) || /^text\//.test(file.type);
const stem = name => name.replace(/\.[a-z0-9]+$/i, '').toLowerCase();

async function openFiles(files) {
    const main = files.find(isArticleFile);
    if (main) {
        loading++;
        $('convert').disabled = false;
        const text = await main.text();
        const kind = /\.x?html?$/i.test(main.name) || (!/\.(?:md|markdown|mdx)$/i.test(main.name) && looksLikeHtml(text)) ? 'html' : 'markdown';
        if (!open({ text, kind, fileName: main.name })) return;
        history.replaceState(null, '', location.pathname + location.search);
    }
    const pictures = files.filter(file => file.type.startsWith('image/'));
    if (!pictures.length) {
        if (!main) fail('Choose an HTML or a Markdown file.');
        return;
    }
    if (!article) { fail('Load the article first, or choose it together with its images.'); return; }
    const matched = pictures.filter(file => {
        const entry = article.images.find(image => stem(image.name) === stem(file.name));
        if (entry) useFile(entry, file);
        return entry;
    });
    showArticle();
    if (matched.length < pictures.length) toast(`${counted(pictures.length - matched.length, 'image')} did not match a name in this article.`);
}

function startOver() {
    loading++;
    forgetImages();
    source = article = null;
    showStatus('');
    $('convert').disabled = false;
    $('link').value = '';
    $('result').hidden = true;
    $('start').hidden = false;
    history.replaceState(null, '', location.pathname + location.search);
    $('link').focus();
}

// ---- Images ----------------------------------------------------------------------------------------------------

function useFile(entry, file) {
    if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
    entry.local = file;
    entry.objectUrl = null;
}
const pictureUrl = entry => entry.local ? entry.objectUrl ||= URL.createObjectURL(entry.local) : entry.src;
function forgetImages() {
    article?.images.forEach(entry => entry.objectUrl && URL.revokeObjectURL(entry.objectUrl));
}

/** Finds images that are not online yet, before their links fail on Medium or DEV. */
function checkImages() {
    if (navigator.onLine === false) return;
    const checked = article;
    for (const entry of article.images) {
        if (!entry.src || entry.reachable !== null) continue;
        const probe = new Image();
        probe.fetchPriority = 'low';
        probe.onload = () => { entry.reachable = true; };
        probe.onerror = () => {
            entry.reachable = false;
            if (article === checked) { showChecks(); showImages(); }
        };
        probe.src = entry.src;
    }
}

const pngOf = async entry => toPng(entry.local || (entry.src ? await readImage(entry.src) : Promise.reject(new Error('No file yet.'))));

function button(label, name, action) {
    const element = document.createElement('button');
    element.type = 'button';
    element.textContent = label;
    element.setAttribute('aria-label', `${label}, ${name}`);
    element.addEventListener('click', action);
    return element;
}

function imageRow(entry, site) {
    const row = document.createElement('div');
    row.className = 'image';
    const hasPicture = entry.local || (entry.src && entry.reachable !== false);
    let thumb;
    if (hasPicture) {
        thumb = document.createElement('img');
        thumb.loading = 'lazy';
        thumb.alt = '';
        thumb.src = pictureUrl(entry);
    } else {
        thumb = document.createElement('div');
        thumb.className = 'missing';
        thumb.textContent = 'no file yet';
    }
    const info = document.createElement('div');
    const name = document.createElement('p');
    const label = document.createElement('strong');
    label.textContent = entry.label;
    name.append(label, ' ' + entry.name);
    const actions = document.createElement('div');
    actions.className = 'row';
    const spoken = entry.label.toLowerCase();
    if (hasPicture) {
        const problem = () => toast(`${entry.label} could not be read. Choose its file instead.`);
        if (site === 'medium' && canCopyImages()) {
            actions.append(button('Copy image', spoken, () => copyImage(pngOf(entry)).then(() => toast(`${entry.label} copied. Paste it over its marker.`), problem)));
        }
        actions.append(button('Save PNG', spoken, async () => {
            try {
                const link = document.createElement('a');
                link.href = URL.createObjectURL(await pngOf(entry));
                link.download = entry.name.replace(/\.[a-z0-9]+$/i, '') + '.png';
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
            } catch { problem(); }
        }));
    }
    const choose = document.createElement('label');
    choose.className = 'use-file';
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.setAttribute('aria-label', `Choose a file for ${spoken}`);
    input.addEventListener('change', () => {
        if (!input.files[0]) return;
        useFile(entry, input.files[0]);
        showImages();
    });
    choose.append(input, hasPicture ? 'Replace' : 'Choose file');
    actions.append(choose);
    info.append(name, actions);
    row.append(thumb, info);
    return row;
}

function showImages() {
    for (const step of all('[data-images]')) {
        const site = step.dataset.images;
        const entries = byHand(site);
        step.hidden = !entries.length;
        step.querySelector('h2').textContent = site === 'medium' ? `Paste ${counted(entries.length, 'image')} by hand` : `Upload ${counted(entries.length, 'image')} by hand`;
        // The rows of the other site wait until it is chosen, so their pictures are not decoded for nothing.
        step.querySelector('.images').replaceChildren(...(site === choices.site ? entries.map(entry => imageRow(entry, site)) : []));
    }
}

// ---- Result ----------------------------------------------------------------------------------------------------

function countBlocks(type, blocks = article.blocks) {
    return blocks.reduce((sum, block) => sum + (block.type === type)
        + (block.blocks ? countBlocks(type, block.blocks) : 0)
        + (block.items ? block.items.reduce((inner, item) => inner + countBlocks(type, item.blocks), 0) : 0), 0);
}

const isNested = block => block.type === 'list' && block.items.some(item => item.blocks.some(nested => nested.type === 'list'));

function showChecks() {
    const site = choices.site;
    const notes = [...new Set(article.notes)];
    const tables = countBlocks('table');
    const linked = usedImages().filter(entry => entry[site]);
    const missing = linked.filter(entry => entry.reachable === false);
    if (missing.length) notes.unshift(`${counted(missing.length, 'image')} can’t be reached at ${missing.length === 1 ? 'its address' : 'their addresses'}: ${missing.map(entry => entry.name).join(', ')}. Publish the article first, or the ${missing.length === 1 ? 'image' : 'images'} will be missing.`);
    if (article.unresolved.size) notes.unshift(`${counted(article.unresolved.size, 'relative link')} became plain text. Fill in “Published at” to keep ${article.unresolved.size === 1 ? 'it' : 'them'}.`);
    if (site === 'medium') {
        if (tables) notes.push(`Medium has no tables. ${counted(tables, 'table')} became ${tables === 1 ? 'a list' : 'lists'}, so read ${tables === 1 ? 'it' : 'them'} once.`);
        if (article.blocks.some(isNested)) notes.push('Medium has no nested lists. Inner items follow their parent on the same level.');
        if (article.blocks.some(block => block.type === 'caption' || (block.type === 'image' && block.caption))) notes.push('Medium drops pasted captions, so each one is an italic line under its image. Move it into the caption field if you like.');
        if (countBlocks('embed')) notes.push('Embeds are pasted as links. Press Enter after a link in Medium to turn it into an embed.');
    } else if (article.blocks.some(block => block.type === 'embed' && !block.known)) notes.push('An embed that DEV may not support became a plain link.');
    if (!article.canonical) notes.push('Without a published address there is no canonical link. Search engines may then treat the copy as the original.');
    $('checks').hidden = !notes.length;
    $('checks').querySelector('ul').replaceChildren(...notes.map(note => {
        const item = document.createElement('li');
        item.textContent = note;
        return item;
    }));
}

function showPreview() {
    const isMedium = choices.site === 'medium';
    article.unresolved.clear();
    $('story').hidden = !isMedium;
    $('markdown').hidden = isMedium;
    $('preview-title').textContent = isMedium ? 'Preview of the story' : 'Markdown for DEV';
    if (!isMedium) {
        $('story').replaceChildren();
        $('markdown').value = devText();
        return;
    }
    const story = mediumStory(article, options());
    story.querySelectorAll('img').forEach(img => { img.loading = 'lazy'; });
    for (const line of story.children) if (line.tagName === 'P' && /^\[Paste (?:cover|image \d+) here: /.test(line.textContent)) line.className = 'marker';
    // The story keeps the tags Medium needs. For a screen reader its headings continue below this page's own.
    const levels = { H1: 3, H3: 4, H4: 5 };
    story.querySelectorAll('h1, h3, h4').forEach((heading, index) => heading.setAttribute('aria-level', index === 1 ? 4 : levels[heading.tagName]));
    $('story').replaceChildren(...story.childNodes);
}

function showArticle() {
    const parts = [
        article.source === 'html' ? 'Web page' : 'Markdown', counted(countBlocks('paragraph'), 'paragraph'),
        ...[['code', 'code block'], ['table', 'table']].map(([type, name]) => countBlocks(type) && counted(countBlocks(type), name)),
        article.images.length && counted(article.images.length, 'image'),
    ];
    $('title').textContent = article.title;
    $('summary').textContent = parts.filter(Boolean).join(' · ');
    $('address-hint').textContent = article.canonical ? 'Used as the canonical link and to complete relative links.' : 'Add the article’s address. It becomes the canonical link and completes relative links and images.';
    $('cover-option').hidden = !article.cover;
    $('source-option').hidden = !/[?&;]utm_source=/.test(source.text);
    showSite();
    checkImages();
}

function showSite() {
    for (const steps of all('.steps')) steps.hidden = steps.dataset.site !== choices.site;
    $('dev-fields').hidden = choices.devMode === 'front';
    for (const step of all('[data-canonical], [data-copy="canonical"]')) step.hidden = !article.canonical;
    document.querySelector('[data-copy="cover"]').hidden = !($('cover').checked && article.cover?.dev);
    showPreview();
    showImages();
    showChecks();
}

const copies = {
    medium() {
        const story = mediumStory(article, options());
        const left = byHand('medium').length;
        return [{ html: story.innerHTML, text: storyText(story) }, 'Story copied. Paste it into Medium.' + (left ? ` ${counted(left, 'image')} to add by hand.` : '')];
    },
    dev() {
        const left = byHand('dev').filter(entry => !entry.cover).length;
        return [{ text: devText() }, 'Post copied. Paste it into DEV.' + (left ? ` ${counted(left, 'image')} to upload by hand.` : '')];
    },
    title: () => [{ text: article.title }, 'Title copied.'],
    canonical: () => [{ text: article.canonical }, 'Canonical link copied.'],
    cover: () => [{ text: article.cover.dev }, 'Cover link copied.'],
    tags: () => [{ text: devTags(options().tags).join(', ') }, 'Tags copied.'],
};

// ---- Events ----------------------------------------------------------------------------------------------------

$('link-form').addEventListener('submit', event => {
    event.preventDefault();
    openLink($('link').value);
});
$('file').addEventListener('change', event => {
    openFiles([...event.target.files]);
    event.target.value = '';
});
$('example').addEventListener('click', () => open({ text: EXAMPLE, kind: 'markdown', fileName: 'example.md' }));
$('another').addEventListener('click', startOver);
$('home').addEventListener('click', startOver);
$('address').addEventListener('change', () => {
    const typed = $('address').value.trim();
    if (typed && !webUrl(typed)) { toast('Enter a full link, such as https://example.com/article.'); return; }
    const before = article;
    article = read(typed || null);
    // The reader's own files and the results of earlier checks still belong to the same images.
    article.images.forEach((entry, index) => {
        const same = before.images[index];
        if (same?.name === entry.name) Object.assign(entry, { local: same.local, objectUrl: same.objectUrl, reachable: same.src === entry.src ? same.reachable : null });
    });
    showArticle();
});
$('cover').addEventListener('change', showSite);
$('tags').addEventListener('input', () => { if (choices.site === 'dev') showPreview(); });
$('rename-source').checked = choices.renameSource;
$('rename-source').addEventListener('change', event => { remember({ renameSource: event.target.checked }); showSite(); });
for (const [name, key] of [['site', 'site'], ['dev-mode', 'devMode']]) {
    for (const radio of all(`input[name="${name}"]`)) {
        radio.checked = radio.value === choices[key];
        radio.addEventListener('change', () => { remember({ [key]: radio.value }); showSite(); });
    }
}
document.addEventListener('click', async event => {
    const kind = event.target.closest('[data-copy]')?.dataset.copy;
    if (!kind) return;
    const [content, done] = copies[kind]();
    toast(await copy(content) ? done : 'The browser blocked copying. Select the text in the preview and copy it there.');
});

document.addEventListener('paste', event => {
    if (event.target.closest?.('input, textarea')) return;
    const files = [...event.clipboardData.files];
    const text = event.clipboardData.getData('text/plain').trim();
    if (files.length) openFiles(files);
    else if (/^https?:\/\/\S+$/.test(text)) openLink(text);
    else if (text) open({ text, kind: looksLikeHtml(text) ? 'html' : 'markdown', fileName: '' });
});

// Entering a child element also fires "leave" on its parent, so the depth is counted.
let depth = 0;
const holdsFiles = event => event.dataTransfer?.types.includes('Files');
const showVeil = shown => { $('veil').hidden = !shown; };
document.addEventListener('dragenter', event => { if (holdsFiles(event)) { depth++; showVeil(true); } });
document.addEventListener('dragleave', event => { if (holdsFiles(event) && --depth <= 0) { depth = 0; showVeil(false); } });
document.addEventListener('dragover', event => { if (holdsFiles(event)) event.preventDefault(); });
document.addEventListener('drop', event => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    depth = 0;
    showVeil(false);
    openFiles([...event.dataTransfer.files]);
});

// index.html#<link> opens that article at once.
function openHash() {
    const given = location.hash.slice(1);
    if (!given) return;
    let link = given;
    if (!webUrl(link)) { try { link = decodeURIComponent(given); } catch { return; } }
    $('link').value = link;
    openLink(link);
}
addEventListener('hashchange', openHash);
openHash();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('offline').hidden = false; }, () => { /* The page works without it, only not offline. */ });
}
