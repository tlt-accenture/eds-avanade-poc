# Tag app

Date: 2026-12-07
Status: version 1 built and tested in EW (2026-12-07)

Step 2 of the tagging feature, after the Tags plugin (`docs/specs/008-tag-plugin`). It replaces
Adobe's Tags app (adobe-rnd/aem-apps) for this site, and covers the plan's items that needed an app.

## Problems it solves

- Adobe's app builds a tag's path from its names, so renaming or moving a tag strands the pages
  that use it, and the tags it adds have no fixed ID.
- Its Find pages opens every page in a folder to look for the tag, and only matches the exact tag:
  searching a category doesn't find pages tagged with the tags under it (owner's note, step 1).
- Nothing shows how much a tag is used before it's renamed or deleted.

## Decisions (owner, 2026-12-04 to 2026-12-07)

1. **Every tag gets a fixed ID in the sheet.** Saving writes all IDs into the ID column. Existing
   rows keep the ID built from their names when the app first opened them, so pages tagged before
   still match. A new tag gets its ID at its first save, from its final name, never one a tag or a
   page already uses (`…-2` when taken).
2. **Same sheet as Adobe's app**, the four columns plus ID and any columns the site adds, so the two
   apps can be used side by side during the switch.
3. **Find pages reads the tags sheet** (option B of the plugin), so it's instant, and it can include
   the tags under a category.
4. **Portable**, like the plugin: one folder, `tools/tags/app/`, sharing `tools/tags/shared/`.

## Version 1 scope

- Column browser with page counts; add namespaces and tags; rename and describe (applied as typed,
  checked live: no empty names, no `:` `/` `,`, no repeats among siblings); move under another tag
  or namespace; delete with a confirmation that names the tags inside and the pages affected.
- Where a tag is used, with or without the tags under it, linked to each page in the editor.
- Save (with a check that nobody changed the sheet since the app opened) and Publish.
- A warning when two tags share an ID, and a prompt to save when tags have no fixed ID yet.

Not yet: merging two tags (one update to the tags sheet), removing a deleted tag from pages,
undo, and checks for pages whose tags are missing from the taxonomy across the whole site.

## Testing

- `test/tools/tags/taxonomy.test.js`: 7 app tests (writing the sheet back, extra columns, IDs
  through rename and move, unique IDs, duplicate IDs, name checks, pages with child tags) and the
  plugin's 9.
- In a browser against a stand-in SDK with the site's real taxonomy and `/testpage` row: page
  counts, Find pages with and without child tags (1 → 3 pages for Industry), live rename keeping
  the ID, a blocked duplicate name, a new tag's ID set at save, Save writing every ID, move keeping
  the ID, the delete confirmation, the unsaved-changes prompt, and Save refusing after someone
  else's change.
- In EW (owner, 2026-12-07), from `https://da.live/app/tlt-accenture/eds-avanade-poc/tools/tags/app/tags?ref=tag-app`:
  the missing-ID prompt for the 5 existing tags, page counts, Find pages for Healthcare, Save, and
  renaming Retail to Retail & Consumer, which the Tags plugin then showed. The saved
  `taxonomy.json` has Adobe's four columns plus ID, every ID filled in, and the renamed tag still
  `avanade:industry/retail`; the tags sheet was not touched.

## After merging

- Point the site's Apps → Tags card (the `apps` row in the EW config) at
  `https://da.live/app/tlt-accenture/eds-avanade-poc/tools/tags/app/tags`, replacing Adobe's app.

## Since version 1 (owner, 2026-12-07)

- **Say what each level is.** "Namespace" stays (AEM users know it), with a heading and a one-line
  description on every column ("Namespaces: Top-level groups of tags, like a site or a brand.",
  "Tags in Avanade: What authors pick…", "Tags in Industry: Narrower tags inside Industry…"),
  buttons that say what they add ("+ Add tag in Industry"), a Namespace / Tag label above the
  selected item, help under Name and Description, and a "How tags are organized" guide when
  nothing is selected (which also covers an empty new site). Column headings share one height.
