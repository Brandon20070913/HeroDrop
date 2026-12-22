/**
 * Trust rebuild (1-7): recent sale prices. Every order here is made up for the test only.
 */
import { withTrustSwitches } from './testHelpers';
import settings from '../config/configCapeSwapTrust';
import {
  itemDetailsFor,
  itemDetailsFromAi,
  itemDetailsInitialValues,
  itemDetailsUpdate,
  itemKeyOf,
  matchedOnOf,
  priceRange,
  recentSaleOf,
  recentSalesFor,
} from './capeswapRecentSalesCore';

const DAY = 86400000;
const NOW = new Date('2026-12-10T12:00:00Z');
const usd = amount => ({ amount, currency: 'USD' });

const COMIC = {
  categoryLevel1: 'comics',
  itemIdentity: { brand: 'Marvel', line: 'Amazing Spider-Man (1963)' },
  itemNumber: '300',
};

const listingOf = (publicData, extra = {}) => ({
  id: { uuid: 'listing-1' },
  attributes: { publicData, ...extra },
});

// An order that completed `daysAgo` days ago (or was cancelled, or refunded)
const orderOf = (cents, daysAgo, ending = 'transition/auto-complete') => {
  const at = new Date(NOW.getTime() - daysAgo * DAY).toISOString();
  return {
    attributes: {
      transitions: [
        { transition: 'transition/confirm-payment', createdAt: at },
        { transition: 'transition/mark-delivered', createdAt: at },
        { transition: ending, createdAt: at },
      ],
      lineItems: [
        { code: 'line-item/item', unitPrice: usd(cents), reversal: false },
        { code: 'line-item/shipping-fee', unitPrice: usd(800), reversal: false },
      ],
    },
  };
};

// Sales of the comic in Very Good (or another condition), sold `daysAgo`
const salesOf = (list, publicData = COMIC) =>
  list
    .map(([cents, daysAgo, condition = 'very-good', box]) =>
      recentSaleOf(
        orderOf(cents, daysAgo),
        listingOf({ ...publicData, condition, ...(box ? { box } : {}) })
      )
    )
    .filter(Boolean);

