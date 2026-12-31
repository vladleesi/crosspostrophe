---
title: Prepare Medium and DEV posts from Claude Code or Codex
name: AI assistants
description: An MCP server that lets Claude Code, Codex and other assistants convert articles between Markdown, HTML, Medium and DEV on your own computer. It never publishes.
checked: 2026-12-31
---

crosspostrophe is also an MCP server. Your assistant can convert an article with the same rules as the web page, tell you
what it rewrote and list what is left for you.

## Add it

It needs Node 22.22.2, 24.15, 26 or newer. For Claude Code:

```bash
claude mcp add crosspostrophe -- npx -y crosspostrophe mcp
```

For Codex:

```bash
codex mcp add crosspostrophe -- npx -y crosspostrophe mcp
```

Other assistants take the same command in their settings:

```json
{ "mcpServers": { "crosspostrophe": { "command": "npx", "args": ["-y", "crosspostrophe", "mcp"] } } }
```

## Ask for what you need

- "Use crosspostrophe to get post.md ready for Medium."
- "Turn https://example.com/article into a DEV post with crosspostrophe."
- "Save this page as Markdown in my posts folder with crosspostrophe."

Say its name. Without it, some assistants rewrite the article themselves.

## Medium needs one click from you

Medium takes a story only as copied rich text, which an assistant can't put there. So you get a link that opens the article on
your own computer. Press **Copy for Medium**, click into the title of a new story and paste. The link works while your
assistant is running.

## What it can and can't do

- It has one tool, `convert_article`, which takes a file, a link or text.
- It never publishes anything and never writes a file. Your assistant does that if you ask it to.
- It opens only Markdown, HTML and text files, and links to public addresses.
- The article itself reaches your assistant, so its provider's privacy rules apply. The [web page](/) keeps your text in the
  browser.

The code is open under the MIT License on [GitHub](https://github.com/vladleesi/crosspostrophe).
