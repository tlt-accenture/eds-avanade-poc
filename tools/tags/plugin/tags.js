// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';
import {
  parseTaxonomy, search, pageUrl, pageName, pagePath, readTags, writeTags, movedFrom, recordPage,
  rebaseTags, isHeading, missingRequired, rememberRecent, mostUsed, suggestTags,
} from '../shared/taxonomy.js';
import {
  readSheet, writeSheet, readPage, pageInfo, findPage, sheetState, publish,
} from '../shared/api.js';

// where the sheets live, overridable per site from the library entry's path
const params = new URLSearchParams(window.location.search);
const TAXONOMY = params.get('taxonomy') || '/tagging/taxonomy.json';
const SHEET = params.get('sheet') || '/tagging/metadata-tags.json';
const PAGES = params.get('pages') || '/tagging/tags-pages.json';
// the folder opens this same page in a new tab, as "browse all": the whole screen for the columns
const TAB = params.get('view') === 'browse';

const root = document.querySelector('.tags');
const $ = (selector) => root.querySelector(selector);
const input = $('#tag-search');
const options = $('#tag-options');
const chips = $('.tags-chips');
const main = $('.tags-main');
const browse = $('.tags-browse');
const browseSearch = $('#browse-search');
const browser = $('.tags-browser');
const results = $('.tags-results');
const selectBtn = $('[data-action="select"]');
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
// the browse view's ticks, until Select or Cancel; null while it's closed
let picking = null;
// the dropdown's matching tags, and the one the arrow keys are on
let found = [];
let active = -1;
// the browse tab: the plugin's handle on it, or in the tab, nothing (it talks to window.opener)
let browseTab = null;
// Save tags was clicked with a required heading still empty: the reminder is showing
let asking = false;
// every page's tags, as last read, for the site's most used tags
let sheetRows = [];
// the page's words, for suggestions: its title, headings and text, as last read
let pageWords = { title: '', headings: '', body: '' };
// what the editor gave the plugin for this page, to read it again
let pageSource = '';

const say = (text) => { status.textContent = text; };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== false && value !== undefined) node.setAttribute(key, value === true ? '' : value);
  });
  node.append(...children);
  return node;
}

// AEM's way of writing a tag: its namespace, then its path
const fullName = (tag) => `${tag.namespace.name} : ${tag.path.join(' / ')}`;
const ticks = () => picking || selected;
// the tags this author added lately, remembered in their browser for each site (none if the browser
// keeps nothing, which only means no recent tags)
const recentKey = () => `tags-recent:${site.org}/${site.repo}`;
const readRecent = () => {
  try {
    return JSON.parse(window.localStorage.getItem(recentKey())) || [];
  } catch {
    return [];
  }
};
const writeRecent = (ids) => {
  try {
    window.localStorage.setItem(recentKey(), JSON.stringify(ids));
  } catch {
    // nothing kept: the site's most used tags show instead
  }
};

// the tags authors can pick: not headings like Industry, which only group the tags inside them
const pickable = () => taxonomy.tags.filter((tag) => !isHeading(tag));
// "Industry", "Industry and Service", "Industry, Service and Topic"
const names = (tags) => tags.map((t) => t.name).join(', ').replace(/, ([^,]*)$/, ' and $1');
// the columns on show: namespaces, then the tags inside each open tag that has any
const shown = () => [
  taxonomy.namespaces,
  ...trail.filter((n) => n.children.length).map((n) => n.children),
];
const sameTags = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));

function checkbox(tag, extra) {
  return el(
    'label',
    { class: 'tags-check', title: tag.description || undefined },
    el('input', {
      type: 'checkbox', 'data-id': tag.id, 'data-key': true, checked: ticks().has(tag.id),
    }),
    el('span', { class: 'tags-name' }, tag.name),
    ...(extra || []),
  );
}

