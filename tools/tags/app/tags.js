// eslint-disable-next-line import/no-unresolved
import DA_SDK from 'https://da.live/nx/utils/sdk.js';
import {
  parseTaxonomy, index, serializeTaxonomy, uniqueId, nameProblem, descendants, label, usage,
  pagesFor, pageLabel, pageUrl, pagePath, splitTags, writeTags, moveTags, recordPage, forgetPage,
  PAGE_ID, mergeTagRows, removeTagRows, unknownTags, isHeading, isRequired, missingRequired,
} from '../shared/taxonomy.js';
import {
  readSheet, writeSheet, sheetState, publish, pageInfo, listPages, eachLimited,
} from '../shared/api.js';

// where the sheets live, and which site, overridable from the app's path
const params = new URLSearchParams(window.location.search);
const TAXONOMY = params.get('taxonomy') || '/tagging/taxonomy.json';
const SHEET = params.get('sheet') || '/tagging/metadata-tags.json';
const PAGES = params.get('pages') || '/tagging/tags-pages.json';

const root = document.querySelector('.app');
const $ = (selector) => root.querySelector(selector);
const browser = $('.app-browser');
const details = $('.app-details');
const status = $('.app-status');
const trailBar = $('.app-trail');
const stateLine = $('.app-state');
const warning = $('.app-warning');
const undoBtn = $('[data-action="undo"]');
const saveBtn = $('[data-action="save"]');
const publishBtn = $('[data-action="publish"]');

let site;
let daFetch;
let tax = index([]);
let used = new Map();
let snapshot = '';
let dirty = false;
let missingIds = 0;
let state = 'none';
let selected = null;
let confirming = false;
let withChildren = false;
let problem = '';
let conflict = false;
let registry = [];
let moveTargets = [];
let tagRows = [];
let check = null;
let tagsPending = false;
let mergeTargets = [];
let mergeInto = null;
// IDs deleted since the last save: saving removes them from their pages
let deletedIds = [];
let scrolledFor;
// whether More actions (move, merge, delete) is open; it stays as the author left it
let moreOpen = false;
// Undo, for changes not saved yet: each edit first notes how things were. Typing in one field of
// one tag is one edit until the author moves on.
let undoSteps = [];
let typing = null;
const cloneTree = (nodes) => nodes.map(({
  name, description, id, fresh, extra, children,
}) => ({
  name, description, id, fresh, extra: { ...extra }, children: cloneTree(children),
}));
// while Save or Merge writes the taxonomy, catching up would take our write for someone else's
let busy = false;
const countMissing = (rows) => rows.filter((row) => String(row.Tag ?? '').trim() && !String(row.ID ?? '').trim()).length;

// what just happened, kept short: the status pill already says unsaved, not live yet or live
let failure = '';
// a new message is highlighted for a moment, so it's noticed; ✓ marks one that's done
const say = (text) => {
  status.dataset.kind = text.startsWith('✓') ? 'done' : 'info';
  status.replaceChildren(...(text ? [Object.assign(document.createElement('span'), { textContent: text })] : []));
  status.classList.remove('is-new');
  if (text) requestAnimationFrame(() => status.classList.add('is-new'));
  failure = '';
};
// a failed save or publish is an alert, in the full-width line under the bar
const fail = (text) => {
  status.textContent = '';
  failure = text;
};
const isNamespace = (node) => !node.namespace;
const pageCount = (node) => used.get(node.id)?.size || 0;
const siblingsOf = (node) => (node.parent ? node.parent.children : tax.namespaces);
const nameOf = (node) => (isNamespace(node) ? node.name : label(node));

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== false && value !== undefined) node.setAttribute(key, value === true ? '' : value);
  });
  node.append(...children.filter((c) => c !== '' && c !== undefined && c !== false));
  return node;
}

function trailOf(node) {
  const trail = [];
  for (let n = node; n; n = n.parent) trail.unshift(n);
  return trail;
}

// pages using a namespace or tag; a namespace counts every tag in it
function pagesOf(node, children = withChildren) {
  if (!isNamespace(node)) return pagesFor(node, used, children);
  return [...new Set(descendants(node).flatMap((tag) => pagesFor(tag, used)))].sort();
}

function editUrl(url) {
  const path = url.endsWith('/') ? `${url}index` : url;
  return `https://da.live/edit#/${site.org}/${site.repo}${path}`;
}

// what each column holds, said once at its top, so nobody needs to know AEM's terms already
function columnHelp(owner) {
  if (!owner) return { title: 'Namespaces', text: 'Top-level groups of tags, like a site or a brand.' };
  if (isNamespace(owner)) return { title: `Tags in ${owner.name}`, text: 'What authors pick. A tag can hold narrower tags inside it.' };
  return { title: `Tags in ${owner.name}`, text: `Narrower tags inside ${owner.name}. Authors can pick ${owner.name} or these.` };
}

