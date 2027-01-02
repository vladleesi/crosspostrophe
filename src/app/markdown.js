import { Marked } from 'marked';

// Where a block of our own begins inside a paragraph. The parser asks with the paragraph's first character cut off, so only
// what follows a line break can be trusted.
const lineStart = (source, pattern) => { const match = pattern.exec(source); return match ? match.index + 1 : undefined; };

/** Markdown to HTML with GitHub's tables, task lists and strikethrough, plus footnotes, which become numbered notes. */
export function markdownToHtml(text) {
    const notes = new Map();
    const order = [];
    const marked = new Marked({ gfm: true });
    // The parser asks every extension about every paragraph. In a long text without such marks that adds up.
    const [hasLiquid, hasNotes] = [text.includes('{%'), text.includes('[^')];
    marked.use({
        extensions: [...(hasLiquid ? [{
            // DEV's Liquid tags on a line of their own, kept as they are.
            name: 'liquid', level: 'block',
            start: source => lineStart(source, /\n {0,3}\{%/),
            tokenizer(source) {
                const match = /^ {0,3}(\{%[^\n]*?%\})[ \t]*(?:\n+|$)/.exec(source);
                return match ? { type: 'liquid', raw: match[0], tag: match[1] } : undefined;
            },
            renderer: token => `<p data-liquid="${token.tag.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">.</p>`,
        }, {
            name: 'rawMark', level: 'inline',
            start: source => source.match(/\{% *(?:end)?raw/)?.index,
            tokenizer(source) {
                const match = /^\{% *(?:end)?raw *%\}/.exec(source);
                return match ? { type: 'rawMark', raw: match[0] } : undefined;
            },
            renderer: () => '',
        }] : []), ...(hasNotes ? [{
            name: 'footnoteText', level: 'block',
            start: source => lineStart(source, /\n\[\^[^\]\s]+\]:/),
            tokenizer(source) {
                const match = /^\[\^([^\]\s]+)\]:[ \t]*([^\n]*(?:\n(?:[ \t]+[^\n]+))*)(?:\n+|$)/.exec(source);
                if (!match) return undefined;
                const token = { type: 'footnoteText', raw: match[0], id: match[1], tokens: [] };
                this.lexer.inline(match[2].replace(/\n[ \t]+/g, ' '), token.tokens);
                return token;
            },
            renderer(token) { notes.set(token.id, this.parser.parseInline(token.tokens)); return ''; },
        }, {
            name: 'footnoteMark', level: 'inline',
            start: source => source.indexOf('[^'),
            tokenizer(source) {
                const match = /^\[\^([^\]\s]+)\](?!:)/.exec(source);
                return match ? { type: 'footnoteMark', raw: match[0], id: match[1] } : undefined;
            },
            renderer(token) {
                if (!order.includes(token.id)) order.push(token.id);
                return `<sup>${order.indexOf(token.id) + 1}</sup>`;
            },
        }] : [])],
    });
    const html = marked.parse(text);
    const used = order.filter(id => notes.has(id));
    return used.length ? html + '<h2 data-notes>Notes</h2><ol>' + used.map(id => `<li>${notes.get(id)}</li>`).join('') + '</ol>' : html;
}
