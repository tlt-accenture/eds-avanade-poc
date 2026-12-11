# tag-list

The shared tag page: lists the published pages with a tag. Part of the tag feature; the Tags block's
labels link here. Design: `docs/specs/010-tag-blocks/spec.md`.

## Authoring

Make one page, `/tags`, holding only this one-cell table (the block adds its own heading):

| Tag list |
|---|
| *(empty)* |

Add a Metadata **Title** of "Tags", so a tag's page reads "News | Tags" in the browser tab. Then
preview and publish it.

## What visitors see

- **`/tags?tag={id}`:** the tag's name, its description and "N pages", then the published pages
  with that tag or a tag under it, newest first, ten at a time with **Show more**. Each shows its
  title (linked), description and date.
- **`/tags`:** "All tags", every tag with published pages, grouped, with counts.
- **A tag that's gone:** "Tag not found", with a link to all tags.

## What it needs

- The site's **query index** (`/query-index.json`) with each page's `title`, `description` and
  `lastModified`: a **pages** index in `helix-query.yaml`. A page is listed only once it's published.
- The **tags sheet** (`/tagging/metadata-tags.json`) and the **taxonomy** (`/tagging/taxonomy.json`),
  both published.

Styles are deliberately plain: the site's fonts and link colour carry over.