function renderBrowser() {
  registry = [];
  const trail = selected ? trailOf(selected) : [];
  const columns = [null, ...trail];
  browser.replaceChildren(...columns.map((owner, depth) => {
    const nodes = owner ? owner.children : tax.namespaces;
    const help = columnHelp(owner);
    const head = el(
      'div',
      { class: 'app-column-head' },
      el('p', { class: 'app-column-title', title: help.title }, help.title),
      el('p', { class: 'app-column-text', id: `column-${depth}` }, help.text),
    );
    const list = el('ul', { class: 'app-column', 'aria-label': help.title, 'aria-describedby': `column-${depth}` });
    nodes.forEach((node) => {
      registry.push(node);
      const count = isNamespace(node) ? 0 : pageCount(node);
      list.append(el('li', {}, el(
        'button',
        {
          type: 'button',
          class: 'app-item',
          'data-node': registry.length - 1,
          'aria-current': node === selected ? 'true' : undefined,
          'aria-expanded': trail.includes(node) && node !== selected ? 'true' : undefined,
          title: node.description || undefined,
        },
        el('span', { class: 'app-name' }, node.name),
        node.fresh ? el('span', { class: 'app-new' }, 'new') : '',
        isHeading(node) ? el('span', { class: 'app-flag' }, isRequired(node) ? 'required' : 'heading') : '',
        count ? el('span', { class: 'app-count', 'aria-label': `${count} page${count > 1 ? 's' : ''}` }, String(count)) : '',
        node.children.length ? el('span', { class: 'app-more', 'aria-hidden': 'true' }, '›') : '',
      )));
    });
    const addBtn = el(
      'button',
      {
        type: 'button', class: 'app-add', 'data-action': 'add', 'data-depth': depth,
      },
      owner ? `+ Add tag in ${owner.name}` : '+ Add namespace',
    );
    return el('div', { class: 'app-column-wrap' }, head, list, addBtn);
  }));
}

function renderPages(node) {
  const pages = pagesOf(node);
  const toggle = !isNamespace(node) && node.children.length > 0 && el(
    'label',
    { class: 'app-toggle' },
    el('input', { type: 'checkbox', 'data-action': 'children', checked: withChildren }),
    ` Include tags under ${node.name}`,
  );
  const heading = pages.length ? `Used on ${pages.length} page${pages.length > 1 ? 's' : ''}` : 'Not used on any page';
  return el(
    'div',
    { class: 'app-pages' },
    el('h3', {}, heading),
    toggle,
    // one line per page, cut with "…" to fit the panel; the full address is on hover
    pages.length ? el('ul', {}, ...pages.map((url) => el('li', {}, el('a', {
      href: editUrl(url), target: '_blank', rel: 'noopener', title: pageLabel(url),
    }, pageLabel(url))))) : '',
  );
}

function renderMove(node) {
  const blocked = new Set([node, ...descendants(node)]);
  moveTargets = [...tax.namespaces, ...tax.tags].filter((target) => !blocked.has(target));
  const picker = el('select', { id: 'move-to' }, ...moveTargets.map((target, i) => el(
    'option',
    { value: i, selected: target === node.parent },
    isNamespace(target) ? target.name : `${target.namespace.name} › ${label(target)}`,
  )));
  return el(
    'div',
    { class: 'app-move' },
    el('label', { for: 'move-to' }, 'Move under'),
    picker,
    // the picker starts on where the tag is now: nothing to move until another place is picked
    el('button', { type: 'button', 'data-action': 'move', disabled: busy || moveTargets.includes(node.parent) }, 'Move'),
  );
}

// merging: pages tagged with this tag get the other one instead, and this tag goes
function renderMerge(node) {
  const blocked = new Set([node, ...descendants(node)]);
  mergeTargets = tax.tags.filter((target) => !blocked.has(target) && !target.fresh);
  if (!mergeTargets.length) return '';
  const many = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  if (mergeInto) {
    const pages = [...(used.get(node.id) || [])];
    const both = pages.filter((url) => used.get(mergeInto.id)?.has(url)).length;
    const inside = node.children.length;
    const text = [
      `Merge ${node.name} into ${mergeInto.name}?`,
      pages.length
        ? `${many(pages.length, 'page')} tagged ${node.name} will be tagged ${mergeInto.name} instead${both ? ` (${both} already ${both > 1 ? 'have' : 'has'} both)` : ''}.`
        : `No pages are tagged ${node.name}.`,
      inside === 1 && `The tag inside ${node.name} (${node.children[0].name}) moves under ${mergeInto.name}, keeping its ID.`,
      inside > 1 && `The ${inside} tags inside ${node.name} move under ${mergeInto.name}, keeping their IDs.`,
      `Then ${node.name} is removed. This can't be undone.`,
    ].filter(Boolean).join(' ');
    return el(
      'div',
      { class: 'app-confirm', role: 'alert' },
      el('p', {}, text),
      el('button', {
        type: 'button', class: 'app-danger', 'data-action': 'confirm-merge', disabled: busy,
      }, busy ? 'Merging…' : 'Merge'),
      el('button', { type: 'button', 'data-action': 'cancel-merge', disabled: busy }, 'Cancel'),
    );
  }
  const picker = el('select', { id: 'merge-into' }, ...mergeTargets.map((target, i) => el(
    'option',
    { value: i },
    `${target.namespace.name} › ${label(target)}`,
  )));
  return el(
    'div',
    { class: 'app-move' },
    el('label', { for: 'merge-into' }, 'Merge into'),
    picker,
    el('button', { type: 'button', 'data-action': 'merge', disabled: busy }, 'Merge…'),
    el('p', { class: 'app-hint' }, `For duplicates, like "AI" and "Artificial Intelligence": pages tagged ${node.name} get the other tag instead, and ${node.name} is removed.`),
  );
}

