import { usage } from '../../tools/tags/shared/taxonomy.js';
import {
  pageTags, loadTaxonomy, readSheet, tagLink, loadCardImage, TAGS_SHEET, INDEX,
} from '../../tools/tags/shared/page-tags.js';

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => { node[key] = value; });
  node.append(...children);
  return node;
};

// optional rows, each a name and a value cell: Title, Count, Tag and Pages
const settings = (block) => Object.fromEntries([...block.children]
  .map((row) => [...row.children])
  .filter((cells) => cells.length > 1 && cells[0].textContent.trim())
  .map(([name, value]) => [name.textContent.trim().toLowerCase(), value]));

// a tag by its name, or its path ("Topic / Logistics") when two tags share a name
const findTag = (tags, typed) => {
  const want = typed.toLowerCase().split('/').map((part) => part.trim()).join(' / ');
  return tags.find((tag) => tag.path.join(' / ').toLowerCase() === want)
    || tags.find((tag) => tag.name.toLowerCase() === want);
};

// for authors only, on the preview site: why the block isn't doing what its rows ask
const preview = () => /\.aem\.page$|^localhost$/.test(window.location.hostname);

// the index's image at card size
const cardImage = (src) => {
  const url = new URL(src, window.location.href);
  url.searchParams.set('width', '750');
  url.searchParams.set('format', 'webply');
  return `${url.pathname}${url.search}`;
};

// Edge Delivery gives a page without an image /default-meta-image.png, which many sites don't have
const ownImage = (src) => (src && !/\/default-meta-image\./.test(src) ? src : '');

// The page's own image, else the site's card image (an author keeps it on /tagging/card-image).
// An image that won't load gives way to the card image, then to the card's grey placeholder.
const image = (own, fallback) => {
  const src = own || fallback;
  if (!src) return '';
  const img = el('img', {
    src: cardImage(src), alt: '', loading: 'lazy', width: 750, height: 422,
  });
  img.addEventListener('error', () => {
    if (own && fallback) img.replaceWith(image('', fallback));
    else img.remove();
  }, { once: true });
  return img;
};

const card = (page, fallback) => el(
  'li',
  { className: 'related-card' },
  image(ownImage(page.image), fallback),
  el('h3', {}, el('a', { href: page.path }, page.title || page.path)),
  page.description ? el('p', {}, page.description) : '',
);

// Other published pages sharing this page's tags, as cards: pages the author chose first, then
// the most tags in common, then the newest. A Tag row narrows the automatic picks to one tag. Which
// pages have which tags comes from the tags sheet, their title, description and image from the
// query index, so only published pages show. A page with nothing related shows nothing.
export default async function init(block) {
  const rows = settings(block);
  const text = (name) => rows[name]?.textContent.trim() || '';
  const max = Math.max(1, parseInt(text('count'), 10) || 3);
  const [mine, sheet, index, fallback, { tags }] = await Promise.all([
    pageTags(), readSheet(TAGS_SHEET), readSheet(INDEX), loadCardImage(), loadTaxonomy(),
  ]);
  const here = window.location.pathname;
  const published = new Map(index.map((page) => [page.path, page]));
  const used = usage(sheet);

  // the Tag row, if set and found, replaces the page's own tags for the automatic picks
  const typed = text('tag');
  const chosenTag = typed ? findTag(tags, typed) : null;
  const basis = chosenTag ? [chosenTag] : mine.map(({ tag }) => tag);

  // the Pages row: the author's pages, in order; unpublished or deleted ones are skipped
  const chosen = [...new Set([...(rows.pages?.querySelectorAll('a[href]') || [])]
    .map((a) => new URL(a.href, window.location.href).pathname))]
    .filter((path) => path !== here && published.has(path));

  const shared = new Map();
  basis.forEach((tag) => (used.get(tag.id) || new Set()).forEach((url) => {
    if (url !== here && published.has(url)) shared.set(url, [...(shared.get(url) || []), tag]);
  }));
  const automatic = [...shared].filter(([url]) => !chosen.includes(url))
    .sort(([a, tagsA], [b, tagsB]) => tagsB.length - tagsA.length
      || Number(published.get(b).lastModified || 0) - Number(published.get(a).lastModified || 0));
  const picked = [...chosen.map((url) => [url, shared.get(url) || []]), ...automatic].slice(0, max);
  if (!picked.length) {
    block.remove();
    return;
  }

  // "See all" goes to the Tag row's tag, or to the tag the cards share most (the page's own tag
  // order breaks a tie); none when no card shares a tag
  const tally = new Map(basis.map((tag) => [tag, 0]));
  picked.forEach(([, shares]) => shares.forEach((tag) => tally.set(tag, tally.get(tag) + 1)));
  const most = (best, entry) => (entry[1] > best[1] ? entry : best);
  const [top, times] = [...tally].reduce(most, [null, 0]);
  const all = chosenTag || (times ? top : null);

  const note = typed && !chosenTag && preview()
    ? el('p', { className: 'related-note' }, `Tag "${typed}" wasn't found, so these are the automatic picks. Check the Tag row.`)
    : '';
  const cards = picked.map(([url]) => card(published.get(url), fallback));
  const seeAll = all
    ? el('p', { className: 'related-all' }, el('a', { href: tagLink(all) }, `See all: ${all.name}`))
    : '';
  block.replaceChildren(
    note,
    el('h2', {}, text('title') || 'Related'),
    el('ul', { className: 'related-cards' }, ...cards),
    seeAll,
  );
}
