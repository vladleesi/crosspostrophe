# crosspostrophe

A static page that converts an article for Medium and DEV, and a small Node server that can host it. ES modules.

- `src/app/` is the page. `read-html.js` and `read-markdown.js` turn a source into blocks (`blocks.js`), and `medium.js`
  and `dev.js` write them. A new block type needs a writer in both. `scripts/build.mjs` packs it all into `dist/`.
- `src/server/` has no runtime dependencies. `read-link.mjs` fetches addresses that visitors type, so keep every check
  there and add a test for each new one.
- The page must work offline, as a file opened from disk, and in a subfolder of a static host.
- An article never leaves the browser. Do not add analytics, remote fonts or scripts.
- Nothing may assume one person's site. Recognize page templates by common markup and class names.
- What Medium and DEV accept was found by pasting. Do not change a rule in `medium.js`, `dev.js` or `image-entries.js`
  without trying it in the real editor.
- Before a change is ready: `npm test` and `npm run test:browser`. Every change of behavior comes with a test.
- Commit subjects follow Conventional Commits.