function renderDelete(node) {
  if (!confirming) return el('button', { type: 'button', class: 'app-danger', 'data-action': 'delete' }, `Delete ${node.name}`);
  const inside = descendants(node).length;
  const pages = pagesOf(node, true).length;
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const text = [
    `Delete ${node.name}?`,
    inside && `This also deletes ${inside > 1 ? `the ${inside} tags` : 'the tag'} inside it.`,
    pages && `It's on ${plural(pages, 'page')}: saving removes it from ${pages > 1 ? 'those pages' : 'that page'} too.`,
  ].filter(Boolean).join(' ');
  // a tag never saved has nothing to undo
  const lasting = !node.fresh && [
    ' ',
    el('strong', {}, 'After you save, this can\'t be undone'),
    `${pages ? `: adding it back makes ${inside ? 'new tags' : 'a new tag'}, and its pages would need tagging again` : ''}. Until you save, Undo brings it back.`,
  ];
  return el(
    'div',
    { class: 'app-confirm', role: 'alert' },
    el('p', {}, text, ...(lasting || [])),
    el('button', { type: 'button', class: 'app-danger', 'data-action': 'confirm-delete' }, 'Delete'),
    el('button', { type: 'button', 'data-action': 'cancel-delete' }, 'Cancel'),
  );
}

// tagged pages that moved or were deleted: a moved page keeps its EW ID, so it can be found again
function renderCheck() {
  const fixButton = (action, i, text, done) => (done
    ? el('span', { class: 'app-done' }, done)
    : el('button', { type: 'button', 'data-action': action, 'data-i': i }, text));
  const result = check && !check.running && (check.moved.length || check.gone.length
    || check.unknown.length || check.missing.length
    ? el(
      'ul',
      { class: 'app-check-list' },
      ...check.moved.map((m, i) => el(
        'li',
        {},
        el('span', { class: 'app-check-page', title: `${m.from} → ${m.to}` }, `${pageLabel(m.from)} moved to ${pageLabel(m.to)}`),
        fixButton('fix-move', i, 'Move tags', m.done && '✓ Moved'),
      )),
      ...check.gone.map((g, i) => el(
        'li',
        {},
        el('span', { class: 'app-check-page', title: g.url }, `${pageLabel(g.url)} is gone`),
        fixButton('fix-remove', i, 'Remove tags', g.done && '✓ Removed'),
      )),
      ...check.unknown.map((u, i) => el(
        'li',
        {},
        el(
          'span',
          { class: 'app-check-page', title: u.urls.map(pageLabel).join('\n') },
          el('code', {}, u.id),
          ` isn't in the taxonomy, on ${u.urls.length} page${u.urls.length > 1 ? 's' : ''}`,
        ),
        fixButton('fix-unknown', i, 'Remove tag', u.done && '✓ Removed'),
      )),
      // nothing to fix here: someone has to choose the tag, so each page opens in the editor
      ...check.missing.map((m) => el(
        'li',
        { class: 'app-check-missing' },
        el(
          'details',
          {},
          el('summary', {}, `${m.name} is required: ${m.urls.length} page${m.urls.length > 1 ? 's have' : ' has'} no tag from it`),
          el('ul', {}, ...m.urls.map((u) => el('li', {}, el('a', { href: editUrl(u), target: '_blank', rel: 'noopener' }, pageLabel(u))))),
        ),
      )),
    )
    : el('p', {}, check.checked === 1
      ? 'Checked 1 tagged page. It\'s still at its address, so its tags are fine.'
      : `Checked ${check.checked} tagged pages. All are still at their addresses, so their tags are fine.`));
  return el(
    'div',
    { class: 'app-check' },
    el('h3', {}, 'Check tagged pages'),
    el('p', { class: 'app-hint' }, 'Checks every tagged page. A page that moved can take its tags along; a deleted page\'s tags can be removed, and so can tags that are no longer in the taxonomy. Pages missing a required heading are listed too.'),
    el('button', { type: 'button', 'data-action': 'check', disabled: Boolean(check?.running) }, 'Check pages'),
    check?.running ? el('p', { class: 'app-hint', role: 'status' }, check.text) : '',
    result || '',
    tagsPending ? el(
      'p',
      { class: 'app-publish-tags' },
      'Tag changes saved. ',
      el('button', { type: 'button', 'data-action': 'publish-tags' }, 'Publish tag changes'),
      ' to show them on the site.',
    ) : '',
  );
}
// with nothing selected: how the levels fit together, with an example, and where to start
function renderGuide() {
  const tagged = new Set([...used.values()].flatMap((pages) => [...pages])).size;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const step = (term, text) => el('li', {}, el('strong', {}, term), text);
  details.replaceChildren(
    el('h2', {}, 'How tags are organized'),
    el(
      'ol',
      { class: 'app-guide' },
      step('Namespace: ', 'a top-level group of tags, like a site or a brand. For example Avanade.'),
      step('Tags: ', 'what authors pick for a page. For example Industry.'),
      step('Tags inside tags: ', 'narrower choices. For example Industry › Healthcare.'),
    ),
    el('p', { class: 'app-hint' }, 'Authors see the names in the Tags plugin. Pages store each tag\'s ID, so renaming a tag never breaks a page.'),
    tax.namespaces.length
      ? el('p', {}, `${plural(tax.tags.length, 'tag')} in ${plural(tax.namespaces.length, 'namespace')}, on ${plural(tagged, 'tagged page')}. Pick one to edit it, see where it's used, move or delete it.`)
      : el('p', {}, 'No tags yet. Start with ', el('strong', {}, '+ Add namespace'), '.'),
    tagged ? renderCheck() : '',
  );
}