describe('recent sale prices (1-7)', () => {
  withTrustSwitches({ recentSales: true });

  describe('"What is this item?"', () => {
    it('asks the boxes of the category, and nothing for categories without them', () => {
      expect(itemDetailsFor('comics')).toEqual({
        labels: 'comics',
        ask: ['brand', 'line', 'itemNumber', 'edition'],
        required: ['brand', 'line', 'itemNumber'],
      });
      expect(itemDetailsFor('lego-sets')).toEqual({
        labels: 'lego',
        ask: ['itemNumber'],
        required: ['itemNumber'],
        brand: 'LEGO',
      });
      expect(itemDetailsFor('apparel')).toBeNull();
      expect(itemDetailsFor(null)).toBeNull();
    });

    it('saves the answers, a fixed maker for LEGO, and clears them for other categories', () => {
      expect(
        itemDetailsUpdate(
          {
            itemBrand: '  Marvel ',
            itemLine: 'Amazing Spider-Man (1963)',
            pub_itemNumber: '#300',
            itemEdition: '',
          },
          'comics'
        )
      ).toEqual({
        itemIdentity: { brand: 'Marvel', line: 'Amazing Spider-Man (1963)' },
        itemNumber: '#300',
        // A comic has a publisher, not a maker (RR-12)
        maker: null,
      });
      expect(
        itemDetailsUpdate({ pub_itemNumber: '75192', itemBrand: 'Other' }, 'lego-sets')
      ).toEqual({ itemIdentity: { brand: 'LEGO' }, itemNumber: '75192', maker: 'lego' });
      expect(itemDetailsUpdate({ itemBrand: 'Marvel' }, 'apparel')).toEqual({
        itemIdentity: null,
        maker: null,
      });
      // RR-12: the maker filter's word for what the seller typed
      expect(itemDetailsUpdate({ itemBrand: 'Hot Toys Ltd.' }, 'action-figures')).toMatchObject({
        itemIdentity: { brand: 'Hot Toys Ltd.' },
        maker: 'hot-toys',
      });
      expect(itemDetailsUpdate({ itemBrand: '' }, 'statues').maker).toBe(null);
    });

    it('starts the form from what was saved', () => {
      expect(itemDetailsInitialValues(COMIC)).toEqual({
        itemBrand: 'Marvel',
        itemLine: 'Amazing Spider-Man (1963)',
      });
      expect(itemDetailsInitialValues({})).toEqual({});
    });

    it('fills only empty boxes from Snap and list, and only what it was fairly sure of', () => {
      const identified = {
        brand: { value: 'Marvel', confidence: 'high' },
        line: { value: 'Amazing Spider-Man', confidence: 'low' },
        itemNumber: { value: '300', confidence: 'medium' },
        edition: { value: 'Cover B', confidence: 'high' },
      };
      expect(itemDetailsFromAi(identified, { itemEdition: 'Regular' }, 'comics')).toEqual({
        values: { itemBrand: 'Marvel', pub_itemNumber: '300' },
        notes: {
          itemBrand: { value: 'Marvel', confidence: 'high' },
          pub_itemNumber: { value: '300', confidence: 'medium' },
        },
      });
      // RR-12: the maker only when the photos clearly show it
      expect(
        itemDetailsFromAi({ brand: { value: 'Hasbro', confidence: 'medium' } }, {}, 'statues')
      ).toEqual({ values: {}, notes: {} });
      // LEGO's maker is never asked
      expect(itemDetailsFromAi(identified, {}, 'lego-sets').values).toEqual({
        pub_itemNumber: '300',
      });
    });
  });

  describe('the same item', () => {
    it('matches the same answers written differently, in the same category only', () => {
      const a = itemKeyOf(listingOf(COMIC));
      const b = itemKeyOf(
        listingOf({
          categoryLevel1: 'comics',
          itemIdentity: { brand: 'Marvel Comics', line: 'The Amazing Spider-Man (1963)' },
          itemNumber: 'No. 300',
        })
      );
      expect(a).toBeTruthy();
      expect(b).toBe(a);
      expect(itemKeyOf(listingOf({ ...COMIC, categoryLevel1: 'statues' }))).not.toBe(a);
      expect(itemKeyOf(listingOf({ ...COMIC, itemNumber: '301' }))).not.toBe(a);
      expect(
        itemKeyOf(listingOf({ ...COMIC, itemIdentity: { ...COMIC.itemIdentity, edition: 'B' } }))
      ).not.toBe(a);
    });

    it("doesn't match without the seller's own answers, a maker or a number", () => {
      const { itemIdentity, ...noAnswers } = COMIC;
      const aiOnly = listingOf(noAnswers, {
        privateData: { capeswapAi: { identity: { brand: 'Marvel', itemNumber: '300' } } },
      });
      expect(itemKeyOf(aiOnly)).toBeNull();
      expect(itemKeyOf(listingOf({ ...COMIC, itemNumber: '' }))).toBeNull();
      expect(itemKeyOf(listingOf({ ...COMIC, categoryLevel1: 'apparel' }))).toBeNull();
    });
  });

  describe('sales', () => {
    it('counts only completed orders, never cancelled or refunded ones', () => {
      const listing = listingOf({ ...COMIC, condition: 'very-good', box: 'sealed' });
      expect(recentSaleOf(orderOf(4500, 3), listing)).toEqual({
        item: itemKeyOf(listing),
        condition: 'very-good',
        completedAt: new Date(NOW.getTime() - 3 * DAY).toISOString(),
        amount: 4500,
        facts: { condition: 'very-good', box: 'sealed' },
      });
      expect(recentSaleOf(orderOf(4500, 3, 'transition/cancel'), listing)).toBeNull();
      expect(recentSaleOf(orderOf(4500, 3, 'transition/cancel-from-disputed'), listing)).toBeNull();
      expect(recentSaleOf(orderOf(4500, 3, 'transition/mark-received'), listing)).toBeNull();
    });

    it('stays hidden with fewer than 3 sales of the item', () => {
      const sales = salesOf([[4000, 3], [5000, 10]]);
      const found = recentSalesFor(listingOf({ ...COMIC, condition: 'very-good' }), sales, NOW);
      expect(found).toEqual({ count: 0, sales: [], range: null, days: 90 });
    });

    it('leaves out sales older than 90 days and other items', () => {
      const sales = [
        ...salesOf([[4000, 3], [5000, 10], [9900, 91]]),
        ...salesOf([[5500, 5]], { ...COMIC, itemNumber: '301' }),
      ];
      const found = recentSalesFor(listingOf({ ...COMIC, condition: 'very-good' }), sales, NOW);
      expect(found.sales).toEqual([]);
    });

    it('shows the table newest first, and the range only for the same condition', () => {
      const sales = salesOf([
        [4000, 30, 'very-good', 'opened'],
        [5000, 3, 'good'],
        [6000, 10, 'very-good'],
      ]);
      const found = recentSalesFor(listingOf({ ...COMIC, condition: 'very-good' }), sales, NOW);
      expect(found.count).toBe(3);
      expect(found.sales).toEqual([
        { soldOn: '2026-12-07', amount: 5000, facts: { condition: 'good' } },
        { soldOn: '2026-11-30', amount: 6000, facts: { condition: 'very-good' } },
        { soldOn: '2026-11-10', amount: 4000, facts: { condition: 'very-good', box: 'opened' } },
      ]);
      // Only 2 in Very Good: no "usually sells for"
      expect(found.range).toBeNull();
    });

    it('gives the range in the same condition, without the extremes from 5 sales', () => {
      const three = salesOf([[4000, 3], [5500, 10], [4800, 20]]);
      expect(
        recentSalesFor(listingOf({ ...COMIC, condition: 'very-good' }), three, NOW).range
      ).toEqual({ low: 4000, high: 5500, count: 3, condition: 'very-good' });

      const five = salesOf([[1000, 1], [4000, 3], [5500, 10], [4800, 20], [20000, 25]]);
      expect(
        recentSalesFor(listingOf({ ...COMIC, condition: 'very-good' }), five, NOW).range
      ).toEqual({ low: 4000, high: 5500, count: 5, condition: 'very-good' });
    });

    it('matches a graded item with the same score band', () => {
      const graded = { gradingCompany: 'cgc', gradeScore: '9.8' };
      const sales = [
        ...salesOf([[30000, 3], [32000, 5]]).map(s => ({
          ...s,
          condition: 'graded:grade-9-5-to-9-9',
        })),
        ...salesOf([[31000, 8]], { ...COMIC, ...graded }),
      ];
      const found = recentSalesFor(listingOf({ ...COMIC, ...graded }), sales, NOW);
      expect(found.range).toEqual({
        low: 30000,
        high: 32000,
        count: 3,
        condition: 'graded',
        band: 'grade-9-5-to-9-9',
      });
    });

    it('shows nothing while the item has no answers', () => {
      const sales = salesOf([[4000, 3], [5000, 10], [6000, 20]]);
      expect(recentSalesFor(listingOf({ categoryLevel1: 'comics' }), sales, NOW).sales).toEqual([]);
    });

    it('works out a range', () => {
      expect(priceRange([5000, 4000, 4500])).toEqual({ low: 4000, high: 5000 });
      expect(priceRange([1, 5000, 4000, 4500, 99999])).toEqual({ low: 4000, high: 5000 });
      expect(priceRange([])).toBeNull();
      const before = settings.recentSales.rangeTrimFrom;
      settings.recentSales.rangeTrimFrom = 0;
      expect(priceRange([1, 5000, 4000, 4500, 99999])).toEqual({ low: 1, high: 99999 });
      settings.recentSales.rangeTrimFrom = before;
    });

    it('says what the sales were matched on', () => {
      expect(
        matchedOnOf({ ...COMIC, itemIdentity: { ...COMIC.itemIdentity, edition: 'B' } })
      ).toEqual(['Marvel', 'Amazing Spider-Man (1963)', '#300', 'B']);
      expect(matchedOnOf({})).toEqual([]);
    });
  });

  describe('while the switch is off', () => {
    withTrustSwitches({ recentSales: false });

    it('saves nothing for the boxes and fills nothing', () => {
      expect(itemDetailsUpdate({ itemBrand: 'Marvel' }, 'comics')).toEqual({});
      expect(
        itemDetailsFromAi({ brand: { value: 'Marvel', confidence: 'high' } }, {}, 'comics').values
      ).toEqual({});
    });
  });
});
