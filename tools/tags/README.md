# Tags app and plugin

Tagging for Experience Workspace (EW), modeled on AEM:

- **Tags plugin** (`plugin/`), in the editor's library: browse the taxonomy in columns or search
  it, tick tags, and save them for the open page. Design: `docs/specs/008-tag-plugin/spec.md`.
- **Tags app** (`app/`), under EW's Apps: build and maintain the taxonomy, and see which pages use
  each tag. Design: `docs/specs/009-tag-app/spec.md`.

This folder is self-contained so it can be copied into any Edge Delivery repo: it imports nothing
from the site's code, uses no build step and no site styles, and loads only EW's SDK from da.live.
It passes both Author Kit's lint and the standard boilerplate's (Airbnb) lint.

**Tested** by following the steps below on Author Kit (`tlt-accenture/eds-avanade-poc`) and on a
fresh, private repo made from `adobe/aem-boilerplate` (`accenture-eds/tags-sandbox`).

## How it works

- **Taxonomy:** `/taxonomy.json`, in the columns Adobe's Tags app writes (Namespace / Category /
  Tag / Description) plus an **ID** column. Columns a site adds are kept. Adobe's app can still
  open and edit it.
- **IDs, not names:** pages store each tag's ID, e.g. `avanade:industry/healthcare`. The app writes
  every tag's ID into the sheet when it saves, and a new tag gets its ID from its name at its first
  save. After that the ID never changes, so renaming or moving a tag doesn't break pages. Until the
  app has saved once, IDs are built from the names (and tags added in Adobe's app have none).
- **Where tags are saved:** a bulk metadata sheet, `/metadata-tags.json`, with one row per page
  (`URL`, `Tags`). Edge Delivery writes those tags into each page's head as `article:tag`, the same
  as a `Tags` row in a page's Metadata table would, and the query index can collect them. The head
  shows the IDs, not the names (`avanade:industry/healthcare`), which suits features that match tags,
  such as related content. Showing names to search engines instead is an open decision.

### Plugin

- **Save** re-reads the sheet and changes only the open page's row, so other pages' tags survive.
- **Publish tags** previews and publishes the sheet. It publishes every page's saved tag changes,
  not only this page's.
- **Warnings:** a page that still has its own `Tags` row (it wins over the sheet), and tags that are
  no longer in the taxonomy.

### App

- **Edit:** add namespaces and tags, rename them, describe them, move a tag under another one, and
  delete. Names can't repeat among siblings or contain `:` `/` `,`.
- **Where a tag is used:** each tag shows its page count. Selecting one lists its pages, linked to
  the editor, with an option to include the tags under it. This reads the tags sheet, so it's
  instant.
- **Delete** asks first, and says how many tags inside it and how many pages it takes with it.
  Pages keep the tag; the plugin flags it as no longer in the taxonomy.
- **Save** stops if the taxonomy changed since the app opened (in Adobe's app, say), so nobody's
  edits are overwritten. **Publish** makes the saved taxonomy live for the site.

## Install in a site

1. Copy `tools/tags/` into the repo and push it.
2. In the site's EW config (`https://da.live/config#/{org}/{site}/`):

   - an **apps** row for the app, which then shows as a card under Apps:

     | title | description | image | path |
     |---|---|---|---|
     | Tags | Manage the tag taxonomy and see tagged pages | `https://main--{site}--{org}.aem.page/tools/tags/icon.svg` | `https://da.live/app/{org}/{site}/tools/tags/app/tags` |

   - a **library** row for the plugin:

     | title | path | icon | experience |
     |---|---|---|---|
     | Tags | `https://main--{site}--{org}.aem.page/tools/tags/plugin/tags.html` | `https://main--{site}--{org}.aem.page/tools/tags/icon.svg` | dialog |

   Then open EW in a fresh tab, or a private window. The editor keeps the library list in memory
   while a tab is open, so clearing cached files or refreshing may not show the new entry.

3. Create the taxonomy in the app (or open an existing `/taxonomy.json`) and **Save**, so every tag
   gets its fixed ID.
4. Ask a site admin to add the tags sheet to the site's bulk metadata, keeping `/metadata.json`
   first ([Additional metadata](https://www.aem.live/docs/bulk-metadata)):

   ```
   POST https://admin.hlx.page/config/{org}/sites/{site}/metadata.json
   { "source": ["/metadata.json", "/metadata-tags.json"] }
   ```

   Until then, tags save and the plugin works, but they don't reach the published pages.
5. **Check it works:** open a page in the editor, open **Tags** from the library, tick a tag, then
   **Save tags** and **Publish tags**. The site's `metadata-tags` sheet gets a row for the page, and
   the published page's head carries the tag's ID, e.g.
   `<meta property="article:tag" content="sandbox:topic/news">`.
6. Optional: add the site's pages to its query index (`helix-query.yaml`) with a `tags` property, for
   features such as related content.

To try a branch before merging, open the app at `https://da.live/app/{org}/{site}/tools/tags/app/tags?ref={branch}`.

## Settings

Add these to the app's or the library row's `path` when a site keeps its sheets elsewhere:

| Parameter | Default |
|---|---|
| `taxonomy` | `/taxonomy.json` |
| `sheet` | `/metadata-tags.json` |
| `org`, `site` | the site EW opened the app for (app only) |

For example `…/tags.html?taxonomy=/config/taxonomy.json`.