// columns like the Tags app's, for selecting only: clicking a row opens it (highlighted, with the
// tags inside it in the next column); the checkbox beside it ticks it
function renderBrowser() {
  const columns = shown();
  browser.replaceChildren(...columns.map((nodes, depth) => {
    const owner = depth ? trail[depth - 1] : null;
    const list = el('ul', { class: 'tags-column', 'aria-label': owner ? owner.name : 'Namespaces' });
    nodes.forEach((node, index) => {
      const isNamespace = !depth;
      const current = trail.at(-1) === node;
      const row = el('button', {
        type: 'button',
        class: 'tags-row',
        'data-key': true,
        'data-depth': depth,
        'data-index': index,
        'aria-current': current ? 'true' : undefined,
        'aria-expanded': node.children.length ? String(trail[depth] === node) : undefined,
        title: node.description || undefined,
      }, el('span', { class: 'tags-name' }, node.name), node.children.length ? el('span', { class: 'tags-more', 'aria-hidden': 'true' }, '›') : '');
      list.append(el(
        'li',
        { class: trail[depth] === node ? 'is-open' : undefined },
        // a heading only groups the tags inside it, so it can't be ticked
        isNamespace ? '' : (isHeading(node) && el('span', { class: 'tags-nobox', title: `${node.name} is a heading: pick a tag inside it` }))
          || el('input', {
            type: 'checkbox', 'data-id': node.id, checked: ticks().has(node.id), 'aria-label': `Tick ${node.name}`,
          }),
        row,
      ));
    });
    return list;
  }));
}

// while searching, the results take the columns' place, with a line saying how many match
function renderResults() {
  const typed = browseSearch.value.trim();
  const matches = search(pickable(), typed);
  const n = matches.length;
  $('.tags-results-line').textContent = n
    ? `${n} ${n === 1 ? 'tag matches' : 'tags match'} "${typed}"`
    : `No tags match "${typed}"`;
  results.replaceChildren(...(n
    ? matches.map((tag) => el('li', {}, checkbox(tag, [
      el('span', { class: 'tags-crumb' }, [tag.namespace.name, ...tag.path.slice(0, -1)].join(' › ')),
      tag.description ? el('span', { class: 'tags-desc' }, tag.description) : '',
    ])))
    : [el('li', { class: 'tags-empty' }, 'Try another word, or clear the search to browse all tags.')]));
}

// the dropdown under the search box: every matching tag as one line, ✓ on the page's own; it shows
// while the author types in the box
// one-click tags, in their own section above Save tags: the author's recent ones, or the site's
// most used until they have some; never ones already on the page, headings, or unknown tags
// the page's title (its first heading), its other headings and its text, each counted once, without
// its Metadata table; image descriptions (alt text) count as text; a space after every element, so
// words in separate blocks don't run together
function wordsOf(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('.metadata').forEach((block) => block.remove());
  const content = doc.querySelector('main') || doc.body;
  content.querySelectorAll('img[alt]').forEach((img) => img.after(` ${img.alt} `));
  content.querySelectorAll('*').forEach((node) => node.append(' '));
  const [first, ...rest] = [...content.querySelectorAll('h1, h2, h3, h4, h5, h6')];
  const title = first?.tagName === 'H1' ? first : null;
  const headings = title ? rest : [first, ...rest].filter(Boolean);
  const text = headings.map((n) => n.textContent).join(' ');
  [title, ...headings].forEach((n) => n?.remove());
  return { title: title?.textContent || doc.title || '', headings: text, body: content.textContent };
}

// tags the page's own words point to, with why, best first; never added without a click
function renderSuggested() {
  const box = $('.tags-suggested');
  const suggestions = TAB ? [] : suggestTags(taxonomy.tags, pageWords, selected);
  // shown while some tag could still be suggested, so Refresh is there to find it
  box.hidden = TAB || !taxonomy.tags.some((tag) => !isHeading(tag) && !selected.has(tag.id));
  box.querySelector('.tags-suggested-none').hidden = suggestions.length > 0;
  box.querySelector('ul').replaceChildren(...suggestions.map(({ tag, matches }) => el(
    'li',
    {},
    el('button', { type: 'button', 'data-suggest': tag.id, title: `Add ${fullName(tag)}` }, `+ ${tag.name}`),
    el('span', { class: 'tags-why' }, `matches ${matches.map((m) => `"${m.term.toLowerCase()}"${m.times > 1 ? ` (${m.times}×)` : ''}`).join(', ')}`),
  )));
  return suggestions.map((s) => s.tag.id);
}

