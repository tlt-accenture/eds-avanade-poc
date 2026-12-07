// `fetch` is the SDK's daFetch, which adds the author's sign-in, so these calls act as the author.
const DA = 'https://admin.da.live';
const ADMIN = 'https://admin.hlx.page';

const firstSheet = (json) => (json[':names'] ? json[json[':names'][0]] : json);

export async function readSheet(fetch, { org, repo }, path) {
  const resp = await fetch(`${DA}/source/${org}/${repo}${path}`);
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

export async function readPage(fetch, { org, repo }, path) {
  const resp = await fetch(`${DA}/source/${org}/${repo}${path.replace(/(\.html)?$/, '.html')}`);
  return resp.ok ? resp.text() : '';
}

// 'live' when the published sheet is the saved one, 'pending' when saved changes aren't
// published yet, 'none' when the sheet doesn't exist
export async function sheetState(fetch, { org, repo }, path) {
  const dir = path.slice(0, path.lastIndexOf('/'));
  const [list, status] = await Promise.all([
    fetch(`${DA}/list/${org}/${repo}${dir}`).then((r) => (r.ok ? r.json() : [])),
    fetch(`${ADMIN}/status/${org}/${repo}/main${path}`).then((r) => (r.ok ? r.json() : {})),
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
