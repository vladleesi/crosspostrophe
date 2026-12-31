// Builds dist-site/, which is crosspostrophe.com: the converter from dist/, the guides in src/site/ and the files search
// engines and assistants ask for. Copies that other people host get only dist/, and it names this site as the original.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked, Renderer } from 'marked';
import { field, splitFrontMatter } from '../src/app/front-matter.js';

export const HOME = 'https://crosspostrophe.com/';
// Shows Bing, Yandex and others that whoever announces a change also controls the site. It is public by design.
export const INDEXNOW_KEY = '41537bf6b96630873c890b347d3e6312';
const ORDER = ['markdown-to-medium', 'medium-formatting', 'medium-tables', 'crosspost-to-dev', 'medium-to-markdown', 'html-to-markdown', 'ai-assistant'];
const AUTHOR = { '@type': 'Person', name: 'Vladislav Kochetov', url: 'https://vladleesi.dev' };

const root = new URL('../', import.meta.url);
const read = name => readFile(new URL(name, root), 'utf8').then(text => text.replaceAll('\r\n', '\n'));
const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const hash = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const spoken = date => new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
const absolute = markdown => markdown.replace(/\]\(\//g, `](${HOME}`)
    .replace(/!\[([^\]]*)\]\(([\w-]+)(?: "[^"]*")?\)[ \n]?/g, (_, alt, name) => name === 'clip' ? '' : `![${alt}](${HOME}pictures/${name}-light.webp)\n`).replace(/\n{3,}/g, '\n\n');

/** The size of a WebP file as pictures.mjs writes them. */
export function sizeOf(webp) {
    if (webp.toString('latin1', 12, 16) !== 'VP8 ') throw new Error('Only plain lossy WebP files are expected here.');
    return [webp.readUInt16LE(26) & 0x3fff, webp.readUInt16LE(28) & 0x3fff];
}
async function readPictures() {
    const folder = new URL('src/site/pictures/', root);
    const names = (await readdir(folder)).filter(name => name.endsWith('.webp'));
    return new Map(await Promise.all(names.map(async name => [name.replace('.webp', ''), sizeOf(await readFile(new URL(name, folder)))])));
}

/** `![what it shows](name "caption")` in a guide is a picture from src/site/pictures. The one called clip has a film, which guide.js puts in its place. */
function figure({ href: name, text: alt, title }, pictures) {
    const size = file => {
        const pixels = pictures.get(file);
        if (!pixels) throw new Error(`There is no picture ${file}.webp. Take it with scripts/pictures.mjs.`);
        // Taken at twice their size, for sharp screens.
        return `width="${Math.round(pixels[0] / 2)}" height="${Math.round(pixels[1] / 2)}"`;
    };
    if (!alt) throw new Error(`The picture ${name} needs a text that says what it shows.`);
    const images = ['light', 'dark'].map(theme => `<img class="on-${theme}" src="/pictures/${name}-${theme}.webp" ${size(`${name}-${theme}`)} loading="lazy" decoding="async" alt="${escape(alt)}">`).join('');
    return `<figure${name === 'clip' ? ' data-clip="clip"' : ''}>${images}${title ? `<figcaption>${escape(title)}</figcaption>` : ''}</figure>`;
}

export async function readGuides() {
    const names = (await readdir(new URL('src/site/guides/', root))).map(name => name.replace(/\.md$/, '')).sort();
    if (names.join() !== [...ORDER].sort().join()) throw new Error('ORDER in build-site.mjs must name exactly the files in src/site/guides.');
    return Promise.all(ORDER.map(async slug => {
        const { data, text } = splitFrontMatter(await read(`src/site/guides/${slug}.md`));
        const guide = { slug, url: `${HOME}${slug}/`, title: field(data, 'title'), name: field(data, 'name'), description: field(data, 'description'), checked: field(data, 'checked'), text: text.trim() };
        for (const [name, value] of Object.entries(guide)) if (!value) throw new Error(`The guide ${slug} has no ${name}.`);
        return guide;
    }));
}

/** The frame that every page beside the converter has. */
function framed({ template, style, theme, script, icons }, { title, head, body, guides }) {
    const parts = {
        TITLE: escape(title), HEAD: head.join('\n'), STYLE: style, THEME: theme, SCRIPT: script, ICONS: icons, BODY: body,
        POLICY: `default-src 'none'; script-src ${hash(theme)} ${hash(script)}; style-src ${hash(style)}; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'`,
        GUIDES: guides.map(guide => `<li><a href="/${guide.slug}/">${escape(guide.name)}</a></li>`).join(''),
    };
    return template.replace(/%([A-Z]+)%/g, (whole, name) => parts[name] ?? whole);
}

const missingPage = (guides, shared) => framed(shared, {
    title: 'Page not found · crosspostrophe', head: ['<meta name="robots" content="noindex">'], guides,
    body: '<h1>This page does not exist</h1>\n<p><a href="/">Open the converter</a>, or read one of the guides below.</p>',
});

function guidePage(guide, guides, shared) {
    const marked = new Marked({ gfm: true });
    // A wide table scrolls by itself. The Tab key has to reach it for that.
    marked.use({ renderer: { paragraph(token) {
        const shots = token.tokens.filter(part => part.type === 'image');
        if (!shots.length) return Renderer.prototype.paragraph.call(this, token);
        return `<div class="shots${shots.length > 1 || shots[0].href === 'clip' ? ' wide' : ''}">${shots.map(shot => figure(shot, shared.pictures)).join('')}</div>\n`;
    }, table(token) { return `<div class="table" role="region" aria-label="Table: ${escape(token.header.map(cell => cell.text).join(', '))}" tabindex="0">${Renderer.prototype.table.call(this, token).replace(/<th\b/g, '<th scope="col"')}</div>`; }, code: ({ text }) => `<pre tabindex="0"><code>${escape(text)}</code></pre>\n` } });
    const data = {
        '@context': 'https://schema.org', '@graph': [
            { '@type': 'TechArticle', headline: guide.title, description: guide.description, url: guide.url, mainEntityOfPage: guide.url, inLanguage: 'en', dateModified: guide.checked, image: HOME + 'share.png', author: AUTHOR },
            { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'crosspostrophe', item: HOME }, { '@type': 'ListItem', position: 2, name: guide.name, item: guide.url }] },
        ],
    };
    const head = [
        `<meta name="description" content="${escape(guide.description)}">`, `<link rel="canonical" href="${guide.url}">`, '<link rel="alternate" type="text/markdown" href="index.md">',
        '<meta property="og:type" content="article">', '<meta property="og:site_name" content="crosspostrophe">', `<meta property="og:title" content="${escape(guide.title)}">`, `<meta property="og:description" content="${escape(guide.description)}">`,
        `<meta property="og:url" content="${guide.url}">`, ...shared.preview, '<meta name="twitter:card" content="summary_large_image">',
        `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
    ];
    return framed(shared, {
        title: guide.title, head, guides: guides.filter(other => other !== guide),
        body: `<h1>${escape(guide.title)}</h1>\n<p class="checked">Checked on <time datetime="${guide.checked}">${spoken(guide.checked)}</time></p>\n${marked.parse(guide.text)}<p class="try"><a href="/">Open the converter</a></p>`,
    });
}

const markdownOf = guide => `# ${guide.title}\n\nSource: ${guide.url}\nChecked on ${guide.checked}\n\n${absolute(guide.text)}\n`;

const llms = guides => `# crosspostrophe

> A free, open-source Markdown editor and converter that moves an article between Markdown, HTML, Medium and DEV (dev.to). It runs in the browser, with npx on your own computer, and as an MCP server for AI assistants.

- Input: a link, a Markdown or HTML file, pasted text, a copied Medium story, a file from a Medium export, a DEV post.
- Editor: the article is Markdown on the left, and the result on the right changes while you type. An article can also be written there from scratch.
- Output: rich text to paste into Medium, a DEV post with front matter, Markdown with its images, plain HTML.
- On Medium tables become lists, because its editor has no tables. Code blocks keep their language.
- Files and text are read in the browser tab and are not uploaded. There is no account and no tracking.
- It does not publish to Medium or DEV. A person pastes the result.
- MIT License. Run it with \`npx crosspostrophe\`, or add the MCP server with \`npx -y crosspostrophe mcp\`.

## Guides

${guides.map(guide => `- [${guide.name}](${guide.url}index.md): ${guide.description}`).join('\n')}

## Project

- [Converter](${HOME})
- [Source code and documentation](https://github.com/vladleesi/crosspostrophe)
- [npm package](https://www.npmjs.com/package/crosspostrophe)
`;

/** The dark colors once more for a reader without JavaScript, whose page has no theme by name and follows the system. */
const unscripted = css => `@media (prefers-color-scheme: dark) { ${[...css.matchAll(/:root\[data-theme="dark"\]([^{]*\{[^}]*\})/g)].map(rule => ':root:not([data-theme])' + rule[1]).join('\n')} }`;

export async function buildSite({ theme, script, transformStyle }) {
    const [guides, pictures, template, css, appCss, appPage] = await Promise.all([readGuides(), readPictures(), read('src/site/page.html'), read('src/site/site.css'), read('src/app/app.css'), read('src/app/index.html')]);
    const colors = appCss.slice(appCss.indexOf(':root {'), appCss.indexOf('*, ::before'));
    const iconButtons = appCss.slice(appCss.indexOf('.mark-button {'), appCss.indexOf('.name {'));
    const icons = ['logo', 'github', 'moon', 'sun'].map(name => new RegExp(`<symbol id="i-${name}".*?</symbol>`).exec(appPage)[0]).join('');
    const shared = { template, theme, script, icons, pictures, preview: appPage.match(/<meta property="og:image[^>]*>/g), style: await transformStyle(colors + css + iconButtons + unscripted(colors + iconButtons)) };
    const files = {
        '404.html': missingPage(guides, shared), 'llms.txt': llms(guides), [`${INDEXNOW_KEY}.txt`]: INDEXNOW_KEY,
        // Content-Signal says what may be done with a page after it was read: searching it, and using it for an assistant's answer.
        'robots.txt': `User-agent: *\nContent-Signal: search=yes, ai-input=yes\nAllow: /\n\nSitemap: ${HOME}sitemap.xml\n`,
        'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${HOME}</loc></url>\n${guides.map(guide => `<url><loc>${guide.url}</loc><lastmod>${guide.checked}</lastmod></url>`).join('\n')}\n</urlset>\n`,
    };
    for (const guide of guides) {
        files[`${guide.slug}/index.html`] = guidePage(guide, guides, shared);
        files[`${guide.slug}/index.md`] = markdownOf(guide);
    }
    const site = new URL('dist-site/', root);
    await rm(site, { recursive: true, force: true });
    await cp(new URL('dist/', root), site, { recursive: true });
    await cp(new URL('src/site/share.png', root), new URL('share.png', site));
    await cp(new URL('src/site/pictures/', root), new URL('pictures/', site), { recursive: true });
    for (const [name, text] of Object.entries(files)) {
        const file = fileURLToPath(new URL(name, site));
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
    }
    console.log(`Built dist-site/: the converter and ${guides.length} guides.`);
}
