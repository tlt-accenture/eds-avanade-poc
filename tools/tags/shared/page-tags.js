// For blocks that show tags to visitors (Tags, the tag page, Related): the page's own tags, with
// names and groups from the published taxonomy, and which published pages carry a tag. Edge
// Delivery writes each of a page's tags into its head as <meta property="article:tag">, from the
// tags sheet (bulk metadata).
import { parseTaxonomy, isHeading } from './taxonomy.js';

export const TAXONOMY = '/tagging/taxonomy.json';
// the tags sheet: which page has which tags, current as soon as tags are published
export const TAGS_SHEET = '/tagging/metadata-tags.json';
// the site's query index: a published page's title, description, image and date
export const INDEX = '/query-index.json';
// the shared tag page: lists the pages with the tag in its ?tag= parameter
export const TAG_PAGE = '/tags';
// a page authors keep one image on: the picture for cards whose page has none of its own
export const CARD_IMAGE = '/tagging/card-image';

// the card image's address, or '' while nobody has set one up
let cardImage;
export function loadCardImage() {
  cardImage ??= fetch(`${CARD_IMAGE}.plain.html`)
    .then((resp) => (resp.ok ? resp.text() : ''))
    .then((html) => {
      const src = new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src');
      return src ? new URL(src, new URL(CARD_IMAGE, window.location.href)).href : '';
    })
    .catch(() => '');
  return cardImage;
}

export const tagLink = (tag) => `${TAG_PAGE}?tag=${encodeURIComponent(tag.id)}`;

// a tag's group: its first level under the namespace (Healthcare → Industry), or the namespace
export const groupOf = (tag) => (tag.path.length > 1 ? tag.path[0] : tag.namespace.name);

// every row of a published sheet, a page of rows at a time; an empty list if it isn't there
const loaded = new Map();
export function readSheet(url) {
  if (!loaded.has(url)) {
    loaded.set(url, (async () => {
      const rows = [];
      for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const resp = await fetch(`${url}?offset=${rows.length}&limit=1000`);
        if (!resp.ok) return rows;
        // eslint-disable-next-line no-await-in-loop
        const { data = [], total = 0 } = await resp.json();
        rows.push(...data);
        if (!data.length || rows.length >= total) return rows;
      }
    })().catch(() => []));
  }
  return loaded.get(url);
}

let taxonomy;
export function loadTaxonomy() {
  taxonomy ??= readSheet(TAXONOMY).then(parseTaxonomy);
  return taxonomy;
}

export const pageTagIds = (doc = document) => [...new Set(
  [...doc.head.querySelectorAll('meta[property="article:tag"]')].map((m) => m.content.trim()).filter(Boolean),
)];

// the page's tags in taxonomy order, each with its group and its link; tags no longer in the
// taxonomy, and headings, are left out
export async function pageTags(ids = pageTagIds()) {
  const wanted = new Set(ids);
  const { tags } = await loadTaxonomy();
  return tags.filter((tag) => wanted.has(tag.id) && !isHeading(tag)).map((tag) => ({
    tag, group: groupOf(tag), href: tagLink(tag),
  }));
}
