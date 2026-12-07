import {
  COLLECTION_LISTING_TYPE,
  STICKER_FOR_SALE,
  amountToText,
  chartLine,
  collectionItemParams,
  collectionItemSticker,
  collectionTotal,
  historyWithThisWeek,
  isCollectionItem,
  itemTrend,
  parseAmount,
  saleDraftParams,
  shownValueChanges,
  totalTrend,
  validListingTypeParams,
  valueByCategory,
  valueForViewer,
  weekStart,
} from './capeswapCollection';
import { profileView } from './capeswapProfileView';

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
      shownValue: null,
    });
    expect(params.publicData).not.toHaveProperty('transactionProcessAlias');
    expect(params.publicData).not.toHaveProperty('unitType');
    // What was paid and what it is worth stay private
    expect(params.privateData.paidPrice).toEqual(usd(40000));
    expect(params.privateData.estimatedValue).toEqual(usd(125000));
    expect(params.privateData.valueHistory).toEqual([{ d: '2026-12-07', v: 125000 }]);
  });

  it('copies the estimate to public data only when Show values is on', () => {
    const params = collectionItemParams(
      { title: 'x', valueAmount: 125000, paidAmount: 40000 },
      { currency: 'USD', showValues: true }
    );
    expect(params.publicData.shownValue).toEqual(usd(125000));
    // Never what was paid
    expect(JSON.stringify(params.publicData)).not.toContain('40000');
  });

  it('Sell this starts a sale draft with the item’s title, category and condition, and no price', () => {
    const draft = saleDraftParams(item({ id: 'i9' }), {
      listingType: 'sell-new-products',
      transactionType: { alias: 'default-purchase/release-1', unitType: 'item' },
    });
    expect(draft.title).toBe('i9 title');
    expect(draft.publicData).toEqual({
      listingType: 'sell-new-products',
      transactionProcessAlias: 'default-purchase/release-1',
      unitType: 'item',
      categoryLevel1: 'comics',
      condition: 'graded',
    });
    expect(draft).not.toHaveProperty('price');
    expect(draft).not.toHaveProperty('images');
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

  it('the owner sees their own estimate', () => {
    expect(valueForViewer(item({ estimate: 125000 }), owner)).toEqual(usd(125000));
  });

  it('a visitor sees no value by default, even if one was left in public data', () => {
    expect(valueForViewer(item({ estimate: 125000, shown: 125000 }), visitor)).toBeNull();
  });

  it('a visitor sees the shown value when the owner switched values on', () => {
    expect(valueForViewer(item({ shown: 125000 }), visitorWithValues)).toEqual(usd(125000));
  });

  it('works out which items need their shown value changed', () => {
    const items = [item({ id: 'a', estimate: 100 }), item({ id: 'b', estimate: 200, shown: 200 })];
    expect(shownValueChanges(items, true)).toEqual([{ id: { uuid: 'a' }, shownValue: usd(100) }]);
    expect(shownValueChanges(items, false)).toEqual([{ id: { uuid: 'b' }, shownValue: null }]);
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
    expect(collectionTotal(items, 'USD')).toBe(1058000);
    expect(collectionTotal([], 'USD')).toBe(0);
  });

  it('splits the total by category, biggest first', () => {
    expect(valueByCategory(items, 'USD')).toEqual([
      { category: 'comics', amount: 798000 },
      { category: 'statues', amount: 260000 },
    ]);
  });
});

describe('history and trends', () => {
  const now = new Date('2026-12-07T10:00:00Z'); // a Monday

  it('keeps one point a week', () => {
    expect(weekStart(new Date('2026-12-09T10:00:00Z'))).toBe('2026-12-07');
    const first = historyWithThisWeek([], 1000, now);
    expect(first).toEqual([{ d: '2026-12-07', v: 1000 }]);
    expect(historyWithThisWeek(first, 1000, now)).toBeNull();
    expect(historyWithThisWeek(first, 1200, now)).toEqual([{ d: '2026-12-07', v: 1200 }]);
  });

  it('shows no item trend without 4 weeks of history', () => {
    expect(itemTrend([{ d: '2026-11-30', v: 1000 }], 1100, now)).toBeNull();
    expect(itemTrend([], 1100, now)).toBeNull();
  });

  it('shows "+8% 1y" with a year of history', () => {
    expect(itemTrend([{ d: '2025-12-01', v: 100000 }], 108000, now)).toEqual({
      percent: 8,
      period: '1y',
    });
  });

  it('says "Up $730 this year" from the point a year ago', () => {
    const history = [{ d: '2025-12-08', v: 1175000 }, { d: '2026-06-01', v: 1200000 }];
    expect(totalTrend(history, 1248000, now)).toEqual({
      change: 73000,
      isYear: true,
      since: '2025-12-08',
    });
    expect(totalTrend([{ d: '2026-11-30', v: 100 }], 200, now)).toBeNull();
    // With a point every week, the one nearest a year ago, not the newest past 11 months
    const weekly = [
      { d: '2025-12-01', v: 1170000 },
      { d: '2025-12-08', v: 1175000 },
      { d: '2025-12-15', v: 1180000 },
      { d: '2026-01-05', v: 1190000 },
    ];
    expect(totalTrend(weekly, 1248000, now).change).toBe(73000);
  });

  it('draws the chart only with enough history', () => {
    expect(chartLine([{ d: '2026-11-30', v: 100 }], 200, now)).toBeNull();
    const line = chartLine([{ d: '2026-10-05', v: 100 }, { d: '2026-11-02', v: 150 }], 200, now);
    expect(line.points).toHaveLength(3);
    expect(line.points[0].x).toBe(0);
    expect(line.points[2].x).toBe(800);
    // Higher values are higher up
    expect(line.points[2].y).toBeLessThan(line.points[0].y);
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
