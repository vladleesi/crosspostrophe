---
title: Tables on Medium: three ways that work
name: Tables on Medium
description: Medium's editor has no tables. Turn a table into a readable list, use an image, or embed one. When each fits, with an example you can copy.
checked: 2026-12-31
---

Medium's editor has no table. A table you paste from a web page or from Markdown loses its columns. These are the ways around
it.

## 1. Turn the table into a list

This suits small tables that people read row by row. The first cell leads the line, and the others follow with their column
names.

| Town | Altitude | Water boils at |
| --- | --- | --- |
| Lima | 154 m | 99.5 °C |
| La Paz | 3,640 m | 88 °C |

As a list on Medium:

- **Lima.** Altitude: 154 m. Water boils at: 99.5 °C.
- **La Paz.** Altitude: 3,640 m. Water boils at: 88 °C.

A list is real text. Readers can select it, screen readers read it well and it fits a phone. [crosspostrophe](/) rewrites
every table in your article this way when you press **Copy for Medium**.

## 2. Use an image

A picture keeps the look of a wide table. Its text can't be selected or found by a search, and on a phone it gets small. Write
the main result into the alternative text and into the paragraph beside it.

## 3. Embed it

Medium turns the links of some services into an embed. Paste the link on its own line and press Enter. A GitHub gist is a
common choice for a table. The table then lives on another site, and it is missing wherever embeds don't load.

## Which one to choose

| Your table | Best way |
| --- | --- |
| Up to about ten rows and four columns | List |
| Many columns, or colors that matter | Image |
| Long data people want to copy | Embed or a link to the file |

DEV has real tables. If you post there too, keep the Markdown table for DEV and use the list only on Medium. That is what
[crosspostrophe](/) does from one source. More about the editor is in
[what Medium keeps when you paste](/medium-formatting/).