function renderSuggest(already = []) {
  const box = $('.tags-suggest');
  const usable = (id) => !selected.has(id) && !already.includes(id) && taxonomy.byId.has(id)
    && !isHeading(taxonomy.byId.get(id));
  const mine = site && !TAB ? readRecent().filter(usable) : [];
  const ids = (mine.length ? mine : mostUsed(sheetRows).filter(usable)).slice(0, 6);
  box.hidden = !ids.length;
  box.querySelector('.tags-suggest-label').textContent = mine.length
    ? 'Your recent tags'
    : 'Popular tags';
  box.querySelector('.tags-suggest-about').textContent = mine.length
    ? 'Tags you\'ve added to pages recently, newest first. Kept in this browser. Click one to add it, then Save tags.'
    : 'The tags on the most pages across this site. Once you\'ve added tags yourself, your recent ones show here instead. Click one to add it, then Save tags.';
  box.querySelector('ul').replaceChildren(...ids.map((id) => {
    const tag = taxonomy.byId.get(id);
    return el('li', {}, el('button', {
      type: 'button', 'data-suggest': id, title: `Add ${fullName(tag)}`,
    }, `+ ${tag.name}`));
  }));
}

function renderOptions() {
  const query = input.value.trim();
  const showing = Boolean(query) && document.activeElement === input;
  found = showing ? search(pickable(), query) : [];
  active = Math.min(active, found.length - 1);
  options.hidden = !showing;
  input.setAttribute('aria-expanded', String(showing));
  options.replaceChildren(...(found.length || !showing
    ? found.map((tag, i) => el(
      'li',
      {
        id: `option-${i}`,
        role: 'option',
        class: i === active ? 'tags-option is-active' : 'tags-option',
        'data-option': i,
        'aria-selected': selected.has(tag.id) ? 'true' : 'false',
        title: tag.description || undefined,
      },
      el('span', { class: 'tags-tick', 'aria-hidden': 'true' }, selected.has(tag.id) ? '✓' : ''),
      fullName(tag),
    ))
    : [el('li', { class: 'tags-empty' }, 'No tags match.')]));
  if (active >= 0) {
    input.setAttribute('aria-activedescendant', `option-${active}`);
    options.children[active]?.scrollIntoView({ block: 'nearest' });
  } else input.removeAttribute('aria-activedescendant');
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
  if (node?.matches?.('.tags-row')) return `.tags-row[data-depth="${node.dataset.depth}"][data-index="${node.dataset.index}"]`;
  return null;
}

