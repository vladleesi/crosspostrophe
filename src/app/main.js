import { readArticle } from './article.js';
import { canCopyImages, copy, copyImage } from './clipboard.js';
import { createEditor } from './editor.js';
import { EXAMPLE, EXAMPLE_IMAGE } from './example.js';
import { download, markdownZip, savedMarkdown, slug } from './export.js';
import { splitFrontMatter } from './front-matter.js';
import { htmlLines, markdownLines, showLines } from './highlight.js';
import { htmlBody, htmlText } from './html.js';
import { checkImages, fileOf, fits, forgetFiles, isMissing, isUnreachable, pictureUrl, pngOf, setFile } from './images.js';
import { mediumStory, storyText } from './medium.js';
import { readHtml } from './read-html.js';
import { kindOfLink, looksLikeHtml, readLink } from './read-link.js';
import { choices, forgetDraft, loadDraft, remember, saveDraft } from './store.js';
import { devBody, devPost, devTags, sourceMarkdown } from './write-markdown.js';

const $ = id => document.getElementById(id);
const all = (selector, parent = document) => [...parent.querySelectorAll(selector)];
const counted = (count, one, many = one + 's') => `${count} ${count === 1 ? one : many}`;
const NEW_ARTICLE = '---\ntitle: \ndescription: \ntags: []\ncanonical_url: \n---\n\n';

function el(tag, props = {}, ...content) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
        if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
        else if (name in element && name !== 'role') element[name] = value;
        else element.setAttribute(name, value);
    }
    element.append(...content.filter(item => item !== null && item !== undefined));
    return element;
}
function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
}
const button = (label, onclick, props = {}) => el('button', { type: 'button', className: 'btn', onclick, ...props }, label);

// ---- State -----------------------------------------------------------------------------------------------------

/** The open article: its Markdown, where it is from, and whether it has changes that were never copied or downloaded. */
let draft = null;
let article = null;
let out = choices.site;
let withCover = true;
let reading = null;

const options = () => ({ cover: withCover, renameSource: choices.renameSource, wholePage: choices.wholePage });
const devText = () => choices.frontMatter ? devPost(article, options()) : devBody(article, options());
const usedImages = () => article.images.filter(entry => !entry.cover || withCover);
const byHand = site => usedImages().filter(entry => !entry[site] && !(site === 'dev' && entry.cover));
const fileName = () => slug((draft.about.name || '').replace(/\.[^.]+$/, '')) || slug(article.title) || 'article';

let toastTimer;
let lastToast = '';
function toast(message) {
    clearTimeout(toastTimer);
    // A screen reader skips the same text twice in a row, so a repeat gets an invisible difference.
    lastToast = message === lastToast ? message + '\u00a0' : message;
    $('toast').textContent = lastToast;
    toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4500);
}

// ---- Start: the one input ----------------------------------------------------------------------------------------

const LINK_KINDS = {
    medium: ['Medium story.', 'Opens as Markdown you can edit.'], dev: ['DEV post.', 'Opens with the Markdown its author wrote.'],
    repository: ['Repository file.', 'Reads the raw file, not the page around it.'], page: ['Web page.', 'Reads the article, skips menus and footers.'],
};

function showLinkKind() {
    const found = kindOfLink($('link').value);
    const [name, does] = LINK_KINDS[found?.kind] || [];
    $('about-link').replaceChildren(...(name ? [icon('check'), el('span', {}, el('b', {}, name), ' ' + does)] : []));
}

function showCard(kind, ...content) {
    $('card').className = 'card ' + kind;
    $('card').replaceChildren(...content);
    $('card').hidden = !content.length;
}

function showReading(host) {
    $('open').disabled = true;
    $('open').textContent = 'Reading';
    $('about-link').replaceChildren();
    showCard('', el('div', { className: 'progress', role: 'progressbar', 'aria-label': 'Reading the link' }),
        el('div', { className: 'card-row' }, el('span', {}, `Reading ${host}. `, el('span', { className: 'soft' }, 'This stops by itself after 15 seconds.')), button('Cancel', () => reading?.abort())));
}

function endReading() {
    reading = null;
    $('open').disabled = false;
    $('open').textContent = 'Open';
}

