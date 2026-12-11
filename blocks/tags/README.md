# tags

Shows the page's own tags to visitors, as links to the shared tag page. Part of the tag feature:
authors pick tags with the Tags plugin, and Edge Delivery writes them into the page's head. Design:
`docs/specs/010-tag-blocks/spec.md`.

## Authoring

A one-cell table:

| Tags |
|---|
| *(empty, or a label such as "Filed under")* |

- **Tags:** grouped by the taxonomy's first level, a small heading per group (Industry,
  Service…) and its tags separated by •. A label typed in the cell shows as a heading above them.
- **Tags (inline):** one line, "Tags: Healthcare, Data & AI". A label typed in the cell replaces
  "Tags".

Place it anywhere: at the end of a post, or in a sidebar. A page without tags shows nothing, so the
block can go in a template or fragment used by every post.

## How it works

- Reads `<meta property="article:tag">` from the page's head (written from the tags sheet).
- Looks up names and groups in `/tagging/taxonomy.json`, with `tools/tags/shared/page-tags.js`.
- Each tag links to `/tags?tag={id}`, the shared tag page, which lists every published page with that
  tag (the Tag list block, `blocks/tag-list/`).
- Headings, and tags no longer in the taxonomy, aren't shown.

Styles are deliberately plain: links in the site's link colour and fonts, so a site restyles it in
its own way.
