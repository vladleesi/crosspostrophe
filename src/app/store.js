// What stays in this browser between visits: the reader's choices and the article being written.
const CHOICES = 'crosspostrophe';
const DRAFT = 'crosspostrophe-draft';

function load(name) {
    try { return JSON.parse(localStorage.getItem(name)); } catch { return null; }
}
function save(name, value) {
    try { localStorage.setItem(name, JSON.stringify(value)); return true; } catch { return false; }
}

export const choices = { site: 'medium', renameSource: true, frontMatter: true, saveFrontMatter: true, images: 'png', wholePage: false, theme: null, ...load(CHOICES) };
if (!['medium', 'dev'].includes(choices.site)) choices.site = 'medium';
export function remember(change) {
    Object.assign(choices, change);
    save(CHOICES, choices);
}

/** `text` is the Markdown, `about` tells where it is from, and `isChanged` is true until it was copied or downloaded. */
export const loadDraft = () => { const draft = load(DRAFT); return typeof draft?.text === 'string' && draft.about ? draft : null; };
export const saveDraft = draft => save(DRAFT, draft);
export function forgetDraft() { try { localStorage.removeItem(DRAFT); } catch { /* There is nothing to forget then. */ } }