function way(title, text, action) {
    return el('div', { className: 'way' }, el('strong', {}, title), el('span', { className: 'soft' }, text), action);
}
const linkButton = (label, href) => el('a', { className: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, label);

function showProblem(error, address) {
    const isMedium = kindOfLink(address)?.kind === 'medium';
    const chooseFile = button('Choose a file', () => $('file').click());
    const alert = (strong, text) => el('div', { className: 'alert', role: 'alert' }, icon('alert'), el('div', {}, el('strong', {}, strong), ' ', el('span', { className: 'soft' }, text)));
    if (error.kind === 'offline') {
        showCard('problem', alert('You’re offline, so links can’t be read.', 'Files, pasted text and the editor still work.'), el('div', { className: 'card-row' }, chooseFile, button('Write in the editor', write)));
    } else if (error.kind === 'blocked') {
        const page = kindOfLink(address).url.href;
        const runIt = way('Run it on your computer', isMedium ? 'Your own copy reads an author’s latest stories through Medium’s feed.' : 'Your own copy of crosspostrophe reads links this page can’t.',
            linkButton('How to run it', 'https://github.com/vladleesi/crosspostrophe#use-it'));
        showCard('problem wide', isMedium
            ? alert('Medium didn’t let this page read the story.', (/^Medium|^This/.test(error.message) && !/^This site/.test(error.message) ? error.message + ' ' : '') + 'Your story still gets here one of three ways.')
            : alert('This site didn’t let this page read the article.', 'It still gets here one of three ways.'),
        el('div', { className: 'ways' },
            way('Paste it', isMedium ? 'Open the story in Medium, select all, copy. Then paste anywhere on this page.' : 'Open the article, select its text, copy. Then paste anywhere on this page.', linkButton(isMedium ? 'Open the story' : 'Open the article', page)),
            isMedium ? way('Use your Medium export', 'In Medium: Settings, Security and apps, Download your information. Drop a file from its posts folder here.', chooseFile)
                : way('Use a file', 'Save the page from your browser as an HTML file, and drop it here.', chooseFile),
            runIt));
    } else showCard('problem', alert(error.message, ''));
}

async function openLink(address, { isAgain = false } = {}) {
    reading?.abort();
    const found = kindOfLink(address);
    const control = reading = new AbortController();
    if (found) isAgain ? toast(`Reading ${found.url.hostname}…`) : showReading(found.url.hostname);
    try {
        const read = await readLink(address, control.signal);
        if (reading !== control) return;
        endReading();
        showCard('');
        await openArticle({ ...read, about: { from: read.from, name: read.name || '', url: read.url, linkBase: read.linkBase || null, imageBase: read.imageBase || null, leftOut: read.leftOut || [] } }, { isAgain });
    } catch (error) {
        if (reading !== control) return;
        endReading();
        if (control.signal.aborted) { showCard(''); showLinkKind(); } else if (isAgain) toast(error.message);
        else showProblem(error, address);
    }
}

/** Turns HTML into the Markdown the editor holds. Throws with a message for the reader when it has no article. */
function fromHtml(html, isPart = false) {
    const read = readHtml(html, { isPart });
    return { text: sourceMarkdown(read), files: read.files, about: { from: read.from || (isPart ? 'copy' : 'file'), leftOut: read.leftOut } };
}

const isArticleFile = file => /\.(?:x?html?|md|markdown|mdx|txt)$/i.test(file.name) || /^text\//.test(file.type);

async function readFile(file) {
    const text = await file.text();
    const isHtml = /\.x?html?$/i.test(file.name) || (!/\.(?:md|markdown|mdx)$/i.test(file.name) && looksLikeHtml(text));
    const read = isHtml ? fromHtml(text) : { text: /\.mdx$/i.test(file.name) ? text.replace(/^(?:\s*(?:import|export)\s.*\n)+/, '') : text, about: { from: 'file', leftOut: [] } };
    return { ...read, about: { ...read.about, name: file.name } };
}

async function openFiles(files) {
    const main = files.find(isArticleFile);
    const pictures = files.filter(file => file.type.startsWith('image/'));
    if (!main) {
        if (article && pictures.length) addPictures(pictures);
        else problem(pictures.length ? 'Open the article first, or drop it together with its images.' : 'Choose an HTML or a Markdown file.');
        return;
    }
    let read;
    try { read = await readFile(main); } catch (error) { problem(error.message); return; }
    reading?.abort();
    endReading();
    // Images are matched by name before the article opens, so a wrong file shows up now and not as a gap later.
    const { images } = readArticle(read.text, read.about);
    const found = pictures.map(file => ({ file, entry: images.find(entry => fits(entry, file)) }));
    read.files = new Map([...(read.files || []), ...found.filter(({ entry }) => entry).map(({ file, entry }) => [entry.name, file])]);
    const strangers = found.filter(({ entry }) => !entry).length;
    if (!strangers || !$('work').hidden) {
        if (await openArticle(read) && strangers) toast(`${counted(strangers, 'image')} did not match a name in this article.`);
        return;
    }
    showCard('', el('ul', { className: 'matches' }, el('li', {}, el('span', {}, main.name), el('span', { className: 'soft' }, 'the article')),
        ...found.map(({ file, entry }) => el('li', {}, el('span', {}, file.name), entry ? el('span', {}, entry.label.toLowerCase()) : el('span', { className: 'none' }, 'no match')))),
    el('div', { className: 'card-row' }, el('span', {}, `${counted(strangers, 'image')} did not match a name in this article.`), button('Open', () => openArticle(read), { className: 'btn primary' })));
}

function problem(message) {
    if (!$('work').hidden) toast(message);
    else showCard('problem', el('div', { className: 'alert', role: 'alert' }, icon('alert'), el('div', {}, message)));
}

function addPictures(pictures) {
    const strangers = pictures.filter(file => {
        const entry = article.images.find(item => fits(item, file));
        if (entry) setFile(entry.name, file);
        return !entry;
    });
    render();
    if (strangers.length) toast(`${strangers[0].name} is not used in this article. Add it with the Image button.`);
}

/** Pasted text or a part of a page. HTML is taken only when it has the structure of an article and the text is not Markdown. */
function openPasted(data) {
    const files = [...data.files];
    const text = data.getData('text/plain');
    const html = data.getData('text/html');
    if (files.length && !text.trim()) { openFiles(files); return true; }
    if (/^\s*https?:\/\/\S+\s*$/.test(text) && $('work').hidden) {
        $('link').value = text.trim();
        openLink(text);
        return true;
    }
    const isMarkdown = /^---\n|^#{1,6} \S|^```|\]\(\S+\)|^\|.*\|$/m.test(text);
    const hasStructure = /<(?:h[1-4]|p|ul|ol|table|blockquote|pre|figure|img)[\s>]/i.test(html);
    try {
        if (hasStructure && !isMarkdown) openArticle(fromHtml(html, true));
        else if (looksLikeHtml(text)) openArticle(fromHtml(text));
        else if (text.trim()) openArticle({ text: text.replace(/\r\n?/g, '\n'), about: { from: 'text', leftOut: [] } });
        else return false;
    } catch (error) { problem(error.message); }
    return true;
}

// ---- Opening and drafts --------------------------------------------------------------------------------------------

function asksFirst(old) {
    if (!old?.isChanged) return Promise.resolve(true);
    $('ask-title').textContent = `You were writing “${readArticle(old.text, old.about).title}”`;
    $('ask').returnValue = 'stay';
    $('ask').showModal();
    return new Promise(resolve => $('ask').addEventListener('close', () => {
        const answer = $('ask').returnValue;
        if (answer === 'save') download(new Blob([old.text], { type: 'text/markdown' }), (slug(readArticle(old.text, old.about).title) || 'article') + '.md');
        resolve(answer === 'save' || answer === 'go');
    }, { once: true }));
}

/** Opens an article in the workspace. Resolves to false when the reader keeps the one that is open. */
async function openArticle({ text, about, files }, { isAgain = false, isDraft = false, isNew = false } = {}) {
    if (!isDraft && !await asksFirst(draft || loadDraft())) return false;
    forgetFiles();
    files?.forEach((file, name) => setFile(name, file));
    draft = { text, about, isChanged: isDraft ? !!isDraft.isChanged : false };
    withCover = true;
    // What the source can't already give: its own site needs no second copy, so Markdown comes first.
    if (!isAgain) out = about.from === 'medium' || about.from === 'dev' ? 'markdown' : choices.site;
    history.replaceState(null, '', about.url ? '#' + about.url : location.pathname + location.search);
    showCard('');
    $('start').hidden = true;
    $('work').hidden = false;
    showView(isNew ? 'article' : 'result');
    editor.set(text);
    render();
    keep();
    $('article-scroll').scrollTop = $('result').scrollTop = 0;
    if (isNew) editor.goTo(2), $('editor').setSelectionRange(11, 11);
    else $('title').focus({ preventScroll: true });
    return true;
}

async function write() { await openArticle({ text: NEW_ARTICLE, about: { from: 'new', leftOut: [] } }, { isNew: true }); }

function startOver() {
    keep();
    draft = article = null;
    closePanel();
    $('work').hidden = true;
    $('start').hidden = false;
    $('link').value = '';
    showLinkKind();
    history.replaceState(null, '', location.pathname + location.search);
    document.title = PAGE_TITLE;
    showWaitingDraft();
    $('link').focus();
}

function showWaitingDraft() {
    const waiting = loadDraft();
    if (!waiting?.text.trim() || waiting.text === NEW_ARTICLE) { showCard(''); return; }
    const { title } = readArticle(waiting.text, waiting.about);
    showCard('', el('div', {}, el('strong', {}, `You were ${waiting.isChanged ? 'writing' : 'reading'} “${title}”. `), el('span', { className: 'soft' }, 'It is saved in this browser.')),
        el('div', { className: 'card-row' }, el('div', {}, button(waiting.isChanged ? 'Keep writing' : 'Open it again', () => openArticle(waiting, { isDraft: waiting }), { className: 'btn primary' })),
            button('Forget it', () => { forgetDraft(); showCard(''); })));
}

let keepTimer;
function keep() {
    clearTimeout(keepTimer);
    if (!draft) return;
    const isSaved = saveDraft(draft);
    all('[data-saved]').forEach(item => { item.textContent = isSaved ? (item.classList.contains('narrow-only') ? 'Saved' : 'Saved in this browser') : 'Too long to save here'; });
}
function markTaken() { draft.isChanged = false; keep(); }

// ---- Workspace -------------------------------------------------------------------------------------------------------

const PAGE_TITLE = document.title;
let renderTimer;
const editor = createEditor({
    field: $('editor'), copy: $('copy'),
    onInput(text) {
        draft.text = text;
        draft.isChanged = true;
        clearTimeout(renderTimer);
        clearTimeout(keepTimer);
        renderTimer = setTimeout(render, Math.min(400, 60 + text.length / 500));
        keepTimer = setTimeout(keep, 500);
    },
    onMove(line, column) { $('position').textContent = `Ln ${line}, Col ${column}`; },
});

function showView(view) {
    $('work').dataset.view = view;
    all('.views button').forEach(item => item.setAttribute('aria-pressed', item.dataset.view === view));
    closePanel();
}

function countBlocks(type, blocks = article.blocks) {
    return blocks.reduce((sum, block) => sum + (block.type === type)
        + (block.blocks ? countBlocks(type, block.blocks) : 0)
        + (block.items ? block.items.reduce((inner, item) => inner + countBlocks(type, item.blocks), 0) : 0), 0);
}

const FROM = { medium: 'Read from Medium', dev: 'Read from DEV', page: 'Read from the page', repository: 'Read the raw file', copy: 'Pasted from a page' };
const WHERE = { new: 'new article', text: 'pasted text', copy: 'pasted from a page', example: 'example' };

function render() {
    clearTimeout(renderTimer);
    article = readArticle(draft.text, draft.about);
    const { about } = draft;
    $('title').textContent = article.title;
    document.title = `${article.title} · crosspostrophe`;
    $('where').textContent = about.url ? about.url.replace(/^https?:\/\/(?:www\.)?/, '') : about.name || WHERE[about.from] || (about.from === 'medium' ? 'pasted from Medium' : '');
    $('again').hidden = !about.url;
    $('from').replaceChildren(...(FROM[about.from] ? [icon('check'), FROM[about.from]] : ['Markdown']));
    $('counts').replaceChildren($('from'), ...[['paragraph', 'paragraph'], ['table', 'table'], ['code', 'code block'], ['embed', 'embed']].map(([type, name]) => countBlocks(type) && counted(countBlocks(type), name))
        .concat(article.images.length && counted(article.images.length, 'image')).concat(about.leftOut?.length && 'left out: ' + about.leftOut.join(', ')).filter(Boolean).map(text => el('span', {}, text)));
    checkImages(article.images, () => { if (article) showOut(); });
    showOut();
}

// Posting ends in a copy, saving in a download. That action comes last and stands out.
const DESTINATIONS = {
    medium: { label: 'What Medium gets', first: 'Copy for Medium', visit: ['Medium', 'https://medium.com/new-story'] },
    dev: { label: 'What DEV gets', first: 'Copy for DEV', visit: ['DEV', 'https://dev.to/new'] },
    markdown: { label: 'How the Markdown reads', second: 'Copy Markdown' },
    html: { label: 'The HTML', first: 'Download .html', second: 'Copy HTML' },
};
const packsImages = () => choices.images !== 'links' && article.images.some(entry => !isMissing(entry));

function showOut() {
    const target = DESTINATIONS[out];
    const scroll = $('result').scrollTop;
    for (const tab of all('[data-out]')) {
        const isSource = tab.dataset.out === draft.about.from;
        tab.setAttribute('aria-pressed', tab.dataset.out === out);
        tab.replaceChildren({ medium: 'Medium', dev: 'DEV', markdown: 'Markdown', html: 'HTML' }[tab.dataset.out], ...(isSource ? [el('span', { className: 'cap wide-only' }, ' source')] : []));
    }
    $('result').setAttribute('aria-label', target.label);
    $('visit').hidden = !target.visit;
    if (target.visit) {
        $('visit').href = target.visit[1];
        $('visit').replaceChildren(el('span', { className: 'wide-only' }, 'Open'), ` ${target.visit[0]}`, icon('out'));
        $('visit').setAttribute('aria-label', 'Open ' + target.visit[0]);
    }
    $('first').textContent = target.first || (packsImages() ? 'Download .zip' : 'Download .md');
    $('second').hidden = !target.second;
    $('second').textContent = target.second || '';

    article.unresolved.clear();
    if (out === 'medium') showStory();
    else if (out === 'markdown') showMarkdown();
    else {
        $('story').replaceChildren();
        showLines($('text'), out === 'dev' ? markdownLines(devText().trimEnd()) : htmlLines(htmlText(article, options()).trimEnd()));
    }
    $('result').scrollTop = scroll;
    showNote();
    showOptions();
    showTodo();
}

function clearText() { $('text').replaceChildren(); $('text').lines = null; }

/** The story keeps the tags Medium needs. For a screen reader its headings continue below this page's own. */
function levelHeadings(root) {
    all('h1, h2, h3, h4, h5, h6', root).forEach((heading, index) => {
        const own = Number(heading.tagName[1]);
        // In a story h3 comes after the title, and its subtitle is an h4.
        const level = out !== 'medium' ? own + 1 : own === 1 ? 2 : index === 1 ? 3 : own;
        heading.setAttribute('aria-level', Math.min(6, level));
    });
}

function missingPicture(entry) { return el('div', { className: 'missing' }, `${entry.name}, no file yet`); }

function showStory() {
    clearText();
    const story = mediumStory(article, options());
    levelHeadings(story);
    all('img', story).forEach(img => {
        img.loading = 'lazy';
        const entry = article.images.find(item => item.medium === img.getAttribute('src'));
        if (entry && isMissing(entry)) img.replaceWith(missingPicture(entry));
    });
    for (const entry of byHand('medium')) {
        const line = [...story.children].find(item => item.tagName === 'P' && item.textContent.startsWith(`[Paste ${entry.label.toLowerCase()} here: `));
        line?.replaceWith(el('div', { className: 'marker' }, el('span', {}, line.textContent), imageAction(entry, 'medium')));
    }
    $('story').className = 'story';
    $('story').replaceChildren(...story.childNodes);
}

function showMarkdown() {
    clearText();
    const body = htmlBody(article, { ...options(), marksNumbers: true });
    levelHeadings(body);
    all('img', body).forEach(img => {
        const entry = article.images.find(item => (item.src || item.address) === img.getAttribute('src'));
        const url = entry && pictureUrl(entry);
        if (!url) { img.replaceWith(missingPicture(entry || { name: img.getAttribute('src') })); return; }
        img.loading = 'lazy';
        img.src = url;
    });
    $('story').className = 'story plain';
    $('story').replaceChildren(...body.childNodes);
}

function showNote() {
    const changes = [
        out === 'medium' && countBlocks('table') && 'table → list', /^\[\^[^\]]+\]:/m.test(draft.text) && 'footnote → end note',
        out === 'medium' && countBlocks('embed') && 'embed tag → link', out === 'medium' && countBlocks('code') && 'code → one block',
    ].filter(Boolean);
    const images = article.images.filter(entry => !isMissing(entry)).length;
    $('note').textContent = out === 'markdown' ? (packsImages() ? `Zip: the .md file and ${counted(images, 'image')}` : 'One .md file')
        : out === 'html' ? 'Plain tags, no classes or inline styles' : changes.length ? 'Rewritten: ' + changes.join(', ') : '';
    $('note').title = $('note').textContent;
}

