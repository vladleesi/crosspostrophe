// What stays in this browser between visits: the reader's choices and the article being written.
const CHOICES = 'crosspostrophe';
const DRAFT = 'crosspostrophe-draft';

function load(name, place = 'localStorage') {
    try { return JSON.parse(window[place].getItem(name)); } catch { return null; }
}
function save(name, value, place = 'localStorage') {
    try { window[place].setItem(name, JSON.stringify(value)); return true; } catch { return false; }
}

export const choices = { site: 'medium', renameSource: true, frontMatter: true, saveFrontMatter: true, images: 'png', wholePage: false, theme: null, ...load(CHOICES) };
if (!['medium', 'dev'].includes(choices.site)) choices.site = 'medium';
export function remember(change) {
    // Another tab may have changed the theme since this one was opened.
    Object.assign(choices, { theme: load(CHOICES)?.theme ?? null }, change);
    save(CHOICES, choices);
}

// A draft that belongs to one tab is still there after a reload, and gone with the tab.
let place = load(DRAFT, 'sessionStorage') ? 'sessionStorage' : 'localStorage';
export const isTabOnly = () => place === 'sessionStorage';
export function keepInTab() { place = 'sessionStorage'; }

/** `text` is the Markdown, `about` tells where it is from, and `isChanged` is true until it was copied or downloaded. */
export const loadDraft = () => { const draft = load(DRAFT, place); return typeof draft?.text === 'string' && draft.about ? draft : null; };
export const saveDraft = draft => save(DRAFT, draft, place);
export function forgetDraft() { try { window[place].removeItem(DRAFT); } catch { /* There is nothing to forget then. */ } }
