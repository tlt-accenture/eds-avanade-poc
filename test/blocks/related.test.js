import { expect } from '@esm-bundle/chai';
import init from '../../blocks/related/related.js';

const TAXONOMY = [
  { Namespace: 'Avanade', Category: '', Tag: '', ID: '' },
  { Namespace: '', Category: '', Tag: 'Industry', ID: 'avanade:industry' },
  { Namespace: '', Category: 'Industry', Tag: 'Healthcare', ID: 'avanade:industry/healthcare' },
  { Namespace: '', Category: 'Industry', Tag: 'Retail', ID: 'avanade:industry/retail' },
  { Namespace: '', Category: '', Tag: 'Service', ID: 'avanade:service' },
  { Namespace: '', Category: 'Service', Tag: 'Data & AI', ID: 'avanade:service/data-ai' },
];
const HC = 'avanade:industry/healthcare';
const AI = 'avanade:service/data-ai';
const here = window.location.pathname;
const TAGS = [
  { URL: here, Tags: `${HC}, ${AI}` },
  { URL: '/both-older', Tags: `${HC}, ${AI}` },
  { URL: '/both-newer', Tags: `${AI}, ${HC}` },
  { URL: '/health-newest', Tags: HC },
  { URL: '/ai-old', Tags: AI },
  { URL: '/retail', Tags: 'avanade:industry/retail' },
  { URL: '/draft', Tags: `${HC}, ${AI}` },
];
const page = (path, day, image = '') => ({
  path, title: `Title ${path}`, description: `About ${path}`, image, lastModified: String(1700000000 + day * 86400),
});
const INDEX = [
  page(here, 9),
  page('/both-older', 1, '/media_1.jpg?width=1200&format=pjpg&optimize=medium'),
  page('/both-newer', 5),
  page('/health-newest', 8, '/default-meta-image.png?width=1200&format=pjpg&optimize=medium'),
  page('/ai-old', 0),
  page('/retail', 7),
];

const SHEETS = { '/tagging/taxonomy.json': TAXONOMY, '/tagging/metadata-tags.json': TAGS, '/query-index.json': INDEX };
const realFetch = window.fetch;
before(() => {
  window.fetch = async (url) => {
    if (String(url) === '/tagging/card-image.plain.html') {
      return new Response('<div><p><picture><img src="./media_card.png?width=750&format=png&optimize=medium" alt=""></picture></p></div>');
    }
    const sheet = SHEETS[String(url).split('?')[0]];
    if (!sheet) return realFetch(url);
    return new Response(JSON.stringify({ data: sheet, total: sheet.length }));
  };
});
after(() => { window.fetch = realFetch; });

const metas = [];
const tagPage = (...ids) => {
  metas.splice(0).forEach((m) => m.remove());
  ids.forEach((id) => {
    const meta = document.createElement('meta');
    meta.setAttribute('property', 'article:tag');
    meta.content = id;
    document.head.append(meta);
    metas.push(meta);
  });
};

const mount = (rows = []) => {
  const wrapper = document.createElement('div');
  const block = document.createElement('div');
  block.className = 'related';
  block.innerHTML = rows.length
    ? rows.map(([name, value]) => `<div><div>${name}</div><div>${value}</div></div>`).join('')
    : '<div><div></div></div>';
  wrapper.append(block);
  document.body.append(wrapper);
  return { wrapper, block };
};
const links = (block) => [...block.querySelectorAll('.related-card h3 a')].map((a) => a.getAttribute('href'));