function showOptions() {
    const option = (label, change) => el('button', { type: 'button', onclick: () => { change(); showOut(); refocus(label); } }, label);
    const refocus = label => all('#options button').find(item => item.textContent.split(':')[0] === label.split(':')[0])?.focus();
    const images = { png: 'folder, PNG', same: 'folder, as they are', links: 'links' };
    const order = Object.keys(images);
    $('options').replaceChildren(...[
        out === 'dev' && option(`Front matter: ${choices.frontMatter ? 'included' : 'left out'}`, () => remember({ frontMatter: !choices.frontMatter })),
        out === 'markdown' && option(`Front matter: ${choices.saveFrontMatter ? 'on' : 'off'}`, () => remember({ saveFrontMatter: !choices.saveFrontMatter })),
        out === 'markdown' && article.images.length && option(`Images: ${images[choices.images]}`, () => remember({ images: order[(order.indexOf(choices.images) + 1) % order.length] })),
        out === 'html' && option(`Scope: ${choices.wholePage ? 'whole page' : 'article body'}`, () => remember({ wholePage: !choices.wholePage })),
        out !== 'markdown' && article.cover && option(`Cover: ${withCover ? 'included' : 'left out'}`, () => { withCover = !withCover; }),
        (out === 'medium' || out === 'dev') && /[?&]utm_source=/.test(draft.text) && option(`UTM links: ${choices.renameSource ? 'renamed' : 'kept'}`, () => remember({ renameSource: !choices.renameSource })),
    ].filter(Boolean));
}

