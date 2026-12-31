---
title: Markdown to Medium: paste a post with its formatting
name: Markdown to Medium
description: Medium has no Markdown mode. Turn a Markdown file into rich text in your browser, then paste it into a Medium story with headings, code and images.
checked: 2026-12-31
---

Medium's editor takes rich text. Paste Markdown into it and the asterisks and backticks stay in your story as they are. So
the file has to become rich text first, in a form that Medium keeps.

![A Markdown file opens beside its Medium version. A sentence typed on the left appears on the right, and Copy for Medium copies the story.](clip "Open the file, change what you like, copy the story.")

## Paste a Markdown file into Medium

1. Open [crosspostrophe](/) and drop your `.md` file, together with its images. Pasted text and a link to a file on GitHub,
   GitLab or Codeberg work too.
2. Look at the right side. It shows the story as Medium gets it, and you can still edit the Markdown on the left.
3. Press **Copy for Medium**.
4. Start a new story in Medium, click into the title and paste.
5. Go through the short list at the bottom right of crosspostrophe. It names what is left for you, such as an image Medium
   can't load.

Click into the title before you paste. With the cursor in the text below it, Medium leaves the title empty and your title
becomes a heading in the story.

## What changes on the way

| In Markdown | In the Medium story |
| --- | --- |
| Heading | One of Medium's two heading sizes |
| Table | List with one line per row |
| Code block | One block that keeps its language and its empty lines |
| Nested list | List with one level |
| Footnotes | Numbered notes at the end |
| Struck-through text | Ordinary text |
| YouTube, Vimeo or CodePen | Link. Press Enter after it in Medium to turn it into an embed |

The full list with test results is in [what Medium keeps when you paste](/medium-formatting/).

## Images

Medium fetches JPEG, PNG and GIF images by their address, so those arrive with the text. WebP, SVG and AVIF images and files
that are not online yet become a marker. A button beside the marker copies the image as PNG. Paste it over the marker.

![A marker with the image's name and the button Copy image](marker "The marker in the converter")

## The canonical link

If the post is already on your own site, tell search engines which copy is the original. Write the address as
`canonical_url` in the front matter, and crosspostrophe gives it to you to copy. In Medium it goes into the story settings,
under Advanced settings.

## Is my text uploaded?

No. The file is read in your browser tab and stays there. crosspostrophe is free, needs no account and works offline after
the first visit.
