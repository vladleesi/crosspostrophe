import assert from 'node:assert/strict';
import { test } from 'node:test';
import { field, splitFrontMatter } from '../src/app/front-matter.js';

test('reads plain, quoted, listed, nested and block values', () => {
    const { data, text } = splitFrontMatter(`---\r
title: "A: \\"quoted\\" title" # comment
short: it's fine # comment
single: 'it''s'
tags: [one, "two, three", four]
cover:
  image: ./a.png
  alt: A cover
keywords:
  - x
  - "y z"
summary: >
  Folded
  text
url: https://example.com/#part
---
# Body
`);
    assert.deepEqual(data, {
        title: 'A: "quoted" title', short: "it's fine", single: "it's", tags: ['one', 'two, three', 'four'], 'cover.image': './a.png', 'cover.alt': 'A cover',
        keywords: ['x', 'y z'], summary: 'Folded text', url: 'https://example.com/#part',
    });
    assert.equal(text, '# Body\n');
});

test('reads TOML with sections', () => {
    const { data, text } = splitFrontMatter('+++\ntitle = "Hi"\ntags = ["a", "b"]\n[params]\ncover = "c.jpg"\n+++\nText');
    assert.deepEqual(data, { title: 'Hi', tags: ['a', 'b'], 'params.cover': 'c.jpg' });
    assert.equal(text, 'Text');
});

test('a text that begins with a rule has no front matter', () => {
    const source = '---\n\nA paragraph.\n\n---\n\nAnother.';
    assert.deepEqual(splitFrontMatter(source), { data: {}, text: source });
});

test('field takes the first name that holds text', () => {
    assert.equal(field({ a: '', b: ['first', 'second'], c: 'third' }, 'missing', 'a', 'b', 'c'), 'first');
    assert.equal(field({}, 'a'), '');
});

test('reads block text line by line, and survives a value that is not quite right', () => {
    const { data, text } = splitFrontMatter(`---
title: "bad \\q escape"
summary: |
  First line
  second line

  after a gap
tags: []
not a pair
empty:
last: 1
---
`);
    assert.deepEqual(data, { title: 'bad \\q escape', summary: 'First line\nsecond line\n\nafter a gap', tags: [], last: '1' });
    assert.equal(text, '');
});