// ---- To-dos ------------------------------------------------------------------------------------------------------------

function imageAction(entry, site) {
    const spoken = entry.label.toLowerCase();
    if (isMissing(entry)) return button('Choose file', () => chooseFor(entry), { 'aria-label': `Choose file for ${spoken}` });
    const failed = () => toast(`${entry.label} could not be read. Choose its file instead.`);
    if (site === 'medium' && canCopyImages()) {
        return button('Copy image', () => copyImage(pngOf(entry)).then(() => toast(`${entry.label} copied. Paste it over its marker.`), failed), { 'aria-label': `Copy ${spoken}` });
    }
    return button('Save image', async () => {
        try { download(await pngOf(entry), entry.name.replace(/\.[a-z0-9]+$/i, '') + '.png'); } catch { failed(); }
    }, { 'aria-label': `Save ${spoken}` });
}

function chooseFor(entry) {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => { if (input.files[0]) { setFile(entry.name, input.files[0]); render(); } });
    input.click();
}

const lineOf = pattern => draft.text.split('\n').findIndex(line => pattern.test(line)) + 1;
const goTo = line => button(`Line ${line}`, () => { closePanel(); showView('article'); editor.goTo(line); });

function addCanonical() {
    const { data } = splitFrontMatter(draft.text);
    const known = lineOf(/^canonical_url:/);
    if (!known) {
        const hasFront = Object.keys(data).length > 0;
        editor.goTo(1);
        const at = hasFront ? draft.text.indexOf('\n') + 1 : 0;
        $('editor').setSelectionRange(at, at);
        editor.insert(hasFront ? 'canonical_url: \n' : '---\ncanonical_url: \n---\n\n');
    }
    closePanel();
    showView('article');
    const line = lineOf(/^canonical_url:/);
    editor.goTo(line);
    const end = $('editor').selectionEnd;
    $('editor').setSelectionRange(end, end);
}

