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
const absolute = markdown => markdown.replace(/\]\(\//g, `](${HOME}`);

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

function guidePage(guide, guides, { template, style, theme }) {
    const marked = new Marked({ gfm: true });
    // A wide table scrolls by itself. The Tab key has to reach it for that.
    marked.use({ renderer: { table(token) { return `<div class="table" role="region" aria-label="Table: ${escape(token.header.map(cell => cell.text).join(', '))}" tabindex="0">${Renderer.prototype.table.call(this, token)}</div>`; }, code: ({ text }) => `<pre tabindex="0"><code>${escape(text)}</code></pre>\n` } });
    const data = {
        '@context': 'https://schema.org', '@graph': [
            { '@type': 'TechArticle', headline: guide.title, description: guide.description, url: guide.url, mainEntityOfPage: guide.url, inLanguage: 'en', dateModified: guide.checked, image: HOME + 'share.png', author: AUTHOR },
            { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'crosspostrophe', item: HOME }, { '@type': 'ListItem', position: 2, name: guide.name, item: guide.url }] },
        ],
    };
    const head = [
        `<meta name="description" content="${escape(guide.description)}">`, `<link rel="canonical" href="${guide.url}">`, '<link rel="alternate" type="text/markdown" href="index.md">',
        '<meta property="og:type" content="article">', '<meta property="og:site_name" content="crosspostrophe">', `<meta property="og:title" content="${escape(guide.title)}">`, `<meta property="og:description" content="${escape(guide.description)}">`,
        `<meta property="og:url" content="${guide.url}">`, `<meta property="og:image" content="${HOME}share.png">`, '<meta name="twitter:card" content="summary_large_image">',
        `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
    ];
    const parts = {
        TITLE: escape(guide.title), HEAD: head.join('\n'), STYLE: style, THEME: theme,
        POLICY: `default-src 'none'; script-src ${hash(theme)}; style-src ${hash(style)}; img-src 'self'; base-uri 'none'; form-action 'none'`,
        BODY: `<h1>${escape(guide.title)}</h1>\n<p class="checked">Checked on <time datetime="${guide.checked}">${spoken(guide.checked)}</time></p>\n${marked.parse(guide.text)}`,
        GUIDES: guides.filter(other => other !== guide).map(other => `<li><a href="/${other.slug}/">${escape(other.name)}</a></li>`).join(''),
    };
    return template.replace(/%([A-Z]+)%/g, (whole, name) => parts[name] ?? whole);
}

const markdownOf = guide => `# ${guide.title}\n\nSource: ${guide.url}\nChecked on ${guide.checked}\n\n${absolute(guide.text)}\n`;

const missingPage = guides => `<!doctype html>\n<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex">
<title>Page not found · crosspostrophe</title>\n<h1>This page does not exist</h1>\n<p><a href="/">Open the converter</a>, or read a guide:</p>\n<ul>${guides.map(guide => `<li><a href="/${guide.slug}/">${escape(guide.name)}</a></li>`).join('')}</ul>\n</html>\n`;

const llms = guides => `# crosspostrophe

> A free, open-source converter that moves an article between Markdown, HTML, Medium and DEV (dev.to). It runs in the browser, with npx on your own computer, and as an MCP server for AI assistants.

- Input: a link, a Markdown or HTML file, pasted text, a copied Medium story, a file from a Medium export, a DEV post.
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

export async function buildSite({ theme, transformStyle }) {
    const [guides, template, css, appCss] = await Promise.all([readGuides(), read('src/site/page.html'), read('src/site/site.css'), read('src/app/app.css')]);
    const colors = appCss.slice(appCss.indexOf(':root {'), appCss.indexOf('*, ::before'));
    const shared = { template, theme, style: await transformStyle(colors + css) };
    const files = {
        '404.html': missingPage(guides), 'llms.txt': llms(guides), [`${INDEXNOW_KEY}.txt`]: INDEXNOW_KEY,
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
    for (const [name, text] of Object.entries(files)) {
        const file = fileURLToPath(new URL(name, site));
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, text);
    }
    console.log(`Built dist-site/: the converter and ${guides.length} guides.`);
}
