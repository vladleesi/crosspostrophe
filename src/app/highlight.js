const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const span = (name, text) => `<span class="${name}">${escapeHtml(text)}</span>`;

const INLINE = /(\\?\[(?:Upload|Paste) (?:cover|image \d+) here: [^\]\\]*\\?\])|(!\[[^\]]*\]\([^)\s]*(?:\s+"[^"]*")?\)|\{%[^\n]*?%\})|(`+)(?!`)(.+?)(?<!`)\3(?!`)|(\*\*(?=\S)[^*]+?\*\*)|(\]\([^)\s]*(?:\s+"[^"]*")?\)|\[\^[^\]\s]+\]:?)/g;

function inline(text) {
    let out = '';
    let last = 0;
    for (const match of text.matchAll(INLINE)) {
        out += escapeHtml(text.slice(last, match.index));
        const [whole, marker, picture, ticks, , bold] = match;
        out += span(marker || picture ? 'mark' : bold ? 'bold' : ticks ? 'soft' : 'soft', whole);
        last = match.index + whole.length;
    }
    return out + escapeHtml(text.slice(last));
}

/** Markdown as one piece of HTML per line. The text of each line is unchanged, only wrapped in colored parts. */
export function markdownLines(text) {
    const lines = text.split('\n');
    let fence = '';
    let isFront = lines[0]?.trim() === '---' && lines.findIndex((line, index) => index && line.trim() === '---') > 0;
    return lines.map((line, index) => {
        if (isFront) {
            if (index && line.trim() === '---') { isFront = false; return span('soft', line); }
            const pair = /^(\s*[\w-]+:)(.*)$/.exec(line);
            return pair ? span('soft', pair[1]) + escapeHtml(pair[2]) : index ? escapeHtml(line) : span('soft', line);
        }
        const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
        if (mark && (!fence || (mark.startsWith(fence) && !line.trim().slice(mark.length).trim()))) { fence = fence ? '' : mark; return span('soft', line); }
        if (fence) return escapeHtml(line);
        if (/^#{1,6}\s/.test(line)) return span('bold', line);
        if (/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?\s*)?$/.test(line) || /^\s*(?:-{3,}|\*{3,})\s*$/.test(line)) return span('soft', line);
        if (/^\s*\|.*\|\s*$/.test(line)) return line.split(/((?<!\\)\|)/).map(part => part === '|' ? span('soft', part) : inline(part)).join('');
        const lead = /^(\s*(?:>\s?|[-*+]\s+(?:\[[ x]\]\s+)?|\d+[.)]\s+)+)(.*)$/.exec(line);
        return lead ? span('soft', lead[1]) + inline(lead[2]) : inline(line);
    });
}

/** HTML source as one piece per line, with its tags set back. */
export const htmlLines = text => text.split('\n').map(line => line.replace(/<[^>]*>|[^<]+/g, part => part[0] === '<' ? span('soft', part) : escapeHtml(part)));

/** Puts the lines into `box`, touching only those that changed, so typing in a long article stays quick. */
export function showLines(box, lines) {
    const before = box.lines || [];
    let start = 0;
    while (start < lines.length && start < before.length && lines[start] === before[start]) start++;
    let end = 0;
    while (end < lines.length - start && end < before.length - start && lines[lines.length - 1 - end] === before[before.length - 1 - end]) end++;
    // The numbers are in the lines themselves. Safari takes seconds to count a few thousand lines with CSS counters.
    const html = lines.slice(start, lines.length - end).map((line, index) => `<div data-line="${start + index + 1}">${line}</div>`).join('');
    for (let count = before.length - end - start; count > 0; count--) box.children[start].remove();
    if (html) {
        if (box.children[start]) box.children[start].insertAdjacentHTML('beforebegin', html);
        else box.insertAdjacentHTML('beforeend', html);
    }
    if (lines.length !== before.length) for (let index = lines.length - end; index < lines.length; index++) box.children[index].dataset.line = index + 1;
    box.lines = lines;
}
