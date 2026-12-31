---
title: What Medium keeps when you paste: formatting tested
name: What Medium keeps
description: Which formatting survives a paste into Medium's editor. Headings, tables, code blocks, nested lists, captions and image formats, tested in the real editor.
checked: 2026-12-31
---

Medium doesn't tell you what it drops from a paste. We pasted articles into private drafts and looked at what was left.

| Pasted as rich text | What Medium does with it |
| --- | --- |
| Bold, italic, links, line breaks | Keeps them |
| Inline code | Keeps it in paragraphs, drops it in headings |
| Headings | Has two sizes besides the title and subtitle |
| Struck-through text | Drops the line, keeps the words |
| Bulleted and numbered lists | Keeps them, with one level |
| Tables | Has none |
| Code block | Keeps it, but an ordinary block can fall apart at its empty lines |
| Code language | Keeps it if the paste names it in Medium's own way. Otherwise it guesses |
| Quote | Keeps it, one quote per paragraph |
| Image caption | Drops it |
| JPEG, PNG and GIF by address | Imports them |
| WebP by address | Fails |
| YouTube link | Stays a link until you press Enter after it |
| Horizontal line | Keeps it as Medium's three dots |

## Code blocks

Medium guesses a language when the paste doesn't name one. In our test a block of plain English was colored as VB.NET. A
pasted block can say "no language", and then Medium leaves it alone. crosspostrophe writes the language after your opening
fence, or "none", into every block it copies.

![Two code blocks in Markdown, one with a language and one without](code-markdown "Markdown")
![The same two blocks as Medium gets them, each in one piece](code-medium "For Medium")

## Tables

There is no table in Medium's editor. [Tables on Medium](/medium-tables/) shows what you can do instead.

## Title and subtitle

Where the cursor stands decides what happens. In the title line, a pasted title and subtitle land in their own places. In
the text, the title becomes an ordinary heading and the story has no title.

## Skip the repairs

[crosspostrophe](/) knows these rules. Give it Markdown, a web page or a DEV post, press **Copy for Medium** and paste. It
rewrites what Medium can't show and lists the rest. How that works step by step is in
[Markdown to Medium](/markdown-to-medium/).

Medium changes its editor without notice, so the date above says when we last looked.
