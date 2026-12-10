// The taxonomy sheet keeps Adobe's Tags app columns (Namespace / Category / Tag / Description),
// so both tools can edit it, plus an ID column. A tag's ID is what pages store: it stays put when
// the tag's name changes or it moves. Rows without an ID get one built from the names, and the
// app writes it into the sheet on save, so it stays put from then on.

export const COLUMNS = ['Namespace', 'Category', 'Tag', 'Description', 'ID'];

export const slug = (text) => text.toLowerCase().replace(/&/g, ' ')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

const cell = (row, key) => String(row[key] ?? '').trim();

// cells in columns a site added; they travel with their tag
const extras = (row) => Object.fromEntries(Object.entries(row)
  .filter(([key]) => !COLUMNS.includes(key)));

export const builtId = (namespace, path) => `${slug(namespace.name)}:${path.map(slug).join('/')}`;

// paths, the flat list and the ID lookup, refreshed after any edit; IDs already set never change.
// A tag added in the app (`fresh`) gets its ID when it's first saved, from its final name.
export function index(namespaces) {
  const tags = [];
  const byId = new Map();
  const duplicates = [];
  const walk = (node, parent, namespace, trail) => {
    Object.assign(node, { parent, namespace, path: [...trail, node.name] });
    if (!node.fresh) {
      node.id ||= builtId(namespace, node.path);
      if (byId.has(node.id)) duplicates.push(node);
      else byId.set(node.id, node);
    }
    tags.push(node);
    node.children.forEach((child) => walk(child, node, namespace, node.path));
  };
  namespaces.forEach((ns) => ns.children.forEach((child) => walk(child, ns, ns, [])));
  return {
    namespaces, tags, byId, duplicates,
  };
}

export function parseTaxonomy(rows) {
  const namespaces = [];
  let ns;

  const childOf = (parent, name) => {
    let node = parent.children.find((child) => child.name === name);
    if (!node) {
      node = {
        name, description: '', children: [], extra: {},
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
        ns = {
          name: nsName, description: '', children: [], extra: {},
        };
        namespaces.push(ns);
      }
      if (!cell(row, 'Tag') && !cell(row, 'Category')) {
        ns.description = cell(row, 'Description') || ns.description;
        ns.extra = { ...ns.extra, ...extras(row) };
        return;
      }
    }
    if (!ns) return;
    const names = [...cell(row, 'Category').split('/'), cell(row, 'Tag')].map((n) => n.trim()).filter(Boolean);
    if (!names.length) return;
    const node = names.reduce(childOf, ns);
    node.description = cell(row, 'Description') || node.description;
    node.extra = { ...node.extra, ...extras(row) };
    if (cell(row, 'ID')) node.id = cell(row, 'ID');
  });

  return index(namespaces);
}

// back to sheet rows: a namespace row, then one row per tag with its parents' path in Category
// (the shape Adobe's app writes), every ID filled in, and the site's extra columns kept
export function serializeTaxonomy(namespaces) {
  const rows = [];
  const add = (cells, extra) => rows.push({ ...cells, ...extra });
  const walk = (node, trail) => {
    add({
      Namespace: '', Category: trail.join('/'), Tag: node.name, Description: node.description, ID: node.id,
    }, node.extra);
    node.children.forEach((child) => walk(child, [...trail, node.name]));
  };
  namespaces.forEach((ns) => {
    add({
      Namespace: ns.name, Category: '', Tag: '', Description: ns.description, ID: '',
    }, ns.extra);
    ns.children.forEach((child) => walk(child, []));
  });
  const columns = [...new Set([...COLUMNS, ...rows.flatMap((row) => Object.keys(row))])];
  return rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? ''])));
}

