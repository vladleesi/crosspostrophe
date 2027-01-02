<h1><img src="https://raw.githubusercontent.com/vladleesi/crosspostrophe/main/src/app/icon.svg" width="34" height="34" alt=""> crosspostrophe</h1>

**Edit an article once. Post it on Medium and DEV without fixing it by hand twice.**

[![Latest release](https://img.shields.io/github/v/release/vladleesi/crosspostrophe?style=flat-square&label=Release)](https://github.com/vladleesi/crosspostrophe/releases/latest)
[![Tests on main](https://img.shields.io/github/actions/workflow/status/vladleesi/crosspostrophe/ci.yml?branch=main&event=push&label=Tests&style=flat-square)](https://github.com/vladleesi/crosspostrophe/actions/workflows/ci.yml?query=branch%3Amain)
[![npm](https://img.shields.io/badge/npm-CB3837?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/crosspostrophe)
[![Node.js 20.12+](https://img.shields.io/badge/Node.js-20.12%2B-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white)](#on-your-computer)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![MCP](https://img.shields.io/badge/MCP-000000?style=flat-square&logo=modelcontextprotocol&logoColor=white)](#let-an-ai-assistant-do-it)
[![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)](#host-it)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

Paste a blog post into Medium and its tables fall apart, a code block splits at every empty line and captions vanish. DEV
wants Markdown and trips over `{{ braces }}` in your code. crosspostrophe is a Markdown editor that knows what each of them
keeps. Open an article or write one, and watch the result while you type. It rewrites the article to fit and lists the few
things that are left for you.

**[Open crosspostrophe.com](https://crosspostrophe.com)** · [Run it with npx](#use-it) · [Give it to your AI assistant](#let-an-ai-assistant-do-it)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/vladleesi/crosspostrophe/main/docs/page-dark.png">
  <img src="https://raw.githubusercontent.com/vladleesi/crosspostrophe/main/docs/page-light.png" alt="An article as Markdown on the left. On the right, the same article as Medium gets it: its table became a list, and an image waits with a Copy image button.">
</picture>

- **Any direction.** Markdown, HTML, a Medium story or a DEV post goes in. Any of the four comes out.
- **A live editor in the middle.** Change the Markdown on the left and watch the result on the right.
- **Nothing gets lost quietly.** What an editor can't take is named, with a button that helps where one can.
- **Yours alone.** Files and text stay in your browser. No account, no tracking, and it works offline.

## Use it

### In your browser

Open [crosspostrophe.com](https://crosspostrophe.com), drop a file or paste a link, press **Copy for Medium** or
**Copy for DEV**, and paste. In Medium, click into the title first, so the title and subtitle land in their places.

### On your computer

Many sites don't let another web page read them. Your own copy can read their links too. It needs Node 20.12 or newer.

```bash
npx crosspostrophe
```

Then open <http://localhost:8217>, or go straight to an article with `http://localhost:8217/#https://example.com/article`.

### Let an AI assistant do it

crosspostrophe is an MCP server too. Add it once:

```bash
# Claude Code
claude mcp add crosspostrophe -- npx -y crosspostrophe mcp

# Codex
codex mcp add crosspostrophe -- npx -y crosspostrophe mcp
```

Then ask for what you need:

> Use crosspostrophe to turn post.md into a DEV post, and tell me what is left to do by hand.

> Get post.md ready for Medium with crosspostrophe.

> Save https://example.com/article as Markdown in this folder with crosspostrophe.

<details>
<summary>Other assistants, and what the tool can do</summary>

Other assistants take the same command in their settings:

```json
{ "mcpServers": { "crosspostrophe": { "command": "npx", "args": ["-y", "crosspostrophe", "mcp"] } } }
```

There is one tool, `convert_article`. It takes a file, a link or text, and returns the article as Markdown, a DEV post,
HTML or HTML for Medium, with a list of what it rewrote and what is left to do by hand. It never publishes or writes files.
It reads only Markdown, HTML and text files, and links to public addresses. The options `--no-links` and `--local-links`
work here too. It needs Node 22.22.2, 24.15, 26 or newer.

</details>

Medium takes a story only as copied rich text. So for Medium your assistant gives you a link that opens the article on your
own computer. Press **Copy for Medium**, click into the title of a new story and paste. The link works while the assistant
is running.

## Guides

- [Markdown to Medium](https://crosspostrophe.com/markdown-to-medium/)
- [What Medium keeps when you paste](https://crosspostrophe.com/medium-formatting/)
- [Tables on Medium](https://crosspostrophe.com/medium-tables/)
- [Cross-post to DEV with a canonical link](https://crosspostrophe.com/crosspost-to-dev/)
- [Medium to Markdown](https://crosspostrophe.com/medium-to-markdown/)
- [HTML to Markdown](https://crosspostrophe.com/html-to-markdown/)

## What goes in

| Source | How |
| --- | --- |
| Markdown, HTML | A file, together with its images, or pasted text |
| Web page, file on GitHub, GitLab or Codeberg | Its link. Sites that don't let other pages read them need the server |
| DEV post | Its link. You get the Markdown its author wrote |
| Medium story | Copy the whole page in Medium and paste it here, or drop a file from the `posts` folder of your Medium export. With the server, a link works for an author's latest stories |

## What comes out

| In your article | On Medium | On DEV |
| --- | --- | --- |
| Table | A list with one line per row | Markdown table |
| Code | One block that keeps its language | Fenced block, with Liquid marks made safe |
| JPEG, PNG, GIF | Imported by link | Shown by link |
| WebP | Marker and a button that copies it as PNG | Shown by link |
| SVG, AVIF, files that are not online | Marker and a button that copies it as PNG | Marker and a PNG to upload |
| Caption | Italic line under the image | Italic line under the image |
| Nested list | One level | Kept |
| Note or callout | Quote | Quote |
| YouTube, Vimeo, CodePen, DEV's embed tag | Link, which Medium turns into an embed | Embed tag |
| Footnotes | Numbered notes at the end | Numbered notes at the end |
| Struck-through text | Ordinary text | Kept |

**Markdown** is saved as it stands in the editor. With images it comes as a zip: the `.md` file and a folder with them.
**HTML** has plain tags without classes or styles, as the article alone or as a whole page.

Front matter in YAML or TOML holds the title, subtitle, description, tags, cover and canonical link. The canonical link
also completes relative links and images.

## Private and offline

Files and text are read in the tab and never uploaded. The article you work on is saved in this browser only. After the
first visit the page opens without a network too.

A link is read by your browser itself where the site allows it. Your own copy reads the others for you.

## Host it

**With links to any site.** Run the server or its container behind your own HTTPS proxy:

```bash
docker build -t crosspostrophe .
docker run -p 8217:8217 crosspostrophe
```

Many sites do not let another page read them, so the server fetches those for the browser. It reads public web
addresses only, checks every redirect, limits size and time, and allows 60 links a minute per visitor address. Behind
a proxy all visitors share that address, so set a limit in the proxy as well. `--no-links` switches this part off.

**As static files.** Unpack `crosspostrophe-page.zip` from the
[latest release](https://github.com/vladleesi/crosspostrophe/releases/latest) on any host, also into a subfolder. Copying
images and offline use need HTTPS. The page also works as a file: open its `index.html` from your disk.

| Option | Meaning |
| --- | --- |
| `--port`, `PORT` | Port, 8217 by default |
| `--host`, `HOST` | Address to listen on, `127.0.0.1` by default |
| `--no-links` | Never fetch links for the browser |
| `--local-links` | Also read links to this computer, such as a local preview of your blog. Not for a public server |

## What you can rely on

From 1.0 on, only a new major version, such as 2.0, may change these in a way that breaks what you built on them:

- the commands `crosspostrophe` and `crosspostrophe mcp`, their options, `PORT` and `HOST`, and the default address
- links of the form `http://localhost:8217/#https://example.com/article`
- the name of the tool `convert_article` and its inputs

A new release may stop working with a Node version once Node itself no longer supports it. The changelog says so.

The converted article is not part of this promise. Medium and DEV change what they accept, and crosspostrophe follows. The
page's look and the wording of messages may change too.

## Limits

- Pages that draw their text with JavaScript cannot be read from a link.
- Video, audio and formulas are left out, and the page says so.
- Medium doesn't say which language a code block has, so add it after the opening fence.
- Images you add from files are not part of the saved draft. After a reload, choose them again.
- Medium and DEV change their editors without notice. The paste behavior was last checked on 2026-12-31.

## Develop

```bash
git clone https://github.com/vladleesi/crosspostrophe.git
cd crosspostrophe
npm ci
npm test
npx playwright install && npm run test:browser
```

`npm start` builds the page and runs it.

With only Chrome installed, run `BROWSER_CHANNEL=chrome npx playwright test --project=chromium` after a build.

[MIT](LICENSE)
