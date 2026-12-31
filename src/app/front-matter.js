const unquote = value => {
    const text = value.trim();
    if (/^"(?:[^"\\]|\\.)*"$/.test(text)) { try { return JSON.parse(text); } catch { return text.slice(1, -1); } }
    if (/^'(?:[^']|'')*'$/.test(text)) return text.slice(1, -1).replaceAll("''", "'");
    return text;
};
const withoutComment = value => /^["'[]/.test(value) ? value.replace(/(["'\]])\s+#.*$/, '$1') : value.replace(/\s+#.*$/, '');
const splitList = text => (text.match(/\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,]+)/g) || []).map(unquote).filter(Boolean);

/**
 * Splits a Markdown file into its front matter and text. It reads the part of YAML and TOML that blog posts use: plain
 * and quoted values, lists, block text and one level of nesting, which gets a dotted name such as `cover.image`.
 */
export function splitFrontMatter(source) {
    const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const match = /^(---|\+\+\+)[ \t]*\n([\s\S]*?)\n\1[ \t]*(?:\n|$)/.exec(text);
    const firstLine = match?.[2].split('\n').find(line => line.trim() && !line.trim().startsWith('#'));
    // A text can also begin with a horizontal rule.
    if (!match || !firstLine || !/^(?:[\w-]+\s*[:=]|\[)/.test(firstLine)) return { data: {}, text };

    const data = {};
    let parent = '';
    let table = '';
    const lines = match[2].split('\n');
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index];
        const section = match[1] === '+++' && /^\[([\w.-]+)\]\s*$/.exec(line);
        if (section) { table = section[1] + '.'; continue; }
        const item = /^\s*-\s+(.*)$/.exec(line);
        if (item && parent) {
            data[parent] = [...(Array.isArray(data[parent]) ? data[parent] : []), unquote(withoutComment(item[1]))];
            continue;
        }
        const pair = /^(\s*)([\w-]+)\s*[:=]\s*(.*)$/.exec(line);
        if (!pair) continue;
        const name = pair[1] && parent ? parent + '.' + pair[2] : table + pair[2];
        const value = withoutComment(pair[3].trim());
        if (!pair[1]) parent = name;
        if (/^[|>][+-]?$/.test(value)) {
            const block = [];
            while (index + 1 < lines.length && (/^\s+/.test(lines[index + 1]) || !lines[index + 1].trim())) block.push(lines[++index].trim());
            data[name] = block.join(value[0] === '|' ? '\n' : ' ').trim();
        } else if (/^\[.*\]$/.test(value)) data[name] = splitList(value.slice(1, -1));
        else if (value) data[name] = unquote(value);
    }
    return { data, text: text.slice(match[0].length) };
}

/** The first of the named fields that holds text. Generators disagree on names, so callers list the common ones. */
export function field(data, ...names) {
    for (const name of names) {
        const value = Array.isArray(data[name]) ? data[name][0] : data[name];
        if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
}
