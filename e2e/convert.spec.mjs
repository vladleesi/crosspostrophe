import { expect, file, fixture, option, paste, pick, PNG, readFixture, source, story, test, text } from './helpers.mjs';

const fence = (language, code) => '```' + language + '\n' + code + '\n```';

test('reads the article out of a page with a theme around it, as Markdown', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('theme.html'));
    await expect(page.locator('#title')).toHaveText('Tea at altitude');
    expect(await source(page)).toBe(await readFixture('theme.source.md'));
    expect(await story(page)).toBe((await readFixture('theme.medium.html')).trimEnd());
    await pick(page, 'DEV');
    expect(await text(page)).toBe((await readFixture('theme.dev.md')).trimEnd());
    // A saved file belongs to no new site, so its links keep their own campaign names.
    await pick(page, 'HTML');
    expect(await text(page)).toContain('why?utm_source=blog');
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('keeps a Markdown file as it is and turns it into the other three', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('hard.md'));
    expect(await source(page)).toBe(await readFixture('hard.md'));
    expect(await story(page)).toBe((await readFixture('hard.medium.html')).trimEnd());
    await pick(page, 'DEV');
    expect(await text(page)).toBe((await readFixture('hard.dev.md')).trimEnd());
    await pick(page, 'HTML');
    expect(await text(page)).toBe((await readFixture('hard.html')).trimEnd());
    await option(page, 'Scope');
    expect(await text(page)).toContain('<link rel="canonical" href="https://blog.example.com/posts/hard">');
});

test('reads a story copied out of Medium’s page and leaves the page around it out', async ({ page, app }) => {
    await page.goto(app);
    await paste(page, { 'text/html': await readFixture('medium-page.html'), 'text/plain': 'Home Following Tea & altitude' });
    await expect(page.locator('#title')).toHaveText('Tea & altitude');
    await expect(page.locator('[data-out="markdown"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#from')).toHaveText('Read from Medium');
    expect(await source(page)).toBe(`---
title: Tea & altitude
subtitle: Why water boils early
cover: https://miro.medium.com/v2/1*cover-id.png
---

*Steam*

Water boils at **90 °C** up here. See [why](https://example.com/why?a=1).

## Big heading

### Small heading

${fence('', 'let a = 1;\n \nrun(a);')}

- One
- Two

> A quote.

---

![A leaf](https://miro.medium.com/v2/1*leaf-id.jpeg)

The end.
`);
});

test('reads a file of a Medium export', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('medium-export.html'));
    expect(await source(page)).toBe(`---
title: Tea & altitude
subtitle: Why water boils early
canonical_url: https://medium.com/@someone/tea-0123456789ab
---

Water boils at **90 °C** up here.

## Big heading

### Small heading

${fence('kotlin', 'val a = 1\nrun(a)')}

![](https://miro.medium.com/v2/1*leaf-id.jpeg)

*A leaf*

- One
`);
    await page.locator('.notes .todo').click();
    await expect(page.locator('#panel')).toContainText('The canonical link points at the Medium story');
    await page.locator('#panel').getByRole('button', { name: 'Line 4' }).click();
    await expect(page.locator('#position')).toHaveText(/^Ln 4,/);
});

test('keeps code whole, whichever way a page highlights it', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('code.html', `<!doctype html><h1>Code</h1><main><p>Some text to find the article by.</p>
<div class="highlight highlight-source-js"><pre>let a = 1;\n\nlet b;</pre></div>
<div class="highlight"><table class="lntable"><tr><td><pre><code><span class="lnt">1\n</span></code></pre></td><td><pre><code class="language-go" data-lang="go">x := 1</code></pre></td></tr></table></div>
<div class="code-block" data-lang="kotlin">fun a() {\n    b()\n}</div>
<pre data-language="css"><code><span>a {}</span><br><span>b {}</span></code><button>Copy</button></pre></main>`, 'text/html'));
    expect(await source(page)).toBe(['---\ntitle: Code\n---', 'Some text to find the article by.', fence('js', 'let a = 1;\n\nlet b;'), fence('go', 'x := 1'), fence('kotlin', 'fun a() {\n    b()\n}'), fence('css', 'a {}\nb {}')].join('\n\n') + '\n');
});

