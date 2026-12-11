# Tag blocks for visitors

Date: 2026-12-11
Status: the Tags block built and tested in EW (2026-12-11); the shared tag page and Related planned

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

**Known:** until the shared tag page exists, the links lead to "page not found".

## Next: the shared tag page and Related

- **The query index** (on this site, set in the site configuration, with the owner's go-ahead):
  one row per published page with title, description, image and address, so a block can show other
  pages. It's public, so it holds only what the pages already show.
- **Tags from the tags sheet, details from the index.** Publish tags doesn't republish pages, so the
  index keeps a page's old tags until the page itself is published again. The tag page and Related
  read tags from the tags sheet, which is current as soon as tags are published, and only page
  details from the index.
- **The shared tag page:** one page, `/tags`, with a tag-list block that reads `?tag=` and lists the
  pages carrying that tag, newest first.
- **Related:** "More on Healthcare", a few pages sharing the most tags with this one, as cards.

## Testing

- `test/blocks/tags.test.js` (Chrome, web-test-runner): head tags in taxonomy order with their
  groups; headings, unknown tags and repeats left out; the link; both looks and a typed label; a page
  without tags. With the taxonomy tests, 42 pass.
- A stand-in page with the Avanade styles: both looks and a typed label.
- EW on `accenture-eds/tags-sandbox` (2026-12-11), by Tracy: grouped, inline and a label on `/`.