- **Page lists:** "Home page (/)" for the root; each address on one line with "…", full on hover.
- **Fix:** one long address no longer widens the whole details panel (its column is held to the
  panel's width).
- Found by the install-guide test on `accenture-eds/tags-sandbox` and fixed in PR #41: the folder
  failed the standard boilerplate's lint.
- **Check pages** (2026-12-07): checks every tagged page (one headers-only request each). Missing
  pages whose ID is in the helper sheet are looked for across the site and offered **Move tags**;
  the rest are offered **Remove tags**; then **Publish tag changes**. It also notes the IDs of
  tagged pages that are still there, for pages tagged before the helper sheet existed.
  Tested in EW on `tags-sandbox` (2026-12-07): `/moved-fifth` renamed to `/moved-sixth` without
  opening Tags; Check pages listed the move, Move tags and Publish tag changes updated the live tags
  sheet, and it recorded the home page's ID, which predates the helper sheet.
- **Merge into** (2026-12-08): for duplicates. Pages with the merged tag get the other one instead
  (once, if they had both), its child tags move under the other one keeping their IDs, and it's
  removed from the taxonomy. A confirmation names the pages and tags affected; it needs no unsaved
  changes, refuses before confirming if a child would clash by name, and checks nobody changed the
  taxonomy. The tags sheet is written first, then the taxonomy, so a failure halfway leaves pages
  on a tag that still exists. The header's Publish then publishes the taxonomy and the tags sheet.
  Tested in EW on `tags-sandbox` (2026-12-08): merged Press, then Updates, into News. Pages were
  retagged once, the tags sheet was written a second before the taxonomy, and Publish made both live.
- **Delete removes the tag from its pages** (2026-12-08): pages used to keep a deleted tag, which
  the plugin flagged. Deleting stays a local edit until Save; Save writes the taxonomy, then takes
  the deleted tags (and the tags inside them) off every page in the tags sheet, dropping rows left
  with nothing. The taxonomy goes first because a failure then leaves today's flagged tag, and
  Save stays on to retry. There's no "keep it on pages" choice: a deleted tag can't be re-added
  with its old ID (new tags never reuse an ID a page has), so keeping it would help nobody.
  Tested in EW on `tags-sandbox` (2026-12-08): deleted Archive, which was on `/moved-sixth`; Save
  wrote the taxonomy, then the tags sheet 1.5 seconds later, Publish made both live, and Tags left
  open on the page dropped Archive and kept Events and News.
- **Delete warns it can't be undone** (2026-12-08, Tracy's ask): the confirmation adds "After you
  save, this can't be undone", with why when pages use the tag (adding it back makes a new tag, so
  its pages would need tagging again), and that reloading the app brings it back until Save. Not
  shown for a tag that was never saved. Check pages' all-clear now reads "Checked 1 tagged page.
  It's still at its address, so its tags are fine." (was "All 1 tagged page is still where its
  tags are.").
  The warning was checked in EW on `tags-sandbox` (2026-12-08).
- **Columns fit laptop screens** (2026-12-08): columns were a fixed 210px, so a tag three levels
  down made five columns that ran past the edge at 1280px, with nothing scrolling to them. They now
  narrow to 150px first (five fit at 1280px and wider), headings are cut with "…" (full text on
  hover) instead of widening a column, and when the selection changes the newest column scrolls
  into view, like AEM's column view (at 1024px the first column scrolls off to the left).
  Checked in EW on `tags-sandbox` (2026-12-08) with a tag three levels down: the columns fit.
