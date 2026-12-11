# Tags app and plugin

Tagging for Experience Workspace (EW), modeled on AEM:

- **Tags plugin** (`plugin/`), in the editor's library: browse the taxonomy in columns or search
  it, tick tags, and save them for the open page. Design: `docs/specs/008-tag-plugin/spec.md`.
- **Tags app** (`app/`), under EW's Apps: build and maintain the taxonomy, and see which pages use
  each tag. Design: `docs/specs/009-tag-app/spec.md`.
- **Blocks for visitors** (optional): the **Tags** block (`blocks/tags/`) shows a page's own tags as
  links to the shared tag page, which the **Tag list** block (`blocks/tag-list/`) runs; the
  **Related** block (`blocks/related/`) shows other pages sharing the page's tags, as cards. All
  three use the shared helper `shared/page-tags.js`. Design: `docs/specs/010-tag-blocks/spec.md`.

This folder is self-contained so it can be copied into any Edge Delivery repo: it imports nothing
from the site's code, uses no build step and no site styles, and loads only EW's SDK from da.live.
It passes both Author Kit's lint and the standard boilerplate's (Airbnb) lint.

**Tested** by following the steps below on Author Kit (`tlt-accenture/eds-avanade-poc`) and on a
fresh, private repo made from `adobe/aem-boilerplate` (`accenture-eds/tags-sandbox`).

## How it works

Three sheets, kept together in a `/tagging/` folder in EW (each can be moved; see Settings):

- **Taxonomy:** `/tagging/taxonomy.json`, in the columns Adobe's Tags app writes (Namespace /
  Category / Tag / Description) plus an **ID** column, **Heading** and **Required** (`yes`) for
  headings, and **Keywords** for suggestions. Columns a site adds are kept. Adobe's app can still
  open and edit it, when pointed at this location.
