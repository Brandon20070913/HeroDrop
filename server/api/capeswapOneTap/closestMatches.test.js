/**
 * CapeSwap one-tap feature 20, Sold out? Closest matches. No AI; Sharetribe is faked.
 */
jest.mock('../../api-util/sdk', () => ({ getSdk: jest.fn() }));

const { getSdk } = require('../../api-util/sdk');
const marketplaceSetup = require('../../api-util/capeswapAi/marketplaceSetup');
const { SETUP } = require('../../api-util/capeswapAi/testHelpers');
const { fakeSdk, mockReq, mockRes } = require('../../api-util/capeswapAi/oneTapTestHelpers');
const finder = require('../../api-util/capeswapAi/closestMatches');
const endpoint = require('./closestMatches');

const SOLD = '7d2a1f0e-1111-4c4c-9a9a-123456789abc';
const LIVE = '7d2a1f0e-2222-4c4c-9a9a-123456789abc';

const listing = (id, { state = 'published', stock = 1, publicData = {}, amount = 40000 } = {}) => ({
  data: {
    data: {
      id: { uuid: id },
      type: 'listing',
      attributes: {
        state,
        title: 'LEGO Star Wars Millennium Falcon UCS 75192 sealed',
        price: { amount, currency: 'USD' },
        publicData: {
          listingType: 'sell-new-products',
          categoryLevel1: 'lego-sets',
          universe: 'star-wars',
          ...publicData,
        },
      },
      relationships: { currentStock: { data: { id: { uuid: `stock-${id}` }, type: 'stock' } } },
    },
    included: [{ id: { uuid: `stock-${id}` }, type: 'stock', attributes: { quantity: stock } }],
  },
});

const found = ids => ({
  data: {
    data: ids.map(([id, listingType = 'sell-new-products']) => ({
      id: { uuid: id },
      type: 'listing',
      attributes: { publicData: { listingType } },
    })),
  },
});

const env = process.env;
let logSpy;
let visitor = 0;
let queries;

const setSdk = ({ shown, results }) => {
  queries = [];
  getSdk.mockReturnValue(
    fakeSdk({
      userId: `shopper-${visitor}`,
      extra: {
        listings: {
          show: () => Promise.resolve(shown),
          query: params => {
            queries.push(params);
            return results(params);
          },
        },
      },
    })
  );
};

const call = async listingId => {
  const res = mockRes();
  await endpoint.closest(mockReq({}, { query: { listingId } }), res);
  return res;
};

beforeEach(() => {
  process.env = { ...env, CLOSEST_MATCHES_ENABLED: 'true' };
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(marketplaceSetup, 'loadSetup').mockResolvedValue({
    ...SETUP,
    fields: [...SETUP.fields, { key: 'itemNumber', schemaType: 'text' }],
  });
  visitor += 1;
  endpoint.cache.clear();
});

afterEach(() => {
  process.env = env;
  logSpy.mockRestore();
  jest.restoreAllMocks();
});

describe('Sold out? Closest matches (GET /api/ai/closest-matches)', () => {
  it('finds the same item number first, then the same kind, then a similar price, in stock only', async () => {
    setSdk({
      shown: listing(SOLD, { stock: 0, publicData: { itemNumber: '75192' } }),
      results: params => {
        if (params.pub_itemNumber) {
          return Promise.resolve(found([['a-same-number'], [SOLD]]));
        }
        if (params.keywords) {
          return Promise.resolve(
            found([['b-same-kind'], ['a-same-number'], ['c-collection', 'capeswap-collection']])
          );
        }
        return Promise.resolve(found([['d-similar-price']]));
      },
    });
    const res = await call(SOLD);
    expect(res.body.matches).toEqual([
      { id: 'a-same-number', why: 'itemNumber' },
      { id: 'b-same-kind', why: 'line' },
      { id: 'd-similar-price', why: 'price' },
    ]);
    expect(queries[0].pub_itemNumber).toBe('75192,#75192,75192-1');
    expect(queries[1]).toMatchObject({
      pub_universe: 'star-wars',
      pub_categoryLevel1: 'lego-sets',
      keywords: 'lego star wars millennium falcon',
    });
    // Within 30% of $400
    expect(queries[2].price).toBe('28000,52001');
    queries.forEach(q => {
      expect(q.minStock).toBe(1);
      expect(q.pub_listingType).not.toMatch(/capeswap-collection/);
    });
    // Kept for an hour: the next visitor costs no searches
    const before = queries.length;
    await call(SOLD);
    expect(queries.length).toBe(before);
  });

  it('works for a closed listing and skips a step the marketplace cannot search yet', async () => {
    setSdk({
      shown: listing(SOLD, { state: 'closed', publicData: { itemNumber: '75192' } }),
      results: params =>
        params.pub_itemNumber
          ? Promise.reject({ status: 400 })
          : Promise.resolve(found([['b-same-kind']])),
    });
    const res = await call(SOLD);
    expect(res.body.matches).toEqual([{ id: 'b-same-kind', why: 'line' }]);
  });

  it('finds nothing for a listing still for sale, and keeps nothing', async () => {
    setSdk({ shown: listing(LIVE), results: () => Promise.resolve(found([['x']])) });
    const res = await call(LIVE);
    expect(res.body.matches).toEqual([]);
    expect(queries).toHaveLength(0);
    expect(endpoint.cache.size()).toBe(0);
  });

  it('never matches from a collection item', async () => {
    setSdk({
      shown: listing(SOLD, { stock: 0, publicData: { listingType: 'capeswap-collection' } }),
      results: () => Promise.resolve(found([['x']])),
    });
    expect((await call(SOLD)).body.matches).toEqual([]);
    expect(queries).toHaveLength(0);
  });

  it('is off with the switch off, and refuses a bad listing id', async () => {
    setSdk({ shown: listing(SOLD, { stock: 0 }), results: () => Promise.resolve(found([])) });
    expect((await call('not-an-id')).statusCode).toBe(400);
    process.env.CLOSEST_MATCHES_ENABLED = 'false';
    expect((await call(SOLD)).body.error).toBe('off');
  });
});

describe('Closest matches: the words of a title', () => {
  it('keeps the words that name the item', () => {
    expect(finder.titleWords('Hot Toys Iron Man Mark 85 1/6 Scale Figure')).toBe(
      'hot toys iron man mark'
    );
    expect(finder.titleWords('CGC 9.8 Amazing Spider-Man #300 (1988)')).toBe('amazing spider man');
  });
});