describe('Related block', () => {
  it('shows 3 published pages, most tags in common first, then newest', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount();
    await init(block);
    expect(block.querySelector('h2').textContent).to.equal('Related');
    expect(links(block)).to.deep.equal(['/both-newer', '/both-older', '/health-newest']);
    wrapper.remove();
  });

  it('never shows the page itself, drafts or pages with no tag in common', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount([['Count', '10']]);
    await init(block);
    expect(links(block)).to.deep.equal(['/both-newer', '/both-older', '/health-newest', '/ai-old']);
    wrapper.remove();
  });

  it('takes its heading and count from the block, and links to the tag shared most', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount([['Title', 'More on health'], ['Count', '2']]);
    await init(block);
    expect(block.querySelector('h2').textContent).to.equal('More on health');
    expect(links(block)).to.have.length(2);
    const all = block.querySelector('.related-all a');
    expect(all.textContent).to.equal('See all: Healthcare');
    expect(all.getAttribute('href')).to.equal('/tags?tag=avanade%3Aindustry%2Fhealthcare');
    wrapper.remove();
  });

  it('shows a card\'s title, description and image at card size', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount();
    await init(block);
    const older = block.querySelector('a[href="/both-older"]').closest('li');
    expect(older.querySelector('p').textContent).to.equal('About /both-older');
    const src = older.querySelector('img').getAttribute('src');
    expect(src).to.contain('/media_1.jpg').and.to.contain('width=750').and.to.contain('format=webply');
    wrapper.remove();
  });

  it('uses the site\'s card image for a page without its own, or with only the default', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount();
    await init(block);
    const src = (href) => block.querySelector(`a[href="${href}"]`).closest('li').querySelector('img').getAttribute('src');
    expect(src('/both-newer')).to.contain('/tagging/media_card.png').and.to.contain('width=750');
    expect(src('/health-newest')).to.contain('/tagging/media_card.png');
    wrapper.remove();
  });

  it('swaps an image that won\'t load for the card image, then for the grey placeholder', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount();
    await init(block);
    const older = block.querySelector('a[href="/both-older"]').closest('li');
    older.querySelector('img').dispatchEvent(new Event('error'));
    expect(older.querySelector('img').getAttribute('src')).to.contain('/tagging/media_card.png');
    older.querySelector('img').dispatchEvent(new Event('error'));
    expect(older.querySelector('img')).to.equal(null);
    wrapper.remove();
  });

  it('Tag row: only pages with that tag, newest first, by name or path', async () => {
    tagPage(HC, AI);
    for (const typed of ['Data & AI', 'service / data & ai']) {
      const { wrapper, block } = mount([['Tag', typed]]);
      // eslint-disable-next-line no-await-in-loop
      await init(block);
      expect(links(block)).to.deep.equal(['/both-newer', '/both-older', '/ai-old']);
      expect(block.querySelector('.related-all a').textContent).to.equal('See all: Data & AI');
      expect(block.querySelector('.related-note')).to.equal(null);
      wrapper.remove();
    }
  });

  it('Pages row: the author\'s pages first, missing ones skipped, the rest filled', async () => {
    tagPage(HC, AI);
    const chosen = ['/ai-old', '/draft', '/gone', '/retail'].map((p) => `<p><a href="${p}">${p}</a></p>`).join('');
    const { wrapper, block } = mount([['Pages', chosen]]);
    await init(block);
    expect(links(block)).to.deep.equal(['/ai-old', '/retail', '/both-newer']);
    expect(block.querySelector('.related-all a').textContent).to.equal('See all: Data & AI');
    wrapper.remove();
  });

  it('a Tag row that matches no tag: automatic picks, and a note for authors on preview', async () => {
    tagPage(HC, AI);
    const { wrapper, block } = mount([['Tag', 'Logistic']]);
    await init(block);
    expect(links(block)).to.deep.equal(['/both-newer', '/both-older', '/health-newest']);
    expect(block.querySelector('.related-note').textContent).to.contain('Tag "Logistic" wasn\'t found');
    wrapper.remove();
  });

  it('chosen pages on a page without tags, with no "See all"', async () => {
    tagPage();
    const { wrapper, block } = mount([['Pages', '<p><a href="/retail">Retail</a></p>']]);
    await init(block);
    expect(links(block)).to.deep.equal(['/retail']);
    expect(block.querySelector('.related-all')).to.equal(null);
    wrapper.remove();
  });

  it('shows nothing when no page shares a tag', async () => {
    // a tag in the taxonomy that no other page has
    tagPage('avanade:industry');
    const { wrapper, block } = mount();
    await init(block);
    expect(wrapper.contains(block)).to.equal(false);
    wrapper.remove();
  });
});