/** What the reader has to do by hand, and what is only worth a look. Each has a title, a text and perhaps an action. */
function todos() {
    const tasks = [];
    const looks = [...new Set(article.notes)].map(note => ({ title: note }));
    const site = { medium: 'Medium', dev: 'DEV' }[out];
    if (site) {
        for (const entry of byHand(out)) {
            const reason = !entry.src || fileOf(entry) ? 'It isn’t online yet, so there is no link.' : out === 'medium' ? 'Medium imports only JPEG, PNG and GIF by link.' : 'DEV shows only JPEG, PNG, GIF and WebP by link.';
            tasks.push({ title: out === 'medium' ? `Paste ${entry.label.toLowerCase()} over its marker` : `Upload ${entry.label.toLowerCase()}, put its link over the marker`, text: `${entry.name}. ${reason}`, action: imageAction(entry, out) });
        }
        if (out === 'medium' && article.canonical) tasks.push({ title: 'Set the canonical link', text: 'Story settings, Advanced settings.', action: button('Copy link', () => copyField('canonical')) });
        if (out === 'dev' && !choices.frontMatter) tasks.push({ title: 'Fill in the post’s fields', text: 'Front matter is left out, for DEV’s rich editor.', row: true });
        if (!article.canonical) looks.push({ title: 'There is no canonical link', text: 'It tells search engines where the original is.', action: button('Add it', addCanonical) });
        const missing = usedImages().filter(entry => entry[out] && isUnreachable(entry));
        if (missing.length) looks.push({ title: `${counted(missing.length, 'image')} can’t be reached online`, text: `${missing.map(entry => entry.name).join(', ')}. Publish the article first, or ${missing.length === 1 ? 'it' : 'they'} will be missing.` });
    } else {
        const line = lineOf(/^canonical_url:\s*\S/);
        const own = article.canonical && { medium: 'Medium story', dev: 'DEV post' }[kindOfLink(article.canonical)?.kind];
        if (own && line) looks.push({ title: `The canonical link points at the ${own}`, text: 'Change it if the original lives on your own site.', action: goTo(line) });
        const missing = article.images.filter(isMissing);
        if (missing.length) looks.push({ title: `${counted(missing.length, 'image')} without a file`, text: missing.map(entry => entry.name).join(', '), action: imageAction(missing[0]) });
    }
    if (draft.about.from === 'medium') {
        let isOpen = false;
        const bare = draft.text.split('\n').findIndex(line => { if (!/^\s*```/.test(line)) return false; isOpen = !isOpen; return isOpen && !/^\s*```+\s*\S/.test(line); }) + 1;
        if (bare) looks.push({ title: 'A code block has no language', text: 'Medium didn’t say which. Add it after the opening fence.', action: goTo(bare) });
    }
    if (article.unresolved.size) looks.push({ title: `${counted(article.unresolved.size, 'relative link')} became plain text`, text: 'A published address completes them.', action: button('Add it', addCanonical) });
    if (out === 'medium') {
        if (article.blocks.some(block => block.type === 'list' && block.items.some(item => item.blocks.some(nested => nested.type === 'list')))) looks.push({ title: 'Medium has no nested lists', text: 'Inner items follow their parent on the same level.' });
        if (article.blocks.some(block => block.type === 'image' && block.caption)) looks.push({ title: 'Captions are italic lines under their images', text: 'Medium drops pasted captions. Move them into the caption field if you like.' });
        if (countBlocks('embed')) looks.push({ title: 'Embeds are links', text: 'Press Enter after a link in Medium to turn it into an embed.' });
        const lost = article.blocks.filter(block => block.type === 'liquid' && !block.label && !/^end/.test(block.name));
        if (lost.length) looks.push({ title: `${counted(lost.length, 'DEV tag')} left out`, text: lost.map(block => block.tag).join(' ') });
    }
    return { tasks, looks };
}

function copyField(name) {
    const fields = { title: ['Title', article.title], tags: ['Tags', devTags(article.tags).join(', ')], canonical: ['Canonical link', article.canonical], cover: ['Cover link', article.cover?.dev] };
    copy({ text: fields[name][1] }).then(done => toast(done ? `${fields[name][0]} copied.` : 'The browser blocked copying.'));
}

function showTodo() {
    const { tasks, looks } = todos();
    const count = tasks.length || looks.length;
    const isTask = tasks.length > 0;
    for (const item of all('[data-do="todo"]')) {
        item.hidden = !count;
        item.textContent = item.classList.contains('narrow-only') ? `${count} ${isTask ? 'by hand' : 'to check'}` : `${count} ${isTask ? 'to finish by hand' : 'worth a look'}`;
        item.setAttribute('aria-expanded', !$('panel').hidden);
    }
    $('all-done').hidden = !!count;
    if ($('panel').hidden) return;
    if (!count) { closePanel(); return; }
    const row = ({ title, text, action }) => el('div', { className: 'item' }, el('div', {}, el('b', {}, title), text ? el('div', { className: 'soft' }, text) : null), action);
    const fields = [['title', 'Copy title', article.title], ['tags', 'Copy tags', article.tags.length], ['canonical', 'Copy canonical link', article.canonical], ['cover', 'Copy cover link', withCover && article.cover?.dev]]
        .filter(([, , value]) => value).map(([name, label]) => button(label, () => copyField(name)));
    const heading = isTask ? `Finish by hand in ${{ medium: 'Medium', dev: 'DEV' }[out]}` : out === 'medium' || out === 'dev' ? 'Worth a look before you publish' : 'Worth a look before you save';
    const focused = $('panel').contains(document.activeElement);
    $('panel').replaceChildren(el('h2', { id: 'panel-title' }, heading), ...tasks.map(row),
        ...(out === 'dev' ? [el('div', { className: 'part' }, choices.frontMatter ? el('div', {}, el('b', {}, 'Front matter is included,'), ' ', el('span', { className: 'soft' }, 'for DEV’s basic Markdown editor. In the rich editor, switch it off below and copy the fields one by one.')) : null, el('div', { className: 'row' }, ...fields))] : []),
        ...(looks.length ? [isTask ? el('div', { className: 'part' }, ...looks.map(row)) : null, ...(isTask ? [] : looks.map(row))].filter(Boolean) : []));
    if (focused) $('panel').focus();
}

function openPanel() { $('panel').hidden = false; showTodo(); $('panel').focus(); }
function closePanel() {
    if ($('panel').hidden) return;
    const hadFocus = $('panel').contains(document.activeElement);
    $('panel').hidden = true;
    all('[data-do="todo"]').forEach(item => item.setAttribute('aria-expanded', 'false'));
    if (hadFocus) all('[data-do="todo"]').find(item => item.offsetParent)?.focus();
}

// ---- Taking it out -------------------------------------------------------------------------------------------------------

async function take(content, message) {
    const done = await copy(content);
    toast(done ? message : 'The browser blocked copying. Select the text in the result and copy it there.');
    if (done) markTaken();
}
const handLeft = (count, what) => count ? ` ${counted(count, 'image')} ${what}` : '';

async function saveMarkdown() {
    const text = savedMarkdown(draft.text, article, choices);
    if (!packsImages()) {
        download(new Blob([text], { type: 'text/markdown' }), fileName() + '.md');
        markTaken();
        return;
    }
    $('first').disabled = true;
    try {
        const { archive, missed, count } = await markdownZip(text, article, { name: fileName(), images: choices.images });
        download(archive, fileName() + '.zip');
        toast(`Saved with ${counted(count, 'image')}.${missed ? ` ${missed} could not be read and ${missed === 1 ? 'stays a link' : 'stay links'}.` : ''}`);
        markTaken();
    } finally { $('first').disabled = false; }
}

$('first').addEventListener('click', () => {
    if (out === 'medium') {
        const story = mediumStory(article, options());
        take({ html: story.innerHTML, text: storyText(story) }, 'Story copied. Paste it into Medium.' + handLeft(byHand('medium').length, 'to add by hand.'));
    } else if (out === 'dev') take({ text: devText() }, 'Post copied. Paste it into DEV.' + handLeft(byHand('dev').length, 'to upload by hand.'));
    else if (out === 'html') { download(new Blob([htmlText(article, options())], { type: 'text/html' }), fileName() + '.html'); markTaken(); }
    else saveMarkdown();
});
$('second').addEventListener('click', () => {
    if (out === 'markdown') take({ text: savedMarkdown(draft.text, article, choices) }, 'Markdown copied.');
    else take({ text: htmlText(article, options()) }, 'HTML copied.');
});

// ---- Events ----------------------------------------------------------------------------------------------------------------

const actions = {
    choose: () => $('file').click(), write, todo: () => $('panel').hidden ? openPanel() : closePanel(),
    example: () => openArticle({ text: EXAMPLE, about: { from: 'example', name: 'slow-build.md', leftOut: [] }, files: new Map([['cache-hits.svg', new Blob([EXAMPLE_IMAGE], { type: 'image/svg+xml' })]]) }),
};
document.addEventListener('click', event => {
    const control = event.target.closest('[data-do], [data-out], .views [data-view], [data-format]');
    if (!event.target.closest('#panel, [data-do="todo"], #options') && event.target.isConnected) closePanel();
    if (!control) return;
    if (control.dataset.do) actions[control.dataset.do]();
    else if (control.dataset.out) {
        out = control.dataset.out;
        if (out === 'medium' || out === 'dev') remember({ site: out });
        showOut();
        $('result').scrollTop = 0;
    } else if (control.dataset.view) showView(control.dataset.view);
    else if (control.dataset.format === 'image') insertPicture();
    else editor.run(control.dataset.format);
});
function insertPicture() {
    const input = el('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => {
        const file = input.files[0];
        if (!file) return;
        const name = file.name.replace(/[\s()[\]]+/g, '-');
        setFile(name, file);
        const alt = name.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ');
        editor.insert(`![${alt}](${name})`, 2, 2 + alt.length);
    });
    input.click();
}
// The rail must not take the focus, or the selection it works on would be gone.
document.querySelector('.rail').addEventListener('mousedown', event => event.preventDefault());

