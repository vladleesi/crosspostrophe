import { Marked } from 'marked';

/** Markdown to HTML with GitHub's tables, task lists and strikethrough, plus footnotes, which become numbered notes. */
export function markdownToHtml(text) {
    const notes = new Map();
    const order = [];
    const marked = new Marked({ gfm: true });
    marked.use({
        extensions: [{
            name: 'footnoteText', level: 'block',
            start: source => source.match(/^\[\^[^\]\s]+\]:/m)?.index,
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
        }],
    });
    const html = marked.parse(text);
    const used = order.filter(id => notes.has(id));
    return used.length ? html + '<h2>Notes</h2><ol>' + used.map(id => `<li>${notes.get(id)}</li>`).join('') + '</ol>' : html;
}
