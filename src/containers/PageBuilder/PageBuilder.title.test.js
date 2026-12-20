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

  it('keeps a title set in Console as "Page name | CapeSwap", and has none without a heading', () => {
    expect(withHeadingTitle({ title: 'About us' }, policySections, 'CapeSwap').title).toEqual(
      'About us | CapeSwap'
    );
    // Fix round 2, fix 5: a tagline after the page name gives way to the site name
    const about = withHeadingTitle(
      { title: 'About CapeSwap | Buy and sell superhero collectibles', schema: { name: 'x' } },
      policySections,
      'CapeSwap'
    );
    expect(about.title).toEqual('About CapeSwap | CapeSwap');
    expect(about.schema.name).toEqual('x');
    expect(
      withHeadingTitle(
        { title: 'CapeSwap | Buy and Sell Superhero Collectibles' },
        policySections,
        'CapeSwap'
      ).title
    ).toEqual('Buy and Sell Superhero Collectibles | CapeSwap');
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
    // Fix round 2, fix 5: while the "Sold" switch shows sold items, the page is "Sold items"
    const soldTitleOf = params =>
      createSearchResultSchema([], params, intl, [], config, '', { soldView: true }).title;
    expect(soldTitleOf({ sold: '1' })).toEqual('Sold items | CapeSwap');
    expect(soldTitleOf({ sort: '-price', sold: '1' })).toEqual('Sold items | CapeSwap');
    expect(soldTitleOf({ sold: '1', keywords: 'batman' })).toEqual('Search: "batman" | CapeSwap');
    expect(titleOf({ sort: '-price', pub_categoryLevel1: 'lego-sets' })).toEqual(
      'LEGO sets | CapeSwap'
    );
    expect(titleOf({ sort: '-price', keywords: 'batman' })).toEqual('Search: "batman" | CapeSwap');
  });

  // Fix round 3: universe, condition and price pages are named after what they show
  it('names a universe, condition or price page instead of "Shop all"', () => {
    const config = {
      marketplaceName: 'CapeSwap',
      marketplaceRootURL: 'http://localhost',
      currency: 'USD',
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categories: [{ id: 'comics', name: 'Comics' }],
      },
      listing: {
        listingFields: [
          {
            key: 'universe',
            scope: 'public',
            enumOptions: [{ option: 'marvel', label: 'Marvel' }, { option: 'dc', label: 'DC' }],
          },
          {
            key: 'condition',
            scope: 'public',
            enumOptions: [
              { option: 'graded', label: 'Graded' },
              { option: 'like-new', label: 'Like new' },
            ],
          },
        ],
      },
      search: { defaultFilters: [{ key: 'price', schemaType: 'price', min: 0, max: 10000 }] },
    };
    const titleOf = (params, options) =>
      createSearchResultSchema([], params, intl, [], config, '', options).title;
    expect(titleOf({ pub_universe: 'marvel' })).toEqual('Marvel | CapeSwap');
    expect(titleOf({ pub_universe: 'marvel,dc' })).toEqual('Marvel or DC | CapeSwap');
    expect(titleOf({ pub_condition: 'graded' })).toEqual('Graded | CapeSwap');
    expect(titleOf({ price: '0,25' })).toEqual('Under $25 | CapeSwap');
    expect(titleOf({ price: '0,50', sort: 'createdAt' })).toEqual('Under $50 | CapeSwap');
    expect(titleOf({ price: '500,10000' })).toEqual('$500 and up | CapeSwap');
    expect(titleOf({ price: '25,100' })).toEqual('$25 to $100 | CapeSwap');
    expect(titleOf({ pub_universe: 'dc', price: '0,25' })).toEqual('DC, Under $25 | CapeSwap');
    // Filters on a sale price page beat "Deals"; "Deals" stays when nothing else names it
    expect(titleOf({ sort: '-price', price: '0,25' })).toEqual('Under $25 | CapeSwap');
    expect(titleOf({ sort: '-price' })).toEqual('Deals | CapeSwap');
    // A category, words and the "Sold items" page keep their own names
    expect(titleOf({ pub_categoryLevel1: 'comics', pub_universe: 'marvel' })).toEqual(
      'Comics | CapeSwap'
    );
    expect(titleOf({ keywords: 'batman', pub_universe: 'marvel' })).toEqual(
      'Search: "batman" | CapeSwap'
    );
    expect(titleOf({ sold: '1', pub_universe: 'marvel' }, { soldView: true })).toEqual(
      'Sold items | CapeSwap'
    );
    // Unknown options and the full price range name nothing
    expect(titleOf({ pub_universe: 'nobody' })).toEqual('Shop all | CapeSwap');
    expect(titleOf({ price: '0,10000' })).toEqual('Shop all | CapeSwap');
  });

  // The "Key issues" menu item's page was "Comics | CapeSwap"
  it('calls comics with only "Key issue" picked "Key issues"', () => {
    const config = {
      marketplaceName: 'CapeSwap',
      marketplaceRootURL: 'http://localhost',
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categories: [{ id: 'comics', name: 'Comics' }],
      },
    };
    const titleOf = params => createSearchResultSchema([], params, intl, [], config, '').title;
    const keyIssues = { pub_categoryLevel1: 'comics', pub_comicFeatures: 'has_any:key-issue' };
    expect(titleOf(keyIssues)).toEqual('Key issues | CapeSwap');
    expect(titleOf({ ...keyIssues, pub_universe: 'marvel' })).toEqual('Key issues | CapeSwap');
    // Every other page keeps the name it had
    expect(titleOf({ ...keyIssues, pub_comicFeatures: 'has_any:key-issue,signed' })).toEqual(
      'Comics | CapeSwap'
    );
    expect(titleOf({ ...keyIssues, keywords: 'batman' })).toEqual('Search: "batman" | CapeSwap');
  });

  // The "Variant covers", "First appearances" and "Signed comics" menu items' pages were
  // "Comics | CapeSwap" too
  it('calls the other Comics menu pages after their menu link', () => {
    const config = {
      marketplaceName: 'CapeSwap',
      marketplaceRootURL: 'http://localhost',
      categoryConfiguration: {
        key: 'categoryLevel',
        scope: 'public',
        categories: [{ id: 'comics', name: 'Comics' }],
      },
    };
    const titleOf = params => createSearchResultSchema([], params, intl, [], config, '').title;
    const comicsWith = feature => ({
      pub_categoryLevel1: 'comics',
      pub_comicFeatures: `has_any:${feature}`,
    });
    expect(titleOf(comicsWith('variant-cover'))).toEqual('Variant covers | CapeSwap');
    expect(titleOf(comicsWith('first-appearance'))).toEqual('First appearances | CapeSwap');
    expect(titleOf(comicsWith('signed'))).toEqual('Signed comics | CapeSwap');
    expect(titleOf({ ...comicsWith('signed'), pub_universe: 'dc' })).toEqual(
      'Signed comics | CapeSwap'
    );
    // Every other page keeps the name it had
    expect(titleOf(comicsWith('variant-cover,signed'))).toEqual('Comics | CapeSwap');
    expect(titleOf({ ...comicsWith('signed'), keywords: 'batman' })).toEqual(
      'Search: "batman" | CapeSwap'
    );
  });
});
