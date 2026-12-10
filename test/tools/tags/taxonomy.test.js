import { expect } from '@esm-bundle/chai';
import {
  slug, parseTaxonomy, label, search, pageUrl, splitTags, readTags, writeTags,
  index, serializeTaxonomy, uniqueId, nameProblem, usage, pagesFor, pageName, pageLabel,
  pagePath, moveTags, movedFrom, recordPage, forgetPage, mergeTagRows, rebaseTags, removeTagRows,
  unknownTags, isHeading, isRequired, missingRequired, rememberRecent, mostUsed, suggestTags,
} from '../../../tools/tags/shared/taxonomy.js';

// the site's taxonomy as Adobe's Tags app saves it
const ROWS = [
  { Namespace: 'Avanade', Category: '', Tag: '', Description: 'main site' },
  { Namespace: '', Category: '', Tag: 'Industry', Description: 'type' },
  { Namespace: '', Category: 'Industry', Tag: 'Healthcare', Description: 'healthcare' },
  { Namespace: '', Category: 'Industry', Tag: 'Retail', Description: 'retail' },
  { Namespace: '', Category: '', Tag: 'Service', Description: 'service' },
  { Namespace: '', Category: 'Service', Tag: 'Data & AI', Description: 'data and ai' },
];

describe('tags taxonomy', () => {
  it('builds IDs from names when the sheet has none', () => {
    const { byId } = parseTaxonomy(ROWS);
    expect([...byId.keys()]).to.deep.equal([
      'avanade:industry', 'avanade:industry/healthcare', 'avanade:industry/retail',
      'avanade:service', 'avanade:service/data-ai',
    ]);
    expect(slug('Data & AI')).to.equal('data-ai');
  });

  it('keeps an ID from the sheet, so a renamed tag keeps its ID', () => {
    const rows = ROWS.map((row) => (row.Tag === 'Retail' ? { ...row, Tag: 'Retail & Consumer', ID: 'avanade:industry/retail' } : row));
    const tag = parseTaxonomy(rows).byId.get('avanade:industry/retail');
    expect(tag.name).to.equal('Retail & Consumer');
    expect(label(tag)).to.equal('Industry › Retail & Consumer');
  });

  it('nests categories, including ones only named in a Category cell', () => {
    const { namespaces, byId } = parseTaxonomy([
      { Namespace: 'Avanade' },
      { Category: 'Technology/Microsoft Azure', Tag: 'AI' },
    ]);
    expect(namespaces[0].children[0].name).to.equal('Technology');
    expect(byId.get('avanade:technology/microsoft-azure/ai').path).to.deep.equal(['Technology', 'Microsoft Azure', 'AI']);
  });

  it('ignores rows before the first namespace and empty rows', () => {
    const { tags } = parseTaxonomy([{ Tag: 'Orphan' }, { Namespace: 'Avanade' }, {}]);
    expect(tags).to.have.length(0);
  });

  it('searches names, categories and descriptions, every word', () => {
    const { tags } = parseTaxonomy(ROWS);
    expect(search(tags, 'health').map((t) => t.name)).to.deep.equal(['Healthcare']);
    expect(search(tags, 'industry retail').map((t) => t.name)).to.deep.equal(['Retail']);
    expect(search(tags, 'data and')).to.have.length(1);
    expect(search(tags, '  ')).to.deep.equal([]);
  });
});

