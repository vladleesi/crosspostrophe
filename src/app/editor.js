import { markdownLines, showLines } from './highlight.js';

/**
 * A plain <textarea> with its colored copy behind it. The browser keeps doing the editing: undo, spelling, input methods
 * and screen readers work as in any text field.
 */
export function createEditor({ field, copy, onInput, onMove }) {
    let current = null;
    const paint = () => {
        // The last, empty line needs a character to have a height in the copy as it has in the field.
        showLines(copy, markdownLines(field.value));
        moved();
    };
    function moved() {
        const before = field.value.slice(0, field.selectionStart);
        const line = before.split('\n').length;
        const row = copy.children[line - 1];
        if (row !== current) {
            current?.classList.remove('current');
            row?.classList.add('current');
            current = row;
        }
        onMove(line, before.length - before.lastIndexOf('\n'));
    }
    field.addEventListener('input', () => { paint(); onInput(field.value); });
    document.addEventListener('selectionchange', () => { if (document.activeElement === field) moved(); });

    /** Replaces the selection in a way the browser's undo remembers. */
    function insert(text, selectFrom, selectTo) {
        field.focus();
        const start = field.selectionStart;
        if (!(text ? document.execCommand('insertText', false, text) : document.execCommand('delete'))) {
            field.setRangeText(text, start, field.selectionEnd, 'end');
            field.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (selectFrom !== undefined) field.setSelectionRange(start + selectFrom, start + selectTo);
        moved();
    }

    function wrap(mark) {
        const { selectionStart: start, selectionEnd: end, value } = field;
        const text = value.slice(start, end);
        if (value.slice(start - mark.length, start) === mark && value.slice(end, end + mark.length) === mark) {
            field.setSelectionRange(start - mark.length, end + mark.length);
            insert(text, 0, text.length);
        } else insert(mark + text + mark, mark.length, mark.length + text.length);
    }

    function changeLines(change) {
        const { value } = field;
        const start = value.lastIndexOf('\n', field.selectionStart - 1) + 1;
        const next = value.indexOf('\n', field.selectionEnd);
        const end = next < 0 ? value.length : next;
        const text = value.slice(start, end).split('\n').map(change).join('\n');
        field.setSelectionRange(start, end);
        insert(text, 0, text.length);
    }

    const commands = {
        bold: () => wrap('**'),
        italic: () => wrap('*'),
        heading: () => changeLines(line => /^## /.test(line) ? line.slice(3) : '## ' + line.replace(/^#+ /, '')),
        list: () => changeLines(line => /^- /.test(line) ? line.slice(2) : '- ' + line),
        link() {
            const text = field.value.slice(field.selectionStart, field.selectionEnd);
            insert(`[${text}](https://)`, ...(text ? [text.length + 3, text.length + 11] : [1, 1]));
        },
        code() {
            const text = field.value.slice(field.selectionStart, field.selectionEnd);
            if (text.includes('\n')) insert('```\n' + text.replace(/\n$/, '') + '\n```\n', 3, 3);
            else wrap('`');
        },
    };
    field.addEventListener('keydown', event => {
        if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
        const name = { b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()];
        if (!name) return;
        event.preventDefault();
        commands[name]();
    });

    return {
        get text() { return field.value; },
        set(text) { field.value = text; field.setSelectionRange(0, 0); current = null; copy.lines = null; copy.replaceChildren(); paint(); },
        run: name => commands[name](),
        insert,
        /** Puts the cursor at the start of a line, counted from 1, and brings the line into view. */
        goTo(line) {
            const start = field.value.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
            const end = field.value.indexOf('\n', start);
            field.focus({ preventScroll: true });
            field.setSelectionRange(start, end < 0 ? field.value.length : end);
            moved();
            copy.children[line - 1]?.scrollIntoView({ block: 'center' });
        },
    };
}
