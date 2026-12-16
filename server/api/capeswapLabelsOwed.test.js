/**
 * CapeSwap labels, seller pays (December 16, 2026): what a seller owes, with a fake Sharetribe.
 */
jest.mock('../api-util/capeswapFirsts/routeHelpers', () => {
  const actual = jest.requireActual('../api-util/capeswapFirsts/routeHelpers');
  return { ...actual, requireUser: jest.fn() };
});

const { requireUser } = require('../api-util/capeswapFirsts/routeHelpers');
const { setIntegrationClientForTests } = require('../api-util/capeswapIntegration');
const { fetchSellerSales } = require('../api-util/capeswapLabels/owed');
const { LABELS_LINE_CODE } = require('../../src/util/capeswapLabelsOwedCore');
const labels = require('./capeswapLabels');

const ENV = {
  CAPESWAP_LABELS_ENABLED: 'true',
  CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'true',
  SHIPPO_API_TOKEN: 'shippo_test_0123456789abcdef',
  SHARETRIBE_INTEGRATION_CLIENT_ID: 'id',
  SHARETRIBE_INTEGRATION_CLIENT_SECRET: 'test-secret',
};

const TX = '00000000-0000-4000-8000-0000000000f1';
const LATER = '00000000-0000-4000-8000-0000000000f2';
const SELLER = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a9';

const fakeRes = () => {
  const res = { statusCode: null, body: null };
  res.status = code => {
    res.statusCode = code;
    return res;
  };
  res.set = () => res;
  res.json = body => {
    res.body = body;
    return res;
  };
  res.end = () => res;
  return res;
};

const withLabel = costCents => ({
  capeswapLabel: {
    labelId: 'lbl_1',
    carrier: 'usps',
    service: 'Ground Advantage',
    trackingNumber: '9400100000000000000000',
    costCents,
    boughtAt: '2026-12-16T08:00:00.000Z',
  },
});

const order = (id, { seller = SELLER, metadata = {}, lineItems = [] } = {}) => ({
  id,
  type: 'transaction',
  attributes: { metadata, lineItems },
  relationships: { provider: { data: { id: seller, type: 'user' } } },
});

const sharetribe = ({ shown, sales, totalPages = 1 }) => {
  const client = {
    get: jest.fn(async (path, query) => {
      if (path === 'transactions/show') {
        return { data: shown };
      }
      if (path === 'transactions/query') {
        return { data: sales, meta: { totalPages, page: query.page } };
      }
      throw new Error(`unexpected ${path}`);
    }),
    post: jest.fn(),
  };
  setIntegrationClientForTests(client);
  return client;
};

const ask = async (env = ENV, transactionId = TX) => {
  const res = fakeRes();
  await labels.owed({ query: { transactionId } }, res, { env });
  return res;
};

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  requireUser.mockResolvedValue({ userId: SELLER, isAdmin: false });
});
afterEach(() => {
  setIntegrationClientForTests(null);
  console.log.mockRestore(); // eslint-disable-line no-console
});

describe('seller pays: what a seller owes', () => {
  it('does not exist while the payout deduction is off', async () => {
    const client = sharetribe({ shown: order(TX), sales: [] });
    const res = await ask({ ...ENV, CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED: 'false' });
    expect(res.statusCode).toBe(404);
    expect(requireUser).not.toHaveBeenCalled();
    expect(client.get).not.toHaveBeenCalled();
  });

  it("answers the seller with all they owe and what is left on this order's label", async () => {
    const mine = order(TX, { metadata: withLabel(969) });
    const client = sharetribe({
      shown: mine,
      sales: [
        mine,
        order(LATER, {
          lineItems: [{ code: LABELS_LINE_CODE, lineTotal: { amount: -500, currency: 'USD' } }],
        }),
      ],
    });
    const res = await ask();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      owedCents: 469,
      thisLabel: { chargeCents: 969, remainingCents: 469 },
    });
    expect(client.get).toHaveBeenCalledWith(
      'transactions/query',
      expect.objectContaining({ providerId: SELLER, page: 1 })
    );
    // Counts only in the log: no person, no amount
    const logged = console.log.mock.calls.map(c => c.join(' ')).join('\n'); // eslint-disable-line no-console
    expect(logged).not.toContain(SELLER);
    expect(logged).not.toContain('469');
  });

  it("answers not found for someone else's order", async () => {
    sharetribe({ shown: order(TX, { seller: OTHER }), sales: [] });
    const res = await ask();
    expect(res.statusCode).toBe(404);
  });

  it('says so when the seller has too many sales to read', async () => {
    sharetribe({ shown: order(TX), sales: [order(LATER)], totalPages: 50 });
    const res = await ask();
    expect(res.statusCode).toBe(502);
    expect(res.body).toMatchObject({ ok: false, reason: 'owed-unknown' });
  });

  it('refuses an order id that is not an id', async () => {
    sharetribe({ shown: order(TX), sales: [] });
    const res = await ask(ENV, 'not-an-id');
    expect(res.statusCode).toBe(400);
  });
});

describe('reading every sale', () => {
  it('reads page after page until the last', async () => {
    const client = {
      get: jest.fn(async (path, query) => ({
        data: [order(`tx-${query.page}`)],
        meta: { totalPages: 3 },
      })),
    };
    const txs = await fetchSellerSales(client, SELLER);
    expect(txs.map(tx => tx.id)).toEqual(['tx-1', 'tx-2', 'tx-3']);
  });

  it('stops when Sharetribe stops paging before the last sale', async () => {
    const client = {
      get: jest.fn(async () => ({
        data: [order('tx')],
        meta: { totalPages: 12, paginationLimit: 10 },
      })),
    };
    await expect(fetchSellerSales(client, SELLER, { maxPages: 20 })).rejects.toMatchObject({
      code: 'owed-unknown',
    });
  });
});
