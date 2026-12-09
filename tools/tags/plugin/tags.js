// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';
import {
  parseTaxonomy, label, search, pageUrl, pageName, pagePath, readTags, writeTags, movedFrom,
  recordPage, rebaseTags,
} from '../shared/taxonomy.js';
import {
  readSheet, writeSheet, readPage, pageInfo, findPage, sheetState, publish,
} from '../shared/api.js';

// where the sheets live, overridable per site from the library entry's path
const params = new URLSearchParams(window.location.search);
const TAXONOMY = params.get('taxonomy') || '/tagging/taxonomy.json';
const SHEET = params.get('sheet') || '/tagging/metadata-tags.json';
const PAGES = params.get('pages') || '/tagging/tags-pages.json';

const root = document.querySelector('.tags');
const $ = (selector) => root.querySelector(selector);
const input = $('#tag-search');
const browser = $('.tags-browser');
const results = $('.tags-results');
const chips = $('.tags-chips');
const warning = $('.tags-warning');
const status = $('.tags-status');
const saveBtn = $('[data-action="save"]');
const publishBtn = $('[data-action="publish"]');

let taxonomy = parseTaxonomy([]);
let site;
let daFetch;
let url;
let saved = [];
// this page's tags as last read (a moved page's, at its old address), and the taxonomy as read
let base = [];
let taxonomyText = '';
let state = 'none';
let pageHasTagsRow = false;
let pageId = '';
let moved = '';
let stale = false;
let newHome;
let trail = [];
const selected = new Set();

const say = (text) => { status.textContent = text; };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== false && value !== undefined) node.setAttribute(key, value === true ? '' : value);
  });
  node.append(...children);
  return node;
}

function checkbox(tag, extra) {
  return el(
    'label',
    { class: 'tags-check', title: tag.description || undefined },
    el('input', {
      type: 'checkbox', 'data-id': tag.id, 'data-key': true, checked: selected.has(tag.id),
    }),
    el('span', { class: 'tags-name' }, tag.name),
    ...(extra || []),
  );
}

function renderBrowser() {
  const columns = [taxonomy.namespaces, ...trail.map((node) => node.children)];
  browser.replaceChildren(...columns.map((nodes, depth) => {
    const list = el('ul', { class: 'tags-column', 'aria-label': depth ? trail[depth - 1].name : 'Namespaces' });
    nodes.forEach((node, index) => {
      const isOpen = trail[depth] === node;
      const opener = node.children.length && el('button', {
        type: 'button',
        class: 'tags-open',
        'data-depth': depth,
        'data-index': index,
        'data-key': !depth,
        'aria-expanded': isOpen ? 'true' : 'false',
        'aria-label': depth ? `Open ${node.name}` : node.name,
        title: !depth && node.description ? node.description : undefined,
      }, depth ? '›' : node.name);
      list.append(el('li', { class: isOpen ? 'is-open' : undefined }, ...(depth ? [checkbox(node)] : []), opener || ''));
    });
    return list;
  }));
}

function renderResults() {
  const found = search(taxonomy.tags, input.value);
  results.replaceChildren(...(found.length
    ? found.map((tag) => el('li', {}, checkbox(tag, [
      el('span', { class: 'tags-crumb' }, [tag.namespace.name, ...tag.path.slice(0, -1)].join(' › ')),
      tag.description ? el('span', { class: 'tags-desc' }, tag.description) : '',
    ])))
    : [el('li', { class: 'tags-empty' }, 'No tags match.')]));
}

