import { expect } from '@esm-bundle/chai';
import init from '../../blocks/related/related.js';

// a site where nobody has set up /tagging/card-image: cards without an image get the grey box
const HC = 'avanade:industry/healthcare';
const here = window.location.pathname;
const SHEETS = {
  '/tagging/taxonomy.json': [
    { Namespace: 'Avanade', Category: '', Tag: '', ID: '' },
    { Namespace: '', Category: 'Industry', Tag: 'Healthcare', ID: HC },
  ],
  '/tagging/metadata-tags.json': [{ URL: here, Tags: HC }, { URL: '/plain', Tags: HC }, { URL: '/default', Tags: HC }],
  '/query-index.json': [
    { path: '/plain', title: 'Plain', lastModified: '2' },
    { path: '/default', title: 'Default', image: '/default-meta-image.png?width=1200', lastModified: '1' },
  ],
};
const realFetch = window.fetch;
before(() => {
  window.fetch = async (url) => {
    const missing = String(url) === '/tagging/card-image.plain.html';
    if (missing) return new Response('', { status: 404 });
    const sheet = SHEETS[String(url).split('?')[0]];
    if (!sheet) return realFetch(url);
    return new Response(JSON.stringify({ data: sheet, total: sheet.length }));
  };
  const meta = document.createElement('meta');
  meta.setAttribute('property', 'article:tag');
  meta.content = HC;
  document.head.append(meta);
});
after(() => { window.fetch = realFetch; });

describe('Related block without a card image', () => {
  it('shows the grey placeholder, never a broken default image', async () => {
    const block = document.createElement('div');
    block.className = 'related';
    block.innerHTML = '<div><div></div></div>';
    document.body.append(block);
    await init(block);
    expect([...block.querySelectorAll('h3 a')].map((a) => a.textContent)).to.deep.equal(['Plain', 'Default']);
    expect(block.querySelectorAll('img')).to.have.length(0);
    block.remove();
  });
});