test('text that looks like Markdown stays text on its way through the editor', async ({ page, app }) => {
    await page.goto(app);
    const words = ['1. not a list', '# not a heading', '*stars* _lines_ [box](x) `ticks`', 'about ~5 or ~6 ms', 'www.example.com and https://example.com', 'a@b.example', '&lt;b&gt; &amp;lt; C:\\\\dir', '{% embed x %}', '---'];
    await page.setInputFiles('#file', file('odd.html', `<!doctype html><h1>Odd</h1><main>${words.map(word => `<p>${word}</p>`).join('')}</main>`, 'text/html'));
    const shown = await page.evaluate(all => all.map(word => `<p>${Object.assign(document.createElement('i'), { innerHTML: word }).innerHTML}</p>`), words);
    expect(await story(page)).toBe(['<h1>Odd</h1>', ...shown].join('\n'));
});

test('the options change the output, and the choices are remembered', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('theme.html'));
    await option(page, 'Cover');
    await option(page, 'UTM links');
    const html = await story(page);
    expect(html).not.toContain('tea.jpg');
    expect(html).toContain('why?utm_source=blog');
    await pick(page, 'DEV');
    await option(page, 'Front matter');
    expect(await text(page)).toMatch(/^Water boils/);
    await expect(page.locator('.notes .todo')).toHaveText('1 to finish by hand');
    await page.reload();
    await page.getByRole('button', { name: 'Open it again' }).click();
    await expect(page.locator('[data-out="dev"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await text(page)).toContain('why?utm_source=blog');
});

test('a published address in the front matter completes relative links and images', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('my-first_post.md', 'See [more](./more).\n\n![A](a.png)'));
    await expect(page.locator('#title')).toHaveText('my first post');
    expect(await story(page)).toContain('<p>See more.</p>\n<p>[Paste image 1 here: A]</p>');
    await page.locator('.notes .todo').click();
    await page.locator('#panel').getByRole('button', { name: 'Add it' }).first().click();
    await page.keyboard.type('https://example.com/posts/first');
    await expect(page.locator('#story a')).toHaveAttribute('href', 'https://example.com/posts/more');
    expect(await source(page)).toBe('---\ncanonical_url: https://example.com/posts/first\n---\n\nSee [more](./more).\n\n![A](a.png)');
    expect(await story(page)).toContain('<img src="https://example.com/posts/a.png" alt="A">');
});

test('says what is wrong with a file it cannot use', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('app.html', '<!doctype html><title>App</title><div id="root"></div>', 'text/html'));
    await expect(page.locator('#card')).toContainText('No article text found');
    await page.setInputFiles('#file', file('a.png', 'x', 'image/png'));
    await expect(page.locator('#card')).toContainText('Open the article first');
});

const html = (title, body) => file('page.html', `<!doctype html><html><head><title>${title}</title></head><body><main><h1>${title}</h1><p>Some text to find the article by.</p>${body}</main></body></html>`, 'text/html');
const body = async page => (await source(page)).replace(/^---\n[\s\S]*?\n---\n\nSome text to find the article by\.\n\n/, '');

