# crosspostrophe

A static page that moves an article between Markdown, HTML, Medium and DEV, and a small Node server that can host it. ES modules.

- `src/app/` is the page. Every source becomes one Markdown text, which the editor holds: `read-html.js`, `read-medium.js`
  and `read-link.js` read it, `write-markdown.js` writes it. `article.js` turns that text into blocks (`blocks.js`), and
  `medium.js`, `write-markdown.js` and `html.js` write the blocks for each destination. A new block type needs a writer in
  all three. `main.js` ties the page together, and `scripts/build.mjs` packs it all into `dist/`.
- `src/mcp/` gives the same converter to AI assistants. jsdom stands in for the browser's document, and `scripts/build.mjs`
  packs everything into `dist-mcp/`, so the package installs nothing. Standard output belongs to the protocol there.
- `readFileText`, `readLink` and `listTodos` serve both the page and the MCP server, so they may not touch the page itself.
- An article must survive the way through the editor. Text that looks like Markdown is escaped in `write-markdown.js`.
- `src/server/` has no runtime dependencies. `read-link.mjs` fetches addresses that visitors type, so keep every check
  there and add a test for each new one.
- The page must work offline, as a file opened from disk, and in a subfolder of a static host.
- An article never leaves the browser. Do not add analytics, remote fonts or scripts.
- The editor is a text field over its colored copy. Both must break lines alike, so change their font, width and wrapping
  together.
- Medium refuses other programs on its story pages. Use its feed, its export and pasted text, and never work around that.
- Nothing may assume one person's site. Recognize page templates by common markup and class names.
- What Medium and DEV accept was found by pasting. Do not change a rule in `medium.js`, `write-markdown.js` or `image-entries.js`
  without trying it in the real editor.
- Before a change is ready: `npm test` and `npm run test:browser`. Every change of behavior comes with a test.
- A push to `main` with a new version in `package.json` publishes it to npm and GitHub once CI is green. Its notes come from
  `CHANGELOG.md`.
- Commit subjects follow Conventional Commits.
