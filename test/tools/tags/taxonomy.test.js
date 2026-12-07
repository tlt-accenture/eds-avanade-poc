import { expect } from '@esm-bundle/chai';
import {
  slug, parseTaxonomy, label, search, pageUrl, splitTags, readTags, writeTags,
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
