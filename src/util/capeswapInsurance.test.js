import { types as sdkTypes } from './sdkLoader';
import {
  collectionItemFromOrder,
  ordersToAdd,
  orderNumberOf,
  paidForItemOf,
  reportRowsOf,
  reportTotalsOf,
} from './capeswapInsurance';

const { Money, UUID } = sdkTypes;

const orderListing = (extra = {}) => ({
  id: new UUID('00000000-0000-4000-8000-0000000000e1'),
  type: 'listing',
  attributes: {
    title: 'Batman premium format',
    publicData: {
      listingType: 'sell-item',
      categoryLevel1: 'statues',
      condition: 'like-new',
      brand: 'Any brand',
      line: 'Arkham',
      editionNumber: 123,
      editionSize: 1000,
      releaseYear: 2019,
    },
    metadata: { receipt: { status: 'approved', store: 'A shop', month: '2019-05' } },
    ...extra,
  },
});

const order = (id, extra = {}) => ({
  id: new UUID(id),
  type: 'transaction',
  attributes: {
    lastTransition: 'transition/auto-complete',
    metadata: {},
    lineItems: [
      {
        code: 'line-item/item',
        includeFor: ['customer', 'provider'],
        lineTotal: new Money(45000, 'USD'),
        reversal: false,
      },
      {
        code: 'line-item/shipping-fee',
        includeFor: ['customer', 'provider'],
        lineTotal: new Money(2500, 'USD'),
        reversal: false,
      },
      {
        code: 'line-item/provider-commission',
        includeFor: ['provider'],
        lineTotal: new Money(-4500, 'USD'),
        reversal: false,
      },
    ],
    ...extra,
  },
  listing: orderListing(),
});

const T1 = '00000000-0000-4000-8000-0000000000f1';
const T2 = '00000000-0000-4000-8000-0000000000f2';
const T3 = '00000000-0000-4000-8000-0000000000f3';
const T4 = '00000000-0000-4000-8000-0000000000f4';

const item = (id, { pub = {}, priv = {}, state = 'published', title = 'An item' } = {}) => ({
  id: new UUID(id),
  type: 'ownListing',
  attributes: {
    title,
    state,
    publicData: { listingType: 'capeswap-collection', ...pub },
    privateData: priv,
  },
});

describe('Insurance Report (18): things bought on CapeSwap join the collection', () => {
  it('adds completed orders not in the collection yet, not removed or listed-again ones', () => {
    const removed = item('00000000-0000-4000-8000-0000000000c1', {
      state: 'closed',
      priv: { capeswapOrder: { id: T2 } },
    });
    const orders = [
      order(T1),
      order(T2),
      order(T3, { lastTransition: 'transition/mark-received' }),
      order(T4, { metadata: { resoldAs: 'x' } }),
    ];
    expect(ordersToAdd(orders, [removed]).map(o => o.id.uuid)).toEqual([T1]);
  });

  it('keeps the price paid for the item (no shipping) and the order private', () => {
    const tx = order(T1);
    expect(paidForItemOf(tx)).toEqual({ amount: 45000, currency: 'USD' });
    expect(collectionItemFromOrder(tx, 'categoryLevel')).toEqual({
      title: 'Batman premium format',
      publicData: {
        listingType: 'capeswap-collection',
        collectionCategory: 'statues',
        collectionCondition: 'like-new',
      },
      privateData: {
        paidPrice: { amount: 45000, currency: 'USD' },
        itemIdentity: { brand: 'Any brand', line: 'Arkham', edition: '123/1000' },
        releaseYear: 2019,
        capeswapOrder: {
          id: T1,
          listingId: '00000000-0000-4000-8000-0000000000e1',
          receiptOnFile: true,
        },
      },
    });
  });
});

describe('Insurance Report (18): rows and totals', () => {
  const rows = reportRowsOf([
    item('00000000-0000-4000-8000-0000000000c1', {
      title: 'Batman premium format',
      pub: { collectionCondition: 'like-new' },
      priv: {
        paidPrice: { amount: 45000, currency: 'USD' },
        itemIdentity: { line: 'Arkham', edition: '123/1000' },
        releaseYear: 2019,
        capeswapOrder: { id: T1, listingId: 'l1', receiptOnFile: true },
        valueSource: 'capeswap',
        capeswapUsed: { amount: 52000, currency: 'USD', sales: 4, updatedAt: '2026-12-01' },
      },
    }),
    item('00000000-0000-4000-8000-0000000000c2', {
      title: 'Comic run',
      priv: { estimatedValue: { amount: 12000, currency: 'USD' } },
    }),
    item('00000000-0000-4000-8000-0000000000c3', { title: 'No value yet' }),
    item('00000000-0000-4000-8000-0000000000c4', { title: 'Removed', state: 'closed' }),
  ]);

  it('one row per item in the collection now, with the order number when bought here', () => {
    expect(rows.map(r => r.name)).toEqual(['Batman premium format', 'Comic run', 'No value yet']);
    expect(rows[0]).toMatchObject({
      line: 'Arkham',
      year: 2019,
      edition: '123/1000',
      condition: 'like-new',
      paid: 45000,
      value: { amount: 52000, source: 'capeswap' },
      receipt: true,
      orderNumber: '00000000',
      orderListingId: 'l1',
    });
    expect(rows[1]).toMatchObject({
      year: null,
      paid: null,
      value: { amount: 12000, source: 'estimate' },
      receipt: false,
      orderNumber: null,
    });
  });

  it('adds up what was paid and the values', () => {
    expect(reportTotalsOf(rows)).toEqual({ count: 3, paid: 45000, value: 64000, withoutValue: 1 });
    expect(orderNumberOf('9f3a21c4-0000-4000-8000-000000000000')).toBe('9F3A21C4');
  });
});
