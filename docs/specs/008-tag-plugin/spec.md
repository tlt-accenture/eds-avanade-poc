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
- **Moved pages keep their tags** (2026-12-07). Every EW page has an ID (`x-da-id`) that a move or
  rename keeps and a copy replaces (da-admin's copy code; confirmed by renaming `move-test` to
  `moved-test` in `tags-sandbox`). Save notes the page's ID in a private helper sheet,
  `/tags-pages.json` (URL, Page ID), never published because every tags-sheet column would reach
  pages' heads. Opened on a page with no tags whose ID was tagged at another address that's now
  empty, the plugin ticks the old tags and says "This page used to be at …"; Save moves them.
- **A page that moves while Tags is open** (owner's testing, 2026-12-07). The editor gives a plugin
  the page's address once, from the editor tab, and has no page-change message (checked in the EW
  SDK). Renamed in another tab, the old tab and any Tags opened there keep the old address, so Save
  would put tags there. Before every Save, and on any focus, click or return to the plugin, it
  checks (one headers-only request) that the page is still at that address with the same ID. If
  not, Save is switched off and a warning at the top says so, finds the page by ID across the site
  and links to it ("It's now at … Open it there ↗"), or says it was probably deleted. Reopening Tags
  in the old tab can't help, so the warning says to open the page at its new address.
- **Every EW read skips the browser cache.** EW's replies carry a Last-Modified date but no caching
  rules, so browsers may reuse an old reply: the first "still here?" check saw a renamed page as
  still there. This also keeps the re-read before each save honest.
- Tested in EW on `tags-sandbox`: tagged `/moved-test`, renamed it to `/moved-again`, `/moved-third`
  and `/moved-fourth` (once under an open Tags), followed the link to `/moved-fifth` and saved; the
  tags sheet moved the row and left nothing at the old addresses.
- **Catches up with changes made elsewhere** (2026-12-08): found testing Merge on `tags-sandbox`.
  The plugin read the taxonomy and the page's tags once, so with Tags open, a tag merged in the app
  still showed, and Save would have written the old tag back. Before every Save, and on coming back
  to the plugin (at most every 3 seconds), it re-reads the taxonomy, the tags sheet and its publish
  state. It starts from the page's latest tags and reapplies what the author ticked or unticked
  since the last read (`rebaseTags`), keeps the open columns where it can, and says it updated. It
  redraws only when something changed, so a click in progress isn't lost.
  Tested in EW on `tags-sandbox` (2026-12-08): with Tags open on `/moved-sixth`, Updates was
  merged into News in another tab; clicking back in Tags removed Updates from the column and ticked
  Events and News, and nothing wrote the old tag back.
- **Columns fit narrower dialogs** (2026-12-08): columns were a fixed 200px, so a tag three
  levels down (four columns) was cut at the edge in dialogs under about 1000px. They now narrow to
  150px first (four fit at 640px and wider), and opening a column scrolls all of it into view (at
  480px the first columns scroll off to the left). Same fix as the app's columns.
  Checked in EW on `tags-sandbox` (2026-12-08) in the real Tags dialog: four columns fit.
- **Sheets moved into a `/tagging/` folder** (2026-12-09, Tracy's choice): the defaults are now
  `/tagging/taxonomy.json`, `/tagging/metadata-tags.json` and `/tagging/tags-pages.json`, so the
  feature's sheets sit together in EW. Kept as three sheets rather than tabs of one: bulk metadata
  reads only one-sheet files, one file would let a taxonomy save and a page's tag save overwrite each
  other, and the private helper would be hidden only by its tab name. Not `/tags/`, which suits
  visitor-facing tag pages later. The `taxonomy`, `sheet` and `pages` settings still move any of them.
  Tested in EW on `tags-sandbox` (2026-12-09): after copying the sheets into the folder and
  pointing bulk metadata at it, a tag added in the app and saved on the home page with the plugin
  went only to the `/tagging/` sheets, and the home page's head carried it; the root sheets stayed
  untouched.
- **An AEM-style Tags field** (2026-12-10, Tracy, from AEM page-properties screenshots). The plugin
  opens to a Tags field instead of the full column browser: a combobox (type-ahead dropdown of
  matching tags as `Namespace : Category / Tag`, ✓ on the page's own, which Tracy chose, arrows,
  Enter and Esc), a folder button, and the page's tags as pills with the full path (Tracy's
  choice). Search now ranks the likeliest tag first: the exact name, then names that start with
  what was typed, then a word in the name that does, then the rest (`search()`, with a test).
  AEM's Sort by and list view are left out for now.
- **Browse all in a new tab** (2026-12-10). AEM opens its tag picker as a large modal. A plugin
  can't: it lives in a frame EW sizes, and the only sizes are `dialog` (600 × 600) and
  `fullsize-dialog`, chosen once when it opens. Tracy tried `fullsize-dialog`, but EW's side
  panel can't pin full-size plugins as tabs, and it reopens the last panel when a page opens, so
  a full-size Tags popped up over every page. So Tags stays a pinnable `dialog`, and the folder
  opens the same page with `view=browse` in a new browser tab, on the site's own address (EW shows
  plugins through its own). The tab asks the plugin for the taxonomy and the page's tags by
  message; the plugin catches up first, so the tab starts from what's saved. Select sends the
  picks back and closes the tab; Cancel just closes it. The columns work like the app's for
  selecting only: a row opens its tag (highlighted, the tags inside it in the next column), its
  checkbox ticks it, Enter or → opens, ← goes back, Space ticks. If Tags was closed meanwhile the
  tab says so and keeps the picks; if the browser blocks the tab, the view opens inside the
  plugin. Worth asking Adobe for: letting plugin tabs pop out to the full-size dialog, as EW's own
  Blocks panel does.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy: the type-ahead, pills and folder; the
  browse columns opening on the whole row; Select bringing the picks back and Save tags turning on;
  Cancel leaving the pills alone.
