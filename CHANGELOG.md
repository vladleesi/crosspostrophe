# Changelog

Versions follow [Semantic Versioning](https://semver.org).

## 0.4.4

- `#`, `##` and `###` are headings of the first, second and third level. Before, `#` came out as `##`. On Medium, which has two
  sizes, `#` gets the larger one where you use it.
- A new article starts with a short template: one of each kind of Markdown the editor reads.
- The preview is wider: as wide as Medium's editor for Medium, and wider still for Markdown.
- Markdown saved without its front matter keeps the title, also when the text begins with another `#` heading.

## 0.4.3

- The start page, the README and the descriptions say that you can edit an article here, not only convert it.

## 0.4.2

- `crosspostrophe --version` shows the version.
- The README says what you can rely on from 1.0 on.

## 0.4.1

- The pages follow the text size set in your browser.
- A theme you choose in one tab shows in your other open tabs too.
- The guide about Markdown and Medium loads one clip in place of two, and none if you asked your system for less motion.
- Without JavaScript the guides follow your system's dark theme.

## 0.4.0

- A click into the text of an article puts the cursor there. Before, only a click below the text did.
- Ask your AI assistant to get an article ready for Medium, and it gives you a link that opens the article on your computer.
  Press "Copy for Medium", paste, done.
- Assistants also tell you what was rewritten, such as a table that became a list.
- The page says to click into Medium's title before you paste. Pasted below it, a story had no title.
- Medium no longer guesses a language for a code block that has none and colors plain text as code.
- A line break no longer becomes an empty line on DEV.
- The theme and GitHub buttons are at the top of every page.
- The to-do list names struck-through text, which Medium turns into ordinary text.
- Long articles open about four times faster in Safari, and typing in them is quicker.
- [Guides](https://crosspostrophe.com/markdown-to-medium/) on crosspostrophe.com, such as what Medium keeps when you paste
  and how to show a table there. They have screenshots, and a short clip shows the way to Medium.

## 0.3.1

- crosspostrophe has its own address, [crosspostrophe.com](https://crosspostrophe.com).
- Copying right after typing takes the last words too. They were missing before.
- A click counts even when the page finds a missing image at that very moment. Safari lost clicks on every button then,
  other browsers lost those on "Copy image".
- Leaving the page right after opening it no longer keeps Safari from storing it for offline use.
- On a phone every button is large enough for a fingertip, and the theme and GitHub buttons are back at the right edge.
- The formatting bar is one stop for the Tab key. The arrow keys move inside it.
- A video, an image inside a table or merged cells that could not be kept are named in the to-do list again.
- An empty `HOST` or `PORT` variable means the default. An empty `HOST` opened the page to the whole network before.

## 0.3.0

- `npx crosspostrophe` starts the page on your computer, with nothing to download or install first.
- An MCP server. AI assistants such as Claude Code and Codex can convert an article from a file, a link or text, and tell
  you what is left to do by hand. Add it with `npx -y crosspostrophe mcp`.

## 0.2.0

- An editor. Every article opens as Markdown on the left, and the right side shows the result while you type.
- Two new ways out. Save an article as Markdown, in a zip with its images, or as clean HTML.
- Medium stories come in: paste the copied page, drop a file from your Medium export, or open a link with your own copy
  of the server.
- DEV posts come in by link, with the Markdown their authors wrote.
- What is left to do by hand is one list at the bottom right, and an image can be copied right at its marker.
- Your draft stays in this browser, and nothing replaces unsaved changes without asking.
- A new design for desktop and phone, with a light and a dark theme to choose from.
- A table row that starts with a bare number names its column on Medium, such as "Week 1".

## 0.1.0

The first version.

- Turns a web page or a Markdown file into a Medium story and a DEV post, with one copy button for each.
- Reads an article from a link, a file, or text you paste. Links to files on GitHub, GitLab and Codeberg work too.
- Rewrites what the editors lose on paste: tables, code with empty lines, captions, footnotes, callouts, nested lists and
  relative links.
- Lists the images a site can't take by link, and copies or saves them as PNG.
- Keeps files in your browser and works offline after the first visit. The page also opens as a plain file.
- Comes with a small server and a Dockerfile for hosting it yourself.