// what authors can do with a tag: pick it, or (a heading, like Industry) only the tags inside it,
// and whether every page needs one of those
function renderKind(node) {
  const heading = isHeading(node);
  const box = (id, on, disabled, text, hint) => el(
    'label',
    { class: 'app-flag-option' },
    el('input', {
      type: 'checkbox', id, 'data-flag': id, checked: on, disabled,
    }),
    el('span', {}, el('strong', {}, text), el('span', { class: 'app-hint' }, hint)),
  );
  return el(
    'fieldset',
    { class: 'app-kind-options' },
    el('legend', {}, 'For authors'),
    box('heading', heading, !node.children.length && !heading, 'Heading', node.children.length || heading
      ? `Authors pick the tags inside ${node.name}, not ${node.name} itself.`
      : 'Add tags inside it first: a heading groups other tags.'),
    box('required', isRequired(node), !heading, 'Required', heading
      ? `Every page needs at least one tag from inside ${node.name}. The Tags plugin reminds authors.`
      : 'Make it a heading first.'),
  );
}

function renderDetails() {
  if (!selected) {
    renderGuide();
    return;
  }
  const node = selected;
  const tag = !isNamespace(node);
  details.replaceChildren(
    el('p', { class: 'app-kind' }, tag ? 'Tag' : 'Namespace'),
    el('h2', {}, nameOf(node)),
    el('label', { for: 'name' }, 'Name'),
    el('p', { id: 'name-help', class: 'app-hint' }, tag ? 'What authors see in the Tags plugin.' : 'Authors see it as a heading over its tags in the Tags plugin.'),
    el('input', {
      id: 'name', type: 'text', value: node.name, autocomplete: 'off', 'aria-invalid': problem ? 'true' : undefined, 'aria-describedby': 'name-help name-problem',
    }),
    el('p', { id: 'name-problem', class: 'app-problem' }, problem),
    el('label', { for: 'description' }, 'Description'),
    el('p', { id: 'description-help', class: 'app-hint' }, 'Shown when authors hover, to tell similar ones apart.'),
    el('textarea', { id: 'description', rows: 2, 'aria-describedby': 'description-help' }, node.description),
    // words that suggest this tag for a page; not for namespaces and headings, which can't be
    // picked
    ...(tag && !isHeading(node) ? [
      el('label', { for: 'keywords' }, 'Keywords'),
      el('p', { id: 'keywords-help', class: 'app-hint' }, 'Other words for this tag, separated by commas. The Tags plugin suggests the tag when a page uses them.'),
      el('input', {
        id: 'keywords', type: 'text', value: node.extra.Keywords || '', autocomplete: 'off', 'aria-describedby': 'keywords-help',
      }),
    ] : []),
    tag ? el(
      'div',
      { class: 'app-id' },
      el('h3', {}, 'ID'),
      el('code', {}, node.fresh ? 'Set when you save' : node.id),
      el('p', { class: 'app-hint' }, 'Pages store this. It stays the same when you rename or move the tag.'),
    ) : '',
    tag ? renderKind(node) : '',
    renderPages(node),
    // the tools used least, out of the way until wanted; open while a confirmation needs answering
    el(
      'details',
      { class: 'app-more-actions', open: moreOpen || confirming || Boolean(mergeInto) },
      el('summary', {}, 'More actions'),
      tag ? renderMove(node) : '',
      tag ? renderMerge(node) : '',
      renderDelete(node),
    ),
  );
}

// "All tags" starts the navigation over, back to the overview and Check pages; each step after it
// goes back to that level
function renderTrail() {
  const steps = selected ? trailOf(selected) : [];
  const crumb = (text, data, current) => el('li', {}, current
    ? el('span', { 'aria-current': 'location' }, text)
    : el('button', { type: 'button', ...data }, text));
  trailBar.replaceChildren(el(
    'ol',
    {},
    crumb('All tags', { 'data-action': 'close', title: 'Back to the overview and Check pages (Esc)' }, !steps.length),
    ...steps.map((node, i) => crumb(node.name, { 'data-step': i }, i === steps.length - 1)),
  ));
}

// what state the changes are in, so the author always knows whether to save or publish
function renderState() {
  const changes = undoSteps.length;
  const [kind, text] = [
    conflict && ['conflict', '⚠ Changed elsewhere'],
    dirty && ['unsaved', `● ${changes ? `${changes} unsaved change${changes > 1 ? 's' : ''}` : 'Unsaved changes'}`],
    missingIds && ['unsaved', '● Save to write in tag IDs'],
    (state === 'pending' || tagsPending) && ['saved', 'Saved · not live yet'],
    state === 'live' && ['live', '✓ Live'],
    ['none', 'Nothing saved yet'],
  ].find(Boolean);
  stateLine.dataset.state = kind;
  stateLine.replaceChildren(el('span', {}, text));
}

