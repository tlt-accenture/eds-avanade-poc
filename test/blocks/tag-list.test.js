import { expect } from '@esm-bundle/chai';
import init from '../../blocks/tag-list/tag-list.js';

const TAXONOMY = [
  { Namespace: 'Sandbox', Category: '', Tag: '', ID: '' },
  { Namespace: '', Category: '', Tag: 'Topic', ID: 'sandbox:topic' },
  { Namespace: '', Category: 'Topic', Tag: 'News', ID: 'sandbox:topic/news' },
  { Namespace: '', Category: 'Topic/News', Tag: 'Data & AI', ID: 'sandbox:topic/news/data-ai' },
  {
    Namespace: '', Category: 'Topic', Tag: 'Events', Description: 'Company events', ID: 'sandbox:topic/events',
  },
  { Namespace: '', Category: 'Topic', Tag: 'Unused', ID: 'sandbox:topic/unused' },
];

// 25 published pages tagged Events, a News page and a Data & AI page, and a tagged draft
const events = Array.from({ length: 25 }, (_, i) => `/event-${String(i + 1).padStart(2, '0')}`);
const TAGS = [
  ...events.map((url) => ({ URL: url, Tags: 'sandbox:topic/events' })),
  { URL: '/news-one', Tags: 'sandbox:topic/news' },
  { URL: '/ai-one', Tags: 'sandbox:topic/news/data-ai' },
  { URL: '/unpublished', Tags: 'sandbox:topic/news' },
];
const INDEX = [
  ...events.map((path, i) => ({
    path, title: `Event ${i + 1}`, description: '', lastModified: String(1700000000 + i * 86400),
  })),
  {
    path: '/news-one', title: 'News one', description: 'About news', lastModified: '1600000000',
  },
  {
    path: '/ai-one', title: 'AI one', description: '', lastModified: '1650000000',
  },
];

const SHEETS = { '/tagging/taxonomy.json': TAXONOMY, '/tagging/metadata-tags.json': TAGS, '/query-index.json': INDEX };
const realFetch = window.fetch;
const realUrl = window.location.href;
before(() => {
  window.fetch = async (url) => {
    const sheet = SHEETS[String(url).split('?')[0]];
    if (!sheet) return realFetch(url);
    const params = new URLSearchParams(String(url).split('?')[1]);
    const offset = Number(params.get('offset') || 0);
    const limit = Number(params.get('limit') || 1000);
    const data = sheet.slice(offset, offset + limit);
    return new Response(JSON.stringify({ data, total: sheet.length }));
  };
});
after(() => {
  window.fetch = realFetch;
  window.history.replaceState(null, '', realUrl);
});

const open = async (query) => {
  window.history.replaceState(null, '', `${window.location.pathname}${query}`);
  const block = document.createElement('div');
  block.className = 'tag-list';
  document.body.append(block);
  await init(block);
  return block;
};
const texts = (root, selector) => [...root.querySelectorAll(selector)]
  .map((n) => n.textContent.trim());

describe('Tag list block', () => {
  it('lists a tag\'s published pages, including tags under it, newest first', async () => {
    const block = await open('?tag=sandbox%3Atopic%2Fnews');
    expect(block.querySelector('h1').textContent).to.equal('News');
    expect(block.querySelector('.tag-list-count').textContent).to.equal('2 pages');
    expect(texts(block, '.tag-list-title')).to.deep.equal(['AI one', 'News one']);
    expect(block.querySelector('.tag-list-more').hidden).to.equal(true);
    block.remove();
  });

  it('shows ten at a time, with Show more', async () => {
    const block = await open('?tag=sandbox%3Atopic%2Fevents');
    expect(block.querySelector('.tag-list-intro').textContent).to.equal('Company events');
    expect(block.querySelector('.tag-list-count').textContent).to.equal('25 pages');
    expect(block.querySelectorAll('.tag-list-pages li').length).to.equal(10);
    expect(block.querySelector('.tag-list-title').textContent).to.equal('Event 25');
    expect(block.querySelector('.tag-list-shown').textContent).to.equal('Showing 10 of 25');
    block.querySelector('.tag-list-more').click();
    block.querySelector('.tag-list-more').click();
    expect(block.querySelectorAll('.tag-list-pages li').length).to.equal(25);
    expect(block.querySelector('.tag-list-more').hidden).to.equal(true);
    block.remove();
  });

  it('lists every tag with published pages, grouped, with counts', async () => {
    const block = await open('');
    expect(block.querySelector('h1').textContent).to.equal('All tags');
    expect(texts(block, '.tag-list-group h2')).to.deep.equal(['Topic (27)']);
    expect(block.querySelector('.tag-list-group h2 a').getAttribute('href'))
      .to.equal('/tags?tag=sandbox%3Atopic');
    expect(texts(block, '.tag-list-group li')).to.deep.equal(['News (2)', 'Data & AI (1)', 'Events (25)']);
    block.remove();
  });

  it('says so for a tag that isn\'t in the taxonomy', async () => {
    const block = await open('?tag=sandbox%3Agone');
    expect(block.querySelector('h1').textContent).to.equal('Tag not found');
    expect(block.querySelector('a').getAttribute('href')).to.equal('/tags');
    block.remove();
  });
});