- **Headings and required headings** (2026-12-10, with the app's change). A heading has no
  checkbox in the browse columns (its row still opens) and isn't in the type-ahead or the browse
  search. While the page has no tag from a required heading, "Industry is required: pick at least
  one." shows under the pills. **Save tags** then asks "Save anyway, or add one first?" (Add one
  goes to the search box): a reminder, not a block, as Tracy chose, since some pages don't fit a
  heading. A page already tagged with a heading gets a warning to pick a tag from inside it.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy: the reminder, Save anyway / Add one, and
  Topic left out of the search and the checkboxes.
- **Recently used tags** (2026-12-10; Part 3 #1 of the plan; Tracy chose both sources). Up to six
  one-click chips: "Recently used", the tags this author added in their saves (only added, so
  they're tags they kept, not ones they tried), newest first, kept in the browser's local storage
  per site (`rememberRecent`, 20 kept); or "Most used on this site", counted from the tags sheet
  (`mostUsed`), until they have some: a new computer, or cleared browser data. Never tags already on
  the page, headings, or tags no longer in the taxonomy. First under the search box; Tracy moved
  them into their own section just above Save tags, set apart by a line and space on each side,
  since you pick and then save. Dashed and with a +, so they don't read as the page's tags.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy.
- **Suggested tags** (2026-12-10; Part 3 #6 of the plan: word matching with keywords, not AI). A
  "Suggested for this page" section above Recently used, as Tracy chose: tags whose name or
  Keywords appear in the page's title, other headings or text (not its Metadata table), as whole
  words, so "AI" doesn't match "certain"; a word matches its plural and a plural tag its singular.
  A match in the title counts three times, in a heading twice; up to five, best first, each with
  why. Descriptions aren't matched (Tracy): they're sentences, and their common words would
  suggest poorly. Never tags already on the page or headings, and never added without a click.
  The page is read when Tags opens and again on catch-up, so suggestions follow what the author
  writes. Recently used leaves out a suggested tag, so it isn't offered twice. Built so AI
  suggestions could be added later as an optional extra.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy.
- **Refresh suggestions and image descriptions** (2026-12-11). Tracy found suggestions took a few
  tries to catch up: the editor saves a few seconds after typing, and Tags read the page only when
  the author came back to it. EW tells a plugin nothing when the page changes, so Tags has to read
  it. Reading every 10 seconds was ruled out as too costly; instead, as Tracy chose:
  - **↻ Refresh suggestions** beside the heading reads the page now. Its note says "Updated just
    now.", or "No new words yet. The editor may still be saving; try again in a few seconds." when
    the words haven't changed, and clears after 8 seconds. Tracy named it; "Check content" was
    dropped because it sounds like a review of the page.
  - **A line saying what's read:** "Read from this page's title, headings, text and image
    descriptions (alt text), not its Metadata table. Click Refresh after you edit the page."
  - **Image descriptions (alt text) count** like text (once). Tags on images, in DA or from AEM
    Assets or Bynder, aren't read: that's Parts 7 and 8 of the plan.
  - **The section stays** while any tag could still be suggested, with "No tags match this page's
    words yet.", so Refresh is there when it's useful. It hides only when every tag is on the page.
  - **Coming back to Tags,** a read that finds the same words looks once more 5 seconds later: one
    extra read, not polling.
  - **A press on Refresh doesn't start the come-back check,** because its redraw could move the
    link from under the click.

  Still as designed: a tag already on the page is never suggested, even when the page's words
  match it (Tracy's test: "transportation" matched Logistics, which `/` already had). Tracy chose
  not to show those.

  Tested in EW on `tags-sandbox` (2026-12-11), by Tracy: Refresh suggestions. Image descriptions
  tested in the stand-in.
- **"Your recent tags" and "Popular tags"** (2026-12-11). The Recently used section's names
  change. Tracy found "Most used on this site" unclear: used by whom, "this site" can read as
  this page, and the name changed with no reason given. As Tracy chose (option A of three):
  - **Your recent tags** (was "Recently used"): *"Tags you've added to pages recently, newest
    first. Kept in this browser. Click one to add it, then Save tags."*
  - **Popular tags** (was "Most used on this site"): *"The tags on the most pages across this site.
    Once you've added tags yourself, your recent ones show here instead. Click one to add it, then
    Save tags."*

  Each name says whose tags they are, and the line under it explains the switch. **Not chosen:**
  one name for both ("Quick picks"), which hides where the tags come from, and WordPress's "Most
  used tags", which is close to the old name. The tags shown are unchanged.

  Tested in EW on `tags-sandbox` (2026-12-11), by Tracy.
- **Browse search results under the search box** (2026-12-11). Tracy found search results in
  "Browse all tags" at the very bottom of the tab: easy to see for "news", easy to miss for
  "logistics". **The cause was a bug:** while searching, the columns are meant to hide, but their
  own display style beat `hidden`. So they stayed up, and the results became a third row under
  them, at 742px of an 800px screen in the stand-in. The fix and two additions:
  - **The columns really hide** while searching. The results take their place right under the
    search box, at 122px.
  - **A line under the search box** says how many tags match: "1 tag matches "news"", "3 tags
    match …", or "No tags match …". The empty list adds "Try another word, or clear the search to
    browse all tags."
  - **The results box fits its results,** instead of filling the screen around one tag. A long
    list scrolls inside it.

  **Unchanged:** clearing the search brings the columns back, with the same tag open. Filtering the
  columns themselves as you type was left out: more complex, and unlike AEM's picker.

  Tested in EW on `tags-sandbox` (2026-12-11), by Tracy.