describe('tags sheet', () => {
  const SHEET = [
    { URL: '/testpage', Tags: 'avanade:industry/healthcare, avanade:industry/retail' },
    { URL: '/about', Tags: 'avanade:service' },
  ];

  it('turns an editor path into the page URL bulk metadata matches', () => {
    expect(pageUrl('/testpage')).to.equal('/testpage');
    expect(pageUrl('/insights/case.html')).to.equal('/insights/case');
    expect(pageUrl('/index')).to.equal('/');
    expect(pageUrl('/en-us/index.html')).to.equal('/en-us/');
    expect(pageUrl('about')).to.equal('/about');
  });

  it('reads a page\'s tags', () => {
    expect(readTags(SHEET, '/testpage')).to.deep.equal(['avanade:industry/healthcare', 'avanade:industry/retail']);
    expect(readTags(SHEET, '/nope')).to.deep.equal([]);
    expect(splitTags(' a, ,b ')).to.deep.equal(['a', 'b']);
  });

  it('updates only that page\'s row and adds new pages at the end', () => {
    const updated = writeTags(SHEET, '/testpage', ['avanade:service/data-ai']);
    expect(updated[0]).to.deep.equal({ URL: '/testpage', Tags: 'avanade:service/data-ai' });
    expect(updated[1]).to.equal(SHEET[1]);
    expect(writeTags(SHEET, '/new', ['x']).at(-1)).to.deep.equal({ URL: '/new', Tags: 'x' });
    expect(SHEET[0].Tags).to.equal('avanade:industry/healthcare, avanade:industry/retail');
  });

  it('drops a page\'s row when its last tag is removed, unless the row holds other metadata', () => {
    expect(writeTags(SHEET, '/about', []).map((r) => r.URL)).to.deep.equal(['/testpage']);
    const withTemplate = [{ URL: '/about', Tags: 'x', Template: 'article' }];
    expect(writeTags(withTemplate, '/about', [])).to.deep.equal([{ URL: '/about', Tags: '', Template: 'article' }]);
    expect(writeTags(SHEET, '/nope', [])).to.equal(SHEET);
  });
});

