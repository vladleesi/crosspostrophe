import { choose, expect, fixture, markdown, mode, readFixture, story, test } from './helpers.mjs';

test('reads the article out of a page with a theme around it', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('theme.html'));
    await expect(page.locator('#title')).toHaveText('Tea at altitude');
    expect(await story(page)).toBe(`<h1>Tea at altitude</h1>
<p><img src="https://blog.example.com/up/tea.jpg" alt=""></p>
<p>Water boils at <strong>90 °C</strong> up here 🏔.<br>Tea <em>suffers </em>for it. See <a href="https://blog.example.com/why?utm_source=medium">why</a>.</p>
<h3>A table</h3>
<ul><li><strong>0 m</strong>. Boils: 100 °C.</li></ul>
<p><em>Rounded</em></p>
<pre data-code-block-mode="2" spellcheck="false" data-code-block-lang="ruby"><span class="pre--content">puts "&lt;tea&gt;"</span></pre>
<p><img src="https://blog.example.com/up/leaf-full.jpg" alt="A leaf"></p>
<p>Loose text with <em>style</em>.</p>
<p>Then a paragraph with {{ braces }}.</p>
<blockquote>Mind the steam.</blockquote>
<p><a href="https://vimeo.com/76979871">https://vimeo.com/76979871</a></p>
<p>Trap</p>
<p>Previous in this series: <a href="https://blog.example.com/kettles/">Kettles</a></p>`);
    await choose(page, 'dev');
    await mode(page, 'front');
    expect(await markdown(page)).toBe(`---
title: "Tea at altitude"
published: false
description: "Why water boils early."
tags: slowfood, csharp
canonical_url: https://blog.example.com/tea/
cover_image: https://blog.example.com/up/tea.jpg
---

Water boils at **90 °C** up here 🏔.  
Tea *suffers* for it. See [why](https://blog.example.com/why?utm_source=devto).

## A table

| Height | Boils |
| --- | ---: |
| 0 m | 100 °C |

*Rounded*

\`\`\`ruby
puts "<tea>"
\`\`\`

![A leaf](https://blog.example.com/up/leaf.webp)

Loose text with *style*.

{% raw %}Then a paragraph with {{ braces }}.{% endraw %}

> Mind the steam.

{% embed https://vimeo.com/76979871 %}

Trap

---

Previous in this series: [Kettles](https://blog.example.com/kettles/)
`);
    expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

test('turns Markdown into both formats', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('hard.md'));
    expect(await story(page)).toBe((await readFixture('hard.medium.html')).trimEnd());
    await choose(page, 'dev');
    await mode(page, 'front');
    expect(await markdown(page)).toBe(await readFixture('hard.dev.md'));
});

test('the options change the output, and the choices are remembered', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', fixture('theme.html'));
    await page.locator('#cover').uncheck();
    await page.locator('#rename-source').uncheck();
    const text = await story(page);
    expect(text).not.toContain('tea.jpg');
    expect(text).toContain('why?utm_source=blog');
    await choose(page, 'dev');
    await page.reload();
    await page.setInputFiles('#file', fixture('theme.html'));
    await expect(page.locator('input[name="site"][value="dev"]')).toBeChecked();
    expect(await markdown(page)).toContain('why?utm_source=blog');
});

test('a published address completes relative links and images', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', { name: 'my-first_post.md', mimeType: 'text/markdown', buffer: Buffer.from('See [more](./more).\n\n![A](a.png)') });
    await expect(page.locator('#title')).toHaveText('my first post');
    expect(await story(page)).toContain('<p>See more.</p>\n<p>[Paste image 1 here: a.png]</p>');
    await expect(page.locator('#checks')).toContainText('1 relative link became plain text');
    await page.locator('#address').fill('https://example.com/posts/first');
    await page.locator('#address').press('Tab');
    expect(await story(page)).toContain('<a href="https://example.com/posts/more">more</a>.</p>\n<p><img src="https://example.com/posts/a.png" alt="A"></p>');
    await expect(page.locator('#checks')).not.toContainText('relative link');
});

test('says what is wrong with a file it cannot use', async ({ page, app }) => {
    await page.goto(app);
    await page.setInputFiles('#file', { name: 'app.html', mimeType: 'text/html', buffer: Buffer.from('<!doctype html><title>App</title><div id="root"></div>') });
    await expect(page.locator('#status')).toContainText('No article text found');
    await page.setInputFiles('#file', { name: 'a.md', mimeType: 'text/markdown', buffer: Buffer.from('---\ntitle: Empty\n---\n') });
    await expect(page.locator('#status')).toContainText('has no text');
});

test('keeps code whole, whichever way a page highlights it', async ({ page, app }) => {
    const html = `<!doctype html><h1>Code</h1><main><p>Some text to find the article by.</p>
<div class="highlight highlight-source-js"><pre>let a = 1;\n\nlet b;</pre></div>
<div class="highlight"><table class="lntable"><tr><td><pre><code><span class="lnt">1\n</span></code></pre></td><td><pre><code class="language-go" data-lang="go">x := 1</code></pre></td></tr></table></div>
<div class="code-block" data-lang="kotlin">fun a() {\n    b()\n}</div>
<pre data-language="css"><code><span>a {}</span><br><span>b {}</span></code><button>Copy</button></pre></main>`;
    await page.goto(app);
    await page.setInputFiles('#file', { name: 'code.html', mimeType: 'text/html', buffer: Buffer.from(html) });
    await choose(page, 'dev');
    const fence = (language, text) => '```' + language + '\n' + text + '\n```';
    expect(await markdown(page)).toBe(['Some text to find the article by.', fence('js', 'let a = 1;\n\nlet b;'), fence('go', 'x := 1'), fence('kotlin', 'fun a() {\n    b()\n}'), fence('css', 'a {}\nb {}')].join('\n\n') + '\n');
});
