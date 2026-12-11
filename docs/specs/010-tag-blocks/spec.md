# Tag blocks for visitors

Date: 2026-12-11
Status: the Tags block and the shared tag page built and tested in EW (2026-12-11); Related planned

Part 7 #1 of the tag plugin working plan: show visitors the tags authors pick with the plugin
(`008-tag-plugin`) and manage in the app (`009-tag-app`). Modeled on two references Tracy chose: the
Accenture newsroom (a sidebar with "Industry Tags" and "Subject Tags", each a link to an authored
page per tag) and the Microsoft blog ("Tags: AI, AI Safety, Online Safety" at the end of a post, each
a link to an automatic tag page). Neither shows related posts as cards; those are ours.

## Decisions (owner, 2026-12-08 and 2026-12-11)

1. **Two blocks, not one with options** (2026-12-08). **Tags** shows *this* page's own tags;
   **Related** shows *other* pages that share them, as cards. Different jobs, so two clear names in
   the block library. An author can use either, or both, on any page.
2. **One shared helper**, so names and groups come out the same in every block:
   `tools/tags/shared/page-tags.js` reads the page's tags and looks up names and groups in the
   published taxonomy.
3. **Part of the tag feature, and as portable:** no imports from the site's code, plain JavaScript,
   nothing site-specific, only the site's own published sheets. Neutral styles that take the
   site's link colour and fonts, so each site's look carries over. Optional in the install guide.
4. **Both looks** (2026-12-11): grouped by default, like the newsroom; `Tags (inline)` for one line,
   like Microsoft.
5. **One shared tag page** (2026-12-11): every label links to `/tags?tag={id}`, one page for all
   tags, so nothing is created per tag. Not chosen: an authored page per tag, like the newsroom's
   (someone creates and keeps up every page).
6. **The Tags block first** (2026-12-11): it needs no setup. The shared tag page and Related need
   the site's query index, so they come next.
7. **The shared tag page** (2026-12-11): a **list** of pages (title, description, date), not cards
   (cards suit Related); **tags under a tag** count, like the app's "include tags under"; `/tags`
   without a tag shows a **directory** of every tag; **10 at a time with Show more**.

## The Tags block (built)

- **Where the tags come from:** the page's head. Edge Delivery writes each tag from the tags sheet
  (bulk metadata) as `<meta property="article:tag" content="avanade:industry/healthcare">`, one per
  tag, so the block needs no index and no extra sheet beyond the taxonomy.
- **Names and groups** come from `/tagging/taxonomy.json`, in taxonomy order. A tag's group is its
  first level under the namespace (Healthcare → Industry); a tag at that first level is grouped
  under the namespace. Headings, and tags no longer in the taxonomy, aren't shown.
- **Grouped (default):** a small heading per group, then its tags as links separated by •.
  **Inline:** "Tags:" and the tags as one comma-separated line. Text typed in the block replaces
  the label ("Filed under:"); in the grouped look it becomes a heading above the groups.
- **A page without tags** shows nothing: the block removes itself.
- **Markup:** a `<nav>` labelled "Tags" (or the label) holding lists of links, so screen readers
  can find and skip it.

## The shared tag page (built)

- **The page:** `/tags`, holding only a **Tag list** block (it adds its own heading), plus a
  Metadata Title "Tags", so a tag's page reads "News | Tags" in the browser tab.
- **With `?tag={id}`:** the tag's name as the heading, its description, "N pages", then the
  published pages with that tag or a tag under it, newest first: each page's title as a link, its
  description and its date. Ten at a time; **Show more** adds ten, with "Showing 10 of 25".
- **Without a tag:** "All tags", every tag with published pages, grouped like the Tags block, each
  with its count. A first-level tag holding others (Industry, Topic) is its group's heading, as a
  link with its total, rather than a tag of its own under the namespace.
- **A tag no longer in the taxonomy:** "Tag not found. This tag isn't used any more." and a link to
  all tags.
- **Tags from the tags sheet, details from the index.** Publish tags doesn't republish pages, so the
  index would keep a page's old tags until the page itself is published again. So which pages have
  a tag comes from `/tagging/metadata-tags.json`, current as soon as tags are published, and only
  title, description and date from the index. **Only published pages are listed:** a tagged page
  that isn't in the index (a draft, say) is never shown or counted.
- **Sheets are read a page of rows at a time** (`offset`, `limit=1000`), so long sheets are read in
  full.

**The query index.** On this site the index is set by the repo's `helix-query.yaml`, **not** the
site configuration (an earlier note here said otherwise). Checked 2026-12-11: the site configuration
has no index setting, and the index check for `/en-us` reported it "does not match" the `blog` and
`authors` indexes in that file. A **pages** index was added: every published page except drafts, the
library, fragments, tools, the tagging sheets, the nav, the footer and `/tags`, with title,
description, image and date (`lastModified`), into `/query-index.json`. It's public, so it holds only
what the pages already show. A page enters the index when it's published, so after the change goes
live, the site's existing pages need publishing (or indexing) once.

## Next: Related

"More on Healthcare": a few published pages sharing the most tags with this one, as cards, from the
same tags sheet, index and helper.

## Testing

- `test/blocks/tags.test.js` and `test/blocks/tag-list.test.js` (Chrome, web-test-runner):
  - the Tags block: head tags in taxonomy order with their groups; headings, unknown tags and repeats
    left out; the link; both looks and a typed label; a page without tags
  - the tag page: a tag's published pages including tags under it, newest first; ten at a time and
    Show more (25 pages); the directory with a linked group heading and counts, leaving out a tagged
    draft; a tag not in the taxonomy

  With the taxonomy tests, 46 pass.
- A stand-in page with the Avanade styles: both Tags looks; a tag's page and the directory.
- EW on `accenture-eds/tags-sandbox` (2026-12-11), by Tracy: the Tags block (grouped, inline, a
  label) on `/`; the shared tag page (directory, a tag's page, a tag not found), after the index was
  added there and `/tags` and `/` were published.