- **IDs, not names:** pages store each tag's ID, e.g. `avanade:industry/healthcare`. The app writes
  every tag's ID into the sheet when it saves, and a new tag gets its ID from its name at its first
  save. After that the ID never changes, so renaming or moving a tag doesn't break pages. Until the
  app has saved once, IDs are built from the names (and tags added in Adobe's app have none).
- **Where tags are saved:** a bulk metadata sheet, `/tagging/metadata-tags.json`, with one row per
  page (`URL`, `Tags`). Edge Delivery writes those tags into each page's head as `article:tag`, the
  same as a `Tags` row in a page's Metadata table would, and the query index can collect them. The
  head shows the IDs, not the names (`avanade:industry/healthcare`): IDs survive renames and suit
  features that match tags, such as related content, and anything that shows tags to visitors looks
  the names up in the taxonomy. If a site search or analytics tool needs names, a second column of
  names can be added later without changing the IDs.
- **Moved pages keep their tags:** every page in EW has an ID that stays the same when the page is
  moved or renamed (a copy gets a new one). A private helper sheet, `/tagging/tags-pages.json`
  (`URL`, `Page ID`), notes which page is at which address. It's never published, because every
  column of the tags sheet would end up in pages' heads.

### Plugin

Modeled on AEM's Tags field in page properties:

- **A Tags field:** a search box with a folder button beside it. Typing shows a scrollable list of
  matching tags written AEM's way (`Avanade : Industry / Healthcare`), the likeliest first, with
  ✓ on the page's own. Click one, or use the arrow keys and Enter, to add it, or take it off if it
  was on. The page's tags show below as pills with the full path and ×.
- **Suggested for this page:** tags whose name or keywords appear in the page's title, headings,
  text or image descriptions (alt text), as whole words (plurals count), best first, up to five,
  each with why ("matches "hospital" (2×)"). Not the Metadata table, tag descriptions, tags
  already on the page, or headings. A line under the heading says what's read. **↻ Refresh
  suggestions** reads the page again after the author edits it; if the editor hasn't saved yet, it
  says "No new words yet" and to try again in a few seconds. Coming back to Tags also updates
  them. Nothing is added without a click.
- **Your recent tags / Popular tags:** a section above **Save tags** offers up to six one-click
  tags. **Your recent tags** are the ones this author added in their recent saves, newest first
  (remembered in their browser, for each site). Until they have some, **Popular tags** are the tags
  on the most pages across the site. A line under the name says where the tags come from. Never
  tags already on the page, headings, or tags no longer in the taxonomy.
- **Headings and required headings:** a heading like Industry can't be ticked (it has no checkbox
  and isn't in the search), only the tags inside it. While a page has no tag from a required
  heading, a reminder says so under the pills, and **Save tags** asks "Save anyway, or add one
  first?": **Add one** goes to the search box. It never blocks the save.
- **The folder** opens "browse all" in a new browser tab, using the whole screen: the tags in
  columns, as in the app but for selecting only (a row opens a tag, its checkbox ticks it), with a
  search box, "N selected", **Cancel** and **Select**. While searching, the results take the
  columns' place, right under the search box, with a line saying how many tags match; clearing
  the search brings the columns back as they were. Select sends the picks back to the plugin as
  pills and closes the tab; **Save tags** then saves them. If Tags was closed meanwhile, the tab
  says so; if the browser blocks the tab, the same view opens inside the plugin.
- **Save** re-reads the sheet and changes only the open page's row, so other pages' tags survive.
- **Publish tags** previews and publishes the sheet. It publishes every page's saved tag changes,
  not only this page's.
- **Warnings:** a page that still has its own `Tags` row (it wins over the sheet), and tags that are
  no longer in the taxonomy.
- **A moved page:** opened at its new address, the plugin recognizes it by its ID, ticks its old
  tags and says where it used to be. **Save tags** moves the tags to the new address. Save also notes
  each page's ID in the helper sheet.
- **Changes made elsewhere while Tags is open** (a tag merged, renamed or deleted in the app, say):
  before each Save, and whenever the author comes back to it, the plugin re-reads the taxonomy and
  the page's tags and shows the latest, keeping ticks the author hasn't saved. Without this, a merged
  tag would still show, and Save would put it back on the page.
- **A page that moves while Tags is open** (renamed in another tab, say): the editor tab, and so the
  plugin, still has the old address, and the editor never tells a plugin it changed. Before each
  Save, and whenever the author comes back to it, the plugin checks the page is still there; if
  not, it switches Save off, finds the page by its ID and links to its new address.

### App

- **The toolbar,** pinned under the title while the page scrolls, answers three questions:
  - **Where you are:** a trail, `All tags › Avanade › Industry › Healthcare`. **All tags** goes back
    to the overview, where **Check pages** is (Esc does the same outside a text field); each step
    after it goes back to that level. Unsaved edits stay.
  - **What state your changes are in:** a status that stays, such as **● 2 unsaved changes**,
    **Saved · not live yet**, or a green **✓ Live**.
  - **What you can do:** **Undo · Save · Publish**, with what just happened right under them, kept
    short (**✓ Saved**, **Undid: delete AI**) and highlighted for a moment so it's noticed. A save
    or publish that fails shows in a warning line across the bar.

  On narrow screens the trail takes its own row, with the status and buttons below it.
- **Edit:** add namespaces and tags, rename them, describe them, move a tag under another one, and
  delete. Names can't repeat among siblings or contain `:` `/` `,`. **Undo** (or Ctrl+Z / ⌘Z outside
  a text field) takes back the last unsaved change, one at a time; typing in one field is one
  change. Saving clears it.
- **Keywords:** other words for a tag, separated by commas (Healthcare: hospital, patient care), so
  the plugin can suggest it when a page uses them. Not for namespaces or headings.
- **More actions:** Move, Merge and Delete are folded into **More actions**, which opens with one
  click and stays open while moving between tags.
- **For authors:** a tag with tags inside it can be a **Heading**, which only groups them (like
  Industry: authors pick Healthcare, not Industry). A heading can also be **Required**: every page
  needs at least one tag from inside it, and the plugin reminds authors. Headings show a small
  label in the columns.
- **Where a tag is used:** each tag shows its page count. Selecting one lists its pages, linked to
  the editor, with an option to include the tags under it. This reads the tags sheet, so it's
  instant.
- **Delete** asks first, and says how many tags inside it and how many pages use them. **Save**
  then removes them from those pages too (the taxonomy first, so if that part fails, pages keep a
  tag the plugin flags, and Save stays on to try again). **Publish** publishes both. It warns that
  a saved delete can't be undone (adding the tag back makes a new one); until Save, Undo brings it
  back.