describe('tags app', () => {
  it('writes the sheet back in Adobe\'s shape, with every ID filled in', () => {
    const rows = serializeTaxonomy(parseTaxonomy(ROWS).namespaces);
    expect(rows[0]).to.deep.equal({
      Namespace: 'Avanade', Category: '', Tag: '', Description: 'main site', ID: '',
    });
    expect(rows.slice(1).map((r) => `${r.Category}|${r.Tag}|${r.ID}`)).to.deep.equal([
      '|Industry|avanade:industry', 'Industry|Healthcare|avanade:industry/healthcare',
      'Industry|Retail|avanade:industry/retail', '|Service|avanade:service',
      'Service|Data & AI|avanade:service/data-ai',
    ]);
    expect(serializeTaxonomy(parseTaxonomy(rows).namespaces)).to.deep.equal(rows);
  });

  it('keeps a site\'s extra columns with their tag', () => {
    const rows = ROWS.map((row) => (row.Tag === 'Retail' ? { ...row, url: '/industries/retail' } : row));
    const out = serializeTaxonomy(parseTaxonomy(rows).namespaces);
    expect(out.find((r) => r.Tag === 'Retail').url).to.equal('/industries/retail');
    expect(out.find((r) => r.Tag === 'Healthcare').url).to.equal('');
  });

  it('keeps IDs through a rename and a move', () => {
    const taxonomy = parseTaxonomy(ROWS);
    const retail = taxonomy.byId.get('avanade:industry/retail');
    retail.name = 'Retail & Consumer';
    const service = taxonomy.byId.get('avanade:service');
    retail.parent.children.splice(retail.parent.children.indexOf(retail), 1);
    service.children.push(retail);
    const after = index(taxonomy.namespaces);
    expect(label(after.byId.get('avanade:industry/retail'))).to.equal('Service › Retail & Consumer');
  });

  it('gives a new tag an ID nobody has, even a renamed tag\'s old one', () => {
    const { namespaces, byId } = parseTaxonomy(ROWS);
    expect(uniqueId(namespaces[0], ['Industry', 'Retail'], byId)).to.equal('avanade:industry/retail-2');
    expect(uniqueId(namespaces[0], ['Industry', 'Energy'], byId)).to.equal('avanade:industry/energy');
  });

  it('flags two tags with the same ID', () => {
    const rows = [...ROWS, { Category: 'Service', Tag: 'Copy', ID: 'avanade:industry/retail' }];
    expect(parseTaxonomy(rows).duplicates.map((t) => t.name)).to.deep.equal(['Copy']);
  });

  it('checks names', () => {
    const siblings = [{ name: 'Healthcare' }, { name: 'Retail' }];
    expect(nameProblem('  ', siblings)).to.equal('Give it a name.');
    expect(nameProblem('AI/ML', siblings)).to.match(/can't contain/);
    expect(nameProblem('retail', siblings)).to.match(/already/);
    expect(nameProblem('Retail', siblings, siblings[1])).to.equal('');
    expect(nameProblem('Energy', siblings)).to.equal('');
  });

  it('finds pages by tag, with or without the tags under it', () => {
    const { byId } = parseTaxonomy(ROWS);
    const used = usage([
      { URL: '/b', Tags: 'avanade:industry/healthcare' },
      { URL: '/a', Tags: 'avanade:industry/retail, avanade:industry/healthcare' },
      { URL: '/c', Tags: 'avanade:industry' },
    ]);
    const industry = byId.get('avanade:industry');
    expect(pagesFor(industry, used)).to.deep.equal(['/c']);
    expect(pagesFor(industry, used, true)).to.deep.equal(['/a', '/b', '/c']);
    expect(pagesFor(byId.get('avanade:service'), used, true)).to.deep.equal([]);
  });
});

describe('page names', () => {
  const page = (main) => `<body><header></header><main>${main}</main><footer></footer></body>`;
  const meta = (title) => `<div><div class="metadata"><div><div><p>title</p></div><div><p>${title}</p></div></div></div></div>`;

  it('calls the site root "Home page", whatever its heading', () => {
    expect(pageName('/', page('<div><h1>Welcome</h1></div>'))).to.equal('Home page');
    expect(pageLabel('/')).to.equal('Home page (/)');
    expect(pageLabel('/about')).to.equal('/about');
  });

  it('uses the page\'s main heading, then its Metadata title', () => {
    expect(pageName('/insights/case-a', page(`<div><h1> How a hospital cut wait times </h1></div>${meta('Case A | Avanade')}`)))
      .to.equal('How a hospital cut wait times');
    expect(pageName('/insights/case-a', page(`<div><h2>Sub</h2></div>${meta('Case A | Avanade')}`)))
      .to.equal('Case A | Avanade');
  });

  it('falls back to the address in words', () => {
    expect(pageName('/drafts/case-study_a')).to.equal('case study a');
    expect(pageName('/en-us/')).to.equal('en us home page');
    expect(pageName('/drafts/caf%C3%A9-menu', page('<div><p>No heading</p></div>'))).to.equal('café menu');
  });
});

describe('moved pages', () => {
  const ID = '3acb396d-57e0-4aff-9e29-99acc3c7a46c';

  it('finds the page source for a URL', () => {
    expect(pagePath('/')).to.equal('/index.html');
    expect(pagePath('/en-us/')).to.equal('/en-us/index.html');
    expect(pagePath('/insights/case-a')).to.equal('/insights/case-a.html');
  });

  it('knows where a page with this ID was tagged before', () => {
    const pages = [{ URL: '/move-test', 'Page ID': ID }, { URL: '/other', 'Page ID': 'b' }];
    expect(movedFrom(pages, ID, '/moved-test')).to.equal('/move-test');
    expect(movedFrom(pages, ID, '/move-test')).to.equal('');
    expect(movedFrom(pages, 'unknown', '/x')).to.equal('');
    expect(movedFrom(pages, '', '/x')).to.equal('');
  });

  it('records one row per page and per address', () => {
    const pages = [{ URL: '/move-test', 'Page ID': ID }, { URL: '/taken', 'Page ID': 'old' }];
    expect(recordPage(pages, '/moved-test', ID)).to.deep.equal([
      { URL: '/taken', 'Page ID': 'old' }, { URL: '/moved-test', 'Page ID': ID },
    ]);
    expect(recordPage(pages, '/taken', 'new').map((r) => r['Page ID'])).to.deep.equal([ID, 'new']);
    expect(recordPage(pages, '/x', '')).to.have.length(2);
    expect(forgetPage(pages, '/taken')).to.deep.equal([{ URL: '/move-test', 'Page ID': ID }]);
  });

  it('moves a page\'s tags to its new address, merged with any already there', () => {
    const rows = [
      { URL: '/move-test', Tags: 'sandbox:topic/news, sandbox:topic' },
      { URL: '/moved-test', Tags: 'sandbox:topic/events' },
      { URL: '/other', Tags: 'sandbox:topic' },
    ];
    expect(moveTags(rows, '/move-test', '/moved-test')).to.deep.equal([
      { URL: '/moved-test', Tags: 'sandbox:topic/events, sandbox:topic/news, sandbox:topic' },
      { URL: '/other', Tags: 'sandbox:topic' },
    ]);
    expect(moveTags([{ URL: '/a', Tags: 'x' }], '/a', '/b')).to.deep.equal([{ URL: '/b', Tags: 'x' }]);
  });
});

describe('merging tags', () => {
  it('retags pages with the tag merged into, once', () => {
    const rows = [
      { URL: '/a', Tags: 'avanade:industry/retail' },
      { URL: '/b', Tags: 'avanade:industry/healthcare, avanade:industry/retail' },
      { URL: '/c', Tags: 'avanade:service, avanade:industry/retail, avanade:industry/healthcare' },
      { URL: '/d', Tags: 'avanade:service', Template: 'article' },
    ];
    const merged = mergeTagRows(rows, 'avanade:industry/retail', 'avanade:industry/healthcare');
    expect(merged.map((r) => r.Tags)).to.deep.equal([
      'avanade:industry/healthcare',
      'avanade:industry/healthcare',
      'avanade:service, avanade:industry/healthcare',
      'avanade:service',
    ]);
    expect(merged[3]).to.equal(rows[3]);
    expect(merged[3].Template).to.equal('article');
  });
});

describe('catching up with tags changed elsewhere', () => {
  const [news, events, press, x] = ['t:news', 't:events', 't:press', 't:x'];

  it('takes the latest tags when the author changed nothing', () => {
    expect(rebaseTags([events, press], [events, press], [events, news]))
      .to.deep.equal([events, news]);
  });

  it('keeps what the author ticked and unticked meanwhile', () => {
    expect(rebaseTags([events, press], [press, x], [events, news])).to.deep.equal([news, x]);
  });
});

describe('removing deleted tags from pages', () => {
  it('takes them off every page, and drops rows left with nothing', () => {
    const rows = [
      { URL: '/a', Tags: 't:news, t:press' },
      { URL: '/b', Tags: 't:press/2024' },
      { URL: '/c', Tags: 't:press', Template: 'article' },
      { URL: '/d', Tags: 't:events' },
    ];
    const next = removeTagRows(rows, ['t:press', 't:press/2024']);
    expect(next).to.deep.equal([
      { URL: '/a', Tags: 't:news' },
      { URL: '/c', Tags: '', Template: 'article' },
      { URL: '/d', Tags: 't:events' },
    ]);
    expect(next[2]).to.equal(rows[3]);
  });
});

describe('finding tags no longer in the taxonomy', () => {
  it('lists each unknown tag with its pages', () => {
    const rows = [
      { URL: '/b', Tags: 't:news, t:old' },
      { URL: '/a', Tags: 't:old' },
      { URL: '/c', Tags: 't:gone, t:news' },
    ];
    expect(unknownTags(rows, new Map([['t:news', {}]]))).to.deep.equal([
      { id: 't:gone', urls: ['/c'] },
      { id: 't:old', urls: ['/a', '/b'] },
    ]);
  });
});

describe('ranking search results', () => {
  it('puts the tag you most likely mean first', () => {
    const { tags } = parseTaxonomy([
      { Namespace: 'Site', Category: '', Tag: '' },
      { Namespace: '', Category: '', Tag: 'Retail' },
      { Namespace: '', Category: '', Tag: 'Generative AI' },
      { Namespace: '', Category: '', Tag: 'AI tools' },
      { Namespace: '', Category: '', Tag: 'AI' },
    ]);
    expect(search(tags, 'ai').map((t) => t.name)).to.deep.equal(['AI', 'AI tools', 'Generative AI', 'Retail']);
  });
});

describe('headings and required headings', () => {
  const { tags, byId } = parseTaxonomy([
    { Namespace: 'Site', Category: '', Tag: '' },
    {
      Namespace: '', Category: '', Tag: 'Industry', ID: 's:industry', Heading: 'yes', Required: 'yes',
    },
    { Namespace: '', Category: 'Industry', Tag: 'Health', ID: 's:industry/health' },
    { Namespace: '', Category: 'Industry/Health', Tag: 'Pharma', ID: 's:industry/health/pharma' },
    {
      Namespace: '', Category: '', Tag: 'Service', ID: 's:service', Heading: 'yes',
    },
    { Namespace: '', Category: 'Service', Tag: 'Cloud', ID: 's:service/cloud' },
    {
      Namespace: '', Category: '', Tag: 'Topic', ID: 's:topic', Required: 'yes',
    },
  ]);

  it('reads the two columns', () => {
    expect(isHeading(byId.get('s:industry'))).to.equal(true);
    expect(isRequired(byId.get('s:industry'))).to.equal(true);
    expect(isRequired(byId.get('s:service'))).to.equal(false);
    // only a heading can be required
    expect(isRequired(byId.get('s:topic'))).to.equal(false);
  });

  it('finds the required headings a page leaves empty', () => {
    expect(missingRequired(tags, ['s:service/cloud']).map((t) => t.name)).to.deep.equal(['Industry']);
    expect(missingRequired(tags, ['s:industry/health/pharma'])).to.deep.equal([]);
    // the heading itself doesn't count
    expect(missingRequired(tags, ['s:industry']).map((t) => t.name)).to.deep.equal(['Industry']);
  });

  it('keeps the columns when saved', () => {
    const industry = serializeTaxonomy(parseTaxonomy([
      { Namespace: 'Site', Category: '', Tag: '' },
      {
        Namespace: '', Category: '', Tag: 'Industry', ID: 's:industry', Heading: 'yes', Required: 'yes',
      },
    ]).namespaces).find((row) => row.Tag === 'Industry');
    expect([industry.Heading, industry.Required]).to.deep.equal(['yes', 'yes']);
  });
});

describe('recently used and most used tags', () => {
  it('puts the tags just added first, once each', () => {
    expect(rememberRecent(['t:b', 't:c'], ['t:a', 't:c'])).to.deep.equal(['t:a', 't:c', 't:b']);
    expect(rememberRecent(['t:b', 't:c'], ['t:a'], 2)).to.deep.equal(['t:a', 't:b']);
  });

  it('orders tags by how many pages have them', () => {
    const rows = [
      { URL: '/a', Tags: 't:x, t:y' },
      { URL: '/b', Tags: 't:y' },
      { URL: '/c', Tags: 't:z, t:y, t:x' },
    ];
    expect(mostUsed(rows)).to.deep.equal(['t:y', 't:x', 't:z']);
  });
});

describe('suggesting tags from the page', () => {
  const { tags } = parseTaxonomy([
    { Namespace: 'Site', Category: '', Tag: '' },
    {
      Namespace: '', Category: '', Tag: 'Industry', ID: 's:industry', Heading: 'yes', Keywords: 'industry',
    },
    {
      Namespace: '', Category: 'Industry', Tag: 'Healthcare', ID: 's:health', Keywords: 'hospital, patient care',
    },
    { Namespace: '', Category: 'Industry', Tag: 'Retail', ID: 's:retail' },
    { Namespace: '', Category: '', Tag: 'AI', ID: 's:ai' },
    { Namespace: '', Category: '', Tag: 'Events', ID: 's:events' },
    { Namespace: '', Category: '', Tag: 'News', ID: 's:news' },
  ]);
  const page = {
    title: 'How hospitals use AI',
    headings: 'Better patient care',
    body: 'A certain hospital opened a new ward for patient care. One event, retailers and the industry.',
  };
  const found = suggestTags(tags, page);
  const reasons = (id) => found.find((s) => s.tag.id === id)?.matches.map((m) => `${m.term} ${m.times}`);

  it('matches names and keywords as whole words, with plurals', () => {
    expect(reasons('s:health')).to.deep.equal(['hospital 2', 'patient care 2']);
    expect(reasons('s:ai')).to.deep.equal(['AI 1']);
    expect(reasons('s:events')).to.deep.equal(['Events 1']);
  });

  it('leaves out headings, near-misses and skipped tags', () => {
    // Industry is a heading; "retailers" isn't "Retail"; "new" isn't "News"; "certain" has no "AI"
    expect(found.map((s) => s.tag.id)).to.deep.equal(['s:health', 's:ai', 's:events']);
    expect(suggestTags(tags, page, new Set(['s:health'])).map((s) => s.tag.id)).to.deep.equal(['s:ai', 's:events']);
  });
});
