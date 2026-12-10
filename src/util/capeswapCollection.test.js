import {
  COLLECTION_LISTING_TYPE,
  STICKER_FOR_SALE,
  amountToText,
  chartLine,
  collectionItemParams,
  collectionItemSticker,
  collectionTotal,
  formatValueAmount,
  isCollectionItem,
  parseAmount,
  saleDraftParams,
  shownValueChanges,
  validListingTypeParams,
  valueByCategory,
  valueForViewer,
  weekStart,
} from './capeswapCollection';
import { profileView } from './capeswapProfileView';

// A real React Intl in English, as the site uses
const fakeIntl = () => {
  const { createIntl, createIntlCache } = require('react-intl');
  return createIntl({ locale: 'en-US', messages: {} }, createIntlCache());
};

const usd = amount => ({ amount, currency: 'USD' });

const item = ({ id = 'i1', estimate, paid, shown, category = 'comics', saleListingId } = {}) => ({
  id: { uuid: id },
  attributes: {
    title: `${id} title`,
    publicData: {
      listingType: COLLECTION_LISTING_TYPE,
      collectionCategory: category,
      collectionCondition: 'graded',
      ...(shown ? { shownValue: usd(shown) } : {}),
      ...(saleListingId ? { saleListingId } : {}),
    },
    privateData: {
      ...(estimate ? { estimatedValue: usd(estimate) } : {}),
      ...(paid ? { paidPrice: usd(paid) } : {}),
    },
  },
});

describe('collection items are never for sale', () => {
  it('recognises a collection item by its listing type', () => {
    expect(isCollectionItem(item())).toBe(true);
    expect(
      isCollectionItem({ attributes: { publicData: { listingType: 'sell-new-products' } } })
    ).toBe(false);
    expect(isCollectionItem(null)).toBe(false);
  });

  it('keeps every listing search to the Console listing types, never the collection type', () => {
    expect(
      validListingTypeParams([
        { listingType: 'sell-new-products' },
        { listingType: COLLECTION_LISTING_TYPE },
      ])
    ).toEqual({ pub_listingType: ['sell-new-products'] });
    expect(validListingTypeParams([])).toEqual({});
    expect(validListingTypeParams(undefined)).toEqual({});
  });

  it('a new collection item has no price, no stock and no order process', () => {
    const params = collectionItemParams(
      {
        title: ' Key issue #1 ',
        category: 'comics',
        condition: 'graded',
        paidAmount: 40000,
        valueAmount: 125000,
      },
      { currency: 'USD', showValues: false, now: new Date('2026-12-07T10:00:00Z') }
    );
    expect(params.title).toBe('Key issue #1');
    expect(params).not.toHaveProperty('price');
    expect(params.publicData).toEqual({
      listingType: COLLECTION_LISTING_TYPE,
      collectionCategory: 'comics',
      collectionCondition: 'graded',
      collectionGrade: null,
      shownValue: null,
      shownValueSource: null,
    });
    expect(params.publicData).not.toHaveProperty('transactionProcessAlias');
    expect(params.publicData).not.toHaveProperty('unitType');
    // What was paid and what it is worth stay private
    expect(params.privateData.paidPrice).toEqual(usd(40000));
    expect(params.privateData.estimatedValue).toEqual(usd(125000));
    expect(params.privateData.valueHistory).toEqual([{ d: '2026-12-07', v: 125000 }]);
    expect(params.privateData.valueSource).toBe('estimate');
  });

  it('keeps the item details private, for matching CapeSwap sales', () => {
    const params = collectionItemParams(
      {
        title: 'Figure',
        identity: { brand: ' Hasbro ', line: 'Marvel Legends', itemNumber: 'F0185', edition: '' },
      },
      { currency: 'USD' }
    );
    expect(params.privateData.itemIdentity).toEqual({
      brand: 'Hasbro',
      line: 'Marvel Legends',
      itemNumber: 'F0185',
    });
    expect(JSON.stringify(params.publicData)).not.toContain('Hasbro');
  });

  it('copies the estimate to public data only when Show values is on', () => {
    const params = collectionItemParams(
      { title: 'x', valueAmount: 125000, paidAmount: 40000 },
      { currency: 'USD', showValues: true }
    );
    expect(params.publicData.shownValue).toEqual(usd(125000));
    expect(params.publicData.shownValueSource).toBe('estimate');
    // Never what was paid
    expect(JSON.stringify(params.publicData)).not.toContain('40000');
  });

  it('Sell this starts a sale draft with the item’s title, category and condition, and no price', () => {
    const draft = saleDraftParams(item({ id: 'i9' }), {
      listingType: 'sell-new-products',
      transactionType: { alias: 'default-purchase/release-1', unitType: 'item' },
    });
    expect(draft.title).toBe('i9 title');
    // A graded collection item: "Graded" is no longer a listing condition (trust rebuild 2-1),
    // so the seller picks the grade and types the grading company in the sell form
    expect(draft.publicData).toEqual({
      listingType: 'sell-new-products',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'comics',
    });
    expect(draft).not.toHaveProperty('price');
    expect(draft).not.toHaveProperty('images');
    expect(draft.privateData).toEqual({ capeswapFromCollectionItem: 'i9' });
  });

  it('Sell this carries the item details over, so the sale can count towards CapeSwap value', () => {
    const withDetails = item({ id: 'i8' });
    withDetails.attributes.privateData.itemIdentity = { brand: 'LEGO', itemNumber: '75192' };
    const draft = saleDraftParams(withDetails, { listingType: 'sell-new-products' });
    expect(draft.privateData.itemIdentity).toEqual({ brand: 'LEGO', itemNumber: '75192' });
    expect(draft.publicData).not.toHaveProperty('itemIdentity');
  });

  it('shows FOR SALE only while the sale listing is open', () => {
    const selling = item({ saleListingId: 'sale-1' });
    expect(collectionItemSticker(selling, ['sale-1'])).toBe(STICKER_FOR_SALE);
    expect(collectionItemSticker(selling, [])).toBeNull();
    expect(collectionItemSticker(item(), ['sale-1'])).toBeNull();
  });
});

