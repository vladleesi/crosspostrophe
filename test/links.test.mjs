import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileNameOf, isPublic, linkFor, rawFileUrl, webUrl } from '../src/app/links.js';

test('finds the raw file behind a code host’s page', () => {
    for (const [page, raw] of [
        ['https://github.com/a/b/blob/main/docs/x.md', 'https://raw.githubusercontent.com/a/b/main/docs/x.md'],
        ['https://gist.github.com/a/0123abcd', 'https://gist.githubusercontent.com/a/0123abcd/raw'],
        ['https://gitlab.com/a/b/-/blob/main/x.md', 'https://gitlab.com/a/b/-/raw/main/x.md'],
        ['https://codeberg.org/a/b/src/branch/main/x.md', 'https://codeberg.org/a/b/raw/branch/main/x.md'],
        ['https://example.com/blob/x.html', 'https://example.com/blob/x.html'],
        ['https://github.com/a/b', 'https://github.com/a/b'],
    ]) assert.equal(rawFileUrl(new URL(page)).href, raw);
});

test('addresses on this computer or network are not public', () => {
    for (const address of ['http://localhost:3000/', 'http://127.0.0.1/', 'http://192.168.1.4/', 'http://172.20.0.1/', 'http://nas.local/', 'http://[::1]/']) assert.equal(isPublic(new URL(address)), false, address);
    for (const address of ['https://example.com/', 'http://172.32.0.1/', 'https://localhost.example.com/']) assert.equal(isPublic(new URL(address)), true, address);
});

test('completes relative links, renames a campaign source on request and reports what it cannot complete', () => {
    const article = { linkBase: 'https://example.com/blog/post', unresolved: new Set() };
    assert.equal(linkFor('../about', article, 'dev', {}), 'https://example.com/about');
    assert.equal(linkFor('https://x.com/?utm_source=blog&a=1', article, 'dev', { renameSource: true }), 'https://x.com/?utm_source=devto&a=1');
    assert.equal(linkFor('https://x.com/?utm_source=blog', article, 'medium', {}), 'https://x.com/?utm_source=blog');
    assert.equal(linkFor('javascript:alert(1)', article, 'dev', {}), null);
    assert.equal(article.unresolved.size, 0);
    article.linkBase = null;
    assert.equal(linkFor('../about', article, 'dev', {}), null);
    assert.equal(linkFor('#part', article, 'dev', {}), null);
    assert.deepEqual([...article.unresolved], ['../about']);
});

test('names a file by its address, and takes only web addresses', () => {
    for (const [address, name] of [['https://x.com/a/tea%20pot.png?w=1#x', 'tea pot.png'], ['a/b.png', 'b.png'], ['https://x.com/50%.png', '50%.png'], ['https://x.com/', 'image']]) assert.equal(fileNameOf(address), name);
    for (const address of ['', null, 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'post/one']) assert.equal(webUrl(address), null, String(address));
    assert.equal(linkFor('mailto:a@example.com', { linkBase: null, unresolved: new Set() }, 'dev', {}), 'mailto:a@example.com');
});
