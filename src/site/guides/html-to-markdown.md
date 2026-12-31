---
title: HTML to Markdown for articles, without the page around
name: HTML to Markdown
description: Convert an HTML page or file to Markdown. Only the article is kept, without menus, ads or comments, and code, tables, images and captions stay in place.
checked: 2026-12-31
---

Most converters turn the whole page into Markdown, with its menu, its share buttons and its footer. crosspostrophe looks for
the article and leaves the rest out.

## Convert a page

1. Open [crosspostrophe](/). Paste the link of the page, drop an HTML file or paste HTML source.
2. The article opens as Markdown on the left, and you can edit it there.
3. Choose **Markdown**, then copy or download it. With images you get a zip with a folder for them.

Some sites don't let another web page read them. Save the page as a file and drop that, or run your own copy with
`npx crosspostrophe`, which can read those links too. Pages that draw their text with JavaScript can't be read from a link.

## What you get

- Front matter with the title, description, tags, cover and canonical link the page names.
- Fenced code blocks with their language, also when a highlighter had split them into hundreds of elements.
- Tables with their alignment, nested lists, footnotes and quotes.
- Images with their real address instead of a loading placeholder, and their captions.

Text that only looks like Markdown, such as `5 * 3 * 2`, is escaped so that it stays text.

Video, audio, formulas and images inside tables are left out, and the list at the bottom right says so.

## And back

The same page turns Markdown into plain HTML without classes or styles, as the article alone or as a whole page. It also
writes a [Medium story](/markdown-to-medium/) or a [DEV post](/crosspost-to-dev/) from it.
