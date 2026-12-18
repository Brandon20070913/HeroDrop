import { withHeadingTitle } from './PageBuilder';
import { createSearchResultSchema } from '../SearchPage/SearchPage.shared';
import { createIntl } from '../../util/reactIntl';
import en from '../../translations/en.json';

const intl = createIntl({ locale: 'en', messages: en });

// User friction #25: tab titles that say what the page is
describe('tab titles', () => {
  const policySections = [
    { sectionType: 'policy', title: { fieldType: 'heading1', content: 'Fees' } },
  ];

  it("takes an untitled Console page's heading", () => {
    const meta = withHeadingTitle({ title: undefined, schema: {} }, policySections, 'CapeSwap');
    expect(meta.title).toEqual('Fees | CapeSwap');
    expect(meta.schema.name).toEqual('Fees | CapeSwap');
  });

  it('keeps a title set in Console, and has none without a heading', () => {
    expect(withHeadingTitle({ title: 'About us' }, policySections, 'CapeSwap').title).toEqual(
      'About us'
    );
    expect(withHeadingTitle({ title: undefined }, [{ title: null }], 'CapeSwap').title).toBe(
      undefined
    );
  });

  it('names the search or the category on the search page', () => {
    const config = {
      marketplaceName: 'CapeSwap',
      marketplaceRootURL: 'http://localhost',
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categories: [{ id: 'lego-sets', name: 'LEGO sets' }],
      },
    };
    const titleOf = params => createSearchResultSchema([], params, intl, [], config, '').title;
    expect(titleOf({ keywords: 'batman' })).toEqual('Search: "batman" | CapeSwap');
    expect(titleOf({ pub_categoryLevel1: 'lego-sets' })).toEqual('LEGO sets | CapeSwap');
    expect(titleOf({})).toEqual('Shop all | CapeSwap');
  });

  // Pre-launch fix 4: the "Deals" menu item opens Shop all with the lowest price first
  it('calls Shop all with the lowest price first "Deals"', () => {
    const config = {
      marketplaceName: 'CapeSwap',
      marketplaceRootURL: 'http://localhost',
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categories: [{ id: 'lego-sets', name: 'LEGO sets' }],
      },
    };
    const titleOf = params => createSearchResultSchema([], params, intl, [], config, '').title;
    expect(titleOf({ sort: '-price' })).toEqual('Deals | CapeSwap');
    expect(titleOf({ sort: '-price', pub_universe: 'marvel' })).toEqual('Deals | CapeSwap');
    // Every other page keeps the name it had
    expect(titleOf({ sort: 'price' })).toEqual('Shop all | CapeSwap');
    expect(titleOf({ sort: '-price', sold: '1' })).toEqual('Shop all | CapeSwap');
    expect(titleOf({ sort: '-price', pub_categoryLevel1: 'lego-sets' })).toEqual(
      'LEGO sets | CapeSwap'
    );
    expect(titleOf({ sort: '-price', keywords: 'batman' })).toEqual('Search: "batman" | CapeSwap');
  });
});