function render() {
  if (picking) {
    const focused = document.activeElement;
    const key = focusKey(focused);
    const searching = Boolean(browseSearch.value.trim());
    browser.hidden = searching;
    results.hidden = !searching;
    if (searching) renderResults();
    else {
      $('.tags-results-line').textContent = '';
      renderBrowser();
    }
    if (key && !root.contains(focused)) root.querySelector(key)?.focus();
    $('.tags-browse-count').textContent = `${picking.size} selected`;
    selectBtn.disabled = sameTags(picking, selected);
  }
  renderOptions();
  renderSuggest(renderSuggested());

  chips.replaceChildren(...[...selected].map((id) => {
    const tag = taxonomy.byId.get(id);
    const name = tag ? fullName(tag) : `${id} (not in the taxonomy)`;
    return el(
      'li',
      { class: tag ? undefined : 'is-unknown', title: tag ? tag.description || name : `${id} isn't in the taxonomy` },
      el('span', {}, name),
      el('button', { type: 'button', 'data-remove': id, 'aria-label': `Remove ${name}` }, '×'),
    );
  }));
  $('.tags-none').hidden = selected.size > 0;

  // a reminder, never a block: some pages don't fit a heading
  const empty = missingRequired(taxonomy.tags, [...selected]);
  const required = $('.tags-required');
  required.textContent = empty.length
    ? `${names(empty)} ${empty.length > 1 ? 'are' : 'is'} required: pick at least one${empty.length > 1 ? ' from each' : ''}.`
    : '';
  required.hidden = !empty.length;
  if (!empty.length) asking = false;
  const ask = $('.tags-ask');
  ask.hidden = !asking;
  ask.querySelector('p').textContent = asking
    ? `This page has no ${names(empty)} tag yet. Save anyway, or add one first?`
    : '';
  const headings = [...selected].map((id) => taxonomy.byId.get(id))
    .filter((tag) => tag && isHeading(tag));

  const unknown = [...selected].filter((id) => !taxonomy.byId.has(id)).length;
  renderStale();
  const warnings = [
    pageHasTagsRow && 'This page also has a Tags row in its Metadata table. That row wins over the tags saved here, so remove it from the page.',
    headings.length && `${names(headings)} ${headings.length > 1 ? 'are headings' : 'is a heading'} now: remove ${headings.length > 1 ? 'them' : 'it'} and pick a tag from inside instead.`,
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

// in the browse view a tick only counts once Select is clicked
function toggle(id, on = !ticks().has(id)) {
  if (on) ticks().add(id); else ticks().delete(id);
  render();
}

// a tag picked from the dropdown: added, or taken off if it was on already
function pick(i) {
  const tag = found[i];
  if (!tag) return;
  if (selected.has(tag.id)) selected.delete(tag.id); else selected.add(tag.id);
  input.value = '';
  active = -1;
  render();
  input.focus();
}

// the folder: every tag in columns, filling the dialog, like AEM's tag picker
// the browse view inside the plugin: used in the browse tab, and when a browser blocks new tabs
function browseHere() {
  picking = new Set(selected);
  browseSearch.value = '';
  main.inert = true;
  browse.hidden = false;
  render();
  browseSearch.focus();
}

// the folder: every tag in a new tab, with the whole screen; the tab gets the taxonomy and this
// page's tags from here, and sends the picks back on Select
function openBrowse() {
  // EW shows a plugin through its own address; the tab opens on the site's, where the plugin lives
  // (or on this one when working locally)
  const { hostname, origin, pathname } = window.location;
  const here = ['localhost', '127.0.0.1'].includes(hostname) || hostname.endsWith('.aem.page');
  const tab = new URL(pathname, here ? origin : `https://main--${site.repo}--${site.org}.aem.page`);
  tab.search = window.location.search;
  tab.searchParams.set('view', 'browse');
  browseTab = window.open(tab, 'tags-browse');
  if (!browseTab) {
    browseHere();
    return;
  }
  say('Pick tags in the browse tab, then Select there.');
}

function closeBrowse(keep) {
  if (TAB) {
    if (keep) {
      if (!window.opener || window.opener.closed) {
        $('.tags-browse-status').textContent = 'Tags isn\'t open in EW any more, so these picks can\'t be sent back. Open Tags on the page and browse again.';
        return;
      }
      window.opener.postMessage({ tagsBrowse: 'select', ids: [...picking] }, '*');
    }
    window.close();
    return;
  }
  if (keep) {
    selected.clear();
    picking.forEach((id) => selected.add(id));
  }
  picking = null;
  browse.hidden = true;
  main.inert = false;
  render();
  $('[data-action="browse"]').focus();
}

function focusIn(depth, index = 0) {
  const keys = browser.children[depth]?.querySelectorAll('[data-key]');
  keys?.[Math.max(0, Math.min(index, keys.length - 1))]?.focus();
}

function open(depth, index, focusNext = true) {
  const columns = shown();
  const node = columns[depth][index];
  trail = [...trail.slice(0, depth), node];
  render();
  // the new column may be past the edge: show all of it
  browser.scrollLeft = browser.scrollWidth;
  if (focusNext && node.children.length) focusIn(depth + 1);
  else browser.querySelector(`.tags-row[data-depth="${depth}"][data-index="${index}"]`)?.focus();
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
      const [taxonomyRows, rows, sheet, page] = await Promise.all([
        readSheet(daFetch, site, TAXONOMY),
        readSheet(daFetch, site, SHEET),
        sheetState(daFetch, site, SHEET),
        // the page as it is now, so suggestions follow what the author has written since
        readPage(daFetch, site, pageSource),
      ]);
      sheetRows = rows;
      const wordsBefore = JSON.stringify(pageWords);
      if (page.html) pageWords = wordsOf(page.html);
      const reworded = JSON.stringify(pageWords) !== wordsBefore;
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
      const redraw = changed || reworded || sheet !== state;
      state = sheet;
      if (changed) say('Updated with changes made in the Tags app or another tab since Tags opened.');
      if (redraw) render();
      return { rows, changed, reworded };
    } finally {
      refreshing = undefined;
    }
  })();
  return refreshing;
}