// The page moved (in another tab, say) while this editor still has its old address, which is
// what the editor gives the plugin. Reopening Tags here doesn't help; opening the page at its new
// address does, so look it up by ID and link to it.
function renderStale() {
  const box = $('.tags-stale');
  box.hidden = !stale;
  if (!stale) return;
  const editLink = (to) => `https://da.live/edit#/${site.org}/${site.repo}${pagePath(to).replace(/\.html$/, '')}`;
  let where = 'Open the page from the file list to tag it.';
  // undefined: not looked yet; null: looking; '': not found; else the new address
  if (pageId && [undefined, null].includes(newHome)) where = 'Looking for its new address…';
  if (newHome) {
    where = el(
      'span',
      {},
      `It's now at ${newHome}. `,
      el('a', { href: editLink(newHome), target: '_blank', rel: 'noopener' }, 'Open it there ↗'),
    );
  }
  if (newHome === '') where = 'It isn\'t anywhere in the site any more, so it was probably deleted.';
  box.replaceChildren(
    el('strong', {}, '⚠️ This page isn\'t at this address any more. '),
    'It changed in another tab, and this editor still has the old address. ',
    where,
  );
}
// redrawing replaces the lists, so focus goes back to the same tag or opener afterwards
function focusKey(node) {
  if (node?.dataset?.id) return `[data-id="${CSS.escape(node.dataset.id)}"]`;
  if (node?.matches?.('.tags-open')) return `.tags-open[data-depth="${node.dataset.depth}"][data-index="${node.dataset.index}"]`;
  return null;
}

function render() {
  const active = document.activeElement;
  const key = focusKey(active);
  const searching = Boolean(input.value.trim());
  browser.hidden = searching;
  results.hidden = !searching;
  if (searching) renderResults(); else renderBrowser();
  if (key && !root.contains(active)) root.querySelector(key)?.focus();

  chips.replaceChildren(...[...selected].map((id) => {
    const tag = taxonomy.byId.get(id);
    const name = tag ? label(tag) : id;
    return el(
      'li',
      { class: tag ? undefined : 'is-unknown', title: tag ? `${tag.namespace.name} › ${name}` : `${id} isn't in the taxonomy` },
      el('span', {}, tag ? tag.name : `${id} (not in the taxonomy)`),
      el('button', { type: 'button', 'data-remove': id, 'aria-label': `Remove ${name}` }, '×'),
    );
  }));
  $('.tags-count').textContent = selected.size ? `(${selected.size})` : '';
  $('.tags-none').hidden = selected.size > 0;

  const unknown = [...selected].filter((id) => !taxonomy.byId.has(id)).length;
  renderStale();
  const warnings = [
    pageHasTagsRow && 'This page also has a Tags row in its Metadata table. That row wins over the tags saved here, so remove it from the page.',
    unknown && `${unknown} tag${unknown > 1 ? 's are' : ' is'} no longer in the taxonomy (renamed or deleted). Remove ${unknown > 1 ? 'them' : 'it'}, or add ${unknown > 1 ? 'them' : 'it'} back in the Tags app.`,
  ].filter(Boolean);
  warning.textContent = warnings.join(' ');
  warning.hidden = !warnings.length;

  const note = $('.tags-note');
  note.textContent = moved ? `↪ This page used to be at ${moved}. Its tags have been brought over: click Save tags to keep them here.` : '';
  note.hidden = !moved || stale;

  const dirty = saved.length !== selected.size || saved.some((id) => !selected.has(id));
  saveBtn.disabled = !daFetch || !dirty || stale;
  publishBtn.disabled = !daFetch || dirty || state !== 'pending';
}

function toggle(id, on = !selected.has(id)) {
  if (on) selected.add(id); else selected.delete(id);
  render();
}

function focusIn(depth, index = 0) {
  const keys = browser.children[depth]?.querySelectorAll('[data-key]');
  keys?.[Math.max(0, Math.min(index, keys.length - 1))]?.focus();
}

function open(depth, index) {
  const columns = [taxonomy.namespaces, ...trail.map((node) => node.children)];
  trail = [...trail.slice(0, depth), columns[depth][index]];
  render();
  // the new column may be past the edge: show all of it
  browser.scrollLeft = browser.scrollWidth;
  focusIn(depth + 1);
}

