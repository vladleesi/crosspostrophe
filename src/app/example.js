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

The cache was the only number that moved. Its key held a file that changed on **every** run.

\`\`\`js
const key = hash([
    'package-lock.json',
    'build-date.txt',
]);
\`\`\`

> Never put the date in a cache key.

After removing \`build-date.txt\` the build is back to two minutes[^1].

- Check cache hits before adding machines
- Print the key in the log
    - and the files behind it

[^1]: 2.2 minutes, to be exact.
`;
