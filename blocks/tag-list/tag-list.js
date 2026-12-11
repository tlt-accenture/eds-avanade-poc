import { usage, pagesFor, isHeading } from '../../tools/tags/shared/taxonomy.js';
import {
  loadTaxonomy, readSheet, groupOf, tagLink, TAGS_SHEET, INDEX, TAG_PAGE,
} from '../../tools/tags/shared/page-tags.js';

const STEP = 10;

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => { node[key] = value; });
  node.append(...children);
  return node;
};

const count = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;

const dateOf = (seconds) => (Number(seconds)
  ? new Intl.DateTimeFormat(document.documentElement.lang || undefined, { dateStyle: 'long' })
    .format(new Date(Number(seconds) * 1000))
  : '');

// a page in the list: its title as a link, its description and its date
const item = (page) => el(
  'li',
  {},
  el('a', { href: page.path, className: 'tag-list-title' }, page.title || page.path),
  page.description ? el('p', { className: 'tag-list-description' }, page.description) : '',
  page.lastModified ? el('p', { className: 'tag-list-date' }, dateOf(page.lastModified)) : '',
);

// one tag's published pages, newest first, ten at a time
function showTag(block, tag, pages) {
  document.title = `${tag.name} | ${document.title}`;
  const list = el('ul', { className: 'tag-list-pages' });
  const more = el('button', { type: 'button', className: 'tag-list-more' }, 'Show more');
  const shown = el('p', { className: 'tag-list-shown', ariaLive: 'polite' });
  const next = () => {
    list.append(...pages.slice(list.children.length, list.children.length + STEP).map(item));
    more.hidden = list.children.length >= pages.length;
    shown.textContent = pages.length > STEP ? `Showing ${list.children.length} of ${pages.length}` : '';
  };
  more.addEventListener('click', next);
  block.replaceChildren(
    el('h1', {}, tag.name),
    tag.description ? el('p', { className: 'tag-list-intro' }, tag.description) : '',
    el('p', { className: 'tag-list-count' }, count(pages.length)),
    list,
    shown,
    more,
  );
  next();
}

// every tag with published pages, grouped like the Tags block, with how many pages each has; a
// first-level tag holding others (Industry) is its group's heading, a link to all pages under it
function showDirectory(block, tags, pagesOf) {
  const nav = el('nav', { ariaLabel: 'All tags' });
  const isGroup = (tag) => tag.path.length === 1 && tag.children.length > 0;
  const groupTags = new Map(tags.filter(isGroup).map((tag) => [tag.name, tag]));
  const listed = tags.filter((tag) => !isHeading(tag) && !isGroup(tag) && pagesOf(tag).length);
  const groups = Map.groupBy(listed, groupOf);
  const heading = (group) => {
    const tag = groupTags.get(group);
    return tag ? [el('a', { href: tagLink(tag) }, group), ` (${pagesOf(tag).length})`] : [group];
  };
  groups.forEach((members, group) => nav.append(el(
    'div',
    { className: 'tag-list-group' },
    el('h2', {}, ...heading(group)),
    el('ul', {}, ...members.map((tag) => el(
      'li',
      {},
      el('a', { href: tagLink(tag) }, tag.name),
      ` (${pagesOf(tag).length})`,
    ))),
  )));
  block.replaceChildren(el('h1', {}, 'All tags'), groups.size ? nav : el('p', {}, 'No pages are tagged yet.'));
}

// The shared tag page: with ?tag=, the pages carrying that tag or a tag under it; without it,
// every tag. Which pages have a tag comes from the tags sheet; their title, description and date
// from the query index, so only published pages are listed.
export default async function init(block) {
  const id = new URLSearchParams(window.location.search).get('tag');
  const [{ tags, byId }, rows, index] = await Promise.all([
    loadTaxonomy(), readSheet(TAGS_SHEET), readSheet(INDEX),
  ]);
  const used = usage(rows);
  const published = new Map(index.map((page) => [page.path, page]));
  const pagesOf = (tag) => pagesFor(tag, used, true)
    .map((url) => published.get(url)).filter(Boolean);

  if (!id) {
    showDirectory(block, tags, pagesOf);
    return;
  }
  const tag = byId.get(id);
  if (!tag) {
    block.replaceChildren(
      el('h1', {}, 'Tag not found'),
      el('p', {}, 'This tag isn\'t used any more. ', el('a', { href: TAG_PAGE }, 'See all tags')),
    );
    return;
  }
  const newest = (a, b) => Number(b.lastModified || 0) - Number(a.lastModified || 0);
  const pages = pagesOf(tag).sort(newest);
  showTag(block, tag, pages);
}
