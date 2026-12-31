# crosspostrophe

[![CI](https://github.com/vladleesi/crosspostrophe/actions/workflows/ci.yml/badge.svg)](https://github.com/vladleesi/crosspostrophe/actions/workflows/ci.yml)

Turn an HTML or Markdown article into a Medium story and a DEV post, in your browser.

Medium and DEV each lose something when you paste an article: tables, empty lines in code, captions, WebP images.
crosspostrophe rewrites those parts into what each editor keeps, gives you one copy button per site, and lists what
is left to do by hand.

## Use it

**Right away:** open [vladleesi.dev/crosspostrophe](https://vladleesi.dev/crosspostrophe/). Files and pasted text stay in
your browser, and links work for sites that allow reading.

**As a file of your own:** download `crosspostrophe-page.zip` from the
[latest release](https://github.com/vladleesi/crosspostrophe/releases/latest), unpack it and open `index.html`.

**With links to any site:** run the small server. It needs Node 20.12 or newer.

```bash
git clone https://github.com/vladleesi/crosspostrophe.git
cd crosspostrophe
npm ci
npm start
```

Open <http://localhost:8217>. Either way, give it an article as:

- a link to a web page or a Markdown file, also a file page on GitHub, GitLab or Codeberg
- an `.html` or `.md` file, together with its images if they are not online yet
- text pasted anywhere on the page

`http://localhost:8217/#https://example.com/article` opens an article at once.

## What it changes

| In your article | On Medium | On DEV |
| --- | --- | --- |
| Table | A list with one sentence per row | Markdown table |
| Code | One block that keeps its language | Fenced block, with Liquid marks made safe |
| JPEG, PNG, GIF | Imported by link | Shown by link |
| WebP | Marker and a button that copies it as PNG | Shown by link |
| SVG, AVIF, files that are not online | Marker and a button that copies it as PNG | Marker and a PNG to upload |
| Caption | Italic line under the image | Italic line under the image |
| Nested list | One level | Kept |
| Note or callout | Quote | Quote |
| YouTube, Vimeo, CodePen | Link, which Medium turns into an embed | Embed tag |
| Footnotes | Numbered notes at the end | Numbered notes at the end |
| Relative links | Completed from the published address | Completed from the published address |

Front matter in YAML or TOML fills in the title, subtitle, description, tags, cover and canonical link.

## Offline

Files are read in the tab and are never uploaded. After the first visit the page also opens without a network. You
can even skip the server: `npm run build` writes `dist/index.html`, one file that works when you double-click it.

## Host it

**With links to any site.** Run the server or its container behind your own HTTPS proxy:

```bash
docker build -t crosspostrophe .
docker run -p 8217:8217 crosspostrophe
```

Many sites do not let another page read them, so the server fetches those for the browser. It reads public web
addresses only, checks every redirect, limits size and time, and allows 60 links a minute per visitor address. Behind
a proxy all visitors share that address, so set a limit in the proxy as well. `--no-links` switches this part off.

**As static files.** Upload `dist/` to any host, also into a subfolder. Files, pasted text and links to sites that
allow reading, such as raw files on GitHub, still work. Copying images and offline use need HTTPS.

| Option | Meaning |
| --- | --- |
| `--port`, `PORT` | Port, 8217 by default |
| `--host`, `HOST` | Address to listen on, `127.0.0.1` by default |
| `--no-links` | Never fetch links for the browser |
| `--local-links` | Also read links to this computer, such as a local preview of your blog. Not for a public server |

## Limits

- Pages that draw their text with JavaScript cannot be read from a link.
- Video, audio and formulas are left out, and the page says so.
- Medium and DEV change their editors without notice. The paste behavior was last checked on 2026-12-30.

## Develop

```bash
npm test
npx playwright install && npm run test:browser
```

With only Chrome installed, run `BROWSER_CHANNEL=chrome npx playwright test --project=chromium` after a build.

[MIT](LICENSE)