function buttons() {
  renderState();
  undoBtn.disabled = !undoSteps.length || busy;
  undoBtn.title = undoSteps.length ? `Undo: ${undoSteps.at(-1).label} (Ctrl+Z or ⌘Z)` : 'Nothing to undo since the last save';
  saveBtn.disabled = !daFetch || conflict || Boolean(problem)
    || !(dirty || missingIds || deletedIds.length);
  publishBtn.disabled = !daFetch || dirty || !(state === 'pending' || tagsPending);
}

function render() {
  const active = document.activeElement;
  const focusNode = active?.dataset?.node !== undefined
    ? registry[Number(active.dataset.node)] : null;
  const focusId = active?.id;

  renderBrowser();
  renderTrail();
  // a deep tag adds columns past the edge: show the newest when the selection changes
  if (selected !== scrolledFor) {
    scrolledFor = selected;
    browser.scrollLeft = browser.scrollWidth;
  }
  renderDetails();

  if (focusNode && !root.contains(active)) {
    const at = registry.indexOf(focusNode);
    browser.querySelector(`[data-node="${at}"]`)?.focus();
  } else if (focusId && !root.contains(active)) {
    root.querySelector(`#${CSS.escape(focusId)}`)?.focus();
  }

  const warnings = [
    failure,
    conflict && 'Someone changed the taxonomy since you opened it, maybe in Adobe\'s Tags app. Reload this app to get their changes, then make yours again: saving now would overwrite theirs.',
    tax.duplicates.length && `Two tags share an ID (${tax.duplicates.map((t) => t.id).join(', ')}). Fix one of them in the sheet, so pages point at the right tag.`,
  ].filter(Boolean);
  warning.textContent = warnings.join(' ');
  warning.hidden = !warnings.length;
  buttons();
}

function changed() {
  dirty = true;
  tax = index(tax.namespaces);
  render();
}

function remember(what) {
  say('');
  undoSteps.push({
    label: what,
    namespaces: cloneTree(tax.namespaces),
    deletedIds: [...deletedIds],
    dirty,
    selected: selected ? trailOf(selected).map((n) => n.name) : [],
  });
}

function undo() {
  const step = undoSteps.pop();
  if (!step) return;
  ({ deletedIds, dirty } = step);
  tax = index(step.namespaces);
  // the same selection as before that edit, by its names then
  let nodes = tax.namespaces;
  selected = null;
  step.selected.every((name) => {
    const node = nodes.find((n) => n.name === name);
    if (node) [selected, nodes] = [node, node.children];
    return node;
  });
  typing = null;
  confirming = false;
  mergeInto = null;
  problem = '';
  render();
  say(`Undid: ${step.label}`);
}

function select(node) {
  typing = null;
  selected = node;
  confirming = false;
  mergeInto = null;
  problem = '';
  render();
}

function add(depth) {
  const owner = depth ? trailOf(selected)[depth - 1] : null;
  const list = owner ? owner.children : tax.namespaces;
  const base = owner ? 'New tag' : 'New namespace';
  const names = new Set(list.map((s) => s.name.toLowerCase()));
  let name = base;
  for (let n = 2; names.has(name.toLowerCase()); n += 1) name = `${base} ${n}`;
  remember(`add ${name}`);
  typing = null;
  const node = {
    name, description: '', children: [], extra: {}, fresh: true,
  };
  list.push(node);
  selected = node;
  confirming = false;
  problem = '';
  changed();
  const input = $('#name');
  input.focus();
  input.select();
}

// the name applies as it's typed, when it's valid; only the columns and heading redraw, so
// typing keeps its place and a click on another tag isn't lost to a redraw
function rename(input) {
  problem = nameProblem(input.value, siblingsOf(selected), selected);
  $('#name-problem').textContent = problem;
  if (problem) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
  if (!problem && input.value.trim() !== selected.name) {
    if (typing?.field !== 'name' || typing.node !== selected) {
      remember(`rename ${selected.name}`);
      typing = { field: 'name', node: selected };
    }
    selected.name = input.value.trim();
    dirty = true;
    tax = index(tax.namespaces);
    renderBrowser();
    renderTrail();
    details.querySelector('h2').textContent = nameOf(selected);
  }
  buttons();
}

function move() {
  const target = moveTargets[Number($('#move-to').value)];
  if (!target || target === selected.parent) return;
  const clash = nameProblem(selected.name, target.children);
  if (clash) {
    say(`Can't move it there: ${clash}`);
    return;
  }
  remember(`move ${selected.name}`);
  typing = null;
  siblingsOf(selected).splice(siblingsOf(selected).indexOf(selected), 1);
  target.children.push(selected);
  changed();
  say(`Moved under ${nameOf(target)}`);
}

function remove() {
  const node = selected;
  const pages = pagesOf(node, true).length;
  remember(`delete ${node.name}`);
  typing = null;
  deletedIds.push(...[node, ...descendants(node)].map((tag) => tag.id).filter(Boolean));
  siblingsOf(node).splice(siblingsOf(node).indexOf(node), 1);
  selected = node.parent || null;
  confirming = false;
  changed();
  say(`Deleted ${node.name}${pages ? ` · Save also removes it from ${pages} page${pages > 1 ? 's' : ''}` : ''}`);
}

// after the taxonomy is saved, so a failure leaves pages on a tag the plugin flags, and Save
// stays on to try again
async function removeDeleted() {
  if (!deletedIds.length) return 0;
  const rows = await readSheet(daFetch, site, SHEET);
  const next = removeTagRows(rows, deletedIds);
  const cleaned = rows.filter((row) => splitTags(row.Tags).some((id) => deletedIds.includes(id)))
    .length;
  if (cleaned) {
    await writeSheet(daFetch, site, SHEET, next);
    tagsPending = true;
  }
  tagRows = next;
  used = usage(next);
  deletedIds = [];
  return cleaned;
}

