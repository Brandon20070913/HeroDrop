/**
 * CapeSwap seller reliability, Build 5: better sale records, and price help matching on
 * category, cleaned-up title and item number together.
 */
const { applySaleRecords } = require('./saleRecords');
const { createPriceHelp } = require('../capeswapPriceHelp');
const core = require('../../../src/util/capeswapSaleRecordCore');

const ON = { RELIABILITY_SALE_RECORDS_ENABLED: 'true' };
const NOW = Date.parse('2026-12-20T15:00:00Z');

const completedOrder = ({
  id = 'tx-1',
  cents = 4500,
  at = '2026-12-19T10:00:00Z',
  ...more
} = {}) => ({
  id: { uuid: id },
  attributes: {
    lastTransition: 'transition/auto-complete',
    transitions: [
      { transition: 'transition/confirm-payment', createdAt: '2026-12-01T10:00:00Z' },
      { transition: 'transition/auto-complete', createdAt: at },
    ],
    lineItems: [{ code: 'line-item/item', unitPrice: { amount: cents, currency: 'USD' } }],
    metadata: {},
    ...more,
  },
});
const listing = (title, { category = 'comics', itemNumber = '300', id = 'l1' } = {}) => ({
  id: { uuid: id },
  type: 'listing',
  attributes: {
    title,
    state: 'published',
    publicData: { categoryLevel1: category, itemNumber, condition: 'very-good', box: 'no-box' },
  },
});

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('the record', () => {
  it('keeps what sold, as the listing was', () => {
    const record = core.saleRecordOf(completedOrder(), listing('The Amazing Spider-Man #300'), NOW);
    expect(record).toEqual({
      category: 'comics',
      itemNumber: '300',
      title: 'The Amazing Spider-Man #300',
      titleKey: 'amazingspiderman300',
      condition: 'very-good',
      box: 'no-box',
      priceCents: 4500,
      currency: 'USD',
      soldAt: '2026-12-19T10:00:00.000Z',
      savedAt: '2026-12-20T15:00:00.000Z',
    });
  });

  it('has no record for a cancelled order or a bundle', () => {
    const cancelled = completedOrder();
    cancelled.attributes.transitions.push({ transition: 'transition/cancel' });
    expect(core.saleRecordOf(cancelled, listing('X'), NOW)).toBe(null);
    const bundle = completedOrder();
    bundle.attributes.lineItems.push({
      code: 'line-item/bundle-item-abc',
      unitPrice: { amount: 1000, currency: 'USD' },
    });
    expect(core.saleRecordOf(bundle, listing('X'), NOW)).toBe(null);
  });

  it('matches on category, cleaned-up title and item number, never the number alone', () => {
    const asm = { category: 'comics', title: 'The Amazing Spider-Man #300', itemNumber: '#300' };
    expect(core.matchKeyOf(asm)).toBe(
      core.matchKeyOf({ category: 'comics', title: 'amazing spider-man 300', itemNumber: '300' })
    );
    expect(core.matchKeyOf(asm)).not.toBe(
      core.matchKeyOf({ category: 'comics', title: 'ASM 300', itemNumber: '300' })
    );
    expect(core.matchKeyOf(asm)).not.toBe(core.matchKeyOf({ ...asm, category: 'figures' }));
    expect(core.matchKeyOf({ category: '', title: 'ASM', itemNumber: '300' })).toBe(null);
    expect(core.matchKeyOf({ category: 'comics', title: '', itemNumber: '300' })).toBe(null);
  });
});

describe('saving records when orders complete', () => {
  const clientFor = shown => {
    const posts = [];
    return {
      posts,
      get: jest.fn(async (path, query) => {
        expect(path).toBe('transactions/show');
        expect(query.include).toBe('listing');
        const l = listing('The Amazing Spider-Man #300');
        return {
          data: { ...shown, relationships: { listing: { data: { id: l.id } } } },
          included: [l],
        };
      }),
      post: jest.fn(async (path, body) => {
        posts.push([path, body]);
        return { data: {} };
      }),
    };
  };

  it('does nothing while Build 5 is off', async () => {
    const client = clientFor(completedOrder());
    expect(await applySaleRecords({ client, txs: [completedOrder()], now: NOW, env: {} })).toBe(
      null
    );
    expect(client.get).not.toHaveBeenCalled();
  });

  it('saves one record per newly completed order, once', async () => {
    const order = completedOrder();
    const client = clientFor(order);
    const recorded = completedOrder({ id: 'tx-2' });
    recorded.attributes.metadata = { capeswapSale: { priceCents: 100 } };
    const old = completedOrder({ id: 'tx-3', at: '2026-10-01T10:00:00Z' });
    const result = await applySaleRecords({
      client,
      txs: [order, recorded, old],
      now: NOW,
      env: ON,
    });
    expect(result).toEqual({ saved: 1 });
    expect(client.posts).toHaveLength(1);
    expect(client.posts[0][0]).toBe('transactions/update_metadata');
    expect(client.posts[0][1].id).toBe('tx-1');
    expect(client.posts[0][1].metadata.capeswapSale.titleKey).toBe('amazingspiderman300');
  });
});

describe('price help with Build 5', () => {
  const sold = (cents, record) => {
    const tx = completedOrder({ cents });
    if (record) {
      tx.attributes.metadata = { capeswapSale: { ...record, priceCents: cents } };
    }
    return tx;
  };
  const fakeClient = () => ({
    get: jest.fn(async (path, query) => {
      if (path === 'listings/query') {
        return {
          data: [
            listing('Amazing Spider-Man #300', { id: 'l1' }),
            listing('ASM 300 newsstand', { id: 'l2' }),
            listing('Amazing Spider-Man 300', { id: 'l3', category: 'figures' }),
          ],
        };
      }
      const byListing = {
        // Recorded when sold as "The Amazing Spider-Man #300", renamed since
        l1: [
          sold(4000, { category: 'comics', titleKey: 'amazingspiderman300', itemNumber: '300' }),
          sold(4600),
        ],
        l2: [sold(9000)],
        l3: [sold(100)],
      };
      return { data: byListing[query.listingId] || [] };
    }),
  });

  it('counts only sales of the same category, cleaned-up title and number', async () => {
    const help = createPriceHelp({ getClient: () => fakeClient() });
    const sales = await help.salesFor('300', null, {
      item: { category: 'comics', title: 'The Amazing Spider-Man #300', itemNumber: '300' },
    });
    expect(sales).toEqual({ count: 2 });
  });

  it('finds nothing when the listing has no category', async () => {
    const help = createPriceHelp({ getClient: () => fakeClient() });
    expect(
      await help.salesFor('300', null, {
        item: { category: null, title: 'ASM', itemNumber: '300' },
      })
    ).toBe(null);
  });
});
