import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HOME, INDEXNOW_KEY, readGuides } from '../scripts/build-site.mjs';
import { addressesIn, announce, findChanged } from '../scripts/indexnow.mjs';

const site = fileURLToPath(new URL('../dist-site/', import.meta.url));
const read = name => readFile(join(site, name), 'utf8');
const all = (text, pattern) => [...text.matchAll(pattern)].map(match => match[1]);
const unescape = text => text.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
let guides;
let pages;
before(async () => {
    guides = await readGuides();
    // The converter's own script also holds pieces of HTML. They are not part of the page.
    const withoutCode = html => html.replace(/<script>[\s\S]*?<\/script>/g, '');
    pages = new Map([[HOME, withoutCode(await read('index.html'))], ...await Promise.all(guides.map(async guide => [guide.url, await read(guide.slug + '/index.html')]))]);
});

test('every page tells search engines what it is', async () => {
    const picture = await readFile(join(site, 'share.png'));
    const size = [picture.readUInt32BE(16), picture.readUInt32BE(20)];
    const [titles, descriptions] = [new Set(), new Set()];
    for (const [url, html] of pages) {
        const [title] = all(html, /<title>([^<]+)<\/title>/g);
        const [description] = all(html, /<meta name="description" content="([^"]+)">/g);
        assert.ok(title.length >= 30 && title.length <= 65, `${url}: a title of ${title.length} characters`);
        assert.ok(description.length >= 110 && description.length <= 165, `${url}: a description of ${description.length} characters`);
        titles.add(title);
        descriptions.add(description);
        assert.deepEqual(all(html, /<link rel="canonical" href="([^"]+)">/g), [url]);
        assert.deepEqual(all(html, /<meta property="og:url" content="([^"]+)">/g), [url]);
        assert.deepEqual(all(html, /<meta property="og:image" content="([^"]+)">/g), [HOME + 'share.png']);
        assert.deepEqual([...all(html, /<meta property="og:image:width" content="([^"]+)">/g), ...all(html, /<meta property="og:image:height" content="([^"]+)">/g)].map(Number), size);
        assert.equal(all(html, /<meta property="og:image:alt" content="([^"]+)">/g).length, 1);
        assert.doesNotMatch(html, /noindex/);
        const [data] = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map(JSON.parse);
        assert.equal(data['@context'], 'https://schema.org');
        assert.equal((data['@graph']?.[0] || data).url, url);
    }
    assert.deepEqual([titles.size, descriptions.size], [pages.size, pages.size]);
});

test('every guide holds its whole text without a script, and allows only its own', async () => {
    for (const guide of guides) {
        const html = pages.get(guide.url);
        assert.equal(all(html, /<(h1)>/g).length, 1, guide.slug);
        assert.ok(html.replace(/<(script|style)[\s\S]*?<\/\1>|<[^>]+>/g, ' ').split(/\s+/).length > 250, guide.slug);
        assert.doesNotMatch(html, /%[A-Z]+%/);
        const [policy] = all(html, /Content-Security-Policy" content="([^"]+)"/g);
        for (const [tag, rule] of [['script', 'script-src'], ['style', 'style-src']]) {
            const [content] = all(html, new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'));
            assert.ok(policy.includes(`${rule} 'sha256-${createHash('sha256').update(content).digest('base64')}'`), `${guide.slug}: ${rule}`);
        }
        const markdown = await read(guide.slug + '/index.md');
        assert.ok(markdown.startsWith(`# ${guide.title}\n\nSource: ${guide.url}\n`));
        assert.doesNotMatch(markdown, /\]\(\//, 'Its links work outside the site too.');
    }
});

test('every link inside the site leads to a page, and the start page names every guide', async () => {
    const missing = await read('404.html');
    assert.match(missing, /noindex/);
    for (const [url, html] of [...pages, [HOME + '404.html', missing]]) {
        const links = all(html, /<a [^>]*?href="([^"#]+)"/g).map(link => new URL(unescape(link), url)).filter(link => link.origin === new URL(HOME).origin);
        for (const link of links) assert.ok(pages.has(link.href), `${url} links to ${link}`);
        if (url !== HOME) assert.ok(links.some(link => link.href === HOME));
    }
    for (const guide of guides) assert.ok(pages.get(HOME).includes(`<a href="${guide.url}">${guide.name}</a>`), guide.slug);
});

test('crawlers find every page, and assistants a short description', async () => {
    const sitemap = await read('sitemap.xml');
    assert.deepEqual(addressesIn(sitemap), [...pages.keys()]);
    for (const guide of guides) {
        assert.match(guide.checked, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(sitemap.includes(`<loc>${guide.url}</loc><lastmod>${guide.checked}</lastmod>`));
    }
    assert.equal(await read('robots.txt'), `User-agent: *\nContent-Signal: search=yes, ai-input=yes\nAllow: /\n\nSitemap: ${HOME}sitemap.xml\n`);
    const llms = await read('llms.txt');
    for (const guide of guides) assert.ok(llms.includes(`(${guide.url}index.md)`));
    assert.equal(await read(INDEXNOW_KEY + '.txt'), INDEXNOW_KEY);
});

test('only pages that changed are announced', async context => {
    const folder = await mkdtemp(join(tmpdir(), 'crosspostrophe-'));
    context.after(() => rm(folder, { recursive: true, force: true }));
    const slugs = ['same', 'new', 'changed', 'broken'];
    await writeFile(join(folder, 'sitemap.xml'), slugs.map(slug => `<loc>${HOME}${slug}/</loc>`).join(''));
    for (const slug of slugs) {
        await mkdir(join(folder, slug));
        await writeFile(join(folder, slug, 'index.html'), `built ${slug}`);
    }
    const online = { same: ['built same', 200], new: ['built new', 404], changed: ['old', 200] };
    const load = async address => {
        const answer = online[address.slice(HOME.length, -1)];
        if (!answer) throw new Error('offline');
        return new Response(answer[0], { status: answer[1] });
    };
    assert.deepEqual(await findChanged(folder, load), ['new', 'changed', 'broken'].map(slug => `${HOME}${slug}/`));

    const sent = [];
    const problems = await announce([HOME], async (engine, { body }) => { sent.push([new URL(engine).host, JSON.parse(body)]); return new Response('', { status: sent.length === 1 ? 202 : 403 }); });
    assert.deepEqual(sent.map(([host]) => host), ['www.bing.com', 'yandex.com']);
    assert.deepEqual(sent[0][1], { host: 'crosspostrophe.com', key: INDEXNOW_KEY, urlList: [HOME] });
    assert.deepEqual(problems, ['https://yandex.com/indexnow answered 403']);
    assert.deepEqual(await announce([], () => assert.fail('Nothing changed, so nothing is sent.')), []);
});