// an ID for a new tag that no tag has, even one renamed away from that name
export function uniqueId(namespace, path, taken) {
  const base = builtId(namespace, path);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

// why a name can't be used here, or '' when it can
export function nameProblem(name, siblings, self) {
  const trimmed = name.trim();
  if (!trimmed) return 'Give it a name.';
  if (/[:/,]/.test(trimmed)) return 'Names can\'t contain : / or , (they separate parts of a tag).';
  const taken = siblings.some((s) => s !== self && s.name.toLowerCase() === trimmed.toLowerCase());
  if (taken) return `There's already a "${trimmed}" here.`;
  return '';
}

export const descendants = (node) => node.children
  .flatMap((child) => [child, ...descendants(child)]);

// A heading only groups other tags (Industry): authors pick what's inside it, not the heading.
// A required heading needs at least one of those on every page. Both are taxonomy columns, kept
// as "yes", so Adobe's app leaves them alone.
const yes = (value) => /^(yes|true|x|1)$/i.test(String(value ?? '').trim());
export const isHeading = (tag) => yes(tag.extra?.Heading);
export const isRequired = (tag) => isHeading(tag) && yes(tag.extra?.Required);

// the required headings a page's tags leave empty
export function missingRequired(tags, ids) {
  const picked = new Set(ids);
  return tags.filter(isRequired)
    .filter((heading) => !descendants(heading).some((tag) => picked.has(tag.id)));
}

export const label = (tag) => tag.path.join(' › ');

export function search(tags, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const typed = words.join(' ');
  // the tag you most likely mean comes first: its name, then a name that starts with what you
  // typed, then a word in the name that does, then the rest; the taxonomy's order within each
  const rank = (tag) => {
    const name = tag.name.toLowerCase();
    if (name === typed) return 0;
    if (name.startsWith(typed)) return 1;
    if (name.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(words[0]))) return 2;
    return 3;
  };
  return tags.filter((tag) => {
    const text = [tag.namespace.name, ...tag.path, tag.description].join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  }).map((tag) => [rank(tag), tag]).sort((a, b) => a[0] - b[0]).map(([, tag]) => tag);
}

// The tags sheet is a bulk metadata sheet: one row per page, URL plus Tags. Other columns a
// site adds are left alone.

export const pageUrl = (path) => {
  const url = path.replace(/\.html$/, '').replace(/\/index$/, '/');
  return url.startsWith('/') ? url : `/${url}`;
};

// what to call a page, since a bare "/" reads like a missing value: "Home page" for the site's
// root, otherwise its main heading, the title in its Metadata table, or its address in words
export function pageName(url, html = '') {
  if (url === '/') return 'Home page';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const heading = doc.querySelector('h1')?.textContent.trim();
  if (heading) return heading;
  const titleRow = [...doc.querySelectorAll('.metadata > div')]
    .find((row) => row.children[0]?.textContent.trim().toLowerCase() === 'title');
  const title = titleRow?.children[1]?.textContent.trim();
  if (title) return title;
  const last = decodeURIComponent(url.split('/').filter(Boolean).pop() || '')
    .replace(/[-_]+/g, ' ').trim();
  return url.endsWith('/') ? `${last} home page` : last;
}

// a page in a list of addresses
export const pageLabel = (url) => (url === '/' ? 'Home page (/)' : url);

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

// which pages carry each tag ID
export function usage(rows) {
  const pages = new Map();
  rows.forEach((row) => splitTags(row.Tags).forEach((id) => {
    if (!pages.has(id)) pages.set(id, new Set());
    pages.get(id).add(row.URL);
  }));
  return pages;
}

