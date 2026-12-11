import { pageTags } from '../../tools/tags/shared/page-tags.js';

const link = ({ tag, href }) => {
  const li = document.createElement('li');
  const a = document.createElement('a');
  a.href = href;
  a.textContent = tag.name;
  li.append(a);
  return li;
};

const list = (items) => {
  const ul = document.createElement('ul');
  ul.append(...items.map(link));
  return ul;
};

// The page's own tags, as links to the shared tag page. Grouped by the taxonomy's first level
// (Industry, Service…), or one line with "Tags (inline)". Text in the block replaces the label.
// A page without tags shows nothing.
export default async function init(el) {
  const label = el.textContent.trim();
  const tags = await pageTags();
  if (!tags.length) {
    el.remove();
    return;
  }
  const nav = document.createElement('nav');
  nav.ariaLabel = label || 'Tags';
  if (el.classList.contains('inline')) {
    const name = document.createElement('span');
    name.className = 'tags-label';
    name.textContent = `${label || 'Tags'}:`;
    nav.append(name, list(tags));
  } else {
    if (label) {
      const heading = document.createElement('p');
      heading.className = 'tags-label';
      heading.textContent = label;
      nav.append(heading);
    }
    const groups = Map.groupBy(tags, (item) => item.group);
    groups.forEach((items, group) => {
      const div = document.createElement('div');
      div.className = 'tags-group';
      const name = document.createElement('p');
      name.className = 'tags-group-name';
      name.textContent = group;
      div.append(name, list(items));
      nav.append(div);
    });
  }
  el.replaceChildren(nav);
}
