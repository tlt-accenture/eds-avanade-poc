# Tag plugin

Date: 2026-12-07
Status: version 1 built and tested in EW (2026-12-07)

Step 2 of the tagging feature. Step 1 installed Adobe's Tags app and plugin (adobe-rnd/aem-apps) on
this site; testing them showed the gaps this plugin closes. A new tag app comes after it.

## Problems with Adobe's plugin

- It types tag paths at the cursor. Only a `Tags` row in the Metadata table counts, and nothing
  checks where they landed (on `/testpage` they went into a paragraph and Find pages missed them).
- A tag's path is built from its names, so renaming or moving a tag leaves pages with text that no
  longer matches.
- It shows a flat list of raw paths, and loading a page's tags takes Read Selection.

## Decisions (owner, 2026-12-04 to 2026-12-07)

1. **Tags live in a separate tags sheet (bulk metadata), not in the page** (option B). The plugin
   writes one row per page, so there is no cursor to misplace and no text to mistype. Edge Delivery
   adds the tags to the page head as `article:tag` once the sheet is published.
2. **Pages store fixed IDs.** The taxonomy keeps Adobe's four columns plus an optional ID column;
   an empty ID is built from the names (`avanade:service/data-ai`). Adobe's app keeps the column
   through renames and moves, but leaves it empty for tags it adds.
3. **An AEM-style picker:** columns from namespace to tag, search across names and descriptions,
   chips with ×, and the page's saved tags ticked when it opens.
4. **Portable:** one folder, `tools/tags/`, with no imports from the site, no build step and no site
   styles. Sheet locations are settings. Install steps are in `tools/tags/README.md`.
5. **Independent of Adobe's tools:** only EW's SDK and the platform. The shared sheet format lets
   the two run side by side until this one replaces Adobe's library entry.

## Version 1 scope

From the working plan: all of part 1, option B, and three of part 3's six ideas:

- descriptions on hover (and in search results)
- status: "Saved. Not live yet" and a Publish tags button
- keyboard: search focused on open; arrow keys within and between columns; Space or Enter ticks

Not yet: recently used tags, required groups, suggested tags. Also not yet: searching a category
with its child tags (the owner's note from step 1, for the new app's Find pages).

## How it works

- Opening: reads the taxonomy, the tags sheet and the page's source (for a leftover `Tags` row),
  and the sheet's state: its last change in EW against the published copy's source date from
  Edge Delivery's status API.
- Save: re-reads the sheet, replaces only this page's row (removing it when the last tag goes,
  unless the row holds other metadata), and writes it back.
- Publish tags: preview, then live, of the sheet. This publishes every page's saved changes.
- Warnings: the page's own `Tags` row overrides the sheet; tags missing from the taxonomy show as
  dashed chips that can be removed.

## Known limits

- Two authors saving within the same second can still overwrite each other; re-reading first makes
  that window small.
- Moving or renaming a page leaves its row at the old URL.
- Tags don't reach published pages until a site admin adds the sheet to the site's bulk metadata
  config (`/metadata.json` first, then `/metadata-tags.json`).

## Testing

- `test/tools/tags/taxonomy.test.js`: IDs, the ID column, nesting, search, page URLs, and reading
  and writing the sheet.
- In a browser against a stand-in SDK: the columns, keyboard, search, chips, save (only this page's
  row, other rows kept), publish, and both warnings.
- In EW (owner, 2026-12-07), from a "Tags (beta)" library row pointing at the branch, on
  `/testpage`: the page path, the page `Tags` row warning, columns, search and chips, Save (created
  `/metadata-tags` with one row of IDs), reopening with the tags ticked, and Publish tags greyed out
  once live. After the sheet was added to the site's bulk metadata, the page's preview and live head
  both carry `article:tag` for each tag, without republishing the page.
- Learned: the editor keeps the library list in memory per tab, so a new entry needs a fresh tab.

## Open

- Whether the page head should carry tag names instead of IDs, for search engines.
- Version 2: recently used tags, required groups, suggested tags, and moving a page's row when the
  page moves. The new tag app: instant Find pages from the sheet, category search with child tags,
  and filling in IDs.

## Since version 1 (owner, 2026-12-07)

- The header names the page: "Home page" for `/` (a bare `/` read like a missing value), otherwise
  its first Heading 1, its Metadata title, or its address in words, with the address below. Each
  line is cut to one line with "…", and the full text is on hover.
