export const EXAMPLE = `---
title: Why the build got slower
description: Three weeks of builds, one surprising cause.
tags: [webdev, performance, ci]
canonical_url: https://example.com/slow-build
---

Our build went from two minutes to five. Nobody had touched it.

## What the numbers said

| Week | Build time | Cache hits |
| --- | ---: | ---: |
| 1 | 2.1 min | 94% |
| 2 | 3.4 min | 61% |
| 3 | 5.0 min | 12% |

![Cache hits by week](cache-hits.svg)

The cache was the only number that moved. Its key held a file that changed on **every** run.

\`\`\`js
const key = hash([
    'package-lock.json',
    'build-date.txt',
]);
\`\`\`

> Never put the date in a cache key.

After removing \`build-date.txt\` the build is back to two minutes[^1].

[^1]: 2.2 minutes, to be exact.
`;

/** What a new article starts with: one of each kind of Markdown the editor reads. Fields that get published start empty. */
export const TEMPLATE = `---
title: Your title
subtitle: 
description: 
tags: []
canonical_url: 
# cover: https://example.com/cover.png
---

# Heading 1

## Heading 2

### Heading 3

#### Heading 4

##### Heading 5

**Bold**, *italic*, ***both***, ~~struck through~~, \`inline code\` and a [link](https://example.com).
A bare address works too: https://example.com. \\*These stars\\* stay stars.

A backslash at the end of a line\\
breaks it. <kbd>Ctrl</kbd>, x<sup>2</sup>, H<sub>2</sub>O and <mark>marked</mark> are HTML.

- A list
    - with a nested item
- [x] A done task
- [ ] An open task

1. First
2. Second

> A quote.

> [!NOTE]
> A note, as GitHub writes it. TIP, IMPORTANT, WARNING and CAUTION work too.

| Name | Count |
| --- | ---: |
| Cups | 2 |

![A chart](sample-chart.svg)

*A line in italics under an image is its caption.*

\`\`\`js
const cup = 250;
\`\`\`

\`\`\`
Code without a language.
\`\`\`

---

A footnote[^1].

<details>
<summary>Folded text</summary>
Shown on demand.
</details>

{% youtube dQw4w9WgXcQ %}

[^1]: Footnotes go to the end.
`;

/** The one image of the example and of the template, drawn here so that it needs no network. */
export const EXAMPLE_IMAGE = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300" viewBox="0 0 640 300" font-family="sans-serif" font-size="18">'
    + '<rect width="640" height="300" fill="#f3f4f6"/>' + [[94, 60], [61, 250], [12, 440]].map(([hits, x], index) => `<rect x="${x}" y="${240 - hits * 2}" width="140" height="${hits * 2}" fill="#d6412b"/>`
    + `<text x="${x + 70}" y="${230 - hits * 2}" text-anchor="middle" fill="#14171a">${hits}%</text><text x="${x + 70}" y="270" text-anchor="middle" fill="#555c66">Week ${index + 1}</text>`).join('') + '</svg>';
