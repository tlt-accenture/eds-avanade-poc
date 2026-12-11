# related

Cards for other published pages that share this page's tags. Part of the tag feature; its
**See all** link goes to the shared tag page (`blocks/tag-list/`). Design:
`docs/specs/010-tag-blocks/spec.md`.

## Authoring

Add a **Related** block. With no rows it shows 3 cards, picked from the page's own tags:

| Related |
|---|
| *(empty)* |

Every row is optional, and each needs two columns: the row's name on the left, its value on the
right.

| Related | |
|---|---|
| Title | More on retail |
| Count | 4 |
| Tag | Retail & Consumer |
| Pages | /insights/story-11<br>/insights/story-4 |

- **Title:** the heading, "Related" by default.
- **Count:** how many cards, 3 by default.
- **Tag:** pick only from this tag, and point See all to it. Its name as in the tag picker, in any
  capitals, or its path (`Industry / Retail & Consumer`) when two tags share a name.
- **Pages:** links, one per line in the one cell, shown first in that order. The rest fill up
  automatically to the Count.

## What visitors see

- Cards with the page's image, title (the whole card is the link) and description: most tags in
  common first, then the newest. Never the page itself.
- **See all: {tag}**, to the tag the cards share most, or the Tag row's tag.
- **Nothing related:** no block at all.
- **A chosen page that's unpublished or deleted:** skipped, and its slot filled.
- **A Tag row that matches no tag** (a typo, or the tag was renamed): the page's own tags are used
  instead. On the preview site only, authors see a note above the heading saying so.

## Card image

A page without its own image gets the site's card image: the first image on the page
`/tagging/card-image`. Create that page in EW with one image, then preview and publish it. Change
the image there to rebrand every card at once. Until it exists, or if an image won't load, cards
show a grey placeholder the same size, so titles stay in line.

## What it needs

- The site's **query index** (`/query-index.json`) with each page's `title`, `description`, `image`
  and `lastModified`: a **pages** index in `helix-query.yaml`. A page shows only once it's
  published.
- The **tags sheet** (`/tagging/metadata-tags.json`) and the **taxonomy** (`/tagging/taxonomy.json`),
  both published.

Styles are deliberately plain: the site's fonts and link colour carry over.
