# crosspostrophe

[![CI](https://github.com/vladleesi/crosspostrophe/actions/workflows/ci.yml/badge.svg)](https://github.com/vladleesi/crosspostrophe/actions/workflows/ci.yml)

Move an article between Markdown, HTML, Medium and DEV, in your browser.

Open an article once. It becomes Markdown you can edit on the left, and the right side shows what Medium, DEV, a Markdown
file or an HTML page gets. Tables, code, captions and images are rewritten into what each place keeps, and a short list
names what is left to do by hand.

## Use it

**Right away:** open [vladleesi.dev/crosspostrophe](https://vladleesi.dev/crosspostrophe/).

**As a file of your own:** download `crosspostrophe-page.zip` from the
[latest release](https://github.com/vladleesi/crosspostrophe/releases/latest), unpack it and open `index.html`.

**With links to any site:** run the small server. It needs Node 20.12 or newer.

```bash
git clone https://github.com/vladleesi/crosspostrophe.git
cd crosspostrophe
npm ci
npm start
```

Open <http://localhost:8217>. `http://localhost:8217/#https://example.com/article` opens an article at once.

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

**Markdown** is saved as it stands in the editor. With images it comes as a zip: the `.md` file and a folder with them.
**HTML** has plain tags without classes or styles, as the article alone or as a whole page.

Front matter in YAML or TOML holds the title, subtitle, description, tags, cover and canonical link. The canonical link
also completes relative links and images.

## Private and offline

Files and text are read in the tab and never uploaded. The article you work on is saved in this browser only. After the
first visit the page opens without a network too.

## Host it

**With links to any site.** Run the server or its container behind your own HTTPS proxy:

```bash
docker build -t crosspostrophe .
docker run -p 8217:8217 crosspostrophe
```

Many sites do not let another page read them, so the server fetches those for the browser. It reads public web
addresses only, checks every redirect, limits size and time, and allows 60 links a minute per visitor address. Behind
a proxy all visitors share that address, so set a limit in the proxy as well. `--no-links` switches this part off.

**As static files.** Upload `dist/` to any host, also into a subfolder. Copying images and offline use need HTTPS.

| Option | Meaning |
| --- | --- |
| `--port`, `PORT` | Port, 8217 by default |
| `--host`, `HOST` | Address to listen on, `127.0.0.1` by default |
| `--no-links` | Never fetch links for the browser |
| `--local-links` | Also read links to this computer, such as a local preview of your blog. Not for a public server |

## Limits

- Pages that draw their text with JavaScript cannot be read from a link.
- Video, audio and formulas are left out, and the page says so.
- Medium doesn't say which language a code block has, so add it after the opening fence.
- Images you add from files are not part of the saved draft. After a reload, choose them again.
- Medium and DEV change their editors without notice. The paste behavior was last checked on 2026-12-30.

## Develop

```bash
npm test
npx playwright install && npm run test:browser
```

With only Chrome installed, run `BROWSER_CHANNEL=chrome npx playwright test --project=chromium` after a build.

[MIT](LICENSE)