async function save(anyway = false) {
  if (!anyway && missingRequired(taxonomy.tags, [...selected]).length) {
    asking = true;
    render();
    $('[data-action="save-anyway"]').focus();
    return;
  }
  asking = false;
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
    // the tags just added become this author's recent ones
    writeRecent(rememberRecent(readRecent(), [...selected].filter((id) => !saved.includes(id))));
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

// Refresh suggestions: read the page now. The editor saves a few seconds after typing, so if the
// words haven't changed yet, say so rather than look broken. The note clears after a while.
let lastCheck = 0;
let noteTimer;
async function refreshSuggestions() {
  const button = $('.tags-refresh');
  const note = $('.tags-suggested-status');
  const tell = (text) => {
    note.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note.textContent = ''; }, 8000);
  };
  button.disabled = true;
  note.textContent = 'Reading the page…';
  try {
    lastCheck = Date.now();
    const { reworded } = await refresh();
    tell(reworded ? 'Updated just now.'
      : 'No new words yet. The editor may still be saving; try again in a few seconds.');
  } catch {
    tell('Couldn\'t read the page. Try again.');
  } finally {
    button.disabled = false;
  }
}

root.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="refresh-suggestions"]')) refreshSuggestions();
  const remove = e.target.closest('[data-remove]');
  if (remove) toggle(remove.dataset.remove, false);
  const row = e.target.closest('.tags-row');
  if (row) open(Number(row.dataset.depth), Number(row.dataset.index), false);
  if (e.target.closest('[data-action="save"]')) save();
  if (e.target.closest('[data-action="save-anyway"]')) save(true);
  if (e.target.closest('[data-action="add-one"]')) {
    asking = false;
    render();
    input.focus();
  }
  if (e.target.closest('[data-action="publish"]')) publishTags();
  if (e.target.closest('[data-action="browse"]')) openBrowse();
  if (e.target.closest('[data-action="cancel"]')) closeBrowse(false);
  if (e.target.closest('[data-action="select"]')) closeBrowse(true);
  if (e.target.closest('[data-action="clear"]')) {
    picking.clear();
    render();
  }
  const suggestion = e.target.closest('[data-suggest]');
  if (suggestion) {
    selected.add(suggestion.dataset.suggest);
    render();
    // the next chip slides into its place, so a run of clicks stays easy
    ($('[data-suggest]') || input).focus();
  }
  const option = e.target.closest('[data-option]');
  if (option) pick(Number(option.dataset.option));
});

// a click on the dropdown mustn't take focus from the box, or the dropdown would close first
options.addEventListener('mousedown', (e) => e.preventDefault());
input.addEventListener('input', () => {
  active = 0;
  render();
});
input.addEventListener('focus', renderOptions);
input.addEventListener('blur', () => {
  active = -1;
  renderOptions();
});
browseSearch.addEventListener('input', render);

// coming back to the plugin: its window gets focus, its tab shows again, or the author clicks in
// it (a click doesn't refocus a plugin that kept focus while the author was elsewhere). At most
// every few seconds, so ticking several tags doesn't re-read everything each time. If the page's
// words haven't changed, the editor may still be saving: read it once more a little later.
let lookAgain;
const recheck = () => {
  if (!daFetch || stale || Date.now() - lastCheck < 3000) return;
  lastCheck = Date.now();
  checkStillHere();
  refresh().then(({ reworded }) => {
    if (reworded || lookAgain) return;
    lookAgain = setTimeout(() => {
      lookAgain = undefined;
      refresh().catch(() => {});
    }, 5000);
  }).catch(() => {});
};
window.addEventListener('focus', recheck);
// not on Refresh suggestions: a redraw between press and release could move it from under the click
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest?.('[data-action="refresh-suggestions"]')) recheck();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') recheck();
});
// arrow keys move through the dropdown, Enter picks, Esc closes it
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (!found.length) return;
    const step = e.key === 'ArrowDown' ? 1 : -1;
    active = (active + step + found.length) % found.length;
    renderOptions();
  } else if (e.key === 'Enter' && active >= 0) pick(active);
  else if (e.key === 'Escape' && input.value) {
    input.value = '';
    active = -1;
    renderOptions();
  } else return;
  e.preventDefault();
});