test('finds the real image behind a placeholder, an embedded one and a set of sizes', async ({ page, app }) => {
    await page.goto(app);
    const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    await page.setInputFiles('#file', html('Images', `<img src="${pixel}" data-src="https://example.com/lazy.png" alt="Lazy">
<img src="${pixel}" srcset="https://example.com/small.jpg 400w, https://example.com/large.jpg 1600w" alt="Set">
<img src="data:image/png;base64,${PNG.toString('base64')}" alt="Embedded">
<img src="data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E" data-original="https://example.com/late.gif" alt="Late">
<img src="https://example.com/count.gif" width="1" height="1" alt="">
<a href="https://example.com/full.png"><img src="https://example.com/thumb.webp" alt="${'A long description '.repeat(5)}"></a>`));
    expect(await body(page)).toBe(`![Lazy](https://example.com/lazy.png)

![Set](https://example.com/large.jpg)

![Embedded](embedded-3.png)

![Late](https://example.com/late.gif)

[![${'A long description '.repeat(5).trim()}](https://example.com/thumb.webp)](https://example.com/full.png)
`);
    const medium = await story(page);
    // An embedded image has no address, so it is copied by hand. A thumbnail Medium can't take gives way to its large version.
    expect(medium).toContain('[Paste image 3 here: Embedded]');
    expect(medium).toContain('<img src="https://example.com/full.png"');
    expect(medium).not.toContain('count.gif');
    await pick(page, 'Markdown');
    await expect(page.locator('#story img[alt="Embedded"]')).toHaveJSProperty('naturalWidth', 1);
});

