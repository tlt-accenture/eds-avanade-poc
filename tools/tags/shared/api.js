// `fetch` is the SDK's daFetch, which adds the author's sign-in, so these calls act as the author.
const DA = 'https://admin.da.live';
const ADMIN = 'https://admin.hlx.page';

// EW sends no caching rules, so a browser may reuse an old reply; these reads must see EW now
// (a new object each time: the SDK's daFetch adds its sign-in headers to the one it's given)
const fresh = (opts = {}) => ({ cache: 'no-store', ...opts });

const firstSheet = (json) => (json[':names'] ? json[json[':names'][0]] : json);

export async function readSheet(fetch, { org, repo }, path) {
  const resp = await fetch(`${DA}/source/${org}/${repo}${path}`, fresh());
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`Could not read ${path} (${resp.status})`);
  return firstSheet(await resp.json())?.data || [];
}

export async function writeSheet(fetch, { org, repo }, path, rows) {
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const data = rows.map((row) => Object.fromEntries(columns.map((c) => [c, row[c] ?? ''])));
  const sheet = {
    total: data.length, limit: data.length, offset: 0, data, columns, ':type': 'sheet',
  };
  const body = new FormData();
  body.append('data', new Blob([JSON.stringify(sheet)], { type: 'application/json' }));
  const resp = await fetch(`${DA}/source/${org}/${repo}${path}`, { method: 'PUT', body });
  if (!resp.ok) throw new Error(`Could not save ${path} (${resp.status})`);
}

// a page's source and its EW ID: the ID stays the same when the page is moved or renamed
// (a copy gets a new one), which is how tags follow a page to its new address
export async function readPage(fetch, { org, repo }, path) {
  const resp = await fetch(`${DA}/source/${org}/${repo}${path.replace(/(\.html)?$/, '.html')}`, fresh());
  if (!resp.ok) return { html: '', id: '' };
  return { html: await resp.text(), id: resp.headers.get('x-da-id') || '' };
}

// whether a page exists, and its ID, without downloading it
export async function pageInfo(fetch, { org, repo }, path) {
  const resp = await fetch(`${DA}/source/${org}/${repo}${path}`, fresh({ method: 'HEAD' }));
  if (resp.status === 404) return { exists: false, id: '' };
  if (!resp.ok) throw new Error(`Could not check ${path} (${resp.status})`);
  return { exists: true, id: resp.headers.get('x-da-id') || '' };
}

// runs `fn` over `items`, a few at a time, so a big site doesn't flood EW with requests
// (`fn` returning true stops the rest)
export async function eachLimited(items, limit, fn) {
  const queue = [...items];
  const worker = async () => {
    while (queue.length) {
      // eslint-disable-next-line no-await-in-loop
      if (await fn(queue.shift())) queue.length = 0;
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker));
}

// every page in the site, as source paths like /insights/case-a.html
export async function listPages(fetch, { org, repo }) {
  const pages = [];
  const prefix = `/${org}/${repo}`;
  const walk = async (dir) => {
    const resp = await fetch(`${DA}/list/${org}/${repo}${dir}`, fresh());
    if (!resp.ok) return;
    const entries = await resp.json();
    const local = (entry) => entry.path.slice(prefix.length);
    entries.filter((entry) => entry.ext === 'html').forEach((entry) => pages.push(local(entry)));
    await Promise.all(entries.filter((entry) => !entry.ext).map((entry) => walk(local(entry))));
  };
  await walk('');
  return pages.sort();
}

// 'live' when the published sheet is the saved one, 'pending' when saved changes aren't
// published yet, 'none' when the sheet doesn't exist
export async function sheetState(fetch, { org, repo }, path) {
  const dir = path.slice(0, path.lastIndexOf('/'));
  const [list, status] = await Promise.all([
    fetch(`${DA}/list/${org}/${repo}${dir}`, fresh()).then((r) => (r.ok ? r.json() : [])),
    fetch(`${ADMIN}/status/${org}/${repo}/main${path}`, fresh()).then((r) => (r.ok ? r.json() : {})),
  ]);
  const item = list.find((entry) => entry.path === `/${org}/${repo}${path}`);
  if (!item) return 'none';
  const published = Date.parse(status.live?.sourceLastModified || '') || 0;
  return published >= Math.floor(item.lastModified / 1000) * 1000 ? 'live' : 'pending';
}

// preview first, then live: publishing needs the previewed copy
export async function publish(fetch, { org, repo }, path) {
  const run = async (step, verb) => {
    const resp = await fetch(`${ADMIN}/${step}/${org}/${repo}/main${path}`, { method: 'POST' });
    if (!resp.ok) throw new Error(`Could not ${verb} ${path} (${resp.status})`);
  };
  await run('preview', 'preview');
  await run('live', 'publish');
}

// where the page with this EW ID is now, as a source path, or '' when it's nowhere in the site
export async function findPage(fetch, site, id) {
  let found = '';
  await eachLimited(await listPages(fetch, site), 6, async (path) => {
    if ((await pageInfo(fetch, site, path)).id === id) found = path;
    return Boolean(found);
  });
  return found;
}
