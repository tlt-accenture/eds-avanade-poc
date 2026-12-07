// The taxonomy sheet keeps Adobe's Tags app columns (Namespace / Category / Tag / Description),
// so both tools can edit it, plus an optional ID column. A tag's ID is what pages store: it
// stays put when the tag's name changes. Rows without an ID get one built from the names.

export const slug = (text) => text.toLowerCase().replace(/&/g, ' ')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const cell = (row, key) => String(row[key] ?? '').trim();

export function parseTaxonomy(rows) {
  const namespaces = [];
  let ns;

  const childOf = (parent, name) => {
    let node = parent.children.find((child) => child.name === name);
    if (!node) {
      node = {
        name, description: '', children: [], parent, namespace: ns,
      };
      parent.children.push(node);
    }
    return node;
  };

  rows.forEach((row) => {
    const nsName = cell(row, 'Namespace');
    if (nsName) {
      ns = namespaces.find((n) => n.name === nsName);
      if (!ns) {
        ns = { name: nsName, description: '', children: [] };
        namespaces.push(ns);
      }
      if (!cell(row, 'Tag') && !cell(row, 'Category')) {
        ns.description = cell(row, 'Description') || ns.description;
        return;
      }
    }
    if (!ns) return;
    const names = [...cell(row, 'Category').split('/'), cell(row, 'Tag')].map((n) => n.trim()).filter(Boolean);
    if (!names.length) return;
    const node = names.reduce(childOf, ns);
    node.description = cell(row, 'Description') || node.description;
    if (cell(row, 'ID')) node.id = cell(row, 'ID');
  });

  const tags = [];
  const walk = (node, trail) => {
    const path = [...trail, node.name];
    node.path = path;
    node.id ||= `${slug(node.namespace.name)}:${path.map(slug).join('/')}`;
    tags.push(node);
    node.children.forEach((child) => walk(child, path));
  };
  namespaces.forEach((n) => n.children.forEach((child) => walk(child, [])));

  return { namespaces, tags, byId: new Map(tags.map((tag) => [tag.id, tag])) };
}

export const label = (tag) => tag.path.join(' › ');

export function search(tags, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return tags.filter((tag) => {
    const text = [tag.namespace.name, ...tag.path, tag.description].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

// The tags sheet is a bulk metadata sheet: one row per page, URL plus Tags. Other columns a
// site adds are left alone.

export const pageUrl = (path) => {
  const url = path.replace(/\.html$/, '').replace(/\/index$/, '/');
  return url.startsWith('/') ? url : `/${url}`;
};

export const splitTags = (value) => String(value ?? '').split(',').map((id) => id.trim()).filter(Boolean);

export const readTags = (rows, url) => splitTags(rows.find((row) => row.URL === url)?.Tags);

export function writeTags(rows, url, ids) {
  const value = ids.join(', ');
  const at = rows.findIndex((row) => row.URL === url);
  if (at < 0) return ids.length ? [...rows, { URL: url, Tags: value }] : rows;
  const keepsOther = Object.entries(rows[at]).some(([key, v]) => !['URL', 'Tags'].includes(key) && String(v).trim());
  if (!ids.length && !keepsOther) return rows.filter((_, i) => i !== at);
  return rows.map((row, i) => (i === at ? { ...row, Tags: value } : row));
}