async function save() {
  saveBtn.disabled = true;
  say('Saving…');
  try {
    // stop if the sheet changed under us, so someone else's edits aren't overwritten
    if (JSON.stringify(await readSheet(daFetch, site, TAXONOMY)) !== snapshot) {
      conflict = true;
      say('');
      render();
      return;
    }
    // new tags get their ID now, never one a tag or a page already uses
    const taken = new Set([...tax.byId.keys(), ...used.keys()]);
    tax.namespaces.flatMap(descendants).filter((node) => node.fresh).forEach((node) => {
      node.id = uniqueId(node.namespace, node.path, taken);
      taken.add(node.id);
      delete node.fresh;
    });
    await writeSheet(daFetch, site, TAXONOMY, serializeTaxonomy(tax.namespaces));
    snapshot = JSON.stringify(await readSheet(daFetch, site, TAXONOMY));
    dirty = false;
    undoSteps = [];
    typing = null;
    missingIds = 0;
    state = 'pending';
    tax = index(tax.namespaces);
    const cleaned = await removeDeleted();
    say(`✓ Saved${cleaned ? ` · removed from ${cleaned} page${cleaned > 1 ? 's' : ''}` : ''}`);
  } catch (error) {
    fail(error.message);
  }
  render();
}

// merging tags: pages first, then the taxonomy, so a failure halfway leaves pages on a tag that
// still exists rather than one that's gone
// a tag inside the one being merged can't land next to a tag with the same name
function mergeClash(from, into) {
  const clash = from.children.map((child) => nameProblem(child.name, into.children)).find(Boolean);
  return clash ? `Can't merge yet: a tag inside ${from.name} would clash under ${into.name}. ${clash} Rename one of them first.` : '';
}

async function merge() {
  const from = selected;
  const into = mergeInto;
  const clash = mergeClash(from, into);
  if (clash) {
    say(clash);
    return;
  }
  say('Merging…');
  try {
    if (JSON.stringify(await readSheet(daFetch, site, TAXONOMY)) !== snapshot) {
      conflict = true;
      say('');
      render();
      return;
    }
    const rows = await readSheet(daFetch, site, SHEET);
    const merged = mergeTagRows(rows, from.id, into.id);
    const retagged = merged.filter((row, i) => row !== rows[i]).length;
    if (retagged) {
      await writeSheet(daFetch, site, SHEET, merged);
      tagsPending = true;
    }
    tagRows = merged;
    used = usage(merged);

    siblingsOf(from).splice(siblingsOf(from).indexOf(from), 1);
    into.children.push(...from.children);
    tax = index(tax.namespaces);
    await writeSheet(daFetch, site, TAXONOMY, serializeTaxonomy(tax.namespaces));
    snapshot = JSON.stringify(await readSheet(daFetch, site, TAXONOMY));
    state = 'pending';
    selected = into;
    mergeInto = null;
    undoSteps = [];
    say(`✓ Merged ${from.name} into ${into.name}${retagged ? ` · ${retagged} page${retagged > 1 ? 's' : ''} retagged` : ''}`);
  } catch (error) {
    fail(error.message);
  }
  render();
}

async function publishTaxonomy() {
  publishBtn.disabled = true;
  say('Publishing…');
  try {
    if (state === 'pending') await publish(daFetch, site, TAXONOMY);
    if (tagsPending) await publish(daFetch, site, SHEET);
    state = 'live';
    tagsPending = false;
    say('✓ Published');
  } catch (error) {
    fail(error.message);
  }
  render();
}

async function runCheck() {
  check = {
    running: true, text: 'Checking tagged pages…', moved: [], gone: [], unknown: [], missing: [], checked: 0,
  };
  render();
  try {
    tagRows = await readSheet(daFetch, site, SHEET);
    const tagged = tagRows.filter((row) => splitTags(row.Tags).length);
    const urls = [...new Set(tagged.map((row) => row.URL))];
    const here = new Map();
    const missing = [];
    let done = 0;
    await eachLimited(urls, 6, async (url) => {
      const info = await pageInfo(daFetch, site, pagePath(url));
      if (info.exists) here.set(url, info.id); else missing.push(url);
      done += 1;
      check.text = `Checked ${done} of ${urls.length} tagged pages…`;
      render();
    });

    // note where every tagged page is now, so a later move can be followed
    const known = await readSheet(daFetch, site, PAGES);
    let pages = known;
    here.forEach((id, url) => { pages = recordPage(pages, url, id); });

    // a missing page whose ID was noted before may have moved: look for that ID across the site
    const idAt = (url) => pages.find((row) => row.URL === url)?.[PAGE_ID];
    const lost = new Map(missing.map((url) => [idAt(url), url]).filter(([id]) => id));
    const moved = [];
    if (lost.size) {
      const all = await listPages(daFetch, site);
      let looked = 0;
      await eachLimited(all, 6, async (path) => {
        const { id } = await pageInfo(daFetch, site, path);
        if (lost.has(id)) moved.push({ from: lost.get(id), to: pageUrl(path), id });
        looked += 1;
        check.text = `Looking for moved pages: ${looked} of ${all.length}…`;
        render();
      });
    }
    const learned = JSON.stringify(pages) !== JSON.stringify(known);
    if (learned) await writeSheet(daFetch, site, PAGES, pages);
    const gone = missing.filter((url) => !moved.some((m) => m.from === url)).sort()
      .map((url) => ({ url }));
    moved.sort((a, b) => a.from.localeCompare(b.from));
    // against the saved taxonomy, so a tag added in another tab isn't taken for an old one, and
    // unsaved deletes are left to Save; a gone page's tags are already offered above
    const saved = parseTaxonomy(await readSheet(daFetch, site, TAXONOMY));
    const live = tagRows.filter((row) => !gone.some((g) => g.url === row.URL));
    const unknown = unknownTags(live, saved.byId);
    // tagged pages that leave a required heading empty
    const unfilled = saved.tags.filter(isRequired).map((heading) => ({
      name: heading.name,
      urls: live.filter((row) => missingRequired([heading], splitTags(row.Tags)).length)
        .map((row) => row.URL).sort(),
    })).filter((m) => m.urls.length);
    check = {
      running: false, moved, gone, unknown, missing: unfilled, checked: urls.length,
    };
  } catch (error) {
    check = null;
    fail(error.message);
  }
  render();
}

