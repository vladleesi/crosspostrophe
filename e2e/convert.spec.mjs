import { expect, file, fixture, option, paste, pick, readFixture, source, story, test, text } from './helpers.mjs';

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