describe('who sees which value', () => {
  const owner = profileView({ isOwner: true, user: {} });
  const visitor = profileView({ isOwner: false, user: {} });
  const visitorWithValues = profileView({
    isOwner: false,
    user: { attributes: { profile: { publicData: { showCollectionValues: true } } } },
  });

  it('the owner sees their own estimate, with its source', () => {
    expect(valueForViewer(item({ estimate: 125000 }), owner)).toEqual({
      ...usd(125000),
      source: 'estimate',
    });
  });

  it('a visitor sees no value by default, even if one was left in public data', () => {
    expect(valueForViewer(item({ estimate: 125000, shown: 125000 }), visitor)).toBeNull();
  });

  it('a visitor sees the shown value when the owner switched values on', () => {
    expect(valueForViewer(item({ shown: 125000 }), visitorWithValues)).toEqual({
      ...usd(125000),
      source: 'estimate',
    });
  });

  it('works out which items need their shown value changed', () => {
    const items = [item({ id: 'a', estimate: 100 }), item({ id: 'b', estimate: 200, shown: 200 })];
    expect(shownValueChanges(items, true)).toEqual([
      { id: { uuid: 'a' }, publicData: { shownValue: usd(100), shownValueSource: 'estimate' } },
      { id: { uuid: 'b' }, publicData: { shownValue: usd(200), shownValueSource: 'estimate' } },
    ]);
    expect(shownValueChanges(items, false)).toEqual([
      { id: { uuid: 'b' }, publicData: { shownValue: null, shownValueSource: null } },
    ]);
  });
});

describe('the owner’s total', () => {
  const items = [
    item({ id: 'a', estimate: 690000, category: 'comics' }),
    item({ id: 'b', estimate: 260000, category: 'statues' }),
    item({ id: 'c', estimate: 108000, category: 'comics' }),
    item({ id: 'd' }),
  ];

  it('adds the owner’s estimates', () => {
    expect(collectionTotal(items)).toBe(1058000);
    expect(collectionTotal([])).toBe(0);
  });

  it('splits the total by category, biggest first', () => {
    expect(valueByCategory(items).map(r => [r.category, r.amount, r.share])).toEqual([
      ['comics', 798000, 75],
      ['statues', 260000, 25],
    ]);
  });
});

describe('history', () => {
  it('keeps one point a week, on the Monday', () => {
    expect(weekStart(new Date('2026-12-09T10:00:00Z'))).toBe('2026-12-07');
    expect(weekStart(new Date('2026-12-13T23:00:00Z'))).toBe('2026-12-07');
  });

  it('draws a flat chart until there are 2 points', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    expect(chartLine([], 200, now).flat).toBe(true);
    const line = chartLine([{ d: '2026-10-05', v: 100 }, { d: '2026-11-02', v: 150 }], 200, now);
    expect(line.points).toHaveLength(3);
    expect(line.points[0].x).toBe(0);
    expect(line.points[2].x).toBe(800);
    // Higher values are higher up
    expect(line.points[2].y).toBeLessThan(line.points[0].y);
  });
});

describe('values in the currency the visitor picked', () => {
  const intl = fakeIntl();

  it('shows whole US dollars when no other currency is picked', () => {
    expect(formatValueAmount(intl, 1248000, { whole: true })).toEqual({
      text: '$12,480',
      converted: false,
    });
    expect(formatValueAmount(intl, 1248050, { whole: true }).text).toBe('$12,481');
    expect(formatValueAmount(intl, 1250, {}).text).toBe('$12.50');
    expect(formatValueAmount(intl, 1200, {}).text).toBe('$12');
  });

  it('converts with today’s rate and marks the amount as converted', () => {
    expect(
      formatValueAmount(intl, 1248000, { display: { code: 'CAD', rate: 1.4 }, whole: true })
    ).toEqual({
      text: 'CA$17,472',
      converted: true,
    });
    expect(formatValueAmount(intl, 100000, { display: { code: 'JPY', rate: 150.5 } })).toEqual({
      text: '¥150,500',
      converted: true,
    });
  });

  it('stays in US dollars without a usable rate', () => {
    expect(formatValueAmount(intl, 1000, { display: { code: 'CAD', rate: null } })).toEqual({
      text: '$10',
      converted: false,
    });
    expect(formatValueAmount(intl, 1000, { display: { code: 'USD', rate: 1 } }).converted).toBe(
      false
    );
  });

  it('fits a total of a million dollars or more in one short text', () => {
    expect(formatValueAmount(intl, 123456789, { whole: true }).text).toBe('$1,234,568');
  });
});

describe('amounts typed by the owner', () => {
  it('reads dollars and cents', () => {
    expect(parseAmount('1,250')).toEqual({ cents: 125000, valid: true });
    expect(parseAmount('$1250.5')).toEqual({ cents: 125050, valid: true });
    expect(parseAmount('')).toEqual({ cents: null, valid: true });
    expect(parseAmount('12.345')).toEqual({ cents: null, valid: false });
    expect(parseAmount('abc')).toEqual({ cents: null, valid: false });
    expect(parseAmount('-5')).toEqual({ cents: null, valid: false });
  });

  it('writes an amount back for the form', () => {
    expect(amountToText(usd(125000))).toBe('1250');
    expect(amountToText(usd(125050))).toBe('1250.50');
    expect(amountToText(null)).toBe('');
  });
});
