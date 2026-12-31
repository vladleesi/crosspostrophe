---
title: Cross-post a blog article to DEV with a canonical link
name: Cross-post to DEV
description: Turn a web page, HTML or Markdown file into a DEV post with front matter, tags, canonical link and safe code blocks, then paste it as an unpublished draft.
checked: 2026-12-31
---

DEV (dev.to) takes Markdown, but not every Markdown file works there as it is. Braces in code can break the post, linked SVG
images stay broken, and without a canonical link search engines may take DEV's copy for the original.

## From your blog to a DEV draft

1. Open [crosspostrophe](/) and paste the link of your article. A Markdown or HTML file works too.
2. Choose **DEV** and press **Copy for DEV**.
3. Create a new post on DEV and paste everything into the text.
4. Save the draft and look at the preview.
5. To publish, change `published: false` to `true` at the top.

![A DEV post with its front matter, text and table, ready to copy](post-dev "The post as DEV gets it")

## The front matter

DEV reads the lines between the two `---` marks. In our test that worked in both of its editors.

```yaml
---
title: "Tea at altitude"
published: false
description: "Why water boils early in the mountains."
tags: physics, food
canonical_url: https://example.com/tea
cover_image: https://example.com/tea.png
---
```

DEV allows up to four tags. crosspostrophe takes the title, description, tags, cover and canonical link from your page or
file.

## Set the canonical link

`canonical_url` names the original. DEV then shows "Originally published at" with your site, and search engines know which
copy to prefer. If you publish on your own site first, always set it.

## What usually goes wrong

- **Braces in code.** DEV reads `{{ name }}` and `{% tag %}` as its own commands. crosspostrophe puts such code between raw
  marks, so it stays code.
- **Line breaks.** DEV breaks the line at every line end. Two spaces before it, as other Markdown wants them, add an empty
  line.
- **Images.** DEV shows JPEG, PNG, GIF and WebP by link. An SVG or a file on your computer needs an upload.
- **Relative links.** `/about` leads nowhere on DEV. With a canonical link, crosspostrophe completes them.

Tables, nested lists and code with its language work on DEV without changes. For the same article on Medium see
[Markdown to Medium](/markdown-to-medium/).