- **Check pages finds old tags** (2026-12-08): since Delete removes tags from pages, the only tags
  left on pages that aren't in the taxonomy are ones deleted before that, in Adobe's app, or in the
  sheet by hand. Check pages (now headed "Check tagged pages") lists each with its page count (pages
  on hover) and **Remove tag**, which takes it off every page (`unknownTags`, `removeTagRows`).
  It compares against the saved taxonomy, read fresh, so unsaved deletes are left to Save and a
  tag added in another tab isn't taken for an old one; Remove re-reads the taxonomy first and
  leaves the tag if it's back. Pages that are gone aren't listed twice.
  Tested in EW on `tags-sandbox` (2026-12-08): Legacy was put on `/moved-sixth`, then its row was
  deleted straight from the taxonomy sheet (as Adobe's app would); Check pages listed it on 1 page,
  Remove tag took it off, and Publish tag changes made that live.
- **Two fixes from Tracy's testing** (2026-12-08): once a namespace or tag was selected there was
  no way back to the overview, where Check pages is, without reloading. The details panel now has
  **✕ Close**, and Esc (outside a text field) does the same; unsaved edits stay. And the Check pages
  section could be wider than the panel (a long tag ID or address pushed **Remove tag** off the
  edge): it now keeps to the panel's width, and result lines wrap instead of being cut.
  Tested in EW on `tags-sandbox` (2026-12-08): Close and Esc returned to the overview, and the
  old-tag line wrapped inside the panel with Remove tag beside it.
- **Catches up with changes made elsewhere** (2026-12-08, found by Tracy): the app read the
  taxonomy once, so a tag deleted straight from the sheet still showed until a reload, while Check
  pages (which reads the saved taxonomy) already called it an old tag. Coming back to the app (focus,
  tab shown, or a click; at most every 3 seconds) it re-reads the taxonomy, the tags sheet and the
  publish state. With no unsaved edits it shows the latest, keeps the selection where it still
  exists and says it updated; with unsaved edits it shows the "someone changed the taxonomy"
  warning at once (it used to appear only at Save). It redraws only when something changed, and
  skips while Save or Merge is writing, so its own write isn't taken for someone else's.
  Tested in EW on `tags-sandbox` (2026-12-08): with the app open, Legacy's row was deleted from
  the taxonomy sheet in another tab; clicking back in the app removed it from the Topic column.
- **Undo** (2026-12-08): an **Undo** button next to Save, and Ctrl+Z / ⌘Z outside a text field
  (inside one, the browser's own text undo applies). It takes back the last unsaved change, one at
  a time: add, rename, description, move and delete; typing in one field of one tag is one step.
  Each edit first notes a copy of the taxonomy, the pending deletes and the selection; Undo puts
  them back and says what it undid, and the button's hover says what it would undo next. Saving,
  merging or catching up with an outside change clears the steps, since those can't be undone.
  Delete's warning now says "Until you save, Undo brings it back" instead of suggesting a reload.
  Not covered: undoing a saved change (bringing back a deleted tag with its pages) needs its own
  design.
  Tested in EW on `tags-sandbox` (2026-12-08): renamed News, described it, moved it under Events
  and deleted Events, then undid each step (one with Ctrl+Z) back to the start, with nothing saved.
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
- **One pinned toolbar** (2026-12-10, from Tracy's testing: Close, Undo, Save, Publish and the
  status message were hard to find, top right or scrolled out of view). A bar under the title stays
  in view while the page scrolls and answers three questions in one row:
  - **Where you are:** a trail (`All tags › Avanade › Service › Cloud`) replaces the ✕ Close
    button, which read as closing the panel rather than starting the navigation over. **All tags**
    goes back to the overview and Check pages; each step goes back to that level; Esc still works.
    Like a file browser's path bar, and AEM's tag console.
  - **What state the changes are in:** a pill that stays (**● N unsaved changes** on orange,
    **Saved · not live yet**, a green **✓ Live**, **⚠ Changed elsewhere**). It sits in a space of
    one width, so the bar doesn't reflow as the state changes, but the pill fits its text.
  - **What just happened,** right under the buttons it answers, kept short since the pill carries
    the lasting state (**✓ Saved**, **Undid: delete AI**, **Moved under Service**). It's
    semi-bold, green when done, and highlighted for about two seconds when it appears (no fade with
    reduced motion turned on): noticed when it happens, then quiet. No border or lasting
    background, which would read as a control or be learned and ignored. A failed save or publish
    goes to the full-width warning line instead. The message's line keeps its space, so the bar
    never changes height and the page below doesn't jump.

  Sized for EW's smallest intended screen, about 1024px (a small laptop with display scaling, or a
  split window; EW's docs name no minimum, and EW is a desktop and laptop tool, not a phone one).
  Below that the trail takes its own row whenever it can't fit on one line beside the buttons, the
  status and buttons wrap together, and a wrapped trail keeps the › at the end of the line.
- **Buttons are off when there's nothing to do** (2026-12-10, Tracy): Move until another place is
  picked (the picker starts on where the tag is); while Merge writes to EW its button reads
  **Merging…** and it and Cancel are off; Move, Merge…, Undo and Save are off while a save or
  merge is being written. Disabled buttons in the details panel dim like the toolbar's (they didn't).
  Move itself is instant (Save writes it), so it has no in-progress state.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy: the bar stays pinned while scrolling; the
  trail reads well on narrow screens; the green Live pill and the message highlight; Move and
  Merge disabled as described.
- **Headings and required headings** (2026-12-10, Tracy; Part 3 #2 of the plan, "required groups").
  Ticking a grouping tag like Industry says nothing about a page, so a tag with tags inside it can
  be marked a **Heading** (authors pick only what's inside it), and a heading can be marked
  **Required** (every page needs at least one tag from inside it; the heading itself doesn't
  count). Set in a "For authors" box in the details panel, undoable; stored as Heading and Required
  columns ("yes") that Adobe's app ignores. Headings show a label in the columns. Check pages lists
  tagged pages missing each required heading, linked to the editor: there's nothing to fix
  automatically, since someone has to choose the tag. Pages with no tags at all aren't listed yet:
  listing every page would also catch nav, footer, fragments and other non-pages, which differ per
  site, so that would need a setting.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy: Topic marked a heading and required.
- **Keywords and More actions** (2026-12-10, with the plugin's suggested tags). A one-line Keywords
  field under Description holds other words for a tag, separated by commas, for the plugin's
  suggestions; saved as a Keywords column; not shown for namespaces or headings, which can't be
  picked. To keep the details panel short, Move, Merge and Delete fold into **More actions**,
  which remembers whether it's open and opens while a merge or delete confirmation is showing.

  Tested in EW on `tags-sandbox` (2026-12-10), by Tracy.