test('keeps players, folded text and definitions, and says what it had to leave out', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', html('Parts', `<iframe src="https://www.youtube-nocookie.com/embed/abc_def_1?rel=0"></iframe>
<iframe data-src="https://player.vimeo.com/video/123456"></iframe>
<iframe src="https://codepen.io/someone/embed/preview/xYz?theme=dark"></iframe>
<iframe src="https://maps.example.com/embed?q=tea"></iframe>
<iframe src="javascript:alert(1)"></iframe>
<details><summary>More</summary><p>Hidden text.</p></details>
<dl><dt>Term</dt><dd>Its meaning.</dd></dl>
<div class="admonition warning"><p>Hot water.</p></div>
<video src="a.mp4"></video>
<table><tr><th>a</th><th align="right">b</th></tr><tr><td colspan="2">1 | 2 <img src="https://example.com/i.png"></td></tr></table>`));
    expect(await body(page)).toBe(`{% embed https://www.youtube.com/watch?v=abc_def_1 %}

{% embed https://vimeo.com/123456 %}

{% embed https://codepen.io/someone/pen/xYz %}

[https://maps.example.com/embed?q=tea](https://maps.example.com/embed?q=tea)

**More**

Hidden text.

> **Term**
>
> Its meaning.

> Hot water.

| a | b |
| --- | ---: |
| 1 \\| 2 |  |
`);
    await page.locator('.notes .todo').click();
    for (const note of ['A <video> element was left out', 'A table holds images', 'A table has merged cells']) await expect(page.locator('#panel')).toContainText(note);
    // They are still there after the reader comes back to the draft.
    await page.reload();
    await page.getByRole('button', { name: 'Open it again' }).click();
    await page.locator('.notes .todo').click();
    await expect(page.locator('#panel')).toContainText('A <video> element was left out');
});

test('understands the ways blogs write notes, embeds and footnotes in Markdown', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('ways.md', `# Ways

> [!WARNING]
> Mind the kettle.

{% youtube abc_def_1 %}

{% github someone/tea %}

{% details Steps %}

One.

{% enddetails %}

A fact[^1] and another[^b].

[^1]: The first.
[^b]: The *second*,
    on two lines.

![A](https://example.com/a.png "Its title")
`));
    expect(await story(page)).toBe(['<h1>Ways</h1>', '<blockquote><strong>Warning</strong></blockquote>', '<blockquote>Mind the kettle.</blockquote>',
        '<p><a href="https://www.youtube.com/watch?v=abc_def_1">https://www.youtube.com/watch?v=abc_def_1</a></p>', '<p><a href="https://github.com/someone/tea">https://github.com/someone/tea</a></p>',
        '<p><strong>Steps</strong></p>', '<p>One.</p>', '<p>A fact¹ and another².</p>', '<p><img src="https://example.com/a.png" alt="A"></p>', '<p><em>Its title</em></p>',
        '<h3>Notes</h3>', '<ol><li>The first.</li><li>The <em>second</em>, on two lines.</li></ol>'].join('\n'));
    await pick(page, 'DEV');
    const post = await text(page);
    for (const kept of ['{% youtube abc_def_1 %}', '{% github someone/tea %}', '{% details Steps %}\n\nOne.\n\n{% enddetails %}']) expect(post).toContain(kept);
});

test('reads a blog page without a heading of its own, with a subtitle, a cover and a short teaser of another post', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('blog.html', `<!doctype html><html><head><title>Tea | My blog</title><meta property="og:title" content="Tea at altitude"><meta property="og:image" content="https://example.com/social.png">
<link rel="canonical" href="https://example.com/posts/tea"></head><body><header><p class="post-subtitle">Why water boils early</p><div class="post-cover"><img src="/img/cover.jpg"></div></header>
<div class="entry-content"><p>A teaser.</p></div>
<div class="entry-content"><p>She said <q>it boils</q> at <kbd>F5</kbd>, H<sub>2</sub>O, and <code>a \`b\` c</code>. See <a href="../about">about</a>.</p>
<ul><li><input type="checkbox" checked> Kettle</li><li><input type="checkbox"> Cup</li></ul><p class="share-buttons">Share this</p></div></body></html>`, 'text/html'));
    expect(await source(page)).toBe(`---
title: Tea at altitude
subtitle: Why water boils early
canonical_url: https://example.com/posts/tea
cover: https://example.com/social.png
---

She said “it boils” at <kbd>F5</kbd>, H<sub>2</sub>O, and \`\` a \`b\` c \`\`. See [about](https://example.com/about).

- [x] Kettle
- [ ] Cup
`);
    await page.locator('#home').click();
    await page.setInputFiles('#file', file('bare.html', '<!doctype html><main><p>Text without any title.</p></main>', 'text/html'));
    await expect(page.locator('#card')).toContainText('This page has no title');
});

test('an article read from a page reads back the same from its own Markdown', async ({ page, app }) => {
    // The editor holds the only copy of an article, so nothing may get lost or change on a second way through.
    await page.goto(app);
    for (const name of ['theme.html', 'medium-export.html', 'hard.html']) {
        await page.setInputFiles('#file', fixture(name));
        await pick(page, 'Medium');
        const first = { source: await source(page), story: await story(page) };
        await pick(page, 'HTML');
        const saved = await text(page);
        await page.setInputFiles('#file', file('again.md', first.source));
        await pick(page, 'Medium');
        expect(await story(page), name).toBe(first.story);
        await pick(page, 'HTML');
        expect(await text(page), name).toBe(saved);
    }
});

test('keeps heading levels as written, and shows the article as wide as each place does', async ({ page, app }) => {
    await page.setViewportSize({ width: 2400, height: 900 });
    await page.goto(app);
    await page.setInputFiles('#file', file('levels.md', '---\ntitle: Levels\n---\n\n# One\n\n## Two\n\n### Three\n\n> # Quoted\n\nA note[^1].\n\n[^1]: Here.\n'));
    const levels = () => page.locator('#story').evaluate(story => [...story.querySelectorAll('h1, h2, h3, h4, h5, h6')].map(heading => `${heading.tagName} ${heading.textContent}`));
    const width = () => page.locator('#story').evaluate(story => story.clientWidth - parseFloat(getComputedStyle(story).paddingLeft) - parseFloat(getComputedStyle(story).paddingRight));
    await pick(page, 'Markdown');
    expect(await levels()).toEqual(['H1 Levels', 'H1 One', 'H2 Two', 'H3 Three', 'H1 Quoted', 'H2 Notes']);
    const sizes = await page.locator('#story').evaluate(story => [...story.querySelectorAll(':scope > :is(h1, h2, h3)')].slice(1, 4).map(heading => parseFloat(getComputedStyle(heading).fontSize)));
    expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => b - a));
    expect(await width()).toBe(900);
    await pick(page, 'Medium');
    expect(await levels()).toEqual(['H1 Levels', 'H3 One', 'H4 Two', 'H4 Three', 'H3 Quoted', 'H3 Notes']);
    expect(await width()).toBe(700);
    await pick(page, 'DEV');
    expect(await text(page)).toContain('# One\n\n## Two\n\n### Three');
    await pick(page, 'HTML');
    expect(await text(page)).toContain('<h1>One</h1>\n<h2>Two</h2>\n<h3>Three</h3>');
});

