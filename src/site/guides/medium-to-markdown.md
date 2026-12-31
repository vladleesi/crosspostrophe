---
title: Medium to Markdown: get your story out as a file
name: Medium to Markdown
description: Turn a Medium story into a clean Markdown file with its images and front matter. Works with copied text, your Medium export or a link. Free and private.
checked: 2026-12-31
---

Medium has no button that saves a story as Markdown. You can still take your text with you. There are three ways in, and all
end in the same file.

## Copy and paste one story

1. Open the story on Medium and select the whole page (Ctrl+A, or ⌘A on a Mac). Copy it.
2. Open [crosspostrophe](/) and paste.
3. Choose **Markdown** and download it. With images you get a zip with the `.md` file and a folder for them.

The menus and buttons around the story are left out.

## Use your Medium export

You can ask Medium for a download of your account in its settings. The archive holds your stories as HTML files in a folder
named `posts`. Drop one of them into crosspostrophe. This is the best way for old stories and drafts.

## Open a link

Medium refuses other websites that want to read its pages. A copy of crosspostrophe on your own computer can read an author's
latest stories through Medium's public feed:

```bash
npx crosspostrophe
```

Then open `http://localhost:8217` and enter the link of the story.

## What the file looks like

![A Medium story as Markdown, with its title, subtitle and canonical link in the front matter](story-markdown "A story from a Medium export")

The title, subtitle, tags and canonical link become front matter, which Hugo, Jekyll, Astro and similar tools read. Headings,
lists, quotes, links, images and code become ordinary Markdown.

Medium doesn't always say which language a code block has. crosspostrophe points at those blocks, and you add the language
after the opening fence.

If your own site becomes the home of the story, change the canonical link in the front matter to the new address.

From there the way to another site is short. See [cross-post to DEV](/crosspost-to-dev/).