// in the browse view, Esc clears its search, then closes it like Cancel
browse.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (browseSearch.value) {
    browseSearch.value = '';
    render();
    browseSearch.focus();
  } else closeBrowse(false);
});

// arrow keys move through a column and between columns; Enter ticks like Space does
// arrow keys move through a column and between columns; Enter opens a tag, Space ticks it
browser.addEventListener('keydown', (e) => {
  const column = e.target.closest('.tags-column');
  if (!column || !e.target.matches('.tags-row')) return;
  const depth = Number(e.target.dataset.depth);
  const index = Number(e.target.dataset.index);
  const rows = [...column.querySelectorAll('.tags-row')];
  const node = shown()[depth][index];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') rows[index + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  else if (e.key === 'ArrowRight' || e.key === 'Enter') open(depth, index);
  else if (e.key === 'ArrowLeft' && depth) {
    // back to the tag this column belongs to
    trail = trail.slice(0, depth);
    render();
    browser.children[depth - 1]?.querySelector('.is-open .tags-row')?.focus();
  } else if (e.key === ' ' && depth) toggle(node.id);
  else return;
  e.preventDefault();
});

function hasTagsRow(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.metadata > div')].some((row) => row.children[0]?.textContent.trim().toLowerCase() === 'tags'
    && row.children[1]?.textContent.trim());
}

// the plugin and its browse tab talk by message: the tab asks for the tags, the plugin answers,
// and Select sends the picks back
window.addEventListener('message', async (e) => {
  const kind = e.data?.tagsBrowse;
  if (!kind) return;
  if (!TAB && e.source === browseTab && kind === 'ready') {
    // catch up first, so the tab ticks what's really saved, not this panel's older copy
    await refresh().catch(() => {});
    browseTab?.postMessage({
      tagsBrowse: 'data', rows: JSON.parse(taxonomyText || '[]'), selected: [...selected], page: url,
    }, '*');
  }
  if (!TAB && e.source === browseTab && kind === 'select' && Array.isArray(e.data.ids)) {
    selected.clear();
    e.data.ids.filter((id) => typeof id === 'string').forEach((id) => selected.add(id));
    browseTab = null;
    const same = saved.length === selected.size && saved.every((id) => selected.has(id));
    say(same ? 'No change: these are already the page\'s saved tags.' : 'Picked in the browse tab. Click Save tags to keep them.');
    render();
    input.focus();
  }
  if (TAB && e.source === window.opener && kind === 'data') {
    taxonomy = parseTaxonomy(e.data.rows || []);
    (e.data.selected || []).forEach((id) => selected.add(id));
    if (taxonomy.namespaces.length === 1) trail = [taxonomy.namespaces[0]];
    document.title = `Tags: browse all for ${e.data.page}`;
    $('.tags-browse-page').textContent = `Tags for ${e.data.page}`;
    main.hidden = true;
    root.removeAttribute('aria-busy');
    browseHere();
  }
});

function initTab() {
  if (!window.opener) {
    say('Open this from the folder in the Tags plugin in EW.');
    root.removeAttribute('aria-busy');
    return;
  }
  window.opener.postMessage({ tagsBrowse: 'ready' }, '*');
}

(async function init() {
  if (TAB) {
    initTab();
    return;
  }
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
    sheetRows = rows;
    saved = readTags(rows, url);
    base = saved;
    saved.forEach((id) => selected.add(id));
    state = sheet;
    pageId = page.id;
    pageHasTagsRow = hasTagsRow(page.html);
    pageWords = wordsOf(page.html);
    pageSource = context.path;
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
