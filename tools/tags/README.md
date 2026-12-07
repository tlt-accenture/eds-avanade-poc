# Tags plugin

An Experience Workspace (EW) library plugin for tagging pages, modeled on AEM's tag picker: browse
the taxonomy in columns or search it, tick tags, and save. Design: `docs/specs/008-tag-plugin/spec.md`.

This folder is self-contained so it can be copied into any Edge Delivery repo: it imports nothing
from the site's code, uses no build step and no site styles, and loads only EW's SDK from da.live.

## How it works

- **Taxonomy:** `/taxonomy.json`, in the columns Adobe's Tags app writes (Namespace / Category /
  Tag / Description) plus an optional **ID** column. Adobe's app can keep editing it.
- **IDs, not names:** pages store each tag's ID, e.g. `avanade:industry/healthcare`. A row's ID
  comes from its ID cell, or is built from the names when the cell is empty. Fill the ID in before
  renaming or moving a tag, so pages keep matching it.
- **Where tags are saved:** a bulk metadata sheet, `/metadata-tags.json`, with one row per page
  (`URL`, `Tags`). Edge Delivery writes those tags into each page's head as `article:tag`, the same
  as a `Tags` row in a page's Metadata table would, and the query index can collect them. The head
  shows the IDs, not the names (`avanade:industry/healthcare`), which suits features that match tags,
  such as related content. Showing names to search engines instead is an open decision.
- **Save** re-reads the sheet and changes only the open page's row, so other pages' tags survive.
- **Publish tags** previews and publishes the sheet. It publishes every page's saved tag changes,
  not only this page's.
- **Warnings:** a page that still has its own `Tags` row (it wins over the sheet), and tags that are
  no longer in the taxonomy.

## Install in a site

1. Copy `tools/tags/` into the repo and push it.
2. In the site's EW config (`https://da.live/config#/{org}/{site}/`), add a **library** row:

   | title | path | experience |
   |---|---|---|
   | Tags | `https://main--{site}--{org}.aem.page/tools/tags/plugin/tags.html` | dialog |

   Then open the editor in a fresh tab, or a private window. The editor keeps the library list in
   memory while a tab is open, so clearing cached files or refreshing may not show the new entry.

3. Create the taxonomy: `/taxonomy.json` (with Adobe's Tags app, or as a sheet by hand).
4. Ask a site admin to add the tags sheet to the site's bulk metadata, keeping `/metadata.json`
   first ([Additional metadata](https://www.aem.live/docs/bulk-metadata)):

   ```
   POST https://admin.hlx.page/config/{org}/sites/{site}/metadata.json
   { "source": ["/metadata.json", "/metadata-tags.json"] }
   ```

   Until then, tags save and the plugin works, but they don't reach the published pages.
5. Optional: add the site's pages to its query index (`helix-query.yaml`) with a `tags` property, for
   features such as related content.

## Settings

Add these to the library row's `path` when a site keeps its sheets elsewhere:

| Parameter | Default |
|---|---|
| `taxonomy` | `/taxonomy.json` |
| `sheet` | `/metadata-tags.json` |

For example `…/tags.html?taxonomy=/config/taxonomy.json`.