- **Merge into** another tag, for duplicates like "AI" and "Artificial Intelligence": every page
  with the tag gets the other one instead (once, if it had both), the tags inside it move under the
  other one with their IDs, and the tag is removed. It asks first, needs no unsaved changes, and
  refuses if a tag inside would clash by name. Pages are retagged before the taxonomy is saved, so a
  failure halfway leaves them on a tag that still exists. **Publish** then publishes both. While it
  runs, the button reads **Merging…**, and nothing else can be started.
- **Buttons are off when there's nothing to do:** **Move** until another place is picked, and Move,
  **Merge…**, Undo and Save while a save or merge is being written.
- **Changes made elsewhere** (in the taxonomy sheet, another tab or Adobe's app): coming back to
  the app, it shows the latest. With unsaved edits, it warns at once instead, and **Save** stays off
  so nobody's edits are overwritten. **Publish** makes the saved taxonomy live for the site.
- **Check pages** (in the overview: **All tags** or Esc goes back to it) checks every tagged
  page. Pages that moved are found by their ID across the site, with **Move tags**; pages that are
  gone get **Remove tags**; tags on pages that are no longer in the taxonomy (deleted in Adobe's
  app, say) get **Remove tag**. **Publish tag changes** then publishes the tags sheet. It also notes
  the IDs of pages tagged before the helper sheet existed, so their later moves can be followed.
  And it lists the tagged pages that have no tag from a required heading, each linked to the editor.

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

3. Create the taxonomy in the app and **Save** (the app creates `/tagging/taxonomy.json`), so every
   tag gets its fixed ID.
4. Ask a site admin to add the tags sheet to the site's bulk metadata, keeping `/metadata.json`
   first ([Additional metadata](https://www.aem.live/docs/bulk-metadata)):

   ```
   POST https://admin.hlx.page/config/{org}/sites/{site}/metadata.json
   { "source": ["/metadata.json", "/tagging/metadata-tags.json"] }
   ```

   Until then, tags save and the plugin works, but they don't reach the published pages.
5. **Check it works:** open a page in the editor, open **Tags** from the library, tick a tag, then
   **Save tags** and **Publish tags**. The site's `metadata-tags` sheet gets a row for the page, and
   the published page's head carries the tag's ID, e.g.
   `<meta property="article:tag" content="sandbox:topic/news">`.
6. Optional, to show tags to visitors:
   - **The Tags block:** copy `blocks/tags/` into the repo (it uses `tools/tags/shared/page-tags.js`,
     already in this folder). Authors add a **Tags** or **Tags (inline)** block to a page; see
     `blocks/tags/README.md`. Its labels link to the shared tag page, `/tags?tag={id}`.
   - **The shared tag page:** copy `blocks/tag-list/`, and add a **pages** index to the site's query
     index, `helix-query.yaml`, into `/query-index.json` with `title`, `description`, `image` and
     `lastModified` (this repo's file is an example: it leaves out drafts, the library, fragments,
     tools, the tagging sheets, the nav, the footer and `/tags`). If the site keeps its index in its
     site configuration instead, add it there. Then create the page `/tags`, holding only a
     **Tag list** block (see `blocks/tag-list/README.md`), and publish it. Pages enter the index when
     they're published, so publish the site's pages once after adding the index.
   - **Related:** copy `blocks/related/`; it uses the same index and helper as the shared tag page.
     Authors add a **Related** block, optionally with Title, Count, Tag and Pages rows (see
     `blocks/related/README.md`). For pages without an image, create `/tagging/card-image` holding
     one image, and publish it; until then those cards show a grey placeholder.

To try a branch before merging, open the app at `https://da.live/app/{org}/{site}/tools/tags/app/tags?ref={branch}`.

## Settings

Add these to the app's or the library row's `path` when a site keeps its sheets elsewhere:

| Parameter | Default |
|---|---|
| `taxonomy` | `/tagging/taxonomy.json` |
| `sheet` | `/tagging/metadata-tags.json` |
| `pages` | `/tagging/tags-pages.json` (the private helper sheet; don't add it to bulk metadata) |
| `org`, `site` | the site EW opened the app for (app only) |

For example `…/tags.html?taxonomy=/taxonomy.json` for a site that keeps its taxonomy in the root, as
Adobe's Tags app does.

The visitor blocks read `TAXONOMY`, `TAGS_SHEET` and `INDEX`, and link to `TAG_PAGE` (`/tags`), all at
the top of `shared/page-tags.js`; change them there if the site keeps them elsewhere.