test('starts a new article with every kind of Markdown, its title ready to be typed over', async ({ page, app }) => {
    await page.goto(app);
    await page.getByRole('button', { name: 'write in the editor' }).click();
    await expect(page.locator('#title')).toHaveText('Your title');
    await pick(page, 'Markdown');
    for (const tag of ['h1', 'h2', 'h3', 'h4', 'h5', 'strong', 'em', 'del', 'code', 'a', 'br', 'kbd', 'sup', 'sub', 'mark', 'ul ul', 'ol', 'blockquote', 'table', 'figure img', 'figcaption', 'pre', 'hr']) {
        await expect(page.locator(`#story ${tag}`).first(), tag).toBeAttached();
    }
    // Nothing of the syntax is left over as text.
    await expect(page.locator('#story')).not.toContainText(/\[!NOTE\]|\[\^1\]|\{%|~~|<details>/);
    // An untouched template is not offered as a draft.
    await page.reload();
    await expect(page.locator('#card')).toBeHidden();
    await page.getByRole('button', { name: 'write in the editor' }).click();
    await page.locator('#editor').focus();
    await page.keyboard.type('Mine');
    await expect(page.locator('#title')).toHaveText('Mine');
    // The fields of the template stay out of the post until they are filled in.
    await pick(page, 'DEV');
    expect(await text(page)).toMatch(/^---\ntitle: "Mine"\npublished: false\n---\n/);
    // The picture is still there when the draft is opened again.
    await expect(page.locator('.status [data-saved]')).toHaveText('Saved in this browser');
    await page.reload();
    await page.locator('#card').getByRole('button', { name: 'Keep writing' }).click();
    await pick(page, 'Markdown');
    await expect(page.locator('#story figure img')).toHaveJSProperty('naturalWidth', 640);
});

test('saves the title with the text when the front matter is left out', async ({ page, app }) => {
    await page.goto(app);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText: async value => { window.saved = value; }, write: async ([item]) => { window.saved = await (await item.getType('text/plain')).text(); },
    } }));
    const save = async markdown => {
        await page.setInputFiles('#file', file('a.md', markdown));
        await pick(page, 'Markdown');
        await page.evaluate(() => { window.saved = null; });
        await page.locator('#second').click();
        await expect.poll(() => page.evaluate(() => window.saved)).not.toBeNull();
        return page.evaluate(() => window.saved);
    };
    await page.setInputFiles('#file', file('a.md', 'x'));
    await pick(page, 'Markdown');
    await option(page, 'Front matter');
    // The text begins with a heading of its own, which is not the title.
    expect(await save('---\ntitle: Tea\n---\n\n# Water\n\nHot.\n')).toBe('# Tea\n\n# Water\n\nHot.\n');
    // A title that the text says already is not written twice.
    expect(await save('---\ntitle: Tea\n---\n\n# Tea\n\nHot.\n')).toBe('# Tea\n\nHot.\n');
    expect(await save('Tea\n===\n\nHot.\n')).toBe('Tea\n===\n\nHot.\n');
    expect(await save('Hot.\n')).toBe('Hot.\n');
});

test('keeps the levels of a page that has several first-level headings', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', file('page.html', '<!doctype html><main><h1>Tea</h1><p>Hot.</p><h1>Water</h1><p>Wet.</p><h2>Cold water</h2><p>Cold.</p></main>', 'text/html'));
    expect(await source(page)).toBe('---\ntitle: Tea\n---\n\nHot.\n\n# Water\n\nWet.\n\n## Cold water\n\nCold.\n');
    await pick(page, 'HTML');
    expect(await text(page)).toBe('<h1>Tea</h1>\n<p>Hot.</p>\n<h1>Water</h1>\n<p>Wet.</p>\n<h2>Cold water</h2>\n<p>Cold.</p>');
});