// Suggested tags: a tag's name and its keywords (a Keywords column, commas between) looked for
// as whole words in the page, so "AI" doesn't match "certain". A word also matches its plural
// ("hospital", "hospitals"), and a plural tag its singular ("Events", "event"). A match in the
// title counts three times, in a heading twice. Never headings, or the tags in `skip`.
export const keywords = (tag) => String(tag.extra?.Keywords ?? '').split(',').map((k) => k.trim()).filter(Boolean);
const words = (text) => String(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
const forms = (word) => {
  const all = [word, `${word}s`, `${word}es`];
  if (word.endsWith('y')) all.push(`${word.slice(0, -1)}ies`);
  if (word.length > 4 && word.endsWith('s')) all.push(word.slice(0, -1));
  return all;
};
const count = (text, term) => {
  const want = words(term).map(forms);
  if (!want.length) return 0;
  let n = 0;
  for (let i = 0; i + want.length <= text.length; i += 1) {
    if (want.every((ok, j) => ok.includes(text[i + j]))) n += 1;
  }
  return n;
};

export function suggestTags(tags, page, skip = new Set(), max = 5) {
  const parts = [[words(page.title), 3], [words(page.headings), 2], [words(page.body), 1]];
  const scored = tags.filter((tag) => !skip.has(tag.id) && !isHeading(tag)).map((tag) => {
    const matches = [tag.name, ...keywords(tag)].map((term) => {
      const found = parts.map(([text, weight]) => [count(text, term), weight]);
      return {
        term,
        times: found.reduce((sum, [n]) => sum + n, 0),
        score: found.reduce((sum, [n, weight]) => sum + n * weight, 0),
      };
    }).filter((m) => m.times);
    return { tag, matches, score: matches.reduce((sum, m) => sum + m.score, 0) };
  });
  return scored.filter((s) => s.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, max);
}

// an author's recent tags, newest first: the ones just added go to the front, once each
export function rememberRecent(recent, added, keep = 20) {
  return [...new Set([...added, ...recent])].slice(0, keep);
}

// the tags on the most pages, most first (the sheet's order breaks a tie)
export function mostUsed(rows) {
  return [...usage(rows)].sort((a, b) => b[1].size - a[1].size).map(([id]) => id);
}

// pages tagged with a tag, or with it or any tag under it
export function pagesFor(tag, used, withChildren = false) {
  const ids = [tag, ...(withChildren ? descendants(tag) : [])].map((t) => t.id);
  return [...new Set(ids.flatMap((id) => [...(used.get(id) || [])]))].sort();
}

// the page's source file for its URL: / is /index.html, /en-us/ is /en-us/index.html
export const pagePath = (url) => `${url.endsWith('/') ? `${url}index` : url}.html`;

// moves a page's tags to its new address, merged with any it already has there
export function moveTags(rows, from, to) {
  const merged = [...new Set([...readTags(rows, to), ...readTags(rows, from)])];
  return writeTags(writeTags(rows, to, merged), from, []);
}

// The page index is a private helper sheet (never published, so never in a page's head): which
// EW page ID was last seen at which URL, so tags can follow a page that's moved or renamed.

export const PAGE_ID = 'Page ID';

// the address a page with this ID was tagged at before, when it isn't this one
export const movedFrom = (pages, id, url) => (id
  ? pages.find((row) => row[PAGE_ID] === id && row.URL !== url)?.URL || '' : '');

// records that the page with this ID is at this URL, replacing what was known about either
export function recordPage(pages, url, id) {
  const rest = pages.filter((row) => row.URL !== url && row[PAGE_ID] !== id);
  return id ? [...rest, { URL: url, [PAGE_ID]: id }] : rest;
}

export const forgetPage = (pages, url) => pages.filter((row) => row.URL !== url);

// merging a tag into another: every page with `from` gets `to` instead (once, if it had both)
export function mergeTagRows(rows, from, to) {
  return rows.map((row) => {
    const ids = splitTags(row.Tags);
    if (!ids.includes(from)) return row;
    return { ...row, Tags: [...new Set(ids.map((id) => (id === from ? to : id)))].join(', ') };
  });
}

// a deleted tag, and the tags inside it, leave every page that had them
export function removeTagRows(rows, ids) {
  return rows.flatMap((row) => {
    const tags = splitTags(row.Tags);
    if (!tags.some((id) => ids.includes(id))) return [row];
    return writeTags([row], row.URL, tags.filter((id) => !ids.includes(id)));
  });
}

// tags on pages that aren't in the taxonomy (deleted in Adobe's app, say), each with its pages
export function unknownTags(rows, known) {
  const pages = usage(rows);
  return [...pages.keys()].filter((id) => !known.has(id)).sort()
    .map((id) => ({ id, urls: [...pages.get(id)].sort() }));
}

// A page's tags changed elsewhere (a merge, say) while an author had it open: start from the
// latest, then reapply what the author ticked or unticked since `saved` was read.
export function rebaseTags(saved, selected, latest) {
  const added = selected.filter((id) => !saved.includes(id));
  const removed = saved.filter((id) => !selected.includes(id));
  return [...new Set([...latest, ...added])].filter((id) => !removed.includes(id));
}