// one fix at a time, each re-reading the sheets first, so others' changes survive
async function fix(kind, i) {
  const item = check[kind][i];
  try {
    if (kind === 'unknown' && parseTaxonomy(await readSheet(daFetch, site, TAXONOMY)).byId.has(item.id)) {
      say(`${item.id} is in the taxonomy again (someone added it since), so it stays on its pages.`);
      render();
      return;
    }
    const rows = await readSheet(daFetch, site, SHEET);
    tagRows = {
      moved: () => moveTags(rows, item.from, item.to),
      gone: () => writeTags(rows, item.url, []),
      unknown: () => removeTagRows(rows, [item.id]),
    }[kind]();
    await writeSheet(daFetch, site, SHEET, tagRows);
    if (kind !== 'unknown') {
      const pages = await readSheet(daFetch, site, PAGES);
      await writeSheet(daFetch, site, PAGES, kind === 'moved'
        ? recordPage(forgetPage(pages, item.from), item.to, item.id) : forgetPage(pages, item.url));
    }
    used = usage(tagRows);
    item.done = true;
    tagsPending = true;
  } catch (error) {
    fail(error.message);
  }
  render();
}

async function publishTagChanges() {
  try {
    await publish(daFetch, site, SHEET);
    tagsPending = false;
    say('✓ Published the tag changes');
  } catch (error) {
    fail(error.message);
  }
  render();
}

// while it runs, the buttons that would start another change are off
const run = async (fn) => {
  busy = true;
  render();
  try {
    await fn();
  } finally {
    busy = false;
    render();
  }
};

// back to the overview, where Check pages is; unsaved edits stay
function close() {
  const [top] = trailOf(selected);
  select(null);
  browser.querySelector(`[data-node="${registry.indexOf(top)}"]`)?.focus();
}

root.addEventListener('click', (e) => {
  const item = e.target.closest('[data-node]');
  if (item) {
    select(registry[Number(item.dataset.node)]);
    return;
  }
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'add') add(Number(e.target.closest('[data-action]').dataset.depth));
  if (action === 'move') move();
  if (action === 'delete' || action === 'cancel-delete') {
    confirming = action === 'delete';
    render();
    $(confirming ? '[data-action="confirm-delete"]' : '[data-action="delete"]')?.focus();
  }
  if (action === 'confirm-delete') remove();
  if (action === 'merge') {
    const into = mergeTargets[Number($('#merge-into').value)];
    const clash = into && mergeClash(selected, into);
    if (dirty) {
      say('Save your other changes first, then merge.');
    } else if (clash) {
      say(clash);
    } else {
      mergeInto = into;
      say('');
      render();
      $('[data-action="confirm-merge"]')?.focus();
    }
  }
  if (action === 'cancel-merge') {
    mergeInto = null;
    render();
    $('[data-action="merge"]')?.focus();
  }
  if (action === 'confirm-merge') run(merge);
  if (action === 'close') close();
  const step = e.target.closest('[data-step]');
  if (step) select(trailOf(selected)[Number(step.dataset.step)]);
  if (action === 'undo') undo();
  if (action === 'save') run(save);
  if (action === 'publish') publishTaxonomy();
  if (action === 'check') runCheck();
  const fixes = { 'fix-move': 'moved', 'fix-remove': 'gone', 'fix-unknown': 'unknown' };
  if (fixes[action]) fix(fixes[action], Number(e.target.closest('[data-action]').dataset.i));
  if (action === 'publish-tags') publishTagChanges();
});

root.addEventListener('change', (e) => {
  const { flag } = e.target.dataset;
  if (flag) {
    const node = selected;
    const on = e.target.checked;
    remember(`${on ? 'make' : 'stop making'} ${node.name} ${flag === 'heading' ? 'a heading' : 'required'}`);
    typing = null;
    if (flag === 'heading') {
      node.extra.Heading = on ? 'yes' : '';
      if (!on) node.extra.Required = '';
    } else node.extra.Required = on ? 'yes' : '';
    changed();
    say(flag === 'heading'
      ? `${node.name} is ${on ? 'now a heading: authors pick the tags inside it' : 'a tag authors can pick again'}`
      : `${node.name} is ${on ? 'now required on every page' : 'no longer required'}`);
    return;
  }
  if (e.target.id === 'move-to') {
    $('[data-action="move"]').disabled = busy || moveTargets[Number(e.target.value)] === selected.parent;
  }
  if (e.target.dataset.action !== 'children') return;
  withChildren = e.target.checked;
  render();
});