// The editor gives a plugin the page's address once, when it opens, and never says when it
// changes. So before saving, and whenever the author comes back to the plugin, check the page is
// still at that address and is the same page; if not, saving would put its tags at the old one.
let checking;
function checkStillHere() {
  checking ??= (async () => {
    try {
      const info = await pageInfo(daFetch, site, pagePath(url));
      stale = !info.exists || Boolean(pageId && info.id !== pageId);
    } catch {
      // can't tell (offline, say): leave it as it was rather than block the author
    }
    checking = undefined;
    if (stale) {
      render();
      // it sits above the lists, so bring it into view if the author has scrolled down
      $('.tags-stale').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    if (stale && pageId && newHome === undefined) {
      newHome = null;
      findPage(daFetch, site, pageId)
        .then((path) => { newHome = path ? pageUrl(path) : ''; })
        .catch(() => { newHome = undefined; })
        .finally(render);
    }
    return !stale;
  })();
  return checking;
}

// the same place in the columns after the taxonomy is re-read, as far as it still exists
function retrail(old) {
  const next = [];
  old.every((node, depth) => {
    const nodes = depth ? next[depth - 1].children : taxonomy.namespaces;
    const match = nodes.find((n) => (depth ? n.id === node.id : n.name === node.name));
    if (match) next.push(match);
    return match;
  });
  return next;
}

// The Tags app or another tab may have changed the taxonomy or this page's tags since Tags opened
// (merged a tag, say). Catch up, keeping the author's unsaved ticks, so Save can't put back what
// was changed. Resolves to the tags sheet's rows and whether anything changed.
let refreshing;
function refresh() {
  refreshing ??= (async () => {
    try {
      const [taxonomyRows, rows, sheet] = await Promise.all([
        readSheet(daFetch, site, TAXONOMY),
        readSheet(daFetch, site, SHEET),
        sheetState(daFetch, site, SHEET),
      ]);
      const text = JSON.stringify(taxonomyRows);
      const latest = readTags(rows, moved || url);
      const before = [...selected];
      const next = rebaseTags(base, before, latest);
      const changed = text !== taxonomyText
        || next.length !== before.length || next.some((id) => !before.includes(id));
      if (text !== taxonomyText) {
        taxonomyText = text;
        taxonomy = parseTaxonomy(taxonomyRows);
        trail = retrail(trail);
      }
      selected.clear();
      next.forEach((id) => selected.add(id));
      base = latest;
      if (!moved) saved = latest;
      // redraw only when needed: replacing the lists mid-click would lose the click
      const redraw = changed || sheet !== state;
      state = sheet;
      if (changed) say('Updated with changes made in the Tags app or another tab since Tags opened.');
      if (redraw) render();
      return { rows, changed };
    } finally {
      refreshing = undefined;
    }
  })();
  return refreshing;
}

async function save() {
  saveBtn.disabled = true;
  say('Saving…');
  if (!(await checkStillHere())) {
    say('');
    render();
    return;
  }
  try {
    // re-read first, so tags another author saved for another page in the meantime survive;
    // a moved page's tags leave its old address
    const { rows, changed: caughtUp } = await refresh();
    const next = writeTags(rows, url, [...selected]);
    await writeSheet(daFetch, site, SHEET, moved ? writeTags(next, moved, []) : next);
    // remember which page is at this address, so its tags can follow it if it moves
    if (pageId) {
      const pages = await readSheet(daFetch, site, PAGES);
      const updated = recordPage(pages, url, pageId);
      const changed = JSON.stringify(updated) !== JSON.stringify(pages);
      if (changed) await writeSheet(daFetch, site, PAGES, updated);
    }
    const from = moved;
    moved = '';
    saved = [...selected];
    base = saved;
    state = 'pending';
    say(`Saved${from ? `, and moved this page's tags from ${from}` : ''}. ${caughtUp ? 'Tags changed elsewhere since Tags opened were kept too. ' : ''}Not live yet: click Publish tags to show them on the site.`);
  } catch (error) {
    say(error.message);
  }
  render();
}

async function publishTags() {
  publishBtn.disabled = true;
  say('Publishing…');
  try {
    await publish(daFetch, site, SHEET);
    state = 'live';
    say('Published. The tags are live.');
  } catch (error) {
    say(error.message);
  }
  render();
}

root.addEventListener('change', (e) => {
  if (e.target.matches('input[data-id]')) toggle(e.target.dataset.id, e.target.checked);
});

root.addEventListener('click', (e) => {
  const remove = e.target.closest('[data-remove]');
  if (remove) toggle(remove.dataset.remove, false);
  const opener = e.target.closest('.tags-open');
  if (opener) open(Number(opener.dataset.depth), Number(opener.dataset.index));
  if (e.target.closest('[data-action="save"]')) save();
  if (e.target.closest('[data-action="publish"]')) publishTags();
});

input.addEventListener('input', render);

// coming back to the plugin: its window gets focus, its tab shows again, or the author clicks in
// it (a click doesn't refocus a plugin that kept focus while the author was elsewhere). At most
// every few seconds, so ticking several tags doesn't re-read everything each time.
let lastCheck = 0;
const recheck = () => {
  if (!daFetch || stale || Date.now() - lastCheck < 3000) return;
  lastCheck = Date.now();
  checkStillHere();
  refresh().catch(() => {});
};
window.addEventListener('focus', recheck);
document.addEventListener('pointerdown', recheck);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') recheck();
});
input.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && input.value) {
    e.preventDefault();
    input.value = '';
    render();
  }
});