const isDark = () => document.documentElement.dataset.theme === 'dark';
function nameTheme() {
    const label = `Switch to the ${isDark() ? 'light' : 'dark'} theme`;
    $('theme').querySelector('use').setAttribute('href', isDark() ? '#i-sun' : '#i-moon');
    $('theme').setAttribute('aria-label', label);
    $('theme').title = label;
}
$('theme').addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    // Back at the system's own theme there is nothing to remember, and the page follows the system again.
    remember({ theme: next === (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') ? null : next });
    dispatchEvent(new Event('themechange'));
    if (isDark() !== (next === 'dark')) document.documentElement.dataset.theme = next;
    nameTheme();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', nameTheme);
nameTheme();

$('link-form').addEventListener('submit', event => { event.preventDefault(); openLink($('link').value); });
$('link').addEventListener('input', showLinkKind);
$('file').addEventListener('change', event => { openFiles([...event.target.files]); event.target.value = ''; });
$('another').addEventListener('click', startOver);
$('home').addEventListener('click', startOver);
$('again').addEventListener('click', () => openLink(draft.about.url, { isAgain: true }));
document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
addEventListener('pagehide', keep);

document.addEventListener('paste', event => {
    const isEmptyEditor = event.target === $('editor') && (!$('editor').value.trim() || $('editor').value === NEW_ARTICLE) && event.clipboardData.types.includes('text/html');
    if (event.target.closest?.('input, textarea') && !isEmptyEditor) return;
    if (openPasted(event.clipboardData)) event.preventDefault();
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

// index.html#<link> opens that article at once. With edits waiting for the same link, those come back instead.
function openHash() {
    const given = location.hash.slice(1);
    if (!given) { showWaitingDraft(); return; }
    let link = given;
    if (!kindOfLink(link)) { try { link = decodeURIComponent(given); } catch { return; } }
    if (draft?.about.url === link) return;
    const waiting = loadDraft();
    if (waiting?.about.url === link) { openArticle(waiting, { isDraft: waiting }); return; }
    $('link').value = link;
    openLink(link);
}
addEventListener('hashchange', openHash);
openHash();

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    // The stored page opens first and a new version arrives behind it. While nothing is open yet, it can take over at once.
    if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.addEventListener('controllerchange', () => { if (!draft && !reading && !$('link').value) location.reload(); }, { once: true });
    }
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('offline').hidden = false; }, () => { /* The page works without it, only not offline. */ });
}