root.addEventListener('input', (e) => {
  if (e.target.id === 'name') rename(e.target);
  const field = { description: 'description', keywords: 'keywords' }[e.target.id];
  if (!field) return;
  if (typing?.field !== field || typing.node !== selected) {
    remember(`change the ${field} of ${selected.name}`);
    typing = { field, node: selected };
  }
  if (field === 'description') selected.description = e.target.value;
  else selected.extra.Keywords = e.target.value;
  dirty = true;
  buttons();
});

details.addEventListener('toggle', (e) => {
  if (e.target.matches('.app-more-actions')) moreOpen = e.target.open;
}, true);

root.addEventListener('keydown', (e) => {
  if (!e.target.matches('[data-node]')) return;
  const node = registry[Number(e.target.dataset.node)];
  const column = [...e.target.closest('.app-column').querySelectorAll('[data-node]')];
  const at = column.indexOf(e.target);
  let next;
  if (e.key === 'ArrowDown') next = column[at + 1] && registry[Number(column[at + 1].dataset.node)];
  else if (e.key === 'ArrowUp') next = column[at - 1] && registry[Number(column[at - 1].dataset.node)];
  else if (e.key === 'ArrowRight') [next] = node.children;
  else if (e.key === 'ArrowLeft') next = node.parent;
  else return;
  e.preventDefault();
  if (!next) return;
  select(next);
  browser.querySelector(`[data-node="${registry.indexOf(next)}"]`)?.focus();
});

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  if (e.key === 'Escape' && selected) close();
  if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && undoSteps.length && !busy) {
    e.preventDefault();
    undo();
  }
});

// The taxonomy may change while the app is open (in the sheet, another tab or Adobe's app). Coming
// back, show the latest; with unsaved edits, warn now rather than at Save. At most every few
// seconds, and a redraw only when something changed, so a click in progress isn't lost.
let lastCheck = 0;
async function catchUp() {
  if (!daFetch || busy || conflict || Date.now() - lastCheck < 3000) return;
  lastCheck = Date.now();
  try {
    const [rows, sheet, sheetStatus] = await Promise.all([
      readSheet(daFetch, site, TAXONOMY),
      readSheet(daFetch, site, SHEET),
      sheetState(daFetch, site, TAXONOMY),
    ]);
    const text = JSON.stringify(rows);
    if (busy || (text === snapshot && JSON.stringify(sheet) === JSON.stringify(tagRows)
      && sheetStatus === state)) return;
    if (text !== snapshot && (dirty || deletedIds.length)) {
      conflict = true;
    } else if (text !== snapshot) {
      const keep = selected && (isNamespace(selected) ? selected.name : selected.id);
      snapshot = text;
      undoSteps = [];
      tax = parseTaxonomy(rows);
      missingIds = countMissing(rows);
      selected = (keep && (tax.namespaces.find((ns) => ns.name === keep) || tax.byId.get(keep)))
        || null;
      confirming = false;
      mergeInto = null;
      say('↻ Updated with changes made elsewhere');
    }
    tagRows = sheet;
    used = usage(sheet);
    state = sheetStatus;
    render();
  } catch {
    // can't tell (offline, say): try again next time
  }
}
window.addEventListener('focus', catchUp);
document.addEventListener('pointerdown', catchUp);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') catchUp();
});

window.addEventListener('beforeunload', (e) => {
  if (dirty) e.preventDefault();
});

(async function init() {
  const sdk = await Promise.race([DA_SDK, new Promise((resolve) => { setTimeout(resolve, 3000); })])
    .catch(() => undefined);
  const org = params.get('org') || sdk?.context?.org;
  const repo = params.get('site') || sdk?.context?.repo;
  if (!sdk || !org || !repo) {
    say('Open Tags from Apps in Experience Workspace.');
    root.removeAttribute('aria-busy');
    return;
  }
  const { actions, token } = sdk;
  daFetch = actions?.daFetch || ((url, opts = {}) => fetch(url, {
    ...opts, headers: { ...opts.headers, Authorization: `Bearer ${token}` },
  }));
  site = { org, repo };
  $('.app-site').textContent = `${org} / ${repo}`;
  try {
    const [rows, sheet, sheetStatus] = await Promise.all([
      readSheet(daFetch, site, TAXONOMY),
      readSheet(daFetch, site, SHEET),
      sheetState(daFetch, site, TAXONOMY),
    ]);
    snapshot = JSON.stringify(rows);
    tax = parseTaxonomy(rows);
    tagRows = sheet;
    used = usage(sheet);
    state = sheetStatus;
    missingIds = countMissing(rows);
    if (missingIds) say(`${missingIds} tag${missingIds > 1 ? 's have' : ' has'} no fixed ID yet: Save writes ${missingIds > 1 ? 'them' : 'it'} in`);
  } catch (error) {
    fail(error.message);
  }
  render();
  root.removeAttribute('aria-busy');
  lastCheck = Date.now();
}());