// arrow keys move through a column and between columns; Enter ticks like Space does
browser.addEventListener('keydown', (e) => {
  const column = e.target.closest('.tags-column');
  if (!column || !e.target.matches('[data-key]')) return;
  const depth = [...browser.children].indexOf(column);
  const keys = [...column.querySelectorAll('[data-key]')];
  const index = keys.indexOf(e.target);
  const item = e.target.closest('li');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') focusIn(depth, index + (e.key === 'ArrowDown' ? 1 : -1));
  else if (e.key === 'ArrowRight') {
    const opener = item.querySelector('.tags-open');
    if (opener) open(depth, Number(opener.dataset.index));
  } else if (e.key === 'ArrowLeft' && depth) {
    trail = trail.slice(0, depth);
    render();
    focusIn(depth - 1, [...browser.children[depth - 1].children].findIndex((li) => li.classList.contains('is-open')));
  } else if (e.key === 'Enter' && e.target.type === 'checkbox') toggle(e.target.dataset.id);
  else return;
  e.preventDefault();
});

function hasTagsRow(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.metadata > div')].some((row) => row.children[0]?.textContent.trim().toLowerCase() === 'tags'
    && row.children[1]?.textContent.trim());
}

(async function init() {
  const sdk = await Promise.race([DA_SDK, new Promise((resolve) => { setTimeout(resolve, 3000); })])
    .catch(() => undefined);
  if (!sdk?.context?.path) {
    say('Open Tags from the library panel while editing a page.');
    root.removeAttribute('aria-busy');
    return;
  }
  const { context, actions } = sdk;
  daFetch = actions.daFetch;
  site = { org: context.org, repo: context.repo };
  url = pageUrl(context.path);
  // both lines are cut to fit the dialog, so the full text is on hover too
  const showPage = (name) => {
    Object.assign($('.tags-page-name'), { textContent: name, title: name });
    Object.assign($('.tags-page-url'), { textContent: url, title: url });
  };
  showPage(pageName(url));
  try {
    const [taxonomyRows, rows, page, sheet, pages] = await Promise.all([
      readSheet(daFetch, site, TAXONOMY),
      readSheet(daFetch, site, SHEET),
      readPage(daFetch, site, context.path),
      sheetState(daFetch, site, SHEET),
      readSheet(daFetch, site, PAGES),
    ]);
    taxonomy = parseTaxonomy(taxonomyRows);
    taxonomyText = JSON.stringify(taxonomyRows);
    saved = readTags(rows, url);
    base = saved;
    saved.forEach((id) => selected.add(id));
    state = sheet;
    pageId = page.id;
    pageHasTagsRow = hasTagsRow(page.html);
    showPage(pageName(url, page.html));
    // no tags here, but this page was tagged at another address: it moved, so offer its tags,
    // unless another page has since taken that address
    const from = !saved.length && movedFrom(pages, pageId, url);
    const oldTags = from ? readTags(rows, from) : [];
    if (oldTags.length && !(await pageInfo(daFetch, site, pagePath(from))).exists) {
      moved = from;
      base = oldTags;
      oldTags.forEach((id) => selected.add(id));
    }
    if (taxonomy.namespaces.length === 1) trail = [taxonomy.namespaces[0]];
    if (!taxonomy.tags.length) say('There are no tags yet. Add some in the Tags app first.');
    else if (state === 'pending') say('Saved tag changes on this site aren\'t live yet. Click Publish tags to show them.');
  } catch (error) {
    say(error.message);
  }
  render();
  root.removeAttribute('aria-busy');
  lastCheck = Date.now();
  input.focus();
}());
