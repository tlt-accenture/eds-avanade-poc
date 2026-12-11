// For blocks that show tags to visitors (Tags now, Related later): the page's own tags, with names
// and groups from the published taxonomy. Edge Delivery writes each of a page's tags into its head
// as <meta property="article:tag">, from the tags sheet (bulk metadata).
import { parseTaxonomy, isHeading } from './taxonomy.js';

export const TAXONOMY = '/tagging/taxonomy.json';
// the shared tag page: lists the pages with the tag in its ?tag= parameter
export const TAG_PAGE = '/tags';

export const tagLink = (tag) => `${TAG_PAGE}?tag=${encodeURIComponent(tag.id)}`;

export const pageTagIds = (doc = document) => [...new Set(
  [...doc.head.querySelectorAll('meta[property="article:tag"]')].map((m) => m.content.trim()).filter(Boolean),
)];

let taxonomy;
export function loadTaxonomy() {
  taxonomy ??= fetch(TAXONOMY)
    .then((resp) => (resp.ok ? resp.json() : { data: [] }))
    .then((json) => parseTaxonomy(json.data || []))
    .catch(() => parseTaxonomy([]));
  return taxonomy;
}

// the page's tags in taxonomy order, each with its group (the first level under its namespace,
// like Industry) and its link; tags no longer in the taxonomy, and headings, are left out
export async function pageTags(ids = pageTagIds()) {
  const wanted = new Set(ids);
  const { tags } = await loadTaxonomy();
  return tags.filter((tag) => wanted.has(tag.id) && !isHeading(tag)).map((tag) => ({
    tag,
    group: tag.path.length > 1 ? tag.path[0] : tag.namespace.name,
    href: tagLink(tag),
  }));
}
