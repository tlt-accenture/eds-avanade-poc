import { expect } from '@esm-bundle/chai';
import init from '../../blocks/tags/tags.js';
import { pageTags, tagLink } from '../../tools/tags/shared/page-tags.js';

const TAXONOMY = [
  { Namespace: 'Avanade', Category: '', Tag: '', Description: '', ID: '' },
  {
    Namespace: '', Category: '', Tag: 'Industry', Description: '', ID: 'avanade:industry', Heading: 'yes',
  },
  { Namespace: '', Category: 'Industry', Tag: 'Healthcare', Description: '', ID: 'avanade:industry/healthcare' },
  { Namespace: '', Category: 'Industry', Tag: 'Retail & Consumer', Description: '', ID: 'avanade:industry/retail' },
  { Namespace: '', Category: '', Tag: 'Service', Description: '', ID: 'avanade:service' },
  { Namespace: '', Category: 'Service', Tag: 'Data & AI', Description: '', ID: 'avanade:service/data-ai' },
  { Namespace: '', Category: '', Tag: 'Events', Description: '', ID: 'avanade:events' },
];

const realFetch = window.fetch;
before(() => {
  window.fetch = async (url) => (String(url).startsWith('/tagging/taxonomy.json')
    ? new Response(JSON.stringify({ data: TAXONOMY }))
    : realFetch(url));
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

const mount = (classes, text = '') => {
  const wrapper = document.createElement('div');
  const el = document.createElement('div');
  el.className = classes;
  el.innerHTML = `<div><div>${text}</div></div>`;
  wrapper.append(el);
  document.body.append(wrapper);
  return { wrapper, el };
};

const texts = (root, selector) => [...root.querySelectorAll(selector)].map((n) => n.textContent);

describe('page tags', () => {
  it('reads the head, keeps taxonomy order, and groups by the first level', async () => {
    tagPage('avanade:service/data-ai', 'avanade:industry/healthcare', 'avanade:events');
    const tags = await pageTags();
    expect(tags.map((t) => `${t.group}: ${t.tag.name}`))
      .to.deep.equal(['Industry: Healthcare', 'Service: Data & AI', 'Avanade: Events']);
  });

  it('leaves out headings, unknown tags and repeats', async () => {
    tagPage('avanade:industry', 'avanade:gone', 'avanade:industry/retail', 'avanade:industry/retail');
    expect((await pageTags()).map((t) => t.tag.name)).to.deep.equal(['Retail & Consumer']);
  });

  it('links to the shared tag page', () => {
    expect(tagLink({ id: 'avanade:industry/healthcare' })).to.equal('/tags?tag=avanade%3Aindustry%2Fhealthcare');
  });
});

describe('Tags block', () => {
  it('shows groups with their tags as links', async () => {
    tagPage('avanade:industry/healthcare', 'avanade:industry/retail', 'avanade:service/data-ai');
    const { wrapper, el } = mount('tags');
    await init(el);
    expect(texts(el, '.tags-group-name')).to.deep.equal(['Industry', 'Service']);
    expect(texts(el, '.tags-group:first-child a')).to.deep.equal(['Healthcare', 'Retail & Consumer']);
    expect(el.querySelector('a').getAttribute('href')).to.equal('/tags?tag=avanade%3Aindustry%2Fhealthcare');
    expect(el.querySelector('nav').ariaLabel).to.equal('Tags');
    wrapper.remove();
  });

  it('inline: one line after a label, which the block text can replace', async () => {
    tagPage('avanade:industry/healthcare', 'avanade:service/data-ai');
    const { wrapper, el } = mount('tags inline', 'Filed under');
    await init(el);
    expect(el.querySelector('.tags-label').textContent).to.equal('Filed under:');
    expect(texts(el, 'li')).to.deep.equal(['Healthcare', 'Data & AI']);
    expect(el.querySelector('.tags-group')).to.equal(null);
    wrapper.remove();
  });

  it('shows nothing on a page without tags', async () => {
    tagPage();
    const { wrapper, el } = mount('tags');
    await init(el);
    expect(wrapper.contains(el)).to.equal(false);
    wrapper.remove();
  });
});
