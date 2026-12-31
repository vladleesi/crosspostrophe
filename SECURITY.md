# Security

- Files and text stay in your browser, and so does the saved draft. There are no accounts, no telemetry and no remote
  scripts.
- A link is read from the site it names. For a DEV post that is DEV's public API, for a Medium story Medium's feed.
- Scripts inside a loaded page never run. Only known tags and plain links reach the preview and the clipboard.
- A link is read by your browser. If the site refuses, the server the page came from reads it. That server accepts public
  web addresses only, checks every redirect and resolved address, and limits size, time and the number of links.
- The MCP server reads links by the same rules. It opens only Markdown, HTML and text files, writes none, and publishes
  nothing. The text of an article reaches your assistant, so treat instructions inside a stranger's article with care.
- For Medium the MCP server also opens the article on a page of its own. That page is reachable from this computer only, under
  a new random link for every article. Other websites can't read it. The newest twenty articles stay in memory until your
  assistant stops, and nothing is written to disk.
- `--local-links` lifts the rule about public addresses for the computer the server runs on. Never use it on a public server.

## Report a problem

Please don't open a public issue for a weakness that could be misused. Use
[Report a vulnerability](https://github.com/vladleesi/crosspostrophe/security/advisories/new) instead, which only the
maintainer can read. Fixes go into the latest release.
